// Offline verification only: never launch the app, invoke tools, or replay a Run.
import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {DatabaseSync} from 'node:sqlite';
const sha=x=>createHash('sha256').update(x).digest('hex');
const [initial,retry,out]=process.argv.slice(2);if(!out)throw Error('Usage: node tests/qa05-integration-readback.mjs first-root mcp-retry-root new-output.json');
const initialSummary=JSON.parse(await fs.readFile(path.join(initial,'summary.json'))),retrySummary=JSON.parse(await fs.readFile(path.join(retry,'summary.json')));
assert.equal(initialSummary.before,retrySummary.before);assert.equal(sha(await fs.readFile(initialSummary.archive)),initialSummary.before);
const chosen=initialSummary.results.filter(r=>r.family!=='mcp').concat(retrySummary.results.filter(r=>r.family==='mcp'));assert.equal(chosen.length,5);assert.equal(new Set(chosen.map(r=>r.family)).size,5);const verified=[];
for(const r of chosen){assert.equal(r.code,0);const bytes=await fs.readFile(r.output),e=JSON.parse(bytes);const dbpath=e.dbpath??path.join(e.profile??path.join(e.root,'profile'),'vardo.sqlite'),db=new DatabaseSync(dbpath,{readOnly:true});
 try{
  assert.equal(db.prepare('pragma quick_check').get().quick_check,'ok');const events=db.prepare('select run,type,detail from events order by seq').all(),runs=db.prepare('select * from runs').all();
  const captured=e.receipts??e.records??e.journal??[];
  for(const row of captured)assert.ok(events.some(actual=>actual.run===row.run&&actual.type===row.type&&actual.detail===row.detail),'durable event differs');
  const invocations=events.filter(x=>/:(ModuleInvocation|MCPInvocation)$/.test(x.type)).map(x=>({...x,payload:JSON.parse(x.detail)}));
  for(const x of invocations){assert.equal(sha(JSON.stringify(x.payload.action)),x.payload.actionDigest);assert.ok(runs.some(run=>run.id===x.run));assert.equal(x.payload.runId??x.payload.action.context?.runId,x.run)}
  const successful=events.filter(x=>/:Receipt$|:MCPReceipt$/.test(x.type)).map(x=>({...x,payload:JSON.parse(x.detail)})).filter(x=>x.payload.outcome==='succeeded');
  for(const x of successful.filter(x=>x.payload.actionDigest))assert.ok(invocations.some(i=>i.run===x.run&&i.payload.actionDigest===x.payload.actionDigest),'success lacks bound invocation');
  const files=[];
  if(r.family==='sdk'){const f=path.join(e.root,'Synthetic/preserved.txt');assert.equal(await fs.readFile(f,'utf8'),'Files still works');files.push({path:f,sha256:sha(await fs.readFile(f))})}
  if(r.family==='background'){
   const occurrences=db.prepare('select * from schedule_occurrences').all();assert.equal(occurrences.length,1);assert.equal(occurrences[0].state,'succeeded');const run=runs.find(x=>x.id===occurrences[0].runId);assert.ok(run);assert.equal(db.prepare('select count(*) n from run_dialog_bindings where run=?').get(run.id).n,0);const active=db.prepare('select c.origin from dialog_selection s join dialogs d on d.id=s.dialog join local_connections c on c.id=d.connection where s.project=?').get(run.folder);assert.equal(active.origin,'http://127.0.0.1:65534');const bytes=await fs.readFile(run.result);assert.ok(successful.some(x=>x.run===run.id&&x.payload.detail?.sha256===sha(bytes)));assert.equal(e.requests.length,2);files.push({path:run.result,sha256:sha(bytes),scheduleRunNoDialogBinding:true,activeDialogOrigin:active.origin});
  }
  if(r.family==='interactive'){
   assert.equal(e.runs.length,2);assert.equal(e.wire.length,14);assert.equal(e.worker.filter(x=>x.tool==='execute_command').length,2);
   for(const q of e.wire){assert.equal(sha(q.body),q.bodySHA256);assert.equal(Buffer.from(q.body).toString('base64'),q.bodyBase64);assert.equal(sha(q.response),q.responseSHA256);assert.equal(q.status,200)}
   for(const item of e.runs){const bytes=await fs.readFile(item.run.result);assert.equal(sha(bytes),item.artifact.sha256);assert.equal(item.artifact.creatorRunId,item.run.id);assert.ok(successful.some(x=>x.run===item.run.id&&x.payload.detail?.sha256===sha(bytes)));assert.equal(db.prepare('select count(*) n from run_dialog_bindings where run=?').get(item.run.id).n,1);files.push({path:item.run.result,sha256:sha(bytes),creator:item.run.id})}
  }
  for(const [f,h]of Object.entries(e.physical??e.resourceHashes??{}))assert.equal(sha(await fs.readFile(path.join(initialSummary.app,'Contents/Resources',f))),h);
  verified.push({family:r.family,status:'PASS_OFFLINE_READBACK',evidence:r.output,evidenceSHA256:sha(bytes),dbpath,integrity:'ok',caseCount:e.cases.length,capturedEventsMatched:captured.length,invocations:invocations.length,successfulReceipts:successful.length,files,providerRequestsThisVerification:0});
 }finally{db.close()}
}
const inventory=JSON.parse(await fs.readFile(path.join(initial,'inventory.json'))),result={status:'PASS_BOUNDED',app:initialSummary.app,archiveSHA256:initialSummary.before,archiveUnchanged:true,originalMCPLog:path.join(initial,'mcp.log'),retryRoot:retry,inventoryCount:inventory.length,directSendHarnesses:inventory.filter(x=>x.directSends),caseCount:verified.reduce((s,x)=>s+x.caseCount,0),verified,limitations:['Synthetic deterministic provider responses, not live inference','Protected MCP credential/model lane not run','OS notification presentation/click, sleep/wake/login/reboot not run','Trusted executable worker is not an OS sandbox','MCP harness original explicit allow/held ask mismatch fixed only in new staged sample','No historical report overwritten; failed attempt retained']};await fs.writeFile(out,JSON.stringify(result,null,2),{flag:'wx'});console.log(JSON.stringify({status:result.status,output:out,caseCount:result.caseCount,inventoryCount:inventory.length,verified:verified.map(x=>({family:x.family,caseCount:x.caseCount,invocations:x.invocations,successfulReceipts:x.successfulReceipts}))}));
