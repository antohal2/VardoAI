#!/usr/bin/env python3
"""Capture installed SDK declarations/man page with hashes, not an API-absence proof."""
import datetime
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
from typing import Any

out = Path(sys.argv[1]).resolve()
out.mkdir(exist_ok=False)
sdk = Path(subprocess.check_output(['xcrun', '--show-sdk-path'], text=True).strip())
headers = [
    'usr/include/sys/stdio.h', 'usr/include/sys/attr.h', 'usr/include/sys/fcntl.h',
    'System/Library/Frameworks/Foundation.framework/Headers/NSFileCoordinator.h',
    'System/Library/Frameworks/Foundation.framework/Headers/NSFilePresenter.h',
    'System/Library/Frameworks/Foundation.framework/Headers/NSFileManager.h',
    'System/Library/Frameworks/Foundation.framework/Headers/NSFileVersion.h',
    'System/Library/Frameworks/Foundation.framework/Headers/NSURL.h',
    'System/Library/Frameworks/AppKit.framework/Headers/NSDocument.h',
]
pattern = re.compile(r'RENAME_|rename(?:at)?x_np|GEN_COUNT|DOCUMENT_ID|F_(?:SET|GET)LEASE|GenerationIdentifier|DocumentIdentifier|FileContentIdentifier|FileIdentifierKey|replaceItemAtURL|persistentIdentifier|addVersionOfItem|versionOfItem|relinquishPresentedItemToWriter|savePresentedItemChanges|WritingForMerging|fileModificationDate|autosavesInPlace')
result: dict[str, Any] = dict(observed_at=datetime.datetime.now().astimezone().isoformat(), sdk=str(sdk),
              sdk_version=subprocess.check_output(['xcrun', '--show-sdk-version'], text=True).strip(),
              pattern=pattern.pattern, files=[])
for name in headers:
    p = sdk / name
    data = p.read_bytes()
    result['files'].append(dict(path=name, sha256=hashlib.sha256(data).hexdigest(),
                               matches=[dict(line=i, text=s) for i, s in enumerate(data.decode().splitlines(), 1)
                                        if pattern.search(s)]))
(out / 'sdk-index.json').write_text(json.dumps(result, indent=2) + '\n')
r = subprocess.run(['man', '2', 'renamex_np'], capture_output=True, check=True)
text = subprocess.run(['col', '-b'], input=r.stdout, capture_output=True, check=True).stdout
(out / 'rename-man.txt').write_bytes(text)
print(json.dumps(dict(output=str(out), headers=len(headers), sdk=result['sdk_version'])))
