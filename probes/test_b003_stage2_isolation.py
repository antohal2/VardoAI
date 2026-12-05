"""Stage2 metadata-only boundaries; fixtures contain no credentials/actions."""
import importlib.util
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.dont_write_bytecode = True
MODULE = Path(__file__).with_name('b003_stage2_isolation.py')
spec = importlib.util.spec_from_file_location('stage2_codex', MODULE)
assert spec is not None and spec.loader is not None
probe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(probe)


class Stage2Boundaries(unittest.TestCase):
    def setUp(self):
        self.assertIsNotNone(probe, 'metadata-only isolation probe not implemented')
        self.temp = tempfile.TemporaryDirectory(prefix='vardo-codex-stage2-test-',
            dir='/Users/apetrenko/.hermes/cache/scratch')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / 'fixture'
        self.fixture = probe.make_fixture(self.root)

    def config(self):
        return {'config': {'cli_auth_credentials_store': 'file',
            'forced_login_method': 'chatgpt', 'approval_policy': 'on-request',
            'sandbox_mode': 'read-only', 'mcp_servers': {}, 'plugins': {}},
            'layers': [{'name': {'type': 'user', 'file': str(self.root / 'state/config.toml')}},
                       {'name': {'type': 'system', 'file': '/etc/codex/config.toml'}}]}

    def test_parent_secrets_proxy_and_git_settings_do_not_enter_child(self):
        # Removing the explicit environment construction must fail this test.
        with patch.dict('os.environ', {'OPENAI_API_KEY': 'INERT_NOT_A_KEY',
                'HOME': '/inert-unrelated', 'CODEX_HOME': '/inert-unrelated',
                'HTTPS_PROXY': 'http://127.0.0.1:1', 'GIT_DIR': '/inert-unrelated'}):
            env = probe.fixture_env(self.fixture)
        self.assertEqual(set(env), {'HOME', 'CODEX_HOME', 'PATH', 'TMPDIR', 'LANG'})
        self.assertEqual(env['HOME'], str(self.root / 'home'))
        self.assertEqual(env['CODEX_HOME'], str(self.root / 'state'))
        self.assertEqual(list((self.root / 'home').iterdir()), [])

    def test_actions_auth_and_persistent_settings_are_rejected_before_wire(self):
        # Any broadening of the method allowlist must become visible here.
        methods = ('thread/start', 'thread/resume', 'thread/fork', 'turn/start',
            'thread/shellCommand', 'command/exec', 'process/spawn', 'fs/readFile',
            'fs/writeFile', 'mcpServer/tool/call', 'mcpServer/resource/read',
            'account/read', 'account/login/start', 'skills/config/write',
            'config/value/write', 'config/batchWrite', 'hooks/list', 'model/list')
        for method in methods:
            with self.subTest(method=method):
                wire = io.StringIO()
                with self.assertRaises(RuntimeError):
                    probe.send_request(wire, 1, method, {}, self.fixture)
                self.assertEqual(wire.getvalue(), '')

    def test_metadata_parameters_cannot_select_another_cwd_or_add_override(self):
        for params in ({'includeLayers': True, 'cwd': '/inert-unrelated'},
                {'includeLayers': True, 'cwd': str(self.root / 'workspace'), 'config': {}},
                {'includeLayers': 1, 'cwd': str(self.root / 'workspace')},
                {'includeLayers': False, 'cwd': str(self.root / 'workspace')}):
            with self.subTest(params=params):
                wire = io.StringIO()
                with self.assertRaises(RuntimeError):
                    probe.send_request(wire, 1, 'config/read', params, self.fixture)
                self.assertEqual(wire.getvalue(), '')
        wire = io.StringIO()
        probe.send_request(wire, 7, 'config/read',
            {'includeLayers': True, 'cwd': str(self.root / 'workspace')}, self.fixture)
        self.assertEqual(json.loads(wire.getvalue()), {'id': 7, 'method': 'config/read',
            'params': {'includeLayers': True, 'cwd': str(self.root / 'workspace')}})

    def test_unexpected_discovery_and_credential_paths_block_preflight(self):
        # Even dangling links are discoveries, not a reason to follow a target.
        for relative in ('home/.agents', 'home/.codex', 'workspace/.agents',
                'workspace/.codex', 'workspace/AGENTS.md', 'state/auth.json'):
            path = self.root / relative
            path.symlink_to(self.root / 'does-not-exist')
            with self.subTest(relative=relative):
                with self.assertRaises(RuntimeError):
                    probe.validate_fixture(self.fixture)
            path.unlink()
        probe.validate_fixture(self.fixture)

    def test_config_policy_and_unexpected_layers_fail_closed(self):
        probe.check_config(self.config(), self.fixture)
        for key, value in (('cli_auth_credentials_store', 'keyring'),
                ('forced_login_method', 'api'), ('approval_policy', 'never'),
                ('sandbox_mode', 'danger-full-access'), ('mcp_servers', {'inert': {}}),
                ('plugins', {'inert': {}}), ('hooks', {'inert': {}}),
                ('notify', ['inert'])):
            data = self.config()
            data['config'][key] = value
            with self.subTest(key=key):
                with self.assertRaises(RuntimeError):
                    probe.check_config(data, self.fixture)
        data = self.config()
        data['layers'].append({'name': {'type': 'project', 'file': '/inert-unrelated'}})
        with self.assertRaises(RuntimeError):
            probe.check_config(data, self.fixture)
        data = self.config()
        data['layers'][0]['name']['file'] = '/inert-unrelated/config.toml'
        with self.assertRaises(RuntimeError):
            probe.check_config(data, self.fixture)

    def test_skill_discovery_never_auto_disables_or_accepts_outside_sources(self):
        rows = [{'path': str(self.root / 'state/skills/.system' / name / 'SKILL.md'),
            'name': name, 'scope': 'system', 'enabled': True} for name in (
                'create-statusline', 'imagegen', 'openai-docs', 'review-agent',
                'skill-creator', 'skill-installer')]
        payload = {'data': [{'cwd': str(self.root / 'workspace'), 'errors': [], 'skills': rows}]}
        self.assertEqual(probe.check_skills(payload, self.fixture)['enabled_bundled'], 6)
        rows.append({'path': '/inert-unrelated/SKILL.md', 'name': 'inert',
            'scope': 'user', 'enabled': False})
        with self.assertRaises(RuntimeError):
            probe.check_skills(payload, self.fixture)

    def test_server_requests_invalid_frames_and_late_responses_fail_closed(self):
        # Removing the inbound frame guard must not silently accept authority.
        self.assertTrue(callable(getattr(probe, 'check_message', None)),
                        'inbound metadata frame guard not implemented')
        for frame in ({'id': 1, 'method': 'item/tool/call', 'params': {}},
                {'id': True, 'result': {}}, {'id': 2, 'result': {}},
                {'id': 1, 'error': {'message': 'inert fixture'}},
                {'id': 1, 'result': {}, 'error': {}},
                {'method': 'turn/started', 'params': {}}, [], None):
            with self.subTest(frame=frame):
                with self.assertRaises(RuntimeError):
                    probe.check_message(frame, 1)
        self.assertEqual(probe.check_message({'id': 1, 'result': {}}, 1), ({}, None))
        self.assertEqual(probe.check_message({'method': 'remoteControl/status/changed',
            'params': {}}, None), (None, 'remoteControl/status/changed'))
        with self.assertRaises(RuntimeError):
            probe.check_message({'id': 1, 'method': 'item/tool/call', 'params': {}}, None)
        with self.assertRaises(RuntimeError):
            probe.check_message({'id': 1, 'result': {}}, None)

    def test_nonofficial_binary_refused_without_execution(self):
        binary = self.root / 'inert-binary'
        binary.write_text('inert bytes, not executable')
        with self.assertRaises(RuntimeError):
            probe.verify_binary(binary)


if __name__ == '__main__':
    unittest.main()
