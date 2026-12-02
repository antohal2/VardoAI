#!/usr/bin/python3
"""Read-only signed-in metadata/source audit; never starts login/thread/turn/tools.

Uses the reviewed launcher environment/receipt. Outputs classifications, counts,
selected public policy values and pinned public sources, never account data.
"""
import concurrent.futures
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
spec = importlib.util.spec_from_file_location('b003_launcher', ROOT / 'scripts/vardo-codex.py')
assert spec and spec.loader
launcher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(launcher)
TAG = 'rust-v0.173.0'
SOURCE_CHECKS = {
    'codex-rs/core/src/tools/spec_plan.rs': [
        'append_dynamic_tool_runtimes(dynamic_tools, &mut registry);',
        'if !features.enabled(Feature::ShellTool)',
        'registry.add(ApplyPatchHandler::new(include_environment_id));',
        'if features.enabled(Feature::ViewImage) {',
        'registry.add(ViewImageHandler::new(ViewImageToolOptions {'],
    'codex-rs/core/src/tools/handlers/view_image.rs': [
        'let sandbox = turn_environment.sandbox_context(/*additional_permissions*/ None);',
        '.get_metadata(&path_uri, GetMetadataOptions::default(), Some(&sandbox))',
        '.read_file(&path_uri, ReadFileOptions::default(), Some(&sandbox))'],
    'codex-rs/core/src/tools/handlers/dynamic.rs': ['let response = request_dynamic_tool(', 'ts.insert_pending_dynamic_tool(call_id.clone(), tx_response)'],
    'codex-rs/ext/extension-api/src/tool_policy.rs': [
        'pub allowed_tools: Option<Vec<ToolName>>,', 'allowed_tools: None,'],
    'codex-rs/app-server/src/extensions.rs': [
        'codex_skills_extension::install_with_providers_and_metrics(',
        'codex_mcp_extension::install(&mut builder);',
        'codex_web_search_extension::install(&mut builder, auth_manager.clone());'],
    'codex-rs/ext/skills/src/tools/read.rs': [
        'const TOOL_NAME: &str = "read";',
        '(SkillReadContext::Executor { fs }, Some(fs.cache_key()))'],
    'codex-rs/core/config.schema.json': ['"ToolsToml": {', '"ToolRegistryConfigToml": {'],
}


def run_launcher(action):
    proc = subprocess.run([str(ROOT / 'scripts/vardo-codex'), action], cwd=ROOT,
                          capture_output=True, text=True, timeout=70)
    launcher.require(proc.returncode == 0, 'Metadata launcher failed; output suppressed')
    report = json.loads(proc.stdout)
    launcher.require(report['credential_lookup']['classification'] == 'CHATGPT_LOGGED_IN',
                     'Signed-in status not confirmed')
    launcher.require(report['execution_gate'] == 'BLOCKED' and
                     not report['model_turn_started'] and not report['login_started'], 'Gate violation')
    return report


def fetch(url):
    with urllib.request.urlopen(url, timeout=60) as response:
        return response.read()


