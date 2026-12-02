"""B003 diagnostic launcher: real HOME, dedicated state; OAuth remains fail-closed."""
import hashlib
import json
import os
from pathlib import Path
import pwd
import queue
import stat
import subprocess
import sys
import threading
import time
from collections import Counter

DIGEST = 'c1b28ffe0db1902e6b4e0c8c7df8c028cd0f4509e248ed13e0008bd3923df6f2'
SOURCE = Path('/Users/apetrenko/.hermes/cache/scratch/vardo-b003-umi0y9st/codex')
REAL_HOME = pwd.getpwuid(os.getuid()).pw_dir
BASE = Path(REAL_HOME) / 'Library/Application Support/VardoAI/CodexSubscription'
CONFIG = ('cli_auth_credentials_store = "keyring"\nforced_login_method = "chatgpt"\n'
          'approval_policy = "on-request"\nsandbox_mode = "read-only"\n')


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def private(path, directory=True):
    s = path.lstat()
    require(not stat.S_ISLNK(s.st_mode), 'Symlink refused: ' + str(path))
    require(s.st_uid == os.getuid() and not s.st_mode & 0o077,
            'Expected owner-only permissions: ' + str(path))
    require(stat.S_ISDIR(s.st_mode) if directory else stat.S_ISREG(s.st_mode),
            'Unexpected file type: ' + str(path))
    if not directory:
        require(s.st_nlink == 1, 'Hard link refused: ' + str(path))


