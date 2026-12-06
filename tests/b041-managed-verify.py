#!/usr/bin/env python3
"""Provider-free independent readback; use an untouched packaged capture."""
import hashlib,json,pathlib,sqlite3,sys
E=pathlib.Path(sys.argv[1]).resolve();expected=sys.argv[2];r=json.loads((E/'report.json').read_text());sha=lambda b:hashlib.sha256(b).hexdigest()
assert r['status']=='PASS' and r['archive']==r['archiveAfter']==expected
assert sha((pathlib.Path(r['bundle'])/'Contents/Resources/app.asar').read_bytes())==expected
cases={x['name']:x for x in r['cases']};assert len(cases)==len(r['cases'])
required={'apply-and-idempotent-retry','unauthorized-panel-rejected','two-editors-stale-base','denied','cancel-late-accept','revoke-late-accept','project-isolation','legacy-original-preserved','sigkill-restart-history-retry','explicit-create'}
assert set(cases)==required and all(c['status']=='PASS' for c in cases.values())
db=sqlite3.connect('file:'+str(E/'vardo.sqlite')+'?mode=ro',uri=True);db.row_factory=sqlite3.Row
versions={row['id']:json.loads(row['payload']) for row in db.execute('select * from stage4_document_versions')};docs={row['id']:json.loads(row['payload']) for row in db.execute('select * from stage4_documents')};count=0
for row in db.execute('select * from stage4_managed_text'):
 v=versions[row['version']];receipt=json.loads(row['receipt']);d=docs[row['document']]
 assert sha(row['text'].encode())==v['sha256']==receipt['sha256']
 assert row['document']==v['documentId']==receipt['documentId']==d['id']
 assert row['project']==v['projectId']==receipt['projectId']==d['projectId']==r['project']
 assert receipt['versionId']==v['id'] and receipt['runId']==v['creatorRunId'] and receipt['outcome']=='succeeded'
 assert receipt['parentVersionId']==v['parentVersionId']
 if v['parentVersionId']:assert receipt['baseSHA256']==versions[v['parentVersionId']]['sha256']
 event=db.execute("select e.detail from events e join runs r on r.id=e.run where e.run=? and e.type='managed:Receipt' and r.folder=?",(v['creatorRunId'],r['project'])).fetchall();assert len(event)==1 and event[0]['detail']==row['receipt']
 action=json.loads(db.execute("select detail from events where run=? and type='managed:Action'",(v['creatorRunId'],)).fetchone()[0]);assert action['actionDigest']==receipt['actionDigest'];digest=action.pop('actionDigest');assert sha(json.dumps(action,ensure_ascii=False,separators=(',',':')).encode())==digest
 command=db.execute('select * from stage4_managed_commands where project=? and id=?',(r['project'],receipt['commandId'])).fetchone();assert command['version']==v['id'] and command['document']==d['id'];count+=1
assert count==4
managed=r['documentId'];assert len([v for v in versions.values() if v['documentId']==managed])==3
assert docs[managed]['headVersionId']==cases['two-editors-stale-base']['otherVersion']['id']
dr=json.loads(db.execute('select payload from stage4_document_drafts where id=?',(cases['two-editors-stale-base']['preserved']['id'],)).fetchone()[0]);assert dr['text']==cases['two-editors-stale-base']['preserved']['text'] and dr['state'] in ('editing','conflict')
for p in [E/'original.md',pathlib.Path(r['source'])]:assert sha(p.read_bytes())==r['originalSHA']
legacy=cases['legacy-original-preserved']
for filename,version in [('legacy-initial.md',legacy['legacyInitial']),('legacy-edition.md',legacy['published'])]:
 assert sha((E/filename).read_bytes())==version['sha256'];assert sha(pathlib.Path(version['path']).read_bytes())==version['sha256']
for s in r['screenshots']:assert sha((E/pathlib.Path(s['file']).name).read_bytes())==s['sha256']
assert 'Вы отклонили изменение. Черновик сохранён.' in (E/'07-denied.aria.yml').read_text()
assert 'Изменение отменено. Черновик сохранён.' in (E/'08-cancelled.aria.yml').read_text()
all_native=[]
for file in r['observations']:
 o=json.loads((E/pathlib.Path(file).name).read_text());all_native+=o['native'];assert not [q for q in o['probe']['fetch'] if q.get('method')=='POST']
assert any(x['title']=='Применить редакцию' and not x['first'] and x['response']==0 for x in all_native)
assert any(x['title']=='Применить редакцию' and not x['first'] and x['response']==1 for x in all_native)
assert any(x['title']=='Создать управляемый документ' and not x['first'] and x['response']==1 for x in all_native)
print(json.dumps(dict(status='PASS',archive=expected,cases=len(cases),managedVersions=count,screenshots=len(r['screenshots']),receiptBinding='SQLite text/version/project/document/parent/command/action/run/event checked',originalSHA=r['originalSHA'],newProviderRequests=0,native='captured synthetic answers; actual AppKit operator gate separate'),ensure_ascii=False,indent=2))
