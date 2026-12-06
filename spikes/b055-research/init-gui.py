#!/usr/bin/env python3
"""Create a fresh GUI fixture and record the base BEFORE opening TextEdit.
Parent must be a research directory; refuses any existing gui directory.
"""
import datetime
import hashlib
import json
from pathlib import Path
import plistlib
import subprocess
import sys

root = Path(sys.argv[1]).resolve()
assert root.name == 'gui' and root.parent.name == 'research'
root.mkdir(parents=False, exist_ok=False)
p = root / 'source.txt'
p.write_text('B055 SYNTHETIC DOCUMENT - TextEdit race\n'
             'BASE revision A - checked before external editor saves.\n'
             'No user data. Research only; production overwrite stays disabled.\n')
s = p.stat()
info = plistlib.loads(Path('/System/Applications/TextEdit.app/Contents/Info.plist').read_bytes())
d = dict(event='BASE_CHECK_BEFORE_EDITOR_SAVE', time=datetime.datetime.now().astimezone().isoformat(),
         path=str(p), sha256=hashlib.sha256(p.read_bytes()).hexdigest(), text=p.read_text(),
         inode=s.st_ino, dev=s.st_dev, mode=oct(s.st_mode), mtime_ns=s.st_mtime_ns,
         editor_version=info.get('CFBundleShortVersionString'), editor_build=info.get('CFBundleVersion'),
         macOS=subprocess.check_output(['sw_vers'], text=True))
with (root / 'events.jsonl').open('x') as f:
    f.write(json.dumps(d) + '\n')
print(json.dumps(d, indent=2))