def setup(install=False):
    os.umask(0o077)
    # Never resolve a redirected Application Support or app directory silently.
    for p in reversed([BASE] + list(BASE.parents)[:-1]):
        require(not p.is_symlink(), 'Symlink ancestor refused: ' + str(p))
    if install:
        BASE.mkdir(mode=0o700, parents=True, exist_ok=True)
    private(BASE)
    paths = {n: BASE / n for n in ('home', 'state', 'workspace', 'tmp', 'bin')}
    for p in paths.values():
        if install:
            p.mkdir(mode=0o700, exist_ok=True)
        private(p)
    binary = paths['bin'] / 'codex-0.173.0'
    if install and not binary.exists():
        require(not SOURCE.is_symlink(), 'Source symlink refused')
        data = SOURCE.read_bytes()
        require(hashlib.sha256(data).hexdigest() == DIGEST, 'Source binary hash mismatch')
        with binary.open('xb') as f:
            f.write(data)
        binary.chmod(0o700)
    private(binary, False)
    require(hashlib.sha256(binary.read_bytes()).hexdigest() == DIGEST, 'Installed binary hash mismatch')
    config = paths['state'] / 'config.toml'
    if install and not config.exists():
        with config.open('x') as f:
            f.write(CONFIG)
    private(config, False)
    require(config.read_text() == CONFIG, 'Managed login config changed; review before launch')
    require(not os.path.lexists(paths['state'] / 'auth.json'), 'Unexpected file credentials; stop for review')
    env = {'HOME': REAL_HOME, 'CODEX_HOME': str(paths['state']),
           'PATH': '/usr/bin:/bin:/usr/sbin:/sbin', 'TMPDIR': str(paths['tmp']), 'LANG': 'en_US.UTF-8'}
    cwd = paths['workspace']
    if install and not (cwd / '.git').exists():
        subprocess.run(['/usr/bin/git', '-c', 'init.templateDir=', 'init', '--quiet', str(cwd)],
                       env=env, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    private(cwd / '.git')
    root = subprocess.run(['/usr/bin/git', 'rev-parse', '--show-toplevel'], cwd=cwd,
                          env=env, capture_output=True, text=True, check=True).stdout.strip()
    require(root == str(cwd), 'Dedicated Git root mismatch')
    require(not any(os.path.lexists(cwd / name) for name in
                    ('.codex', '.agents', 'AGENTS.md', 'AGENTS.override.md')),
            'Unexpected workspace instructions/config; stop for review')
    return binary, cwd, env


def config_check(binary, cwd, env):
    p = subprocess.Popen([str(binary), 'app-server', '--strict-config', '--listen', 'stdio://'],
                         cwd=cwd, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                         stderr=subprocess.DEVNULL, text=True)
    assert p.stdin is not None and p.stdout is not None
    stdin, stdout = p.stdin, p.stdout
    incoming = queue.Queue()
    def drain():
        for line in stdout:
            try:
                incoming.put(json.loads(line))
            except ValueError:
                incoming.put({'error': 'invalid protocol'})
    thread = threading.Thread(target=drain, daemon=True)
    thread.start()
    def rpc(i, method, params):
        stdin.write(json.dumps({'id': i, 'method': method, 'params': params}) + '\n')
        stdin.flush()
        deadline = time.monotonic() + 20
        while True:
            remaining = deadline - time.monotonic()
            require(remaining > 0, 'RPC deadline exceeded')
            msg = incoming.get(timeout=remaining)
            if msg.get('id') == i:
                require('result' in msg, 'Configuration RPC failed (details suppressed)')
                return msg['result']
    try:
        rpc(0, 'initialize', {'clientInfo': {'name': 'vardo_login_check', 'version': '0.2.0'},
                              'capabilities': {'experimentalApi': True}})
        stdin.write('{"method":"initialized","params":{}}\n')
        stdin.flush()
        result = rpc(1, 'config/read', {'includeLayers': True, 'cwd': str(cwd)})
        layers = result.get('layers', [])
        require(layers, 'Missing config layers')
        require(not any(x.get('name', {}).get('type') == 'project' for x in layers),
                'Unexpected project layer; refusing login')
        effective = result.get('config', {})
        require(effective.get('cli_auth_credentials_store') == 'keyring' and
                effective.get('forced_login_method') == 'chatgpt',
                'Effective authentication differs; do not override managed requirements')
        require(effective.get('approval_policy') == 'on-request' and
                effective.get('sandbox_mode') == 'read-only',
                'Effective policy differs; do not override managed requirements')
        # Raw config/requirements can contain organization metadata: never print them.
        requirements = rpc(2, 'configRequirements/read', {})
        summary = {'config_check': 'PASS', 'layer_types': [x.get('name', {}).get('type') for x in layers],
                   'requirements_present': requirements.get('requirements') is not None,
                   'approval_policy': effective['approval_policy'], 'sandbox_mode': effective['sandbox_mode'],
                   'credential_store': effective['cli_auth_credentials_store']}
        allowed_layers = {'user', 'system', 'mdm', 'enterpriseManaged', 'packagedDefaults',
                          'legacyManagedConfigTomlFromFile', 'legacyManagedConfigTomlFromMdm'}
        require(all(t in allowed_layers for t in summary['layer_types']), 'Unreviewed config layer')
        user_layers = [x for x in layers if x.get('name', {}).get('type') == 'user']
        require(len(user_layers) == 1 and
                user_layers[0].get('name', {}).get('file') == str(Path(env['CODEX_HOME']) / 'config.toml'),
                'Unexpected user config path')
        skills = rpc(3, 'skills/list', {'cwds': [str(cwd)], 'forceReload': True})
        entries = skills.get('data')
        require(isinstance(entries, list) and len(entries) == 1, 'Incomplete skill inventory')
        rows = entries[0].get('skills', [])
        scopes, roots = Counter(), Counter()
        for row in rows:
            scopes[str(row.get('scope'))] += 1
            path = str(row.get('path', ''))
            if path.startswith(str(Path(env['HOME']) / '.agents/skills') + '/'):
                roots['HOME/.agents/skills'] += 1
            elif path.startswith(str(Path(env['CODEX_HOME']) / 'skills/.system') + '/'):
                roots['CODEX_HOME/skills/.system'] += 1
            elif path.startswith(str(Path(env['CODEX_HOME'])) + '/'):
                roots['CODEX_HOME/other'] += 1
            elif path.startswith('/etc/codex/'):
                roots['system_admin'] += 1
            else:
                roots['other'] += 1
        summary['skills'] = {'count': len(rows), 'scopes': dict(scopes), 'roots': dict(roots),
                             'errors': sum(len(x.get('errors', [])) for x in entries)}
        summary['discovery_metadata'] = {
            'home_agents_skills_present': os.path.lexists(Path(env['HOME']) / '.agents/skills'),
            'codex_home_agents_instruction_present': any(os.path.lexists(Path(env['CODEX_HOME']) / n)
                for n in ('AGENTS.md', 'AGENTS.override.md'))}
        configured_mcp = effective.get('mcp_servers') or {}
        summary['configured_mcp_count'] = len(configured_mcp)
        # Do not initialize unreviewed external MCP processes merely to enumerate them.
        if configured_mcp:
            summary['mcp_inventory'] = {'status': 'BLOCKED_UNREVIEWED_CONFIG'}
        else:
            mcp = rpc(4, 'mcpServerStatus/list', {'limit': 100, 'detail': 'toolsAndAuthOnly'})
            require(not mcp.get('nextCursor'), 'MCP inventory unexpectedly paginated')
            servers = mcp.get('data')
            require(isinstance(servers, list), 'Missing MCP inventory')
            summary['mcp_inventory'] = {'status': 'PASS', 'servers': len(servers),
                'tools': sum(len(x.get('tools', {})) for x in servers)}
        plugins = rpc(5, 'plugin/list', {'cwds': [str(cwd)], 'forceRefetch': False,
                                        'marketplaceKinds': ['local']})
        summary['plugins_local'] = {'response_keys': sorted(plugins),
            'marketplaces': len(plugins.get('marketplaces', [])),
            'configured_plugins': len(effective.get('plugins') or {}),
            'errors': len(plugins.get('marketplaceLoadErrors', []))}
        summary['additional_config_sources'] = {key: bool(effective.get(key)) for key in
            ('hooks', 'notify', 'instructions', 'developer_instructions', 'model_instructions_file',
             'experimental_instructions_file', 'skills', 'apps', 'agents', 'features')}
        features, cursor, seen = [], None, set()
        for page in range(20):
            result = rpc(10 + page, 'experimentalFeature/list', {'cursor': cursor, 'limit': 100})
            require(isinstance(result.get('data'), list), 'Missing feature inventory')
            features.extend(result['data'])
            cursor = result.get('nextCursor')
            if not cursor:
                break
            require(cursor not in seen, 'Feature pagination repeated')
            seen.add(cursor)
        require(not cursor, 'Feature inventory incomplete')
        summary['features'] = {'count': len(features),
            'enabled': sorted(x['name'] for x in features if x.get('enabled'))}
        summary['other_tools'] = {'effective_turn_registry': 'NOT_RUN',
            'reason': 'No authenticated model turn; MCP inventory and feature flags are not a complete tool allowlist'}
    finally:
        stdin.close()
        try:
            p.wait(timeout=5)
        except subprocess.TimeoutExpired:
            p.terminate()
            p.wait(timeout=5)
        p.stdout.close()
        thread.join(timeout=1)
    require(p.returncode == 0, 'Config subprocess did not exit successfully')
    summary['app_server_exit'] = p.returncode
    return summary


def classify_auth(code, text):
    """Classify only pinned status messages; never expose provider output."""
    if code is None:
        return 'TIMEOUT'
    text = text.strip()
    if code == 1 and text == 'Not logged in':
        return 'UNAUTHENTICATED'
    if code == 0 and text == 'Logged in using ChatGPT':
        return 'CHATGPT_LOGGED_IN'
    if code != 0 and 'A default keychain could not be found.' in text:
        return 'UNAVAILABLE'
    if code != 0 and any(x in text for x in ('(-25308)', '(-128)', '(-25293)',
                                            'User interaction is not allowed.',
                                            'The user canceled the operation.')):
        return 'DENIED'
    return 'UNKNOWN'


def auth_status(binary, cwd, env, timeout=20):
    try:
        result = subprocess.run([str(binary), 'login', 'status'],
            env=env, cwd=cwd, capture_output=True, text=True, timeout=timeout)
        label = classify_auth(result.returncode, result.stdout + result.stderr)
        code = result.returncode
    except subprocess.TimeoutExpired:
        label, code = 'TIMEOUT', None
    except OSError:
        label, code = 'UNAVAILABLE', None
    return {'classification': label, 'exit_code': code, 'login_started': False,
            'source': 'pinned_cli_login_status'}


def keychain_preflight(cwd, env):
    # Metadata only: no item queries, writes, unlocks, default/search-list changes.
    try:
        result = subprocess.run(['/usr/bin/security', 'default-keychain', '-d', 'user'],
            env=env, cwd=cwd, capture_output=True, timeout=5)
        return {'classification': 'METADATA_AVAILABLE' if result.returncode == 0 else 'UNAVAILABLE',
                'credential_read_proven': False, 'exit_code': result.returncode}
    except subprocess.TimeoutExpired:
        return {'classification': 'TIMEOUT', 'credential_read_proven': False}
    except OSError:
        return {'classification': 'UNAVAILABLE', 'credential_read_proven': False}


def require_login_gate(report):
    # HOME fixes Keychain discovery, not control of model tools or user skills.
    # Intentionally no override/environment bypass or OAuth branch until B003 bounds are proven.
    raise RuntimeError('Login gate not ready: effective tool control and discovery bounds unverified')


def main():
    require(len(sys.argv) == 2 and sys.argv[1] in ('prepare', 'check', 'status', 'login'),
            'Usage: vardo-codex {prepare|check|status|login}; no extra flags accepted')
    action = sys.argv[1]
    if action == 'login':
        require(sys.stdin.isatty() and sys.stdout.isatty() and sys.stderr.isatty(),
                'Login must run directly in your unrecorded local terminal')
    binary, cwd, env = setup(install=action == 'prepare')
    version = subprocess.run([str(binary), '--version'], env=env, cwd=cwd, capture_output=True, text=True, check=True)
    require(version.stdout.strip() == 'codex-cli 0.173.0', 'Version mismatch')
    inventory = config_check(binary, cwd, env)
    report = {'binary': 'codex-cli 0.173.0', 'sha256': DIGEST,
              'home_mode': 'real_macos_home', 'separate_codex_home': True,
              'env_keys': sorted(env), 'inventory': inventory,
              'keychain_preflight': keychain_preflight(cwd, env),
              'credential_lookup': auth_status(binary, cwd, env),
              'login_gate': 'BLOCKED', 'login_started': False,
              'blockers': ['Effective model-turn tool registry/control is not verified',
                           'Real HOME skill discovery is not a controlled isolated source']}
    require(not os.path.lexists(Path(env['CODEX_HOME']) / 'auth.json'), 'File credentials appeared')
    print(json.dumps(report), flush=True)
    if action == 'login':
        require_login_gate(report)
    return 2  # Diagnostics complete, but never signal a ready login gate.


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (RuntimeError, OSError, subprocess.SubprocessError, queue.Empty):
        # Never serialize raw provider/OS exceptions that may carry credential data.
        print('VardoAI login preparation/check failed; inspect local permissions/config without sharing secrets.', file=sys.stderr)
        sys.exit(2)
