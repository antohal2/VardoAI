#!/usr/bin/env python3
"""Pinned official CLI metadata/schema inspection; never loads user auth."""
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile
import urllib.request

TAG = 'rust-v0.173.0'
ASSET = 'codex-aarch64-apple-darwin.tar.gz'
SHA256 = 'b86f5558ea21fbbbbd17bab6144484ef22988cc9cefb3e58e2d438b463ad949e'
ROOT = Path(__file__).resolve().parent


def main():
    scratch = Path('/Users/apetrenko/.hermes/cache/scratch')
    scratch.mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp(prefix='vardo-b003-', dir=scratch))
    home = work / 'home'
    state = work / 'codex-home'
    cwd = work / 'fixture'
    for p in (home, state, cwd):
        p.mkdir(mode=0o700)
    (state / 'config.toml').write_text('cli_auth_credentials_store = "file"\napproval_policy = "on-request"\nsandbox_mode = "read-only"\n')
    url = f'https://github.com/openai/codex/releases/download/{TAG}/{ASSET}'
    archive = urllib.request.urlopen(url, timeout=120).read()
    digest = hashlib.sha256(archive).hexdigest()
    if digest != SHA256:
        raise RuntimeError('Release archive digest mismatch')
    with tarfile.open(fileobj=io.BytesIO(archive), mode='r:gz') as tar:
        entries = [m for m in tar.getmembers() if m.isfile() and m.name == 'codex-aarch64-apple-darwin']
        if len(entries) != 1:
            raise RuntimeError('Unexpected archive members')
        binary = work / 'codex'
        stream = tar.extractfile(entries[0])
        assert stream is not None
        binary.write_bytes(stream.read())
        binary.chmod(0o700)
    # Deliberately do not inherit API keys, auth sessions, proxies, hooks or shell env.
    env = {'HOME': str(home), 'CODEX_HOME': str(state), 'PATH': '/usr/bin:/bin:/usr/sbin:/sbin', 'TMPDIR': str(work), 'LANG': 'en_US.UTF-8'}
    subprocess.run(['/usr/bin/git', 'init', '--quiet', str(cwd)], env=env, check=True)
    output = {'tag': TAG, 'asset': ASSET, 'url': url, 'sha256': digest, 'workdir': str(work), 'env_keys': sorted(env), 'commands': []}
    for args in (['--version'], ['--help'], ['app-server', '--help'], ['login', '--help'], ['login', 'status'], ['features', 'list'], ['app-server', 'generate-json-schema', '--out', str(work / 'schema')]):
        p = subprocess.run([str(binary)] + args, cwd=cwd, env=env, text=True, capture_output=True, timeout=45)
        output['commands'].append({'args': args, 'code': p.returncode, 'stdout': p.stdout, 'stderr': p.stderr})
    output['binary_sha256'] = hashlib.sha256(binary.read_bytes()).hexdigest()
    output['isolated_auth_created'] = (state / 'auth.json').exists()
    target = ROOT / 'evidence' / 'b003-inspection.json'
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(output, indent=2) + '\n')
    print(json.dumps({'evidence': str(target), 'workdir': str(work), 'commands': [{'args': x['args'], 'code': x['code'], 'stdout_preview': x['stdout'][:160], 'stderr_preview': x['stderr'][:160]} for x in output['commands']]}, indent=2))


if __name__ == '__main__':
    main()
