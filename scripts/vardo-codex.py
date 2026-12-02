"""B003 login-only launcher; deliberately not an inference/app-server adapter."""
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

DIGEST = 'c1b28ffe0db1902e6b4e0c8c7df8c028cd0f4509e248ed13e0008bd3923df6f2'
SOURCE = Path('/Users/apetrenko/.hermes/cache/scratch/vardo-b003-umi0y9st/codex')
BASE = Path(pwd.getpwuid(os.getuid()).pw_dir) / 'Library/Application Support/VardoAI/CodexSubscription'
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
    require(not (paths['state'] / 'auth.json').exists(), 'Unexpected file credentials; stop for review')
    env = {'HOME': str(paths['home']), 'CODEX_HOME': str(paths['state']),
           'PATH': '/usr/bin:/bin:/usr/sbin:/sbin', 'TMPDIR': str(paths['tmp']), 'LANG': 'en_US.UTF-8'}
    cwd = paths['workspace']
    if install and not (cwd / '.git').exists():
        subprocess.run(['/usr/bin/git', '-c', 'init.templateDir=', 'init', '--quiet', str(cwd)],
                       env=env, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    private(cwd / '.git')
    root = subprocess.run(['/usr/bin/git', 'rev-parse', '--show-toplevel'], cwd=cwd,
                          env=env, capture_output=True, text=True, check=True).stdout.strip()
    require(root == str(cwd), 'Dedicated Git root mismatch')
    require(not (cwd / '.codex').exists() and not (cwd / 'AGENTS.md').exists(),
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
        while True:
            msg = incoming.get(timeout=20)
            if msg.get('id') == i:
                require('result' in msg, 'Configuration RPC failed (details suppressed)')
                return msg['result']
    try:
        rpc(0, 'initialize', {'clientInfo': {'name': 'vardo_login_check', 'version': '0.1.0'}})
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
        print(json.dumps({'config_check': 'PASS', 'layer_types': [x.get('name', {}).get('type') for x in layers],
                          'requirements_present': requirements.get('requirements') is not None,
                          'approval_policy': effective['approval_policy'], 'sandbox_mode': effective['sandbox_mode']}))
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
    config_check(binary, cwd, env)
    if action in ('status', 'check', 'prepare', 'login'):
        status = subprocess.run([str(binary), 'login', 'status'], env=env, cwd=cwd,
                                capture_output=True, text=True, timeout=20)
        text = status.stdout + status.stderr
        # Never pass through provider output (API-key status may contain key fragments).
        if status.returncode == 1 and text.strip() == 'Not logged in':
            label = 'NOT_LOGGED_IN'
        elif status.returncode == 0 and 'Logged in using ChatGPT' in text:
            label = 'CHATGPT_LOGGED_IN'
        else:
            if 'A default keychain could not be found.' in text:
                print('{"auth":"BLOCKED_KEYCHAIN_UNAVAILABLE","login_started":false}', flush=True)
            raise RuntimeError('Unrecognized login status or secure-store error; output suppressed')
        print(json.dumps({'binary': 'codex-cli 0.173.0', 'sha256': DIGEST, 'auth': label,
                          'credential_store': 'keyring', 'root': str(BASE), 'env_keys': sorted(env)}))
        if action != 'login' or label == 'CHATGPT_LOGGED_IN':
            return
    # No capture, transcript, token arguments, auto-fallback, or model turn.
    os.chdir(cwd)
    os.execve(binary, [str(binary), 'login', '--device-auth'], env)


if __name__ == '__main__':
    try:
        main()
    except (RuntimeError, OSError, subprocess.SubprocessError, queue.Empty):
        # Never serialize raw provider/OS exceptions that may carry credential data.
        print('VardoAI login preparation/check failed; inspect local permissions/config without sharing secrets.', file=sys.stderr)
        sys.exit(2)
