#!/usr/bin/env python3
"""Finite standalone B055 research. Every run creates a NEW directory.
Usage: python3 spikes/b055-research/probe.py /absolute/new/output-directory
Not imported by production. No GUI/network/AI calls; no user files accepted.
"""
import ctypes
import datetime
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import plistlib
import signal
import subprocess
import sys
import time
from typing import Any

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('b012_probe', HERE.parent / 'b012-update/probe.py')
assert spec is not None and spec.loader is not None
b012 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(b012)
ROOT = Path(sys.argv[1]).resolve()
ROOT.mkdir(parents=False, exist_ok=False)
BIN = ROOT / 'native-probe'
CASES = []
CHILDREN = []


def now():
    return datetime.datetime.now().astimezone().isoformat()


def command(args, timeout=30) -> dict[str, Any]:
    p = subprocess.run(list(map(str, args)), capture_output=True, text=True, timeout=timeout)
    return dict(argv=list(map(str, args)), rc=p.returncode, stdout=p.stdout, stderr=p.stderr)


def store(path, value):
    with path.open('x') as f:
        json.dump(value, f, indent=2)
        f.write('\n')


def record(name, **details):
    row = dict(name=name, observed_at=now(), **details)
    CASES.append(row)
    with (ROOT / 'cases.jsonl').open('a') as f:
        f.write(json.dumps(row) + '\n')
        f.flush()
        os.fsync(f.fileno())
    print(name, flush=True)


def fixture(name):
    d = ROOT / name
    d.mkdir()
    (d / '.b055-synthetic').write_text('B055 research synthetic fixture\n')
    for filename, value in [('source.txt', b'BASE A\n'), ('expected.txt', b'BASE A\n'),
                            ('proposed-A.txt', b'PROPOSAL A\n'), ('proposed-B.txt', b'PROPOSAL B\n')]:
        b012.durable(d / filename, value)
    return d, d / 'source.txt'


def snap(p):
    return dict(path=str(p), text=p.read_text(), **b012.snap(p))


def native(mode, p, *args):
    r = command([BIN, mode, p, *args])
    r['events'] = [json.loads(s) for s in r['stdout'].splitlines() if s.startswith('{')]
    with (ROOT / 'native-calls.jsonl').open('a') as f:
        f.write(json.dumps(dict(observed_at=now(), **r)) + '\n')
    return r


def start(label, mode, p, *args):
    log = p.parent / (label + '.jsonl')
    err = p.parent / (label + '.stderr')
    with log.open('xb') as f, err.open('xb') as e:
        child = subprocess.Popen([str(BIN), mode, str(p), *map(str, args)],
                                 stdin=subprocess.PIPE, stdout=f, stderr=e)
    CHILDREN.append(child)
    return child, log


def rows(log):
    return [json.loads(s) for s in log.read_text().splitlines() if s.endswith('}')]


def await_event(child, log, event, timeout=8):
    until = time.monotonic() + timeout
    while time.monotonic() < until:
        found = [r for r in rows(log) if r['event'] == event]
        if found:
            return found[-1]
        if child.poll() is not None:
            raise AssertionError(f'{event}: process exited {child.returncode}: {rows(log)}')
        time.sleep(.01)
    raise TimeoutError(event)


def release(child):
    child.stdin.write(b'\n')
    child.stdin.flush()


