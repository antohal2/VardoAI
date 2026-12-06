#!/usr/bin/env python3
"""Independent readback of this task's persisted research evidence.
Does not re-run GUI/native experiments or infer product acceptance from counters.
Usage: verify.py EVIDENCE_ROOT NEW_OUTPUT_JSON
"""
import hashlib
import json
from pathlib import Path
import struct
import subprocess
import sys

repo = Path(__file__).resolve().parents[2]
e = Path(sys.argv[1]).resolve()
out = Path(sys.argv[2]).resolve()
assert not out.exists()
base = 'd5c809ce058d5d8bc3700df321b7980cd1d63dff'
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
load = lambda p: json.loads(p.read_text())
r = e / 'research'
summary = load(r / 'native-04/summary.json')
cases = {c['name']: c for c in summary['cases']}
expected = ['coordinated-two-editors', 'coordinator-vim-negative', 'presenter-dirty-buffer',
            'cancel-eof', 'kill-before-rename', 'rename-ordinary', 'rename-swap', 'rename-excl',
            'rename-seclude', 'foundation-replacement-metadata', 'document-versions']
assert set(cases) == set(expected) and len(cases) == len(summary['cases'])
env = load(r / 'native-04/environment.json')
for name, digest in env['sources'].items():
    assert sha(repo / name) == digest, name
build = load(r / 'native-04/build.json')
assert build['rc'] == 0 and not build['stderr']
assert cases['coordinated-two-editors']['after']['text'] == 'PROPOSAL A\n'
assert any(x['event'] == 'REVISION_CONFLICT' for x in cases['coordinated-two-editors']['B'])
assert cases['coordinator-vim-negative']['external']['text'] == 'EXTERNAL VIM B\n'
assert cases['coordinator-vim-negative']['after']['text'] == 'PROPOSAL A\n'
assert cases['presenter-dirty-buffer']['after']['text'] == 'PROPOSAL B\n'
assert cases['rename-excl']['after']['text'] == 'EXTERNAL ATOMIC B\n'
assert cases['rename-swap']['stage_text'] == 'EXTERNAL ATOMIC B\n'
for name in ['cancel-eof', 'kill-before-rename']:
    assert cases[name]['before'] == cases[name]['after']
assert cases['foundation-replacement-metadata']['backup']['text'] == 'EXTERNAL B\n'
assert cases['document-versions']['changed']['events'][-1]['text'] == 'EXTERNAL VERSION B\n'
assert cases['document-versions']['reopened']['events'][-1]['text'] == 'BASE A\n'

# Compare hashes/bytes on disk, not just status strings in summary.json.
for name, c in cases.items():
    if 'after' in c:
        p = r / 'native-04' / name / 'source.txt'
        assert sha(p) == c['after']['revision'] and p.read_text() == c['after']['text']
assert (r / 'native-04/document-versions/external-B.saved-copy.txt').read_text() == 'EXTERNAL VERSION B\n'
assert (r / 'native-04/coordinated-two-editors/proposed-B.txt').read_text() == 'PROPOSAL B\n'

gui = [json.loads(s) for s in (r / 'gui/events.jsonl').read_text().splitlines()]
assert [x['event'] for x in gui] == ['BASE_CHECK_BEFORE_EDITOR_SAVE', 'TEXTEDIT_SAVE_READBACK',
    'STALE_EXPECTED_REVISION_REJECTED', 'RENAME_EXCL_OCCUPIED_REFUSED',
    'BEFORE_UNCONDITIONAL_RENAME', 'AFTER_UNCONDITIONAL_RENAME']
assert gui[0]['sha256'] != gui[1]['sha256']
assert all(x['sha256'] == gui[1]['sha256'] for x in gui[2:5])
assert sha(r / 'gui/source.txt') == gui[-1]['sha256']
assert sha(r / 'gui/external-B.saved-copy.txt') == gui[1]['sha256']
assert (r / 'gui/proposed-C.txt').is_file()
images = []
for p in sorted((r / 'gui').glob('*.png')):
    data = p.read_bytes()
    assert data[:8] == b'\x89PNG\r\n\x1a\n'
    width, height = struct.unpack('>II', data[16:24])
    assert width > 100 and height > 100
    images.append(dict(path=str(p.relative_to(e)), width=width, height=height, sha256=sha(p)))
assert len(images) == 5

legacy = load(r / 'b012-fresh/evidence.json')
assert len(legacy['cases']) == 11
crashes = [c for c in legacy['cases'] if c['name'].startswith('crash-')]
assert len(crashes) == 4
assert [c['recovery'] for c in crashes] == ['RESTORED_NO_CLOBBER', 'UNKNOWN_OCCUPIED_PRESERVED',
                                          'UNKNOWN_OCCUPIED_PRESERVED', 'UNKNOWN_CHANGED_CAPTURE_PRESERVED']
original = Path(legacy['scratch'])
copy_checked = 0
if original.exists():
    for p in original.rglob('*'):
        if p.is_file():
            assert sha(p) == sha(r / 'b012-fresh' / p.relative_to(original))
            copy_checked += 1

# Check DoD text is unchanged and no other backlog entry was changed.
old = json.loads(subprocess.check_output(['git', 'show', base + ':docs/backlog.json'], cwd=repo, text=True))
new = load(repo / 'docs/backlog.json')
def task_list(value):
    if isinstance(value, list):
        if any(isinstance(x, dict) and x.get('id') == 'B055' for x in value):
            return value
    if isinstance(value, dict):
        for v in value.values():
            found = task_list(v)
            if found is not None:
                return found
    return None
old_tasks, new_tasks = task_list(old), task_list(new)
assert old_tasks is not None and new_tasks is not None
old_task = next(x for x in old_tasks if x['id'] == 'B055')
new_task = next(x for x in new_tasks if x['id'] == 'B055')
assert old_task['definition_of_done'] == new_task['definition_of_done']
assert new_task['status'] == 'BLOCKED'
assert new_task['research_status'] in ['PASS_LOCAL', 'PASS']
assert [x for x in old_tasks if x['id'] != 'B055'] == [x for x in new_tasks if x['id'] != 'B055']
changed = subprocess.check_output(['git', 'diff', '--name-only', base], cwd=repo, text=True).splitlines()
allowed = {'docs/backlog.json', 'docs/11_BACKLOG.md', 'docs/reports/B055_RESEARCH.md',
           'docs/reports/B055_RESEARCH_EVIDENCE.json'}
assert all(p in allowed or p.startswith('spikes/b055-research/') for p in changed), changed
identity = load(e / 'identity.json')
assert sha(Path(identity['app']) / 'Contents/Resources/app.asar') == identity['asar']

result = dict(result='PASS', product_B055='BLOCKED', native_case_count=len(cases),
              fresh_B012_case_count=len(legacy['cases']), B012_copied_files_checked=copy_checked,
              screenshots=images, gui_event_count=len(gui), DoD_unchanged=True,
              other_backlog_entries_unchanged=True, tracked_change_scope=changed,
              operator_QA_package_asar=identity['asar'],
              sources={str(p.relative_to(repo)):sha(p) for p in sorted((repo / 'spikes/b055-research').glob('*')) if p.is_file()},
              evidence_hashes={str(p.relative_to(e)):sha(p) for p in [r / 'native-04/summary.json',
                   r / 'native-04/environment.json', r / 'native-04/build.json', r / 'b012-fresh/evidence.json',
                   r / 'gui/events.jsonl', r / 'sdk-final/sdk-index.json']})
with out.open('x') as f:
    json.dump(result, f, indent=2)
    f.write('\n')
print(json.dumps(result, indent=2))
