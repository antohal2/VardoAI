// Offline primary readback only: never launch the app or contact a provider.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
const sha=b=>createHash('sha256').update(b).digest('hex');
const report=path.resolve(process.argv[2]),bytes=await fs.readFile(report),d=JSON.parse(bytes);
assert.equal(d.status,'PASS');assert.equal(d.cases.length,5);assert.equal(d.wire.length,8);assert.equal(d.externalProviderRequests,0);
const archive=path.resolve(path.dirname(d.executablePath),'../Resources/app.asar');assert.equal(sha(await fs.readFile(archive)),d.archiveBefore);assert.equal(d.archiveAfter,d.archiveBefore);
const db=new DatabaseSync(path.join(d.profile,'vardo.sqlite'),{readOnly:true});
const artifacts=[];
try{
 assert.equal(db.prepare('pragma quick_check').get().quick_check,'ok');
 for(const c of d.cases){
  const r=db.prepare('select * from runs where id=?').get(c.run.id);assert.ok(r);assert.equal(r.status,c.run.status);
  const events=db.prepare('select * from events where run=? order by seq').all(r.id).map(e=>({...e,p:JSON.parse(e.detail)}));
  const binding=events.find(e=>e.type==='dialog:binding');assert.ok(binding);assert.ok(JSON.stringify(binding.p).includes(c.dialogId));
  const receipt=events.find(e=>e.type==='v1:Receipt'&&e.p.outcome==='succeeded'&&e.p.detail?.sha256===c.sha256&&e.p.detail?.path===c.artifact.path);assert.ok(receipt);
  const expectedTool=['text-baseline-before-skill-activation','skill-positive-direct-send-result'].includes(c.label)?'files_create_markdown':'files_write_text';assert.ok(events.some(e=>e.type==='v1:ToolInvocation'&&e.p.invocationId===receipt.p.invocationId&&e.p.tool===expectedTool));
  assert.equal(sha(await fs.readFile(c.artifact.path)),c.sha256);artifacts.push({label:c.label,runId:r.id,path:c.artifact.path,sha256:c.sha256});
 }
}finally{db.close()}
for(const q of d.wire){assert.equal(sha(q.raw),q.bodySHA256);assert.deepEqual(JSON.parse(q.raw),q.body);assert.equal(q.body.model,'qa05-context-fixture');assert.equal(q.response.model,q.body.model);assert.equal(new URL(q.url).origin,'http://127.0.0.1:1234')}
const calls=d.wire.flatMap(q=>q.response.choices[0].message.tool_calls??[]),results=d.wire.flatMap(q=>q.body.messages.filter(m=>m.role==='tool'));assert.equal(calls.length,3);assert.equal(results.length,3);for(const call of calls)assert.equal(results.filter(r=>r.tool_call_id===call.id).length,1);
console.log(JSON.stringify({status:'PASS',kind:'offline-SQLite-and-disk-primary-readback',report,reportSHA256:sha(bytes),archiveSHA256:d.archiveBefore,cases:d.cases.length,deterministicRequests:d.wire.length,toolCalls:calls.length,artifacts,newProviderRequests:0},null,2));
