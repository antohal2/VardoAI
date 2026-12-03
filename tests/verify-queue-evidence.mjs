// Read-only independent saved-evidence check. Sends no provider requests and
// starts no commands or Electron app. Fails if package/source/profile changed.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
const sha=b=>createHash('sha256').update(b).digest('hex');
const evidencePath=process.argv[2]??'docs/reports/B027_PACKAGED_EVIDENCE.json',e=JSON.parse(await fs.readFile(evidencePath)),evidenceHash=sha(await fs.readFile(evidencePath));
assert.equal(e.status,'PASS');assert.equal(e.caseCount,e.cases.length);
assert.equal(sha(await fs.readFile(path.join(path.dirname(e.executablePath),'../Resources/app.asar'))),e.archiveHash);
for(const [file,hash]of Object.entries(e.packaged))assert.equal(sha(await fs.readFile(file)),hash,file);
const db=new DatabaseSync(path.join(e.root,'profile/vardo.sqlite'),{readOnly:true});
try{
 assert.equal(db.prepare('pragma quick_check').get().quick_check,'ok');assert.equal(db.prepare('pragma foreign_key_check').all().length,0);
 const runs=db.prepare('select * from runs').all().map(r=>({...r})),events=db.prepare("select * from events where type like 'queue:%'").all().map(r=>({...r}));assert.deepEqual(runs,e.durable.runs);assert.deepEqual(events,e.durable.events);assert.equal(db.prepare("select value from preferences where key='parallelLimit'").get().value,4);
 const trace=(await fs.readFile(path.join(e.root,'process-trace.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);assert.deepEqual(trace,e.trace);
 for(const m of e.measures){let active=0,peak=0;for(const x of [...trace].filter(x=>x.marker.startsWith('limit-'+m.limit+'-')).sort((a,b)=>a.at-b.at||(a.kind==='end'?-1:1))){active+=x.kind==='start'?1:-1;peak=Math.max(peak,active)}assert.equal(peak,m.limit);assert.equal(active,0)}
 for(const c of e.cases.filter(c=>c.label.startsWith('queued-'))){assert.equal(db.prepare("select count(*) as n from events where run=? and type='terminal:ModuleInvocation'").get(c.runId).n,0);assert.ok(!trace.some(x=>x.marker==='blocked-'+c.label.split('-')[1]))}
 const ai=e.cases.find(c=>c.label.startsWith('overlapping-provider')).runs;
 for(const r of ai){const bytes=await fs.readFile(r.result),hash=sha(bytes),receipts=db.prepare("select detail from events where run=? and type='v1:Receipt'").all(r.id).map(x=>JSON.parse(x.detail));assert.ok(receipts.some(x=>x.outcome==='succeeded'&&x.detail.path===r.result&&x.detail.sha256===hash));assert.equal(r.status,'Завершено')}
 for(const pid of new Set(trace.filter(x=>x.kind==='start').map(x=>x.pid)))assert.throws(()=>process.kill(pid,0),{code:'ESRCH'});
 console.log(JSON.stringify({status:'PASS',kind:'independent-read-only-B027-evidence',evidenceHash,archiveHash:e.archiveHash,cases:e.caseCount,runs:runs.length,queueEvents:events.length,fixturePIDs:new Set(trace.filter(x=>x.kind==='start').map(x=>x.pid)).size,newProviderRequests:0}));
}finally{db.close()}
