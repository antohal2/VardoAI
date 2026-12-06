#!/usr/bin/env python3
"""Read back the synthetic TextEdit race, preserve a sibling, then test rename.
Only accepts this probe's fresh base-check ledger; never a production helper.
"""
import ctypes
import datetime
import hashlib
import json
import os
from pathlib import Path
import sys
import subprocess

root = Path(sys.argv[1]).resolve()
assert root.name == 'gui' and root.parent.name == 'research'
p = root / 'source.txt'
events = root / 'events.jsonl'
base = json.loads(events.read_text().splitlines()[0])
assert base['event'] == 'BASE_CHECK_BEFORE_EDITOR_SAVE' and base['path'] == str(p)
assert 'B055 SYNTHETIC DOCUMENT' in base['text']

def record(event, **extra):
    s = p.stat()
    row = dict(event=event, time=datetime.datetime.now().astimezone().isoformat(),
               sha256=hashlib.sha256(p.read_bytes()).hexdigest(), text=p.read_text(),
               inode=s.st_ino, dev=s.st_dev, mode=oct(s.st_mode), mtime_ns=s.st_mtime_ns,
               xattrs=subprocess.check_output(['xattr', '-lx', str(p)], text=True), **extra)
    with events.open('a') as f:
        f.write(json.dumps(row) + '\n')
    print(json.dumps(row, indent=2))

if sys.argv[2] == 'safe':
    assert len(events.read_text().splitlines()) == 1, 'fresh run only'
    external = p.read_bytes()
    assert b'EXTERNAL revision B' in external
    assert hashlib.sha256(external).hexdigest() != base['sha256']
    record('TEXTEDIT_SAVE_READBACK')
    with (root / 'external-B.saved-copy.txt').open('xb') as f:
        f.write(external)
    proposed = b'B055 SYNTHETIC DOCUMENT - proposed separate revision C\nBased on A, not on the external TextEdit revision B.\n'
    with (root / 'proposed-C.txt').open('xb') as f:
        f.write(proposed)
        f.flush()
        os.fsync(f.fileno())
    record('STALE_EXPECTED_REVISION_REJECTED', expected_sha256=base['sha256'],
           outcome='REVISION_CONFLICT; separate proposed-C.txt retained; no overwrite dispatched')
    lib = ctypes.CDLL(None, use_errno=True)
    rc = lib.renamex_np(os.fsencode(root / 'proposed-C.txt'), os.fsencode(p), 4)
    error = ctypes.get_errno()
    assert rc == -1 and error == 17
    assert p.read_bytes() == external and (root / 'proposed-C.txt').read_bytes() == proposed
    record('RENAME_EXCL_OCCUPIED_REFUSED', rc=rc, errno=error)
elif sys.argv[2] == 'negative':
    assert json.loads(events.read_text().splitlines()[-1])['event'] == 'RENAME_EXCL_OCCUPIED_REFUSED'
    assert p.read_bytes() == (root / 'external-B.saved-copy.txt').read_bytes()
    with (root / 'unsafe-stage.txt').open('xb') as f:
        f.write(b'B055 SYNTHETIC NEGATIVE CONTROL - unconditional rename\nSTALE revision C overwrote the name holding external B.\nB retained only in external-B.saved-copy.txt by the research harness.\n')
        f.flush()
        os.fsync(f.fileno())
    record('BEFORE_UNCONDITIONAL_RENAME', expected_sha256=base['sha256'])
    os.replace(root / 'unsafe-stage.txt', p)
    record('AFTER_UNCONDITIONAL_RENAME', outcome='negative control: stale check did not condition rename')
else:
    raise SystemExit('safe | negative')
