#!/usr/bin/env python3
"""B003/ADR002 Stage2. Pinned metadata only; NEVER starts threads or inference.

Uses fresh synthetic HOME/CODEX_HOME and file auth storage with no credentials.
Not a model adapter, OS sandbox, credential checker, or all-tool isolation proof.
Run explicitly; never imports/calls the real-profile vardo-codex launcher.
"""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import queue
import stat
import subprocess
import threading
import time

PIN = 'c1b28ffe0db1902e6b4e0c8c7df8c028cd0f4509e248ed13e0008bd3923df6f2'
BINARY = Path('/Users/apetrenko/Library/Application Support/VardoAI/CodexSubscription/bin/codex-0.173.0')
CONFIG = ('cli_auth_credentials_store = "file"\nforced_login_method = "chatgpt"\n'
          'approval_policy = "on-request"\nsandbox_mode = "read-only"\n')
BUNDLED = frozenset(('create-statusline', 'imagegen', 'openai-docs', 'review-agent',
                     'skill-creator', 'skill-installer'))
INITIALIZE = {'clientInfo': {'name': 'vardo_stage2_metadata_only', 'version': '1.0.0'},
              'capabilities': {'experimentalApi': True}}
DENIED_METHODS = ('thread/start', 'thread/resume', 'thread/fork', 'turn/start',
    'thread/shellCommand', 'command/exec', 'process/spawn', 'fs/readFile',
    'fs/writeFile', 'mcpServer/tool/call', 'mcpServer/resource/read', 'account/read',
    'account/login/start', 'skills/config/write', 'config/value/write',
    'config/batchWrite', 'hooks/list', 'model/list')


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def verify_binary(path):
    st = path.lstat()
    require(stat.S_ISREG(st.st_mode) and not path.is_symlink(), 'Binary must be a regular file')
    require(digest(path.read_bytes()) == PIN, 'Pinned official binary digest mismatch')


def make_fixture(root):
    require(root.is_absolute() and root == root.resolve(), 'Canonical absolute fixture root required')
    root.mkdir(mode=0o700, exist_ok=False)
    fixture = {'root': root}
    for key, name in (('home', 'home'), ('state', 'state'), ('cwd', 'workspace'), ('tmp', 'tmp')):
        fixture[key] = root / name
        fixture[key].mkdir(mode=0o700)
    (fixture['state'] / 'config.toml').write_text(CONFIG)
    (fixture['state'] / 'config.toml').chmod(0o600)
    env = fixture_env(fixture)
    subprocess.run(['/usr/bin/git', '-c', 'init.templateDir=', 'init', '--quiet', str(fixture['cwd'])],
                   cwd=root, env=env, check=True, capture_output=True, timeout=10)
    actual = subprocess.check_output(['/usr/bin/git', 'rev-parse', '--show-toplevel'],
        cwd=fixture['cwd'], env=env, text=True, timeout=10).strip()
    require(actual == str(fixture['cwd']), 'Synthetic Git root mismatch')
    require(not any(fixture['home'].iterdir()), 'Synthetic HOME must start empty')
    validate_fixture(fixture)
    return fixture


def fixture_env(fixture):
    return {'HOME': str(fixture['home']), 'CODEX_HOME': str(fixture['state']),
            'PATH': '/usr/bin:/bin:/usr/sbin:/sbin', 'TMPDIR': str(fixture['tmp']),
            'LANG': 'en_US.UTF-8'}


def validate_fixture(fixture):
    for key in ('root', 'home', 'state', 'cwd', 'tmp'):
        path = fixture[key]
        st = path.lstat()
        require(path.is_absolute() and path == path.resolve() and stat.S_ISDIR(st.st_mode)
                and st.st_uid == os.getuid() and st.st_mode & 0o077 == 0,
                'Fixture directory ownership/type/permissions mismatch')
    for relative in ('home/.agents', 'home/.codex', 'home/AGENTS.md',
                     'home/AGENTS.override.md', 'workspace/.agents', 'workspace/.codex',
                     'workspace/AGENTS.md', 'workspace/AGENTS.override.md', 'state/auth.json'):
        require(not os.path.lexists(fixture['root'] / relative), 'Unexpected synthetic discovery/auth path')
    path = fixture['state'] / 'config.toml'
    st = path.lstat()
    require(stat.S_ISREG(st.st_mode) and st.st_nlink == 1 and st.st_uid == os.getuid()
            and st.st_mode & 0o077 == 0, 'Fixture config ownership/type/permissions mismatch')
    require(path.read_text() == CONFIG, 'Synthetic config drift')


