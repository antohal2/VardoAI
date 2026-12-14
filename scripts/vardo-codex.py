"""B003: separate user-operated auth-only gate from blocked model execution."""
import gzip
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
from contextlib import contextmanager

BUNDLED_SKILLS = ('create-statusline', 'imagegen', 'openai-docs', 'review-agent',
                  'skill-creator', 'skill-installer')
SAFE_METHODS = frozenset(('initialize', 'config/read', 'configRequirements/read',
                          'skills/list', 'skills/config/write'))


def require_safe_method(method):
    require(method in SAFE_METHODS, 'RPC outside metadata/skill-configuration allowlist')


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def config_digest(env):
    return hashlib.sha256((Path(env['CODEX_HOME']) / 'config.toml').read_bytes()).hexdigest()


def receipt_path():
    return BASE / 'state/vardo-skills-receipt.json'


def read_receipt():
    path = receipt_path()
    require(path.exists(), 'No reviewed skill receipt')
    private(path, False)
    return json.loads(path.read_text())


def verify_skill_receipt(expected, actual):
    require(all(expected.get(k) == actual.get(k) for k in
                ('inventory_sha256', 'config_sha256', 'config_sources_sha256')),
            'Skill/config drift; stop and repeat review before execution')

DIGEST = 'c1b28ffe0db1902e6b4e0c8c7df8c028cd0f4509e248ed13e0008bd3923df6f2'
SOURCE = Path(sys.executable if getattr(sys, 'frozen', False) else __file__).resolve().with_name('codex-cli.gz')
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
        data = gzip.decompress(SOURCE.read_bytes()) if SOURCE.suffix == '.gz' else SOURCE.read_bytes()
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
    if config.read_text() != CONFIG:
        receipt = read_receipt()
        require(receipt.get('binary_sha256') == DIGEST and
                receipt.get('config_sha256') == hashlib.sha256(config.read_bytes()).hexdigest(),
                'Managed config changed; review before launch')
    require(not os.path.lexists(paths['state'] / 'auth.json'), 'Unexpected file credentials; stop for review')
    env = {'HOME': REAL_HOME, 'CODEX_HOME': str(paths['state']),
           'PATH': '/usr/bin:/bin:/usr/sbin:/sbin', 'TMPDIR': str(paths['tmp']), 'LANG': 'en_US.UTF-8'}
    # A private, empty repository boundary without invoking the Xcode git shim.
    cwd = paths['workspace']
    repo = cwd / '.git'
    if install and not repo.exists():
        repo.mkdir(mode=0o700)
        for name in ('objects', 'refs', 'refs/heads'):
            (repo / name).mkdir(mode=0o700)
        with (repo / 'HEAD').open('x') as out:
            out.write('ref: refs/heads/main\n')
    private(repo)
    for name in ('objects', 'refs'):
        private(repo / name)
    private(repo / 'HEAD', False)
    require((repo / 'HEAD').read_text().strip().startswith('ref: refs/heads/'), 'Invalid Git boundary')
    require(cwd.resolve() == cwd, 'Dedicated Git root mismatch')
    require(not any(os.path.lexists(cwd / name) for name in
                    ('.codex', '.agents', 'AGENTS.md', 'AGENTS.override.md')),
            'Unexpected workspace instructions/config; stop for review')
    return binary, cwd, env


@contextmanager
def metadata_rpc(binary, cwd, env):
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
    counter = 0
    def rpc(method, params):
        nonlocal counter
        require_safe_method(method)
        counter += 1
        i = counter
        if method == 'skills/config/write':
            require(set(params) == {'path', 'enabled'} and params['enabled'] is False,
                    'Only exact-path skill disabling is permitted')
            require(isinstance(params['path'], str) and Path(params['path']).is_absolute(),
                    'Absolute skill path required')
        stdin.write(json.dumps({'id': i, 'method': method, 'params': params}) + '\n')
        stdin.flush()
        deadline = time.monotonic() + 20
        while True:
            remaining = deadline - time.monotonic()
            require(remaining > 0, 'RPC deadline exceeded')
            msg = incoming.get(timeout=remaining)
            # Never answer server-initiated approval/execution requests.
            require(not (msg.get('method') and 'id' in msg), 'Unexpected server request')
            if msg.get('id') == i:
                require('result' in msg, 'Metadata/configuration RPC failed (details suppressed)')
                return msg['result']
    try:
        rpc('initialize', {'clientInfo': {'name': 'vardo_auth_only', 'version': '0.3.0'},
                           'capabilities': {'experimentalApi': True}})
        stdin.write('{"method":"initialized","params":{}}\n')
        stdin.flush()
        yield rpc
    finally:
        stdin.close()
        try:
            p.wait(timeout=5)
        except subprocess.TimeoutExpired:
            p.terminate()
            try:
                p.wait(timeout=5)
            except subprocess.TimeoutExpired:
                p.kill()
                p.wait(timeout=5)
        stdout.close()
        thread.join(timeout=1)
    require(p.returncode == 0, 'Metadata subprocess did not exit successfully')


