#!/usr/bin/python3
"""B003 read-only credential/discovery comparison. Never login or run model tools.

Only queries the dedicated CODEX_HOME identity via pinned `login status`.
Raw provider output, Keychain paths and personal skill names are not persisted.
"""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import urllib.request

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('vardo_home', ROOT / 'scripts/vardo-codex.py')
launcher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(launcher)


def default_metadata_digest(cwd, env):
    p = subprocess.run(['/usr/bin/security', 'default-keychain', '-d', 'user'],
                       cwd=cwd, env=env, capture_output=True, timeout=5)
    return {'exit_code': p.returncode, 'sha256': hashlib.sha256(p.stdout).hexdigest()}


def main():
    binary, cwd, real_env = launcher.setup()
    isolated_env = dict(real_env, HOME=str(launcher.BASE / 'home'))
    before = default_metadata_digest(cwd, real_env)
    report = {'date': subprocess.check_output(['/bin/date', '-u', '+%Y-%m-%dT%H:%M:%SZ'], text=True).strip(),
              'binary_sha256': hashlib.sha256(binary.read_bytes()).hexdigest(),
              'codex_home_same_in_both_runs': isolated_env['CODEX_HOME'] == real_env['CODEX_HOME'],
              'runs': {}}
    assert report['binary_sha256'] == launcher.DIGEST
    for label, env in [('isolated_home', isolated_env), ('real_home', real_env)]:
        report['runs'][label] = {
            'keychain_preflight': launcher.keychain_preflight(cwd, env),
            'credential_lookup': launcher.auth_status(binary, cwd, env),
            'inventory': launcher.config_check(binary, cwd, env)}
    report['pinned_process_deadline_probe'] = launcher.auth_status(binary, cwd, real_env, timeout=0)
    # No Keychain locking, denied-item creation or OS security-policy changes to manufacture errors.
    report['denied_live_probe'] = 'NOT_RUN: would require OS/store state manipulation or an existing denial'
    report['credential_write_read_refresh'] = 'NOT_RUN: no OAuth initiated'
    report['file_credentials_absent'] = not os.path.lexists(Path(real_env['CODEX_HOME']) / 'auth.json')
    after = default_metadata_digest(cwd, real_env)
    report['default_keychain_metadata_unchanged'] = before == after
    report['sources'] = []
    for path in ['codex-rs/login/src/auth/storage.rs',
                 'codex-rs/ext/skills/src/host_roots.rs',
                 'codex-rs/core/src/tools/spec_plan.rs']:
        url = 'https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/' + path
        data = urllib.request.urlopen(url, timeout=30).read()
        entry = {'url': url, 'sha256': hashlib.sha256(data).hexdigest()}
        if path.endswith('spec_plan.rs'):
            entry['candidate_handlers_static_not_effective_registry'] = sorted(set(
                re.findall(r'use crate::tools::handlers::(?:\w+::)*([A-Za-z0-9_]+Handler);', data.decode())))
        report['sources'].append(entry)
    report['login_gate'] = 'BLOCKED'
    report['login_started'] = False
    assert report['file_credentials_absent'] and report['default_keychain_metadata_unchanged']
    assert report['runs']['real_home']['inventory']['credential_store'] == 'keyring'
    assert report['runs']['real_home']['inventory']['app_server_exit'] == 0
    assert report['pinned_process_deadline_probe']['classification'] == 'TIMEOUT'
    target = ROOT / 'probes/evidence/b003-home.json'
    target.write_text(json.dumps(report, indent=2) + '\n')
    # Verify the exact persisted evidence, not just successful subprocess exits.
    assert json.loads(target.read_text()) == report
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
