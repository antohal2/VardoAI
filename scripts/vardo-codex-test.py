"""Synthetic boundary tests; does not launch a login or claim Keychain success."""
import hashlib
import importlib.util
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import sys

sys.dont_write_bytecode = True
SCRIPT = Path(__file__).with_name('vardo-codex.py')
spec = importlib.util.spec_from_file_location('vardo_login', SCRIPT)
assert spec and spec.loader
launcher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(launcher)


class Boundaries(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='vardo-login-test-', dir=os.path.realpath(tempfile.gettempdir()))
        self.root = Path(self.temp.name)
        self.source = self.root / 'source'
        self.source.write_bytes(b'fixture only: never executed')
        self.base = self.root / 'managed'
        self.patches = [patch.object(launcher, 'BASE', self.base), patch.object(launcher, 'SOURCE', self.source),
                        patch.object(launcher, 'DIGEST', hashlib.sha256(self.source.read_bytes()).hexdigest())]
        for p in self.patches:
            p.start()
        self.addCleanup(self.temp.cleanup)
        for p in self.patches:
            self.addCleanup(p.stop)

    def test_browser_is_private_and_requires_fresh_user_intent(self):
        binary, cwd, env = launcher.setup(True)
        with patch.object(launcher.subprocess, 'Popen') as spawn, patch.object(launcher, 'auth_status', return_value={'classification':'CHATGPT_LOGGED_IN'}):
            child = spawn.return_value
            child.poll.return_value = None
            self.assertEqual(launcher.browser(binary, cwd, env, lambda: True), 3)
            spawn.assert_not_called()
            self.assertEqual(launcher.browser(binary, cwd, env, lambda: child.poll.call_count > 0), 3)
            child.terminate.assert_called_once()
            child.poll.return_value = 1
            self.assertEqual(launcher.browser(binary, cwd, env, lambda: False), 2)
            child.poll.return_value = 0
            self.assertEqual(launcher.browser(binary, cwd, env, lambda: False), 0)
            self.assertEqual(spawn.call_args.args[0], [str(binary), 'login'])
            for k in ('stdin','stdout','stderr'):
                self.assertEqual(spawn.call_args.kwargs[k], subprocess.DEVNULL)

    def test_environment_and_git_root(self):
        with patch.dict(os.environ, {'OPENAI_API_KEY': 'synthetic-only', 'CODEX_HOME': '/invalid', 'GIT_DIR': '/invalid'}):
            b, cwd, env = launcher.setup(True)
        self.assertEqual(set(env), {'HOME', 'CODEX_HOME', 'PATH', 'TMPDIR', 'LANG'})
        self.assertEqual(subprocess.check_output(['/usr/bin/git', 'rev-parse', '--show-toplevel'], env=env, cwd=cwd, text=True).strip(), str(cwd))
        self.assertEqual(b.stat().st_mode & 0o777, 0o700)

    def test_real_home_separate_from_codex_state(self):
        _, _, env = launcher.setup(True)
        self.assertEqual(env['HOME'], launcher.REAL_HOME)
        self.assertNotEqual(env['HOME'], env['CODEX_HOME'])

    def test_credential_classification_is_not_preflight(self):
        cases = [(1, 'Not logged in', 'UNAUTHENTICATED'),
                 (0, 'Logged in using ChatGPT', 'CHATGPT_LOGGED_IN'),
                 (1, 'A default keychain could not be found.', 'UNAVAILABLE'),
                 (1, 'User interaction is not allowed. (-25308)', 'DENIED'),
                 (1, 'The user name or passphrase you entered is not correct.', 'UNKNOWN'),
                 (0, 'Logged in using an API key: synthetic', 'UNKNOWN')]
        for code, text, expected in cases:
            with self.subTest(expected=expected):
                self.assertEqual(launcher.classify_auth(code, text), expected)
        self.assertEqual(launcher.classify_auth(None, ''), 'TIMEOUT')

    def test_real_timeout_is_classified(self):
        fixture = self.root / 'sleep-fixture'
        fixture.write_text('#!/usr/bin/python3\nimport time\ntime.sleep(2)\n')
        fixture.chmod(0o700)
        result = launcher.auth_status(fixture, self.root, {'PATH': '/usr/bin:/bin'}, timeout=0.01)
        self.assertEqual(result['classification'], 'TIMEOUT')
        self.assertFalse(result['login_started'])

    def test_dangling_credential_symlink_fails(self):
        launcher.setup(True)
        (self.base / 'state/auth.json').symlink_to(self.root / 'absent')
        with self.assertRaises(RuntimeError):
            launcher.setup()

    def test_workspace_agents_discovery_fails(self):
        _, cwd, _ = launcher.setup(True)
        (cwd / '.agents').mkdir()
        with self.assertRaises(RuntimeError):
            launcher.setup()

    def test_auth_gate_is_independent_of_execution(self):
        report = {'inventory': {'config_check': 'PASS'},
                  'keychain_preflight': {'classification': 'METADATA_AVAILABLE'},
                  'credential_lookup': {'classification': 'UNAUTHENTICATED'},
                  'execution_gate': 'BLOCKED'}
        launcher.require_login_gate(report)
        for status in ('DENIED', 'TIMEOUT', 'UNKNOWN', 'UNAVAILABLE'):
            report['credential_lookup']['classification'] = status
            with self.assertRaises(RuntimeError):
                launcher.require_login_gate(report)

    def test_auth_command_is_only_pinned_official_login(self):
        binary, _, _ = launcher.setup(True)
        self.assertEqual(launcher.auth_command(binary), [str(binary), 'login'])

    def skill_rows(self):
        return [{'path': str(self.base / 'state/skills/.system' / n / 'SKILL.md'),
                 'scope': 'system', 'enabled': True} for n in launcher.BUNDLED_SKILLS]

    def test_inventory_allows_only_explicit_bundled_set(self):
        _, cwd, env = launcher.setup(True)
        rows = self.skill_rows()
        rows.append({'path': str(Path(launcher.REAL_HOME) / '.agents/skills/fixture/SKILL.md'),
                     'scope': 'user', 'enabled': False})
        result = launcher.validate_skills({'data': [{'cwd': str(cwd), 'errors': [], 'skills': rows}]}, cwd, env)
        self.assertEqual(result['enabled'], 6)
        self.assertEqual(result['disabled'], 1)
        rows[-1]['enabled'] = True
        with self.assertRaises(RuntimeError):
            launcher.validate_skills({'data': [{'cwd': str(cwd), 'errors': [], 'skills': rows}]}, cwd, env)
        rows[-1]['enabled'] = False
        rows.append({'path': '/etc/codex/skills/fixture/SKILL.md', 'scope': 'admin', 'enabled': True})
        with self.assertRaises(RuntimeError):
            launcher.validate_skills({'data': [{'cwd': str(cwd), 'errors': [], 'skills': rows}]}, cwd, env)

    def test_skill_inventory_incomplete_or_errors_fail(self):
        _, cwd, env = launcher.setup(True)
        for data in ([], [{'cwd': str(cwd), 'errors': ['fixture'], 'skills': self.skill_rows()}],
                     [{'cwd': '/wrong', 'errors': [], 'skills': self.skill_rows()}],
                     [{'cwd': str(cwd), 'errors': [], 'skills': self.skill_rows()[:-1]}]):
            with self.assertRaises(RuntimeError):
                launcher.validate_skills({'data': data}, cwd, env)

    def test_skill_receipt_drift_fails(self):
        first = {'inventory_sha256': 'first', 'config_sha256': 'config'}
        launcher.verify_skill_receipt(first, dict(first))
        for changed in ({'inventory_sha256': 'second', 'config_sha256': 'config'},
                        {'inventory_sha256': 'first', 'config_sha256': 'changed'}):
            with self.assertRaises(RuntimeError):
                launcher.verify_skill_receipt(first, changed)

    def test_rpc_methods_cannot_start_execution_or_oauth(self):
        for method in ('turn/start', 'thread/start', 'command/exec', 'account/login/start'):
            with self.assertRaises(RuntimeError):
                launcher.require_safe_method(method)
        launcher.require_safe_method('skills/list')
        launcher.require_safe_method('skills/config/write')

    def test_user_login_dispatch_has_no_model_or_tool_arguments(self):
        binary, cwd, env = launcher.setup(True)
        with patch.object(launcher, 'setup', return_value=(binary, cwd, env)), \
             patch.object(sys, 'argv', ['vardo-codex', 'login']), \
             patch.object(sys.stdin, 'isatty', return_value=True), \
             patch.object(sys.stdout, 'isatty', return_value=True), \
             patch.object(sys.stderr, 'isatty', return_value=True), \
             patch.object(launcher.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, 'codex-cli 0.173.0\n')), \
             patch.object(launcher, 'config_check', return_value={'config_check': 'PASS'}), \
             patch.object(launcher, 'keychain_preflight', return_value={'classification': 'METADATA_AVAILABLE'}), \
             patch.object(launcher, 'auth_status', return_value={'classification': 'UNAUTHENTICATED'}), \
             patch.object(launcher.os, 'chdir') as chdir, \
             patch.object(launcher.os, 'execve', side_effect=RuntimeError('synthetic intercept; never OAuth')) as execve, \
             patch('builtins.print'):
            with self.assertRaisesRegex(RuntimeError, 'synthetic intercept'):
                launcher.main()
        chdir.assert_called_once_with(cwd)
        execve.assert_called_once_with(str(binary), [str(binary), 'login'], env)
        self.assertEqual(env['HOME'], launcher.REAL_HOME)
        self.assertEqual(env['CODEX_HOME'], str(self.base / 'state'))

    def test_skill_baseline_cannot_silently_rebase(self):
        binary, cwd, env = launcher.setup(True)
        launcher.receipt_path().write_text('{}')
        with self.assertRaises(RuntimeError):
            launcher.prepare_skills(binary, cwd, env)

    def test_corrupted_binary_fails(self):
        b, _, _ = launcher.setup(True)
        b.write_bytes(b'changed')
        with self.assertRaises(RuntimeError):
            launcher.setup()

    def test_changed_config_fails(self):
        launcher.setup(True)
        (self.base / 'state/config.toml').write_text('cli_auth_credentials_store = "file"\n')
        with self.assertRaises(RuntimeError):
            launcher.setup()

    def test_symlink_directory_fails(self):
        launcher.setup(True)
        p = self.base / 'home'
        p.rmdir()
        p.symlink_to(self.root, target_is_directory=True)
        with self.assertRaises(RuntimeError):
            launcher.setup()

    def test_project_instructions_fail(self):
        _, cwd, _ = launcher.setup(True)
        (cwd / 'AGENTS.md').write_text('synthetic instruction')
        with self.assertRaises(RuntimeError):
            launcher.setup()

    def test_private_modes_and_extra_flags_fail(self):
        launcher.setup(True)
        (self.base / 'state').chmod(0o755)
        with self.assertRaises(RuntimeError):
            launcher.setup()
        with patch.object(sys, 'argv', ['vardo-codex', 'login', '--with-api-key']):
            with self.assertRaises(RuntimeError):
                launcher.main()


if __name__ == '__main__':
    unittest.main()
