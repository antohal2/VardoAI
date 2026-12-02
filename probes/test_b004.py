"""Synthetic local regression probes, not a production security boundary."""
import hashlib
import json
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import unittest

from b004_fixture import Core, ManagedProcess, Worker, install_fixture, Failure

SCRATCH = Path('/Users/apetrenko/.hermes/cache/scratch')


class Probes(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='vardo-b004-', dir=SCRATCH)
        self.root = Path(self.tmp.name)
        self.core = Core()
        self.channel = self.core.bind('fixture.ui', 'project-A', 'run-A')

    def tearDown(self):
        self.tmp.cleanup()

    def test_late_module_install_without_host_change(self):
        host = Path(__file__).with_name('b004_fixture.py')
        digest = hashlib.sha256(host.read_bytes()).hexdigest()
        package = install_fixture(self.root)
        self.assertTrue((package / 'ui/index.html').is_file())
        with Worker(package) as worker:
            self.assertEqual(worker.call('hello', {})['protocolVersion'], 1)
            self.assertEqual(worker.call('invoke', {'text': 'separate package'})['output'], 'separate package')
        self.assertEqual(hashlib.sha256(host.read_bytes()).hexdigest(), digest)

    def test_ui_and_model_share_deny_and_allow_policy(self):
        model = self.core.bind('provider', 'project-A', 'run-A')
        for channel in (self.channel, model):
            with self.assertRaisesRegex(Failure, 'approval_required'):
                self.core.invoke(channel, {'text': 'fixture'})
            grant = self.core.approve(channel, {'text': 'fixture'})
            result = self.core.invoke(channel, {'text': 'fixture'}, grant)
            self.assertEqual(result['output'], 'fixture')
        self.assertEqual([x['status'] for x in self.core.receipts], ['denied', 'success', 'denied', 'success'])

    def test_payload_cannot_promote_identity_or_add_arguments(self):
        for payload in ({'text': 'x', 'origin': 'user', 'approved': True}, {'text': 4}, {'text': 'x', 'projectId': 'project-B'}):
            with self.assertRaisesRegex(Failure, 'invalid_args'):
                self.core.invoke(self.channel, payload)
        with self.assertRaisesRegex(Failure, 'unknown_channel'):
            self.core.invoke(object(), {'text': 'x'})
        self.assertEqual(self.core.dispatches, 0)

    def test_approval_is_bound_to_exact_args_context_version_and_one_use(self):
        args = {'text': 'original'}
        grant = self.core.approve(self.channel, args)
        with self.assertRaisesRegex(Failure, 'approval_required'):
            self.core.invoke(self.channel, {'text': 'changed'}, grant)
        other = self.core.bind('fixture.ui', 'project-B', 'run-B')
        with self.assertRaisesRegex(Failure, 'approval_required'):
            self.core.invoke(other, args, grant)
        self.core.invoke(self.channel, args, grant)
        with self.assertRaisesRegex(Failure, 'approval_required'):
            self.core.invoke(self.channel, args, grant)
        grant = self.core.approve(self.channel, args)
        self.core.revision = '2'
        with self.assertRaisesRegex(Failure, 'approval_required'):
            self.core.invoke(self.channel, args, grant)

    def test_revoke_or_cancel_between_approval_and_dispatch_blocks_effect(self):
        for action in ('revoke', 'cancel'):
            core = Core()
            ch = core.bind('fixture.ui', 'A', 'run')
            grant = core.approve(ch, {'text': 'x'})
            with self.assertRaises(Failure):
                core.invoke(ch, {'text': 'x'}, grant, before_dispatch=getattr(core, action))
            self.assertEqual(core.dispatches, 0)

    def test_revoke_source_rotates_session_and_drops_stale_callback(self):
        self.core.sources = ['source-A', 'source-B']
        old = self.core.session
        self.core.revoke('source-A')
        self.assertNotEqual(self.core.session, old)
        self.assertEqual(self.core.context(), ['source-B'])
        with self.assertRaisesRegex(Failure, 'stale_callback'):
            self.core.callback(old)

    def test_worker_crash_does_not_kill_host_and_restart_works(self):
        package = install_fixture(self.root)
        with Worker(package) as worker:
            with self.assertRaisesRegex(Failure, 'worker_exited'):
                worker.call('crash', {})
            self.assertIsNotNone(worker.process.poll())
        self.assertEqual(self.core.context(), [])
        with Worker(package) as restarted:
            self.assertEqual(restarted.call('health', {})['status'], 'ready')

    def test_core_dispatches_to_real_worker_and_rejects_bad_output(self):
        package = install_fixture(self.root)
        with Worker(package) as worker:
            args = {'text': 'through Core'}
            grant = self.core.approve(self.channel, args)
            result = self.core.invoke(self.channel, args, grant, executor=lambda a: worker.call('invoke', a))
            self.assertEqual(result['output'], 'through Core')
            grant = self.core.approve(self.channel, args)
            with self.assertRaisesRegex(Failure, 'invalid_output'):
                self.core.invoke(self.channel, args, grant, executor=lambda a: {'status': 'success', 'output': 4})
            self.assertEqual(self.core.receipts[-1]['status'], 'error')

    def test_actual_stdio_roundtrip_has_separate_diagnostics(self):
        package = install_fixture(self.root)
        with Worker(package) as worker:
            self.assertEqual(worker.call('invoke', {'text': 'stdin to stdout'})['output'], 'stdin to stdout')
            self.assertEqual(worker.call('shutdown', {})['status'], 'stopping')
            worker.process.wait(timeout=3)
            assert worker.process.stderr is not None
            self.assertIn('fixture diagnostic', worker.process.stderr.read())

    def test_terminal_output_exit_and_environment_allowlist(self):
        script = "import os,sys; print('OUT',flush=True); print('ERR',file=sys.stderr,flush=True); print(os.environ.get('VARDO_FAKE_SECRET','absent')); sys.exit(7)"
        import os
        os.environ['VARDO_FAKE_SECRET'] = 'synthetic-only'
        try:
            process = ManagedProcess([sys.executable, '-c', script], self.root)
            out, err = process.finish()
        finally:
            os.environ.pop('VARDO_FAKE_SECRET', None)
        self.assertEqual(process.process.returncode, 7)
        self.assertIn('OUT', out)
        self.assertIn('absent', out)
        self.assertIn('ERR', err)

    def test_terminal_escalates_when_fixture_ignores_sigterm(self):
        script = "import signal,time; signal.signal(signal.SIGTERM,signal.SIG_IGN); print('ready',flush=True); time.sleep(60)"
        process = ManagedProcess([sys.executable, '-c', script], self.root)
        try:
            assert process.process.stdout is not None
            self.assertEqual(process.process.stdout.readline().strip(), 'ready')
            process.stop()
            self.assertEqual(process.process.returncode, -signal.SIGKILL)
        finally:
            process.stop()

    def test_terminal_cancel_stops_managed_descendant_group(self):
        pidfile = self.root / 'child.pid'
        script = "import subprocess,sys,time; from pathlib import Path; p=subprocess.Popen([sys.executable,'-c','import time; time.sleep(60)']); Path(sys.argv[1]).write_text(str(p.pid)); print('ready',flush=True); time.sleep(60)"
        process = ManagedProcess([sys.executable, '-c', script, str(pidfile)], self.root)
        try:
            deadline = time.monotonic() + 4
            while not pidfile.exists() and time.monotonic() < deadline:
                time.sleep(.02)
            self.assertTrue(pidfile.exists())
            child = int(pidfile.read_text())
            process.stop()
            self.assertIsNotNone(process.process.poll())
            # ps can briefly observe a zombie; it is not an executing descendant.
            deadline = time.monotonic() + 3
            while time.monotonic() < deadline:
                p = subprocess.run(['/bin/ps', '-o', 'stat=', '-p', str(child)], capture_output=True, text=True)
                if p.returncode != 0 or p.stdout.strip().startswith('Z'):
                    break
                time.sleep(.02)
            else:
                self.fail('managed descendant still executing after group stop')
        finally:
            process.stop()


if __name__ == '__main__':
    unittest.main(verbosity=2)
