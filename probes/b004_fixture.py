"""Disposable subprocess/Core policy spike. No OS sandbox is claimed.

This intentionally supports one fixed fixture schema, not arbitrary modules or
JSON Schema. UI manifest is packaged but native renderer integration is separate.
"""
import hashlib
import json
import os
from pathlib import Path
import selectors
import shutil
import signal
import subprocess
import sys
import uuid

ROOT = Path(__file__).resolve().parent


class Failure(Exception):
    pass


def clean_env():
    return {'PATH': '/usr/bin:/bin', 'LANG': 'en_US.UTF-8'}


class Core:
    def __init__(self):
        self.channels = {}
        self.grants = {}
        self.epoch = 0
        self.revision = '1'
        self.cancelled = False
        self.sources = []
        self.session = str(uuid.uuid4())
        self.receipts = []
        self.dispatches = 0

    def bind(self, actor, project, run):
        channel = object()
        self.channels[channel] = (actor, project, run)
        return channel

    def _key(self, channel, args):
        if channel not in self.channels:
            raise Failure('unknown_channel')
        if type(args) is not dict or set(args) != {'text'} or type(args['text']) is not str or len(args['text']) > 1024:
            raise Failure('invalid_args')
        return (self.channels[channel], self.epoch, self.revision, json.dumps(args, sort_keys=True))

    def approve(self, channel, args):
        # Trusted host-only interface. Never exposed as module UI RPC.
        grant = str(uuid.uuid4())
        self.grants[grant] = self._key(channel, args)
        return grant

    def invoke(self, channel, args, grant=None, before_dispatch=None, executor=None):
        execution_started = False
        try:
            key = self._key(channel, args)
            if self.cancelled:
                raise Failure('cancelled')
            if self.grants.get(grant) != key:
                raise Failure('approval_required')
            if before_dispatch:
                before_dispatch()
            if self.cancelled or self._key(channel, args) != key:
                raise Failure('cancelled_or_revoked')
            del self.grants[grant]
            self.dispatches += 1
            execution_started = True
            result = executor(args) if executor else {'status': 'success', 'output': args['text']}
            if result.get('status') != 'success' or type(result.get('output')) is not str:
                raise Failure('invalid_output')
            self.receipts.append({'status': 'success', 'args': dict(args), 'revision': self.revision})
            return result
        except Exception as e:
            self.receipts.append({'status': 'error' if execution_started else 'denied', 'reason': str(e)})
            raise

    def revoke(self, source=None):
        self.epoch += 1
        self.session = str(uuid.uuid4())
        if source in self.sources:
            self.sources.remove(source)

    def cancel(self):
        self.cancelled = True

    def context(self):
        return list(self.sources)

    def callback(self, session):
        if session != self.session:
            raise Failure('stale_callback')


def install_fixture(root):
    source = ROOT / 'fixture-module'
    target = Path(root) / 'installed' / 'fixture.echo' / '0.1.0'
    shutil.copytree(source, target)
    manifest = json.loads((target / 'vardo.module.json').read_text())
    if manifest['schemaVersion'] != 1 or manifest['coreApi'] != '1.0.0':
        raise Failure('incompatible')
    for key in ('worker', 'ui'):
        resolved = (target / manifest[key]).resolve()
        if target.resolve() not in resolved.parents or not resolved.is_file():
            raise Failure('invalid_package_path')
    return target


class Worker:
    def __init__(self, package):
        self.process = subprocess.Popen([sys.executable, '-I', str(package / 'worker.py')], cwd=package, env=clean_env(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, bufsize=1, start_new_session=True)
        assert self.process.stdin and self.process.stdout and self.process.stderr
        self.next_id = 0

    def call(self, method, args):
        self.next_id += 1
        request = {'protocolVersion': 1, 'messageId': self.next_id, 'correlationId': self.next_id, 'method': method, 'args': args}
        assert self.process.stdin and self.process.stdout
        try:
            self.process.stdin.write(json.dumps(request) + '\n')
            self.process.stdin.flush()
        except (BrokenPipeError, OSError):
            raise Failure('worker_exited')
        with selectors.DefaultSelector() as selector:
            selector.register(self.process.stdout, selectors.EVENT_READ)
            if not selector.select(3):
                raise Failure('worker_timeout')
        line = self.process.stdout.readline()
        if not line:
            self.process.wait(timeout=3)
            raise Failure('worker_exited')
        result = json.loads(line)
        if result['correlationId'] != self.next_id or result['protocolVersion'] != 1:
            raise Failure('invalid_response')
        return result

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        if self.process.poll() is None:
            os.killpg(self.process.pid, signal.SIGTERM)
        self.process.wait(timeout=3)
        for stream in (self.process.stdin, self.process.stdout, self.process.stderr):
            if stream is not None:
                stream.close()


class ManagedProcess:
    def __init__(self, argv, cwd):
        self.process = subprocess.Popen(argv, cwd=cwd, env=clean_env(), stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, start_new_session=True)

    def finish(self):
        return self.process.communicate(timeout=5)

    def stop(self):
        # Address the original group even when the leader exited first.
        try:
            os.killpg(self.process.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        try:
            self.process.communicate(timeout=.5)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(self.process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            self.process.communicate(timeout=3)
