"""Tests for the isolated build driver, not evidence about Codex runtime."""
import importlib.util
import pathlib
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location('b003_runner', pathlib.Path(__file__).with_name('run.py'))
assert SPEC is not None and SPEC.loader is not None


class IsolationTests(unittest.TestCase):
    def setUp(self):
        self.module = importlib.util.module_from_spec(SPEC)
        SPEC.loader.exec_module(self.module)

    def test_child_environment_does_not_inherit_credentials_or_profile(self):
        env = self.module.clean_env(pathlib.Path('/scratch/fixture'))
        self.assertEqual(env['HOME'], '/scratch/fixture/home')
        self.assertEqual(env['GIT_CONFIG_NOSYSTEM'], '1')
        self.assertEqual(env['GIT_CONFIG_GLOBAL'], '/dev/null')
        self.assertEqual(env['GIT_TERMINAL_PROMPT'], '0')
        self.assertFalse(any(k in env for k in ('OPENAI_API_KEY', 'SSH_AUTH_SOCK', 'CODEX_API_KEY', 'AWS_PROFILE')))
        self.assertNotIn('/opt/homebrew', env['PATH'])

    def test_changed_source_is_rejected(self):
        with tempfile.TemporaryDirectory() as root:
            path = pathlib.Path(root) / 'source'
            path.write_bytes(b'changed')
            with self.assertRaises(ValueError):
                self.module.verify_hash(path, '0' * 64)

    def test_timeout_is_not_reported_as_pass(self):
        with tempfile.TemporaryDirectory() as root:
            result = self.module.run_command(['/bin/sleep', '2'], pathlib.Path(root),
                                             self.module.clean_env(pathlib.Path(root)),
                                             pathlib.Path(root) / 'log', 0.05)
            self.assertEqual(result['status'], 'TIMEOUT')
            self.assertNotEqual(result['returncode'], 0)


if __name__ == '__main__':
    unittest.main()