def checked_config(rpc, cwd, env):
    result = rpc('config/read', {'includeLayers': True, 'cwd': str(cwd)})
    layers = result.get('layers', [])
    allowed = {'user', 'system', 'mdm', 'enterpriseManaged', 'packagedDefaults',
               'legacyManagedConfigTomlFromFile', 'legacyManagedConfigTomlFromMdm'}
    require(layers and all(x.get('name', {}).get('type') in allowed for x in layers),
            'Unexpected config layer; no policy overrides allowed')
    user = [x for x in layers if x.get('name', {}).get('type') == 'user']
    require(len(user) == 1 and user[0].get('name', {}).get('file') ==
            str(Path(env['CODEX_HOME']) / 'config.toml'), 'Unexpected user config path')
    config = result.get('config', {})
    for key, value in (('cli_auth_credentials_store', 'keyring'), ('forced_login_method', 'chatgpt'),
                       ('approval_policy', 'on-request'), ('sandbox_mode', 'read-only')):
        require(config.get(key) == value, 'Effective authentication/policy differs; stop for review')
    requirements = rpc('configRequirements/read', {})
    summary = {'config_check': 'PASS', 'layer_types': [x['name']['type'] for x in layers],
               'requirements_present': requirements.get('requirements') is not None,
               'credential_store': config['cli_auth_credentials_store'],
               'approval_policy': config['approval_policy'], 'sandbox_mode': config['sandbox_mode'],
               'configured_mcp_count': len(config.get('mcp_servers') or {}),
               'configured_plugin_count': len(config.get('plugins') or {}),
               'no_model_turn_or_tool_requests': True,
               'config_sources_sha256': digest([result, requirements])}
    return result, summary


def config_check(binary, cwd, env):
    # Auth preflight does not enumerate/start MCP, plugins, threads or models.
    with metadata_rpc(binary, cwd, env) as rpc:
        _, summary = checked_config(rpc, cwd, env)
    summary['app_server_exit'] = 0
    return summary


def skill_rows(result, cwd):
    data = result.get('data')
    require(isinstance(data, list) and len(data) == 1, 'Incomplete skill inventory')
    entry = data[0]
    require(entry.get('cwd') == str(cwd) and entry.get('errors') == [], 'Skill discovery error/cwd mismatch')
    rows = entry.get('skills')
    require(isinstance(rows, list), 'Missing skill rows')
    seen = set()
    for row in rows:
        path = row.get('path')
        require(isinstance(path, str) and Path(path).is_absolute() and
                str(Path(path)) == path and '..' not in Path(path).parts and
                Path(path).name == 'SKILL.md', 'Unexpected skill path format')
        require(path not in seen and type(row.get('enabled')) is bool, 'Duplicate/malformed skill')
        seen.add(path)
    return rows


def is_user_skill(row, env):
    root = str(Path(env['HOME']) / '.agents/skills') + '/'
    return row.get('scope') == 'user' and row['path'].startswith(root)


def validate_skills(result, cwd, env):
    rows = skill_rows(result, cwd)
    expected = {str(Path(env['CODEX_HOME']) / 'skills/.system' / n / 'SKILL.md') for n in BUNDLED_SKILLS}
    active = set()
    for row in rows:
        if row['enabled']:
            require(row.get('scope') == 'system' and row['path'] in expected,
                    'Unexpected enabled skill; execution remains blocked')
            active.add(row['path'])
        else:
            require(is_user_skill(row, env), 'Unexpected disabled source; review policy')
    require(active == expected, 'Bundled skill active set changed; review required')
    return {'count': len(rows), 'enabled': len(active), 'disabled': len(rows) - len(active),
            'enabled_user': 0, 'enabled_bundled': sorted(BUNDLED_SKILLS),
            'inventory_sha256': digest(sorted(rows, key=lambda x: x['path'])),
            'config_sha256': config_digest(env)}