def main():
    binary, cwd, env = launcher.setup()
    before = (launcher.config_digest(env), launcher.read_receipt())
    report = {'observed_at': subprocess.check_output(['/bin/date', '-u', '+%Y-%m-%dT%H:%M:%SZ'], text=True).strip(),
              'status_fresh_process': run_launcher('status'),
              'skills_fresh_process': run_launcher('skills-check')}
    with launcher.metadata_rpc(binary, cwd, env) as rpc:
        config, summary = launcher.checked_config(rpc, cwd, env)
        values = config['config']
        # Do not dump raw config, account fields, URLs, instruction values or skill paths.
        report['signed_in_config'] = summary
        report['signed_in_config']['optional_surface_presence'] = {
            key: bool(values.get(key)) for key in ('hooks', 'notify', 'mcp_servers', 'plugins',
                                                  'developer_instructions', 'instructions')}
        web = values.get('web_search')
        report['signed_in_config']['web_search'] = web if web in (None, 'disabled', 'cached', 'live') else 'OTHER'
        requirements = rpc('configRequirements/read', {}).get('requirements')
        report['signed_in_config']['requirement_keys'] = sorted(requirements) if isinstance(requirements, dict) else []
    proc = subprocess.run([str(binary), 'features', 'list'], cwd=cwd, env=env,
                          capture_output=True, text=True, timeout=30)
    launcher.require(proc.returncode == 0, 'Feature inventory failed; output suppressed')
    rows = []
    for line in proc.stdout.splitlines():
        fields = line.split()
        launcher.require(len(fields) >= 3 and fields[-1] in ('true', 'false') and
                         all(c.isalnum() or c in '_.' for c in fields[0]), 'Unexpected feature format')
        rows.append({'name': fields[0], 'stage': ' '.join(fields[1:-1]), 'enabled': fields[-1] == 'true'})
    report['features'] = rows
    with tempfile.TemporaryDirectory(prefix='b003-signed-schema-', dir=os.environ['TMPDIR']) as target:
        proc = subprocess.run([str(binary), 'app-server', 'generate-json-schema', '--experimental', '--out', target],
                              cwd=cwd, env=env, capture_output=True, timeout=40)
        launcher.require(proc.returncode == 0, 'Schema generation failed')
        report['schema_inventory'] = {}
        for name in ('ClientRequest', 'ServerRequest', 'v2/ThreadStartParams', 'v2/TurnStartParams'):
            data = (Path(target) / (name + '.json')).read_bytes()
            obj = json.loads(data)
            methods = []
            for item in obj.get('oneOf', []):
                method = item.get('properties', {}).get('method', {})
                if 'const' in method:
                    methods.append(method['const'])
                methods.extend(method.get('enum', []))
            report['schema_inventory'][name] = {'sha256': hashlib.sha256(data).hexdigest(),
                'methods': methods, 'fields': sorted(obj.get('properties', {}))}
    tree = json.loads(fetch(f'https://api.github.com/repos/openai/codex/git/trees/{TAG}?recursive=1'))
    launcher.require(not tree.get('truncated'), 'Incomplete pinned source tree')
    blobs = {entry['path']: entry['sha'] for entry in tree['tree'] if entry['type'] == 'blob'}
    report['upstream_tree_sha'] = tree['sha']
    def source(path):
        url = f'https://raw.githubusercontent.com/openai/codex/{TAG}/{path}'
        data = fetch(url)
        blob = hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()
        launcher.require(blob == blobs[path], 'Pinned source blob mismatch')
        lines = data.decode().splitlines()
        checks = []
        for marker in SOURCE_CHECKS[path]:
            found = [i + 1 for i, line in enumerate(lines) if marker in line]
            launcher.require(found, 'Pinned source marker missing: ' + path)
            checks.append({'marker': marker, 'lines': found})
        result = {'url': url, 'sha256': hashlib.sha256(data).hexdigest(), 'git_blob': blob, 'checks': checks}
        if path.endswith('config.schema.json'):
            schema = json.loads(data)
            result['tool_config_fields'] = {key: sorted(schema['definitions'][key]['properties'])
                                           for key in ('ToolsToml', 'ToolRegistryConfigToml')}
            result['root_has_allowed_tools_or_tool_policy'] = any(
                key in schema['properties'] for key in ('allowed_tools', 'tool_policy', 'disabled_tools'))
        return result
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        report['sources'] = dict(zip(SOURCE_CHECKS, pool.map(source, SOURCE_CHECKS)))
    launcher.require(before == (launcher.config_digest(env), launcher.read_receipt()), 'Managed baseline changed')
    launcher.require(not os.path.lexists(Path(env['CODEX_HOME']) / 'auth.json'), 'File credentials appeared')
    report.update(execution_gate='BLOCKED', live_model='NOT_RUN', live_core_callback='NOT_RUN',
                  live_denial_cancel_revoke_rotate='NOT_RUN',
                  reason='No demonstrated supported public all-tool/Core-only restriction; native view_image uses executor filesystem, not dynamic-tool callback.',
                  config_and_receipt_unchanged=True, file_credentials_absent=True,
                  no_login_thread_turn_tool_or_action_rpc_sent=True)
    target = ROOT / 'probes/evidence/b003-signed-in.json'
    target.write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps({'evidence': str(target.relative_to(ROOT)), 'status': 'CHATGPT_LOGGED_IN',
                      'enabled_user': report['skills_fresh_process']['skills']['enabled_user'],
                      'execution_gate': report['execution_gate'], 'live_model': report['live_model'],
                      'source_count': len(report['sources']), 'feature_count': len(rows)}))


if __name__ == '__main__':
    try:
        main()
    except Exception:
        print('B003 signed-in inspection failed closed; details suppressed, no turn permitted.', file=sys.stderr)
        raise SystemExit(2)
