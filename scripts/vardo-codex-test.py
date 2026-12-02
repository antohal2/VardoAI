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
        self.temp = tempfile.TemporaryDirectory(prefix='vardo-login-test-', dir='/Users/apetrenko/.hermes/cache/scratch')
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

    def test_login_gate_is_fail_closed(self):
        with self.assertRaises(RuntimeError):
            launcher.require_login_gate({'auth': 'UNAUTHENTICATED', 'inventory': {}})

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
