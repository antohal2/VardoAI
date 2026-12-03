// Read-only evidence verification: no app launch, OS changes or provider requests.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {extractFile} from '@electron/asar';
const file=process.argv[2]??'docs/reports/B032_PACKAGED_EVIDENCE.json',e=JSON.parse(await fs.readFile(file,'utf8')),sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(e.status,'PASS_BOUNDED');assert.equal(e.caseCount,e.cases.length);assert.equal(new Set(e.cases.map(c=>c.label)).size,e.caseCount);assert.equal(e.requestCount,e.requests.length);assert.equal(e.requestCount,2);
assert.equal(e.build.sharedArchiveBefore,e.build.sharedArchiveAfter);assert.equal(sha(await fs.readFile(e.build.sharedArchive)),e.build.sharedArchiveBefore);
const archive=path.join(path.dirname(e.build.executablePath),'../Resources/app.asar');assert.equal(sha(await fs.readFile(archive)),e.archiveHash);
for(const [f,h]of Object.entries(e.packaged)){assert.equal(sha(await fs.readFile(f)),h,'source drift '+f);assert.equal(sha(await fs.readFile(path.join(e.build.root,f))),h,'snapshot drift '+f);assert.equal(sha(extractFile(archive,f)),h,'archive drift '+f)}
const db=new DatabaseSync(e.dbpath,{readOnly:true});
try{
 assert.equal(db.prepare('pragma quick_check').get().quick_check,'ok');assert.equal(db.prepare('select count(*) n from background_lifecycle_bindings').get().n,0,'explicit disable persisted');
 const rows=db.prepare('select * from schedule_occurrences').all();assert.equal(rows.length,1);const o=rows[0];assert.equal(o.state,'succeeded');const run=db.prepare('select * from runs where id=?').get(o.runId);assert.equal(run.folder,o.projectId);assert.equal(run.status,'Завершено');assert.ok(run.folder.startsWith(e.root+'/'));
 const bytes=await fs.readFile(run.result),messages=db.prepare("select detail from events where run=? and type in ('v1:Receipt','v1:ToolInvocation')").all(o.runId).map(r=>JSON.parse(r.detail));const receipts=messages.filter(m=>m.kind==='Receipt'&&m.outcome==='succeeded'&&messages.some(i=>i.kind==='ToolInvocation'&&i.invocationId===m.invocationId&&i.tool==='files_create_markdown'));assert.equal(receipts.length,1);const receipt=receipts[0],invocation=messages.find(m=>m.kind==='ToolInvocation'&&m.invocationId===receipt.invocationId);assert.ok(invocation);assert.equal(receipt.detail.sha256,sha(bytes));
 const writeCase=e.cases.find(c=>c.label==='real-close-hides-windows-real-30s-timer-Core-write');assert.equal(writeCase.path,run.result);assert.equal(writeCase.sha256,sha(bytes));assert.equal(writeCase.timerState.lastEvent.origin,'timer');assert.equal(e.requests[0].model,'fixture');assert.equal(e.requests[1].model,'fixture');assert.deepEqual(e.errors,[]);
 const result={status:'PASS_BOUNDED',evidence:file,evidenceSha256:sha(await fs.readFile(file)),archiveHash:e.archiveHash,caseCount:e.caseCount,verifiedWrites:receipts.length,newProviderRequests:0,quickCheck:'ok'};await fs.writeFile('docs/reports/B032_PACKAGED_VERIFICATION.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{db.close()}