def skills_check(binary, cwd, env):
    with metadata_rpc(binary, cwd, env) as rpc:
        _, config = checked_config(rpc, cwd, env)
        result = validate_skills(rpc('skills/list', {'cwds': [str(cwd)], 'forceReload': True}), cwd, env)
        result['config_sources_sha256'] = config['config_sources_sha256']
    verify_skill_receipt(read_receipt(), result)
    return dict(result, status='PASS_RESTART_INVENTORY_ONLY', per_turn='NOT_RUN',
                automatic_catalogue='PINNED_SOURCE_ONLY_NOT_LIVE_TURN')


def prepare_skills(binary, cwd, env):
    # Explicit reviewed baseline only; normal checks never auto-disable discoveries.
    # Re-baselining an existing receipt is forbidden: drift requires human review.
    require(not os.path.lexists(receipt_path()), 'Existing skill baseline; drift requires review, not automatic rebasing')
    require((Path(env['CODEX_HOME']) / 'config.toml').read_text() == CONFIG, 'Initial config required')
    with metadata_rpc(binary, cwd, env) as rpc:
        before, _ = checked_config(rpc, cwd, env)
        inventory = rpc('skills/list', {'cwds': [str(cwd)], 'forceReload': True})
        rows = skill_rows(inventory, cwd)
        candidates = [r for r in rows if is_user_skill(r, env)]
        # Validate all sources *before* any writes. Preserve admin/system policy.
        validate_skills({'data': [{'cwd': str(cwd), 'errors': [], 'skills':
                         [dict(r, enabled=False) if r in candidates else r for r in rows]}]}, cwd, env)
        for row in candidates:
            response = rpc('skills/config/write', {'path': row['path'], 'enabled': False})
            require(response.get('effectiveEnabled') is False, 'Skill configuration write not effective')
        after, after_summary = checked_config(rpc, cwd, env)
        old_config, new_config = dict(before['config']), dict(after['config'])
        old_config.pop('skills', None)
        changed_skills = new_config.pop('skills', None)
        require(old_config == new_config, 'Unexpected non-skill config change')
        # Codex may render absent optional fields as null; exact selector set is authoritative.
        require(isinstance(changed_skills, dict), 'Missing effective skill config')
        selectors = changed_skills.get('config', [])
        require(len(selectors) == len(candidates) and
                {x.get('path') for x in selectors} == {x['path'] for x in candidates} and
                all(x.get('enabled') is False and not x.get('name') for x in selectors),
                'Unexpected effective skill selectors')
        require(all(not v for k, v in changed_skills.items() if k != 'config'),
                'Unexpected skill configuration fields')
        current = validate_skills(rpc('skills/list', {'cwds': [str(cwd)], 'forceReload': True}), cwd, env)
        current['config_sources_sha256'] = after_summary['config_sources_sha256']
        receipt = dict(current, binary_sha256=DIGEST,
                       disabled_paths=sorted(r['path'] for r in candidates))
    path = receipt_path()
    with path.open('x') as f:
        json.dump(receipt, f, sort_keys=True)
    path.chmod(0o600)
    private(path, False)
    require(read_receipt() == receipt, 'Receipt write verification failed')
    # Separate app-server process; re-read actual persisted state, not the write acknowledgement.
    result = skills_check(binary, cwd, env)
    return dict(result, writes=len(candidates), restarted=True)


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
    require(report.get('inventory', {}).get('config_check') == 'PASS', 'Auth config not verified')
    require(report.get('keychain_preflight', {}).get('classification') == 'METADATA_AVAILABLE',
            'Default Keychain metadata unavailable')
    require(report.get('credential_lookup', {}).get('classification') in
            ('UNAUTHENTICATED', 'CHATGPT_LOGGED_IN'), 'Credential lookup unknown/denied; stop')


def auth_command(binary):
    # Official browser-based ChatGPT login. No prompt, exec, thread, turn or tool flags.
    return [str(binary), 'login']