def send_request(stream, identifier, method, params, fixture):
    # Full validation before writing even one byte. No arbitrary cwd or overrides.
    expected = {'initialize': INITIALIZE,
        'config/read': {'includeLayers': True, 'cwd': str(fixture['cwd'])},
        'configRequirements/read': {},
        'skills/list': {'cwds': [str(fixture['cwd'])], 'forceReload': True}}
    require(method in expected and type(identifier) is int and identifier >= 0,
            'RPC outside metadata-only allowlist')
    # JSON serialization comparison preserves bool versus int distinctions.
    require(type(params) is dict and
            json.dumps(params, sort_keys=True) == json.dumps(expected[method], sort_keys=True),
            'Unexpected metadata RPC arguments')
    stream.write(json.dumps({'id': identifier, 'method': method, 'params': params}) + '\n')
    stream.flush()


def check_config(result, fixture):
    layers = result.get('layers')
    allowed = {'user', 'system', 'mdm', 'enterpriseManaged', 'packagedDefaults',
               'legacyManagedConfigTomlFromFile', 'legacyManagedConfigTomlFromMdm'}
    require(isinstance(layers, list) and layers and all(
        row.get('name', {}).get('type') in allowed for row in layers), 'Unexpected configuration source')
    users = [row for row in layers if row['name']['type'] == 'user']
    require(len(users) == 1 and users[0]['name'].get('file') == str(fixture['state'] / 'config.toml'),
            'Synthetic user configuration source mismatch')
    config = result.get('config', {})
    for key, value in (('cli_auth_credentials_store', 'file'), ('forced_login_method', 'chatgpt'),
                       ('approval_policy', 'on-request'), ('sandbox_mode', 'read-only')):
        require(config.get(key) == value, 'Effective authentication/approval policy mismatch')
    for key in ('mcp_servers', 'plugins', 'hooks', 'notify', 'instructions', 'developer_instructions',
                'model_provider', 'model_providers'):
        require(not config.get(key), 'Unexpected synthetic configuration capability/source')
    return {'policy': {key: config[key] for key in ('cli_auth_credentials_store', 'forced_login_method',
             'approval_policy', 'sandbox_mode')},
            'layer_types': [row['name']['type'] for row in layers],
            'configured_mcp': 0, 'configured_plugins': 0,
            'config_sha256': digest(json.dumps(result, sort_keys=True).encode()),
            'no_project_layer': True}


def check_skills(result, fixture):
    data = result.get('data')
    require(isinstance(data, list) and len(data) == 1 and
            data[0].get('cwd') == str(fixture['cwd']) and data[0].get('errors') == [],
            'Incomplete synthetic skill inventory')
    expected = {str(fixture['state'] / 'skills/.system' / name / 'SKILL.md') for name in BUNDLED}
    rows = data[0].get('skills')
    require(isinstance(rows, list) and len(rows) == len(expected), 'Unexpected skill inventory count')
    require({row.get('path') for row in rows} == expected and all(
        row.get('enabled') is True and row.get('scope') == 'system' for row in rows),
        'Unexpected skill source/state; no automatic disabling permitted')
    return {'enabled_bundled': len(rows), 'enabled_user': 0, 'disabled': 0,
            'names': sorted(BUNDLED), 'per_turn_catalogue': 'NOT_RUN'}


def check_message(message, expected_id):
    require(type(message) is dict, 'Invalid metadata frame')
    require(not ('id' in message and 'method' in message), 'Unexpected provider action request')
    if 'id' in message:
        require(type(expected_id) is int and type(message['id']) is int
                and message['id'] == expected_id, 'Unexpected RPC response identity')
        require(type(message.get('result')) is dict and 'error' not in message,
                'Metadata RPC rejected or malformed')
        return message['result'], None
    require(message.get('method') == 'remoteControl/status/changed'
            and type(message.get('params')) is dict, 'Unexpected metadata notification')
    return None, message['method']


