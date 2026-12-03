// Provider-free independent readback. A gap report can be verified without PASS.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
const file=await fs.realpath(process.argv[2]),bytes=await fs.readFile(file),r=JSON.parse(bytes),sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(sha(await fs.readFile(r.archive)),r.archiveBefore);assert.equal(r.archiveBefore,r.archiveAfter);
const results=[];
for(const c of r.cases){
 const db=new DatabaseSync(c.filename,{readOnly:true});
 try{
  assert.equal(db.prepare('pragma quick_check').get().quick_check,'ok');
  const actions=db.prepare('select * from background_approvals order by rowid').all(),occurrences=db.prepare('select * from schedule_occurrences order by rowid').all();
  for(const a of actions){assert.equal(sha(a.payload),a.digest);const p=JSON.parse(a.payload),o=occurrences.find(o=>o.id===a.occurrenceId);assert.ok(o);assert.equal(o.projectId,c.project);assert.equal(o.runId,p.runId);assert.equal(p.model,r.model)}
  const p=c.observations;
  if(c.gap==='READ_ASK_OPT_IN_REJECTED'){
   assert.equal(c.status,'FAIL');assert.ok(c.error.includes('BACKGROUND_READ_APPROVAL_REQUIRED'));assert.deepEqual(p.opens,[]);assert.deepEqual(p.native,[]);assert.deepEqual(p.wire,[]);assert.deepEqual(actions,[]);assert.deepEqual(occurrences,[]);assert.deepEqual(await fs.readdir(c.project),['source.txt']);results.push({mode:c.mode,status:'GAP_CONFIRMED',zeroProtectedOpens:true,zeroProviderRequests:true});continue;
  }
  assert.equal(c.status,'PASS','cannot promote a failed/incomplete scenario');assert.ok(c.checkpoint);assert.equal(c.beforeConsent.opens.length+c.beforeConsent.native.length,0);assert.equal(c.beforeConsent.wire.length,0);assert.equal(c.queue.jobs.length,0);assert.equal(c.queue.locks,0);
  if(c.mode==='accept'){
   const b=await fs.readFile(c.independentArtifact.path),st=await fs.stat(c.independentArtifact.path);assert.equal(sha(b),c.independentArtifact.sha256);assert.equal(String(st.dev),c.independentArtifact.dev);assert.equal(String(st.ino),c.independentArtifact.ino);assert.ok(b.toString().includes(c.marker));assert.equal(p.wire.length,2);
   for(const e of p.wire){assert.equal(sha(e.body),e.requestSHA256);assert.equal(JSON.parse(e.body).model,r.model);assert.equal(e.status,200);assert.ok(e.body.includes(c.marker))}
   const receipts=db.prepare("select detail from events where run=? and type like '%:Receipt'").all(c.runId).map(e=>JSON.parse(e.detail));assert.ok(receipts.some(e=>e.outcome==='succeeded'&&e.detail?.sha256===sha(b)));assert.equal(actions.find(a=>a.id===c.output.id).state,'succeeded');
  }else{
   assert.deepEqual(p.opens,[]);assert.deepEqual(p.native,[]);assert.deepEqual(p.wire,[]);assert.deepEqual(await fs.readdir(c.project),['source.txt']);assert.ok(!actions.some(a=>a.state==='succeeded'));
   const a=actions.find(a=>a.id===c.checkpoint.id);assert.ok(a);assert.ok(['denied','cancelled','invalidated'].includes(a.state));if(c.mode==='expiry')assert.equal(a.reason,'DEADLINE_EXPIRED');
  }
  results.push({mode:c.mode,status:'VERIFIED'});
 }finally{db.close()}
}
const required=['accept','denial','revoke','expiry','cancellation-late','restart'];
const full=r.status==='PASS'&&required.every(m=>results.some(c=>c.mode===m&&c.status==='VERIFIED'));
console.log(JSON.stringify({status:full?'PASS_FULL_MATRIX':r.status==='FAIL'?'HISTORICAL_GAP_VERIFIED':'PARTIAL_MATRIX_VERIFIED',report:file,reportSHA256:sha(bytes),newProviderRequests:0,results,notRun:r.notRun},null,2));
if(process.argv.includes('--require-full'))assert.ok(full,'complete six-case matrix required');
