#!/usr/bin/python3
"""Auth-only B003 evidence. Never initiates OAuth, a thread, a turn, or tools.

Reads only Vardo's credential identity via pinned status. A benign discovery
fixture lives briefly in Vardo's state; no personal config/skill is edited.
"""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import urllib.request

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('vardo_auth_only', ROOT / 'scripts/vardo-codex.py')
assert spec and spec.loader
launcher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(launcher)
SOURCE_BASE = 'https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/'
# Exact pinned upstream code, not a local reimplementation of the rendering path.
SOURCE_CHECKS = {
    'codex-rs/config/src/skills_config.rs': [
        'disabled_paths.insert(path.clone());',
        'ConfigLayerSource::User { .. } | ConfigLayerSource::SessionFlags'],
    'codex-rs/ext/skills/src/host_outcome.rs': [
        '!self.disabled_paths.contains(&skill.path_to_skills_md)'],
    'codex-rs/ext/skills/src/provider/host.rs': [
        'outcome.skills_with_enabled()', 'entry = entry.disabled();'],
    'codex-rs/ext/skills/src/catalog.rs': [
        'pub(crate) fn is_model_visible(&self) -> bool {', 'self.enabled && self.prompt_visible'],
    'codex-rs/ext/skills/src/render_dedup.rs': [
        '.filter(|entry| entry.is_model_visible())'],
    'codex-rs/cli/src/login.rs': [
        'pub async fn login_with_chatgpt(', 'run_login_server(opts)?'],
}


SOURCE_HASHES = {'codex-rs/config/src/skills_config.rs': 'df7e8bcd53b9aef6309a930a25203bfb052345b71091b4e2000e200dedeb2d6b', 'codex-rs/cli/src/login.rs': '8b733826089a3a6a0f4af9e3cf68f2a5ac8efc3ffbb8c37848c3378ded18cae0', 'codex-rs/ext/skills/src/catalog.rs': '747bef1a09de498bb5dd9dea10eca552391becfe9d885325d496a5bdfbc8391b', 'codex-rs/ext/skills/src/provider/host.rs': '4e60884ec975cd70d6558968b0b4dd734b554c887667bafc699644b6611d5c23', 'codex-rs/ext/skills/src/render_dedup.rs': 'e836fe3dab65fa7975e37de5644bed5fc137d1319cd3e914bbbadb929070c4d4', 'codex-rs/ext/skills/src/host_outcome.rs': 'f07e6fdd29cb080f0d3086a11916e16d9eb48fe142494aa4efcbf39cec0aff6d'}

def run_launcher(action):
    result = subprocess.run([str(ROOT / 'scripts/vardo-codex'), action], cwd=ROOT,
                            capture_output=True, text=True, timeout=60)
    launcher.require(result.returncode == 0, 'Launcher verification failed; raw diagnostics suppressed')
    report = json.loads(result.stdout)
    launcher.require(report['execution_gate'] == 'BLOCKED' and
                     not report['login_started'] and not report['model_turn_started'],
                     'Unexpected gate/turn state')
    return report


def metadata_digest(cwd, env):
    result = subprocess.run(['/usr/bin/security', 'default-keychain', '-d', 'user'],
                            cwd=cwd, env=env, capture_output=True, timeout=5)
    return [result.returncode, hashlib.sha256(result.stdout).hexdigest()]