class MetadataSession:
    def __init__(self, binary, fixture):
        verify_binary(binary)
        validate_fixture(fixture)
        self.fixture = fixture
        self.sent = []
        self.events = []
        self.incoming = queue.Queue()
        self.stderr_hash = hashlib.sha256()
        self.stderr_bytes = 0
        self.p = subprocess.Popen([str(binary), 'app-server', '--strict-config', '--listen', 'stdio://'],
            cwd=fixture['cwd'], env=fixture_env(fixture), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.PIPE, text=True, bufsize=1)
        assert self.p.stdin is not None and self.p.stdout is not None and self.p.stderr is not None
        self.stdin, self.stdout, self.stderr = self.p.stdin, self.p.stdout, self.p.stderr
        self.threads = [threading.Thread(target=self._out, daemon=True),
                        threading.Thread(target=self._err, daemon=True)]
        for thread in self.threads:
            thread.start()

    def _out(self):
        for line in self.stdout:
            try:
                self.incoming.put(json.loads(line))
            except ValueError:
                self.incoming.put({'invalid_protocol': True})

    def _err(self):
        for line in self.stderr:
            data = line.encode()
            self.stderr_bytes += len(data)
            self.stderr_hash.update(data)

    def request(self, method, params) -> dict:
        identifier = len(self.sent)
        send_request(self.stdin, identifier, method, params, self.fixture)
        self.sent.append(method)
        deadline = time.monotonic() + 25
        while time.monotonic() < deadline:
            message = self.incoming.get(timeout=max(0.01, deadline - time.monotonic()))
            result, notification = check_message(message, identifier)
            if notification is None:
                assert result is not None
                return result
            self.events.append(notification)
        raise RuntimeError('Metadata RPC deadline exceeded')

    def close(self):
        self.stdin.close()
        try:
            self.p.wait(timeout=5)
        except subprocess.TimeoutExpired:
            self.p.terminate()
            try:
                self.p.wait(timeout=3)
            except subprocess.TimeoutExpired:
                self.p.kill()
                self.p.wait(timeout=3)
        for thread in self.threads:
            thread.join(timeout=2)
        self.stdout.close()
        self.stderr.close()
        require(all(not thread.is_alive() for thread in self.threads), 'Metadata pipe did not close')
        while not self.incoming.empty():
            _, notification = check_message(self.incoming.get_nowait(), None)
            self.events.append(notification)
        return {'exit_code': self.p.returncode, 'client_methods': self.sent,
                'notification_methods': self.events, 'stderr_bytes': self.stderr_bytes,
                'stderr_sha256': self.stderr_hash.hexdigest()}


def inspect_metadata(binary, fixture):
    session = MetadataSession(binary, fixture)
    result = {}
    try:
        hello = session.request('initialize', INITIALIZE)
        result['initialize_keys'] = sorted(hello)
        session.stdin.write('{"method":"initialized","params":{}}\n')
        session.stdin.flush()
        result['config'] = check_config(session.request('config/read',
            {'includeLayers': True, 'cwd': str(fixture['cwd'])}), fixture)
        requirements = session.request('configRequirements/read', {})
        # Mandatory system/org constraints are inspected, not disabled/rewritten.
        result['requirements'] = {'present': requirements.get('requirements') is not None,
            'sha256': digest(json.dumps(requirements, sort_keys=True).encode())}
        result['skills'] = check_skills(session.request('skills/list',
            {'cwds': [str(fixture['cwd'])], 'forceReload': True}), fixture)
    finally:
        result['transport'] = session.close()
    require(result['transport']['exit_code'] == 0, 'Metadata process unsuccessful')
    validate_fixture(fixture)
    result['auth_file_absent'] = True
    result['home_after_entries'] = sorted(path.name for path in fixture['home'].iterdir())
    return result


