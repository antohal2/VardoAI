"""Read back only the two recorded synthetic runs; never launch a provider."""
import hashlib
import json
from pathlib import Path
import sqlite3
import sys

summary = json.loads(Path('docs/reports/RELEASE_BACKGROUND.json').read_bytes())
root = Path(summary['root']).resolve(strict=True)
assert root.parent == Path.home() / '.hermes/cache/scratch' and root.name.startswith('background-live-')
sha = lambda b: hashlib.sha256(b).hexdigest()
result = {'archive': summary['archive'], 'method': 'read-only SQLite and file readback; no new run', 'exactProviderWire': 'NOT_CAPTURED; original observer retained only HTTP statuses', 'notificationClick': 'NOT_RUN', 'cases': []}
for case in summary['cases']:
    mode, run = case['mode'], case['occ']['runId']
    assert mode in ('accept', 'revoke')
    db = sqlite3.connect((root / (mode + '-profile') / 'vardo.sqlite').as_uri() + '?mode=ro', uri=True)
    db.row_factory = sqlite3.Row
    checkpoint, = db.execute('select a.* from background_approvals a join schedule_occurrences o on o.id=a.occurrenceId where o.runId=?', (run,))
    events = [dict(row) for row in db.execute('select * from events where run=? order by seq', (run,))]
    db.close()
    payload = json.loads(checkpoint['payload'])
    assert sha(checkpoint['payload'].encode()) == checkpoint['digest']
    dest = Path(case['path']); assert dest.parent == root / mode and payload['preview']['resource'] == str(dest)
    assert sha(payload['preview']['markdown'].encode()) == case['sha256']
    writes = [json.loads(e['detail']) for e in events if e['type']=='background-v1:Receipt' and json.loads(e['detail']).get('outcome')=='succeeded']
    if mode == 'accept':
        data = dest.read_bytes(); assert sha(data)==case['sha256'] and len(writes)==1 and writes[0]['detail']['sha256']==sha(data); text=data.decode()
    else:
        assert not dest.exists() and not dest.is_symlink() and not writes and checkpoint['state']=='invalidated'; text=None
    result['cases'].append(dict(mode=mode,runId=run,checkpoint=dict(checkpoint),events=events,resultText=text,filePresent=dest.exists(),recordedHTTPStatuses=case['requests']))
assert {r['mode'] for r in result['cases']}=={'accept','revoke'}
print(json.dumps(result,ensure_ascii=False,indent=2))