def main():
    binary, cwd, env = launcher.setup()
    before_keychain = metadata_digest(cwd, env)
    before_config = launcher.config_digest(env)
    before_receipt = launcher.read_receipt()
    report = {'date': subprocess.check_output(['/bin/date', '-u', '+%Y-%m-%dT%H:%M:%SZ'], text=True).strip(),
              'binary_sha256': hashlib.sha256(binary.read_bytes()).hexdigest(),
              'auth': run_launcher('status'),
              'skills_after_new_process': run_launcher('skills-check')['skills']}
    # Supported CLI --help and version-local generated protocol, not a login attempt.
    help_result = subprocess.run([str(binary), 'login', '--help'], cwd=cwd, env=env,
                                 capture_output=True, text=True, timeout=10)
    launcher.require(help_result.returncode == 0 and 'Usage: codex login' in help_result.stdout,
                     'Pinned official login command not found')
    report['official_auth_command'] = {'argv': launcher.auth_command(binary),
                                       'help_exit': help_result.returncode,
                                       'oauth_attempt': 'NOT_RUN_USER_ONLY'}
    with tempfile.TemporaryDirectory(prefix='b003-auth-schema-', dir=os.environ['TMPDIR']) as schema_dir:
        generated = subprocess.run([str(binary), 'app-server', 'generate-json-schema', '--experimental',
                                    '--out', schema_dir], cwd=cwd, env=env,
                                   capture_output=True, timeout=30)
        launcher.require(generated.returncode == 0, 'Pinned schema generation failed')
        report['schemas'] = {}
        for name in ('SkillsListParams', 'SkillsConfigWriteParams', 'SkillsConfigWriteResponse'):
            data = (Path(schema_dir) / 'v2' / (name + '.json')).read_bytes()
            obj = json.loads(data)
            report['schemas'][name] = {'sha256': hashlib.sha256(data).hexdigest(),
                                       'properties': sorted(obj.get('properties', {})),
                                       'required': obj.get('required', [])}
    # Benign metadata only, never invoked. The check must reject it without silently disabling it.
    fixture = Path(env['CODEX_HOME']) / 'skills/vardo-b003-unexpected-enabled-fixture'
    launcher.require(not os.path.lexists(fixture), 'Fixture path already exists')
    fixture.mkdir(mode=0o700)
    document = fixture / 'SKILL.md'
    try:
        document.write_text('---\nname: vardo-b003-unexpected-enabled-fixture\n'
                            'description: Harmless inventory fixture; never invoke.\n---\n'
                            'Synthetic discovery metadata only.\n')
        document.chmod(0o600)
        with launcher.metadata_rpc(binary, cwd, env) as rpc:
            entries = launcher.skill_rows(rpc('skills/list', {'cwds': [str(cwd)], 'forceReload': True}), cwd)
            observed = [r for r in entries if r['path'] == str(document)]
            launcher.require(len(observed) == 1 and observed[0]['enabled'] is True,
                             'Live fixture was not discovered enabled')
            try:
                launcher.validate_skills({'data': [{'cwd': str(cwd), 'errors': [], 'skills': entries}]}, cwd, env)
            except RuntimeError as error:
                launcher.require(str(error) == 'Unexpected enabled skill; execution remains blocked',
                                 'Fixture rejected for an unexpected reason')
            else:
                raise RuntimeError('Live enabled fixture accepted')
        rejected = subprocess.run([str(ROOT / 'scripts/vardo-codex'), 'skills-check'], cwd=ROOT,
                                  capture_output=True, text=True, timeout=60)
        launcher.require(rejected.returncode == 2, 'Unexpected enabled skill did not fail closed')
        report['unexpected_enabled_live_fixture'] = {'exit_code': rejected.returncode,
                                                     'status': 'PASS_REJECTED_NO_AUTO_DISABLE',
                                                     'model_turn': 'NOT_RUN'}
    finally:
        document.unlink(missing_ok=True)
        fixture.rmdir()
    launcher.require(launcher.config_digest(env) == before_config, 'Check mutated config')
    launcher.require(launcher.read_receipt() == before_receipt, 'Check mutated baseline')
    report['restored_restart_inventory'] = run_launcher('skills-check')['skills']
    report['config_and_receipt_unchanged_by_checks'] = True
    report['default_keychain_metadata_unchanged'] = before_keychain == metadata_digest(cwd, env)
    launcher.require(report['default_keychain_metadata_unchanged'], 'Keychain metadata drift')
    report['file_credentials_absent'] = not os.path.lexists(Path(env['CODEX_HOME']) / 'auth.json')
    launcher.require(report['file_credentials_absent'], 'Unexpected file credentials')
    report['automatic_catalogue'] = {'evidence_level': 'PINNED_UPSTREAM_SOURCE_ONLY',
                                     'live_model_prompt': 'NOT_RUN',
                                     'per_turn_effective_catalogue': 'NOT_RUN',
                                     'sources': []}
    for path, markers in SOURCE_CHECKS.items():
        data = urllib.request.urlopen(SOURCE_BASE + path, timeout=30).read()
        launcher.require(hashlib.sha256(data).hexdigest() == SOURCE_HASHES[path],
                         'Pinned source hash changed')
        lines = data.decode().splitlines()
        matches = []
        for marker in markers:
            line_numbers = [i + 1 for i, line in enumerate(lines) if marker in line]
            launcher.require(line_numbers, 'Pinned source evidence changed/missing')
            matches.append({'marker': marker, 'lines': line_numbers})
        report['automatic_catalogue']['sources'].append({
            'url': SOURCE_BASE + path, 'sha256': hashlib.sha256(data).hexdigest(), 'checks': matches})
    report['execution_gate'] = 'BLOCKED'
    target = ROOT / 'probes/evidence/b003-auth-only.json'
    target.write_text(json.dumps(report, indent=2) + '\n')
    launcher.require(json.loads(target.read_text()) == report, 'Evidence write verification failed')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