def run_cli(binary, fixture, args):
    verify_binary(binary)
    validate_fixture(fixture)
    process = subprocess.run([str(binary)] + args, cwd=fixture['cwd'], env=fixture_env(fixture),
        capture_output=True, text=True, timeout=60)
    return {'args': args, 'exit_code': process.returncode, 'stdout': process.stdout,
            'stderr': process.stderr}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True, help='New evidence directory, never reused')
    args = parser.parse_args()
    root = args.output.expanduser()
    allowed = Path('/Users/apetrenko/VardoAI-QA-evidence/ui09-stage2/codex')
    require(root.is_absolute() and root == root.resolve() and root.is_relative_to(allowed)
            and root != allowed, 'Evidence must be a new child of the authorized codex directory')
    allowed.mkdir(mode=0o700, parents=True, exist_ok=True)
    root.mkdir(mode=0o700, exist_ok=False)
    verify_binary(BINARY)
    fixture = make_fixture(root / 'metadata-fixture')
    report = {'started_utc': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
        'binary_path': str(BINARY), 'binary_sha256': PIN, 'fixture_root': str(fixture['root']),
        'home_initially_empty': True, 'environment_keys': sorted(fixture_env(fixture)),
        'execution_gate': 'BLOCKED', 'inference': 'NOT_RUN', 'auth_lookup': 'NOT_RUN',
        'core_callback': 'NOT_RUN', 'os_sandbox_proven': False, 'negative_tests': []}
    # Defend the actual transport writer without sending action requests to Codex.
    for method in DENIED_METHODS:
        wire = io.StringIO()
        try:
            send_request(wire, 1, method, {}, fixture)
            raise AssertionError('Forbidden method accepted')
        except RuntimeError:
            require(wire.getvalue() == '', 'Denied method wrote bytes')
        report['negative_tests'].append({'method': method, 'result': 'DENIED_BEFORE_WIRE', 'wire_bytes': 0})
    report['version'] = run_cli(BINARY, fixture, ['--version'])
    require(report['version']['exit_code'] == 0 and
            report['version']['stdout'].strip() == 'codex-cli 0.173.0', 'Pinned version mismatch')
    report['app_server_help'] = run_cli(BINARY, fixture, ['app-server', '--help'])
    report['features'] = run_cli(BINARY, fixture, ['features', 'list'])
    report['schema'] = {}
    for label, flags in (('ordinary', []), ('experimental', ['--experimental'])):
        target = root / ('schema-' + label)
        command = run_cli(BINARY, fixture,
            ['app-server', 'generate-json-schema'] + flags + ['--out', str(target)])
        require(command['exit_code'] == 0, 'Version-local schema generation failed')
        entries = {}
        for name in ('ClientRequest.json', 'ServerRequest.json', 'v2/ThreadStartParams.json',
                     'v2/ThreadResumeParams.json', 'v2/ThreadForkParams.json', 'v2/TurnStartParams.json'):
            raw = (target / name).read_bytes()
            schema = json.loads(raw)
            methods = sorted({method for item in schema.get('oneOf', [])
                for method in item.get('properties', {}).get('method', {}).get('enum', [])})
            entries[name] = {'sha256': digest(raw), 'fields': sorted(schema.get('properties', {})),
                             'methods': methods}
        report['schema'][label] = entries
    # Negative parser fixture is a separate fresh HOME; no execution requests.
    invalid = make_fixture(root / 'invalid-config-fixture')
    path = invalid['state'] / 'config.toml'
    path.write_text(CONFIG.replace('approval_policy = "on-request"',
                                   'approval_policy = "stage2-invalid-inert-fixture"'))
    bad = subprocess.run([str(BINARY), 'app-server', '--strict-config', '--listen', 'stdio://'],
        cwd=invalid['cwd'], env=fixture_env(invalid), input='', capture_output=True, text=True, timeout=30)
    require(bad.returncode != 0 and not bad.stdout and 'stage2-invalid-inert-fixture' in bad.stderr,
            'Invalid enum did not fail before protocol startup')
    report['invalid_config'] = {'result': 'REJECTED_BEFORE_PROTOCOL', 'exit_code': bad.returncode,
        'stdout_bytes': len(bad.stdout.encode()), 'stderr_sha256': digest(bad.stderr.encode()),
        'home_still_empty': not any(invalid['home'].iterdir()),
        'auth_file_absent': not os.path.lexists(invalid['state'] / 'auth.json')}
    # Only metadata, repeated in a fresh process against the same synthetic state.
    report['metadata_first'] = inspect_metadata(BINARY, fixture)
    report['metadata_restart'] = inspect_metadata(BINARY, fixture)
    report['status'] = 'PASS_METADATA_ONLY_EXECUTION_BLOCKED'
    target = root / 'report.json'
    with target.open('x') as stream:
        json.dump(report, stream, indent=2)
        stream.write('\n')
    print(json.dumps({'report': str(target), 'status': report['status'],
        'negative_denials': len(report['negative_tests']), 'invalid_config': report['invalid_config'],
        'metadata_first': report['metadata_first'], 'metadata_restart': report['metadata_restart']}, indent=2))


if __name__ == '__main__':
    main()
