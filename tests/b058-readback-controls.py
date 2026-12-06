#!/usr/bin/env python3
"""Negative controls for offline B058 verifier; originals stay read-only."""
import copy
import importlib.util
import json
from pathlib import Path
import sqlite3
import sys
import tempfile

spec = importlib.util.spec_from_file_location('b058_readback', Path(__file__).with_name('b058-readback.py'))
assert spec is not None and spec.loader is not None
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
root = Path(sys.argv[1]).resolve()
lane = root / 'live-final'
original = json.loads((lane / 'report.json').read_text())
expected = m.sha(root / 'package-final/VardoAI-darwin-arm64/VardoAI.app/Contents/Resources/app.asar')
checks = []

def check(name, change=None, sql=None):
    report = copy.deepcopy(original)
    if change:
        change(report)
    with tempfile.TemporaryDirectory(prefix='readback-control-', dir=root) as directory:
        db_path = None
        if sql:
            db_path = Path(directory) / 'copy.sqlite'
            source = sqlite3.connect('file:' + str(lane / 'vardo.sqlite') + '?mode=ro', uri=True)
            target = sqlite3.connect(db_path)
            source.backup(target)
            target.executescript(sql)
            target.commit()
            target.close()
            source.close()
        rejected = False
        try:
            m.verify_lane(lane, expected, report, db_path)
        except (AssertionError, StopIteration, KeyError):
            rejected = True
        assert rejected == bool(change or sql), name
        checks.append({'name': name, 'status': 'PASS', 'rejected': rejected})

check('unchanged positive')
check('wrong archive', lambda r: r.update(archiveSHA='0' * 64))
check('changed result hash', lambda r: r['outputs'][0].update(sha256='0' * 64))
check('private event body on wire', lambda r: r['wire'][0].update(body=r['wire'][0]['body'] + 'DOC_PRIVATE_B058'))
check('missing provider completion', lambda r: r['wire'].pop())
check('changed PNG hash', lambda r: r['screenshots'][0].update(sha256='0' * 64))
check('removed durable event correlation', sql='DELETE FROM managed_event_deliveries;')
check('expired event deadline rewritten', sql='UPDATE task_dispatches SET deadline=deadline+1;')
check('successful write receipt removed', sql="DELETE FROM events WHERE type='background-v1:Receipt' AND json_extract(detail,'$.outcome')='succeeded';")
print(json.dumps({'status': 'PASS', 'newProviderRequests': 0, 'checks': checks}, ensure_ascii=False, indent=2))