def run():
    environment: dict[str, Any] = {name: command(args) for name, args in {
        'macOS': ['sw_vers'], 'kernel': ['uname', '-a'], 'sdk_path': ['xcrun', '--show-sdk-path'],
        'sdk_version': ['xcrun', '--show-sdk-version'], 'clang': ['clang', '--version'],
        'volume': ['diskutil', 'info', '-plist', '/System/Volumes/Data'],
        'filesystem_mount': ['df', str(ROOT)], 'vim': ['/usr/bin/vim', '--version'],
        'git_head': ['git', '-C', HERE.parent.parent, 'rev-parse', 'HEAD']}.items()}
    info = plistlib.loads(Path('/System/Applications/TextEdit.app/Contents/Info.plist').read_bytes())
    environment['TextEdit'] = {k: info.get(k) for k in ['CFBundleShortVersionString', 'CFBundleVersion']}
    environment['started_at'] = now()
    environment['sources'] = {str(f.relative_to(HERE.parent.parent)): hashlib.sha256(f.read_bytes()).hexdigest()
                              for f in [HERE / 'native-probe.m', HERE / 'probe.py', HERE / 'gui-step.py',
                                        HERE.parent / 'b012-update/probe.py', HERE.parent / 'b012-update/native-probe.m']}
    store(ROOT / 'environment.json', environment)
    build = command(['/usr/bin/clang', '-fobjc-arc', '-fblocks', '-Wall', '-Wextra',
                     '-framework', 'Foundation', HERE / 'native-probe.m', '-o', BIN], timeout=60)
    store(ROOT / 'build.json', build)
    assert build['rc'] == 0, build

    d, p = fixture('coordinated-two-editors')
    initial = snap(p)
    a, la = start('A', 'coordinate', p, d / 'expected.txt', d / 'proposed-A.txt', 'replace')
    assert await_event(a, la, 'CHECK_INSIDE_ACCESSOR')['match']
    b, lb = start('B', 'coordinate', p, d / 'expected.txt', d / 'proposed-B.txt', 'replace')
    await_event(b, lb, 'REQUEST')
    time.sleep(.5)
    assert not any(r['event'] == 'CHECK_INSIDE_ACCESSOR' for r in rows(lb))
    release(a)
    assert a.wait(timeout=8) == 0
    assert b.wait(timeout=8) == 0
    assert any(r['event'] == 'REVISION_CONFLICT' for r in rows(lb))
    assert p.read_bytes() == b'PROPOSAL A\n' and (d / 'proposed-B.txt').read_bytes() == b'PROPOSAL B\n'
    record('coordinated-two-editors', before=initial, after=snap(p), A=rows(la), B=rows(lb),
           observation='second accessor waited in bounded observation; stale B retained separately')

    d, p = fixture('coordinator-vim-negative')
    initial = snap(p)
    a, la = start('A', 'coordinate', p, d / 'expected.txt', d / 'proposed-A.txt', 'replace')
    assert await_event(a, la, 'CHECK_INSIDE_ACCESSOR')['match']
    vim = command(['/usr/bin/vim', '-Nu', 'NONE', '-i', 'NONE', '-n', '-es',
                   '-c', '%s/BASE A/EXTERNAL VIM B/', '-c', 'wq', p])
    assert vim['rc'] == 0 and p.read_bytes() == b'EXTERNAL VIM B\n', vim
    external = snap(p)
    b012.durable(d / 'external-B.saved-copy.txt', p.read_bytes())
    release(a)
    assert a.wait(timeout=8) == 0 and p.read_bytes() == b'PROPOSAL A\n'
    record('coordinator-vim-negative', before=initial, external=external, after=snap(p), vim=vim, events=rows(la),
           observation='ordinary Vim save succeeded during accessor AFTER matching check; rename overwrote external path')

    d, p = fixture('presenter-dirty-buffer')
    presenter, lp = start('presenter', 'presenter', p, d / 'proposed-B.txt')
    await_event(presenter, lp, 'PRESENTER_READY')
    a, la = start('A', 'coordinate', p, d / 'expected.txt', d / 'proposed-A.txt', 'merge')
    assert a.wait(timeout=10) == 0
    await_event(presenter, lp, 'PRESENTER_SAVED')
    assert any(r['event'] == 'REVISION_CONFLICT' for r in rows(la))
    assert p.read_bytes() == b'PROPOSAL B\n'
    (d / 'stop-presenter').write_text('stop\n')
    assert presenter.wait(timeout=3) == 0
    record('presenter-dirty-buffer', presenter=rows(lp), writer=rows(la), after=snap(p),
           observation='synthetic NSFilePresenter, not a GUI editor; ForMerging saves dirty buffer before base check')

    for how in ['cancel-eof', 'kill-before-rename']:
        d, p = fixture(how)
        initial = snap(p)
        a, la = start('A', 'coordinate', p, d / 'expected.txt', d / 'proposed-A.txt', 'replace')
        await_event(a, la, 'CHECK_INSIDE_ACCESSOR')
        if how == 'cancel-eof':
            assert a.stdin is not None
            a.stdin.close()
            assert a.wait(timeout=8) == 0
        else:
            a.kill()
            assert a.wait(timeout=8) == -signal.SIGKILL
        after = snap(p)
        assert after == initial
        reopened = native('snapshot', p)
        assert reopened['rc'] == 0 and reopened['events'][-1]['text'] == 'BASE A\n'
        record(how, before=initial, after=after, child_rc=a.returncode, events=rows(la),
               restart_readback=reopened, proposal_retained=(d / 'proposed-A.txt').read_text())

    # No expected revision argument in these inspected rename variants.
    for label, flags in [('ordinary', 0), ('swap', 2), ('excl', 4), ('seclude', 1)]:
        d, p = fixture('rename-' + label)
        expected = snap(p)
        # External editor's atomic-save pattern: different inode at the same name.
        external = d / 'external-stage'
        b012.durable(external, b'EXTERNAL ATOMIC B\n')
        os.replace(external, p)
        before = snap(p)
        staged = d / 'proposed-A.txt'
        fd = os.open(p, os.O_RDWR)
        try:
            code = 'import ctypes,os,sys,json; l=ctypes.CDLL(None,use_errno=True); r=l.renamex_np(os.fsencode(sys.argv[1]),os.fsencode(sys.argv[2]),int(sys.argv[3])); print(json.dumps({"rc":r,"errno":ctypes.get_errno()}))'
            attempt = command([sys.executable, '-c', code, staged, p, str(flags)], timeout=5)
            result = json.loads(attempt['stdout'])
            retained_fd_bytes = os.pread(fd, 1000, 0).decode()
            if label == 'excl':
                assert result == {'rc': -1, 'errno': 17} and p.read_bytes() == b'EXTERNAL ATOMIC B\n'
            elif label in ['ordinary', 'swap']:
                assert result['rc'] == 0 and p.read_bytes() == b'PROPOSAL A\n'
            record('rename-' + label, flags=flags, expected=expected, external_before_attempt=before,
                   attempt=attempt, after=snap(p), retained_open_fd=retained_fd_bytes,
                   stage_text=staged.read_text() if staged.exists() else None)
        finally:
            os.close(fd)

    d, p = fixture('foundation-replacement-metadata')
    p.chmod(0o750)
    user = subprocess.check_output(['id', '-un'], text=True).strip()
    subprocess.run(['chmod', '+a', f'user:{user} allow read,write,readattr,writeattr,readextattr,writeextattr,readsecurity', str(p)], check=True)
    subprocess.run(['xattr', '-w', 'com.vardo.b055', 'original-attribute', str(p)], check=True)
    before = snap(p)
    # This is intentionally a stale revision check, not a claimed safe algorithm.
    with p.open('r+b') as f:
        f.write(b'EXTERNAL B\n'); f.truncate(); f.flush(); os.fsync(f.fileno())
    external = snap(p)
    replacement = native('replace', p, d / 'proposed-A.txt')
    assert replacement['rc'] == 0 and p.read_bytes() == b'PROPOSAL A\n'
    backup = snap(d / 'foundation-backup.txt')
    assert backup['text'] == 'EXTERNAL B\n'
    after = snap(p)
    record('foundation-replacement-metadata', checked=before, external=external, result=replacement,
           after=after, backup=backup, metadata_equal=after['metadata'] == external['metadata'])

    d, p = fixture('document-versions')
    initial = native('snapshot', p)
    added = native('version-add', p)
    assert added['rc'] == 0 and added['events'][0]['version']['available'], added
    old = snap(p)
    with p.open('r+b') as f:
        f.write(b'EXTERNAL VERSION B\n'); f.truncate(); f.flush(); os.fsync(f.fileno())
    changed = native('snapshot', p)
    external = snap(p)
    b012.durable(d / 'external-B.saved-copy.txt', p.read_bytes())
    restored = native('version-restore', p)
    assert restored['rc'] == 0 and p.read_bytes() == b'BASE A\n', restored
    reopened = native('snapshot', p)
    record('document-versions', initial=initial, added=added, before=old,
           external=external, changed=changed, restored=restored, reopened=reopened,
           observation='separate processes; persistent version ID resolves across restart; restore does not compare expected current revision')

    store(ROOT / 'summary.json', dict(completed_at=now(), cases=CASES,
          research_execution='PASS', product_B055='BLOCKED; overwrite not enabled',
          limitations=['Finite local APFS experiment, not universal impossibility proof',
                       'SIGKILL is not power failure', 'Synthetic presenter is not a GUI editor',
                       'Metadata samples are not a complete preservation policy',
                       'No hostile same-uid isolation or production rights protocol']))


try:
    run()
finally:
    for child in CHILDREN:
        if child.poll() is None:
            child.kill()
        child.wait(timeout=5)