def browser(binary, cwd, env, cancelled):
    # Only the pinned CLI handles the callback, browser URL and Keychain.
    if cancelled():
        return 3
    child = subprocess.Popen(auth_command(binary), cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    deadline = time.monotonic() + 300
    while child.poll() is None:
        if cancelled() or time.monotonic() >= deadline:
            child.terminate()
            try:
                child.wait(timeout=3)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait()
            return 3
        time.sleep(0.15)
    if child.poll() or cancelled() or os.path.lexists(Path(env['CODEX_HOME']) / 'auth.json'):
        return 2
    return 0 if auth_status(binary, cwd, env)['classification'] == 'CHATGPT_LOGGED_IN' else 2


def main():
    global REAL_HOME, BASE
    if sys.argv[1:] == ['test-bootstrap']:
        # Cannot target an existing profile or enter any credential branch.
        import tempfile
        with tempfile.TemporaryDirectory() as isolated:
            REAL_HOME = str(Path(isolated).resolve())
            BASE = Path(REAL_HOME) / 'Library/Application Support/VardoAI/CodexSubscription'
            sys.argv[1] = 'bootstrap'
            return main()
    actions = ('browser-login', 'bootstrap', 'prepare', 'check', 'status', 'login', 'prepare-skills', 'skills-check')
    require(len(sys.argv) == 2 and sys.argv[1] in actions,
            'Usage: vardo-codex {bootstrap|prepare|check|status|login|prepare-skills|skills-check}; no extra flags')
    action = sys.argv[1]
    if action == 'login':
        require(sys.stdin.isatty() and sys.stdout.isatty() and sys.stderr.isatty(),
                'Login must run directly in your unrecorded local terminal')
    if action == 'browser-login':
        require(sys.stdin.buffer.readline(40) == b'confirmed-chatgpt\n', 'Missing confirmation')
    binary, cwd, env = setup(install=action in ('prepare', 'bootstrap', 'browser-login'))
    version = subprocess.run([str(binary), '--version'], env=env, cwd=cwd,
                             capture_output=True, text=True, check=True, timeout=10)
    require(version.stdout.strip() == 'codex-cli 0.173.0', 'Version mismatch')
    if action == 'bootstrap':
        print('Codex CLI 0.173.0: профиль подготовлен. Вход не начат.')
        return 0
    inventory = config_check(binary, cwd, env)
    report = {'binary': 'codex-cli 0.173.0', 'sha256': DIGEST,
              'home_mode': 'real_macos_home', 'separate_codex_home': True,
              'env_keys': sorted(env), 'inventory': inventory,
              'keychain_preflight': keychain_preflight(cwd, env),
              'credential_lookup': auth_status(binary, cwd, env),
              'auth_only_gate': 'BLOCKED', 'execution_gate': 'BLOCKED',
              'login_started': False, 'model_turn_started': False,
              'blockers': ['Per-turn effective catalogue and tool/Core mediation NOT_RUN',
                           'Auth-only readiness is not execution approval']}
    try:
        require_login_gate(report)
        report['auth_only_gate'] = 'READY_USER_ACTION' if report['credential_lookup']['classification'] == 'UNAUTHENTICATED' else 'ALREADY_AUTHENTICATED'
    except RuntimeError:
        pass
    if action == 'prepare-skills':
        report['skills'] = prepare_skills(binary, cwd, env)
    elif action == 'skills-check':
        report['skills'] = skills_check(binary, cwd, env)
    require(not os.path.lexists(Path(env['CODEX_HOME']) / 'auth.json'), 'File credentials appeared')
    if action == 'browser-login':
        require_login_gate(report)
        if report['auth_only_gate'] == 'ALREADY_AUTHENTICATED':
            return 0
        import select
        return browser(binary, cwd, env, lambda: bool(select.select([sys.stdin], [], [], 0)[0]))
    print(json.dumps(report), flush=True)
    if action == 'login':
        require_login_gate(report)
        if report['credential_lookup']['classification'] == 'CHATGPT_LOGGED_IN':
            return 0
        # Only the user invokes this branch directly. The agent must never invoke it.
        os.chdir(cwd)
        os.execve(str(binary), auth_command(binary), env)
    return 0 if report['auth_only_gate'] != 'BLOCKED' else 2


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (RuntimeError, OSError, subprocess.SubprocessError, queue.Empty, ValueError, TypeError, KeyError):
        # Never serialize raw provider/OS exceptions that may carry credential data.
        print('VardoAI auth/skills check BLOCKED; execution remains BLOCKED. Review local state without sharing secrets.', file=sys.stderr)
        sys.exit(2)
