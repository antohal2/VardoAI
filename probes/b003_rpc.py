#!/usr/bin/env python3
"""Read-only app-server handshake/config/account checks, no turns or execution."""
import hashlib
import json
from pathlib import Path
import queue
import subprocess
import threading
import uuid

ROOT = Path(__file__).resolve().parent


def main():
    previous = json.loads((ROOT / 'evidence/b003-inspection.json').read_text())
    work = Path(previous['workdir'])
    binary = work / 'codex'
    assert hashlib.sha256(binary.read_bytes()).hexdigest() == previous['binary_sha256']
    run = work / ('rpc-' + uuid.uuid4().hex)
    run.mkdir(mode=0o700)
    home, state, cwd = (run / n for n in ('home', 'codex-home', 'fixture'))
    for p in (home, state, cwd):
        p.mkdir(mode=0o700, exist_ok=False)
    (state / 'config.toml').write_text('cli_auth_credentials_store = "file"\napproval_policy = "on-request"\nsandbox_mode = "read-only"\n')
    env = {'HOME': str(home), 'CODEX_HOME': str(state), 'PATH': '/usr/bin:/bin:/usr/sbin:/sbin', 'TMPDIR': str(work), 'LANG': 'en_US.UTF-8'}
    subprocess.run(['/usr/bin/git', 'init', '--quiet', str(cwd)], env=env, check=True)
    evidence = {'version': '0.173.0', 'requests': [], 'env_keys': sorted(env), 'fixture_git_root': str(cwd)}
    schema = run / 'schema-experimental'
    generated = subprocess.run([str(binary), 'app-server', 'generate-json-schema', '--experimental', '--out', str(schema)], env=env, cwd=cwd, capture_output=True, text=True, timeout=30)
    evidence['experimental_schema_code'] = generated.returncode
    evidence['schema_inventory'] = {}
    for filename in ('ClientRequest.json', 'ServerRequest.json', 'v2/ThreadStartParams.json'):
        data = (schema / filename).read_bytes()
        obj = json.loads(data)
        methods = [x.get('properties', {}).get('method', {}).get('enum', []) for x in obj.get('oneOf', [])]
        evidence['schema_inventory'][filename] = {'sha256': hashlib.sha256(data).hexdigest(), 'methods': [m for group in methods for m in group], 'fields': sorted(obj.get('properties', {}))}
    p = subprocess.Popen([str(binary), 'app-server', '--strict-config', '--listen', 'stdio://'], env=env, cwd=cwd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, bufsize=1)
    assert p.stdin and p.stdout and p.stderr
    received = queue.Queue()
    diagnostics = []
    stdin, stdout, stderr = p.stdin, p.stdout, p.stderr
    def drain_stdout():
        for line in stdout:
            received.put(json.loads(line))
    def drain_stderr():
        for line in stderr:
            diagnostics.append(line.rstrip())
    threads = [threading.Thread(target=drain_stdout, daemon=True), threading.Thread(target=drain_stderr, daemon=True)]
    for thread in threads:
        thread.start()
    def request(number, method, params):
        stdin.write(json.dumps({'id': number, 'method': method, 'params': params}) + '\n')
        stdin.flush()
        while True:
            msg = received.get(timeout=15)
            if msg.get('id') == number:
                return msg
    try:
        evidence['requests'].append(request(0, 'initialize', {'clientInfo': {'name': 'vardo_m0_fixture', 'version': '0.0.1'}, 'capabilities': {'experimentalApi': True}}))
        p.stdin.write('{"method":"initialized","params":{}}\n')
        p.stdin.flush()
        for i, method, params in ((1, 'config/read', {'includeLayers': True, 'cwd': str(cwd)}), (2, 'configRequirements/read', {}), (3, 'account/read', {'refreshToken': False})):
            msg = request(i, method, params)
            if method == 'config/read' and 'result' in msg:
                result = msg['result']
                # Preserve config source/type and relevant policy, never serialize arbitrary settings.
                config = result.get('config', {})
                project_layers = [x for x in result.get('layers', []) if x.get('name', {}).get('type') == 'project']
                if project_layers:
                    raise RuntimeError('Unexpected project configuration discovery; stop before account read')
                msg = {'id': i, 'result': {'config_keys': sorted(config), 'policy': {k: config[k] for k in ('approval_policy', 'sandbox_mode') if k in config}, 'layers': [{'name': x.get('name'), 'disabledReason': x.get('disabledReason'), 'config_keys': sorted(x.get('config', {}))} for x in result.get('layers', [])]}}
            evidence['requests'].append({'method': method, 'response': msg})
    finally:
        p.stdin.close()
        try:
            p.wait(timeout=5)
        except subprocess.TimeoutExpired:
            p.terminate()
            p.wait(timeout=3)
        for thread in threads:
            thread.join(timeout=2)
        p.stdout.close()
        p.stderr.close()
    evidence['exit_code'] = p.returncode
    evidence['stderr'] = diagnostics
    evidence['auth_created'] = (state / 'auth.json').exists()
    path = ROOT / 'evidence/b003-rpc.json'
    path.write_text(json.dumps(evidence, indent=2) + '\n')
    print(json.dumps(evidence, indent=2))


if __name__ == '__main__':
    main()
