#!/usr/bin/env python3
"""Bounded macOS counterexamples; synthetic fixtures only, NOT an update API.
Run from the repository root: python3 spikes/b012-update/probe.py
Every invocation creates its own scratch directory and leaves evidence there.
"""
import ctypes
import errno
import hashlib
import json
import os
from pathlib import Path
import platform
import selectors
import signal
import stat
import subprocess
import sys
import tempfile
import time

LIBC = ctypes.CDLL(None, use_errno=True)
RENAME_EXCL = 4
LIBC.renameatx_np.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int,
                             ctypes.c_char_p, ctypes.c_uint]
LIBC.renameatx_np.restype = ctypes.c_int


def excl(source, dest):
    """Use actual descriptor-relative macOS no-clobber rename; no fallback."""
    a = os.open(source.parent, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    b = os.open(dest.parent, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        if LIBC.renameatx_np(a, os.fsencode(source.name), b,
                             os.fsencode(dest.name), RENAME_EXCL):
            e = ctypes.get_errno()
            raise OSError(e, os.strerror(e))
    finally:
        os.close(a)
        os.close(b)


def syncdir(p):
    fd = os.open(p, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def durable(p, value):
    with p.open('xb') as f:
        f.write(value)
        f.flush()
        os.fsync(f.fileno())
    syncdir(p.parent)


def metadata(p):
    s = p.stat()
    acl = subprocess.check_output(['/bin/ls', '-lde', str(p)], text=True)
    return dict(mode=stat.S_IMODE(s.st_mode), uid=s.st_uid, gid=s.st_gid,
                flags=s.st_flags, birthtime=s.st_birthtime,
                xattrs={n: subprocess.check_output(['/usr/bin/xattr', '-px', n, str(p)], text=True).strip()
                        for n in subprocess.check_output(['/usr/bin/xattr', str(p)], text=True).splitlines()},
                acl=acl.splitlines()[1:])


def snap(p):
    s = p.stat()
    return dict(dev=s.st_dev, ino=s.st_ino, nlink=s.st_nlink,
                revision=hashlib.sha256(p.read_bytes()).hexdigest(),
                metadata=metadata(p))


def fixture(root, name):
    d = root / name
    d.mkdir()
    p = d / 'target.txt'
    p.write_bytes(b'APPROVED ORIGINAL\n')
    p.chmod(0o750)
    subprocess.run(['/usr/bin/xattr', '-w', 'com.vardo.b012.update', 'synthetic xattr', str(p)], check=True)
    user = subprocess.check_output(['/usr/bin/id', '-un'], text=True).strip()
    subprocess.run(['/bin/chmod', '+a', f'user:{user} allow read,write,readattr,writeattr,readextattr,writeextattr,readsecurity', str(p)], check=True)
    tx = d / '.vardo-transaction'
    tx.mkdir(mode=0o700)
    return p, tx


def stage(p, tx):
    s = tx / 'staged'
    subprocess.run(['/bin/cp', '-p', str(p), str(s)], check=True)
    with s.open('r+b') as f:
        f.write(b'NEW APPROVED CONTENT\n')
        f.truncate()
        f.flush()
        os.fsync(f.fileno())
    return s


def recover(p, tx):
    """Conservative demonstration, not production recovery or journal trust."""
    intent = json.loads((tx / 'intent.json').read_text())
    original = tx / 'original'
    if not original.exists():
        return 'UNKNOWN_NO_CAPTURE_PRESERVED'
    if snap(original) != intent['expected']:
        return 'UNKNOWN_CHANGED_CAPTURE_PRESERVED'
    try:
        excl(original, p)
    except FileExistsError:
        return 'UNKNOWN_OCCUPIED_PRESERVED'
    syncdir(tx)
    syncdir(p.parent)
    return 'RESTORED_NO_CLOBBER'


def check_synthetic(d):
    if not (d.resolve().parent / '.b012-synthetic-only').is_file():
        raise SystemExit('Refusing non-probe directory')


def worker(d, phase):
    check_synthetic(d)
    p, tx = d / 'target.txt', d / '.vardo-transaction'
    durable(tx / 'intent.json', json.dumps({'expected': snap(p)}).encode())
    s = stage(p, tx)
    syncdir(tx)
    excl(p, tx / 'original')
    syncdir(tx)
    syncdir(d)
    if phase == 'published':
        excl(s, p)
        syncdir(tx)
        syncdir(d)
    print('CUT', flush=True)
    sys.stdin.buffer.read(1)  # parent SIGKILLs after this exact cut


def line(proc, timeout: float = 5):
    sel = selectors.DefaultSelector()
    try:
        sel.register(proc.stdout, selectors.EVENT_READ)
        if not sel.select(timeout):
            raise TimeoutError('probe child did not reach checkpoint')
        value = proc.stdout.readline()
        if not value:
            raise RuntimeError(f'child exited {proc.poll()}')
        return value.decode().strip()
    finally:
        sel.close()


def run():
    if sys.platform != 'darwin':
        raise SystemExit('macOS required; no emulated success')
    scratch = Path.home() / '.hermes/cache/scratch'
    scratch.mkdir(parents=True, exist_ok=True)
    root = Path(tempfile.mkdtemp(prefix='b012-update-', dir=scratch)).resolve()
    durable(root / '.b012-synthetic-only', b'B012 update counterexample fixtures\n')
    cases = []

    def record(name, **details):
        cases.append(dict(name=name, **details))

    binary = root / 'native-probe'
    subprocess.run(['/usr/bin/clang', '-fobjc-arc', '-fblocks', '-framework',
                    'Foundation', str(Path(__file__).with_name('native-probe.m')),
                    '-o', str(binary)], check=True, timeout=45)
    p, tx = fixture(root, 'leases')
    lease = json.loads(subprocess.check_output([str(binary), 'lease', str(p)], timeout=5))
    record('native-lease-availability', **lease)

    # NSFileCoordinator: two actual processes coordinate the same URL.
    p, tx = fixture(root, 'coordination')
    children = []
    try:
        a = subprocess.Popen([str(binary), 'coordinate', str(p)], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        children.append(a)
        assert json.loads(line(a))['event'] == 'ENTER'
        b = subprocess.Popen([str(binary), 'coordinate', str(p)], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        children.append(b)
        waiting = False
        try:
            early = line(b, .5)
        except TimeoutError:
            waiting = True
        assert waiting, 'Second coordinator entered the first accessor'
        # Raw same-user write is deliberately not participating.
        subprocess.run([sys.executable, '-c', 'from pathlib import Path; import sys; Path(sys.argv[1]).write_bytes(b"UNCOORDINATED WRITE\\n")', str(p)], check=True, timeout=5)
        assert a.stdin is not None
        a.stdin.write(b'\n'); a.stdin.flush()
        observed = json.loads(line(a))['observed']
        assert observed == 'UNCOORDINATED WRITE\n'
        assert json.loads(line(b))['event'] == 'ENTER'
        assert b.stdin is not None
        b.stdin.write(b'\n'); b.stdin.flush()
        assert json.loads(line(b))['event'] == 'EXIT'
        assert a.wait(timeout=5) == b.wait(timeout=5) == 0
        record('coordinator-cooperative-only', secondBlockedForObservation=True,
               nonparticipantWriteDuringAccessor=observed)
    finally:
        for c in children:
            if c.poll() is None:
                c.kill()
            c.wait(timeout=5)

    p, tx = fixture(root, 'metadata-and-gap')
    before = snap(p)
    s = stage(p, tx)
    stage_meta = metadata(s)
    excl(p, tx / 'original')
    assert snap(tx / 'original') == before
    try:
        p.open('rb')
    except FileNotFoundError as e:
        gap = e.errno
    else:
        raise AssertionError('Expected absent pathname between two renames')
    excl(s, p)
    assert p.read_bytes() == b'NEW APPROVED CONTENT\n'
    assert metadata(p) == stage_meta
    # cp -p is a candidate, not an assurance of every filesystem metadata class.
    record('detached-gap-and-metadata', observerErrno=gap,
           capturedIdentityRevisionMetadataRetained=True,
           stageMetadataEqualsOriginal=stage_meta == before['metadata'],
           originalMetadata=before['metadata'], publishedMetadata=metadata(p))

    # Name swapped after precheck: capture and inspect wrong inode, never publish.
    for collision in [False, True]:
        p, tx = fixture(root, f'capture-mismatch-{collision}')
        expected = snap(p)
        excl(p, p.parent / 'external-backup')
        p.write_bytes(b'OTHER INODE\n')
        excl(p, tx / 'original')
        assert snap(tx / 'original') != expected
        if collision:
            p.write_bytes(b'COLLIDING DATA\n')
        try:
            excl(tx / 'original', p)
            restored = True
        except FileExistsError:
            restored = False
        assert restored != collision
        assert p.read_bytes() == (b'COLLIDING DATA\n' if collision else b'OTHER INODE\n')
        if collision:
            assert (tx / 'original').read_bytes() == b'OTHER INODE\n'
        record(f'capture-mismatch-{collision}', noClobberRestore=restored,
               collidedCapturePreserved=collision)

    p, tx = fixture(root, 'publish-collision')
    s = stage(p, tx)
    excl(p, tx / 'original')
    p.write_bytes(b'COLLIDING DATA\n')
    for source in [s, tx / 'original']:
        try:
            excl(source, p)
        except FileExistsError:
            pass
        else:
            raise AssertionError('No-clobber overwrote a collision')
    assert p.read_bytes() == b'COLLIDING DATA\n' and s.exists() and (tx / 'original').exists()
    record('publish-and-restore-collision', allThreeVersionsPreserved=True)

    p, tx = fixture(root, 'retained-writer')
    fd = os.open(p, os.O_RDWR | os.O_NOFOLLOW)
    try:
        expected = snap(p)
        s = stage(p, tx)
        excl(p, tx / 'original')
        assert snap(tx / 'original') == expected
        # Independent writer retains the pre-existing descriptor after capture validation.
        subprocess.run([sys.executable, '-c', 'import os,sys; f=int(sys.argv[1]); os.pwrite(f,b"LATE EXTERNAL EDIT\\n",0); os.ftruncate(f,19); os.fsync(f)', str(fd)], pass_fds=(fd,), check=True, timeout=5)
        os.fchmod(fd, 0o700)
        subprocess.run(['/usr/bin/xattr', '-w', 'com.vardo.b012.update', 'late metadata', str(tx / 'original')], check=True)
        excl(s, p)
        assert snap(tx / 'original') != expected
        assert p.read_bytes() == b'NEW APPROVED CONTENT\n'
        assert metadata(p)['mode'] == 0o750
        record('post-validation-retained-writer', capturedBytes=(tx / 'original').read_text(),
               visibleBytes=p.read_text(), capturedMode=metadata(tx / 'original')['mode'],
               visibleMode=metadata(p)['mode'], unconditionalRevisionCAS=False)
    finally:
        os.close(fd)

    # Real SIGKILL and fresh recovery process at finite, explicitly selected cuts.
    for phase, collision, changed in [('detached', False, False), ('detached', True, False), ('published', False, False), ('detached', False, True)]:
        p, tx = fixture(root, f'crash-{phase}-{collision}-{changed}')
        child = subprocess.Popen([sys.executable, str(Path(__file__).resolve()), '--worker', str(p.parent), phase], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        try:
            assert line(child) == 'CUT'
            child.send_signal(signal.SIGKILL)
            assert child.wait(timeout=5) == -signal.SIGKILL
        finally:
            if child.poll() is None:
                child.kill(); child.wait(timeout=5)
        if collision:
            p.write_bytes(b'COLLIDING AFTER CRASH\n')
        if changed:
            (tx / 'original').write_bytes(b'CHANGED CAPTURE AFTER CRASH\n')
        result = subprocess.check_output([sys.executable, str(Path(__file__).resolve()), '--recover', str(p.parent)], timeout=5, text=True).strip()
        assert result == ('UNKNOWN_CHANGED_CAPTURE_PRESERVED' if changed else 'RESTORED_NO_CLOBBER' if phase == 'detached' and not collision else 'UNKNOWN_OCCUPIED_PRESERVED')
        if changed:
            assert not p.exists()
            assert (tx / 'original').read_bytes() == b'CHANGED CAPTURE AFTER CRASH\n'
        if collision:
            assert p.read_bytes() == b'COLLIDING AFTER CRASH\n'
        if phase == 'published':
            assert p.read_bytes() == b'NEW APPROVED CONTENT\n'
        record(f'crash-{phase}-{collision}-{changed}', recovery=result,
               durableIntentPresent=(tx / 'intent.json').exists(),
               capturedOriginalRetained=(tx / 'original').exists())

    evidence = dict(observedAt=time.strftime('%Y-%m-%dT%H:%M:%S%z'),
                    platform=platform.platform(), scratch=str(root), cases=cases,
                    limitations=['Counterexample prototype; not linked to app',
                                 'SIGKILL is not power-loss testing',
                                 'No hostile same-uid transaction-dir protection',
                                 'No production metadata/durability guarantee'])
    durable(root / 'evidence.json', json.dumps(evidence, indent=2).encode())
    print(json.dumps(evidence, indent=2))


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == '--worker':
        worker(Path(sys.argv[2]), sys.argv[3])
    elif len(sys.argv) > 1 and sys.argv[1] == '--recover':
        d = Path(sys.argv[2])
        check_synthetic(d)
        print(recover(d / 'target.txt', d / '.vardo-transaction'))
    else:
        run()
