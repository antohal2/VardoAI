// Independent, provider-free end-of-iteration readback after the packaged restart.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {extractFile,statFile} from '@electron/asar';
const [mainFile,boundariesFile,out]=process.argv.slice(2);assert.ok([mainFile,boundariesFile,out].every(x=>x&&path.isAbsolute(x)));
const sha=b=>createHash('sha256').update(b).digest('hex'),mainBytes=await fs.readFile(mainFile),boundaryBytes=await fs.readFile(boundariesFile),m=JSON.parse(mainBytes),b=JSON.parse(boundaryBytes);
assert.equal(m.status,'PASS');assert.equal(b.status,'PASS');assert.equal(b.executablePath,m.executablePath);assert.equal(b.model,m.model);
const res=path.resolve(path.dirname(m.executablePath),'../Resources'),archive=path.join(res,'app.asar');assert.equal(sha(await fs.readFile(archive)),m.archiveHash);assert.equal(b.archiveHash,m.archiveHash);
for(const [p,h] of Object.entries(m.packaged)){assert.equal(sha(extractFile(archive,p)),h);assert.equal(sha(await fs.readFile(p)),h)}
const helpers=JSON.parse(extractFile(archive,'core/documents-build.json'));
for(const [name,h] of Object.entries(helpers.binaries)){assert.equal(statFile(archive,'core/'+name).unpacked,true);assert.equal(sha(await fs.readFile(path.join(res,'app.asar.unpacked/core',name))),h)}
const db=new DatabaseSync(path.join(m.profile,'vardo.sqlite'),{readOnly:true}),plain=x=>JSON.parse(JSON.stringify(x));
const journal=plain(db.prepare('select run,type,detail from events order by seq').all()),runs=plain(db.prepare('select * from runs order by created').all());assert.equal(db.prepare('pragma quick_check').get().quick_check,'ok');db.close();
const ids=new Set(m.durable.map(r=>r.id));assert.deepEqual(runs.filter(r=>ids.has(r.id)),m.durable);assert.deepEqual(journal.filter(r=>ids.has(r.run)),m.journal);
const getEvents=id=>journal.filter(j=>j.run===id).map(j=>JSON.parse(j.detail));
async function readResult(id,file,expectedHash){
 const e=getEvents(id),row=runs.find(x=>x.id===id);assert.equal(row.status,'Завершено');assert.equal(row.result,file);
 const content=await fs.readFile(file),st=await fs.stat(file),digest=sha(content),art=e.find(x=>x.kind==='Artifact'),write=e.find(x=>x.kind==='ToolInvocation'&&x.tool==='files_create_markdown');
 assert.equal(digest,expectedHash);assert.equal(art.creatorRunId,id);assert.equal(art.sha256,digest);assert.equal(art.identity,`${st.dev}:${st.ino}`);
 const receipt=e.find(x=>x.kind==='Receipt'&&x.invocationId===write.invocationId&&x.outcome==='succeeded');assert.ok(receipt);assert.equal(receipt.detail.path,file);assert.equal(receipt.detail.sha256,digest);return {sha256:digest,path:file,writeInvocation:write.invocationId,receipt:receipt.receiptId};
}
const manifestSchema=m.manifest.tools[0].inputSchema,caseRows=[];let offset=0;
for(const c of m.cases.filter(c=>c.runId)){
 const req=m.wire.slice(offset,offset+c.requests);offset+=c.requests;assert.equal(req.length,c.requests);
 const events=getEvents(c.runId),worker=m.workers.filter(w=>w.context.runId===c.runId),lineages=events.filter(x=>x.kind==='ModelToolResult');
 assert.equal(worker.length,c.effects);assert.equal(lineages.length,c.effects);
 const provider=req.map(q=>{assert.equal(q.url,'http://127.0.0.1:1234/v1/chat/completions');assert.equal(q.status,200);const payload=JSON.parse(q.body);assert.equal(payload.model,m.model);for(const t of payload.tools)assert.deepEqual(t.function.parameters,manifestSchema);const choice=JSON.parse(q.response).choices[0];return {payload,choice,requestSHA256:sha(q.body),responseSHA256:sha(q.response)}});
 if(!c.effects){assert.equal(provider.length,1);assert.equal(provider[0].choice.finish_reason,'tool_calls');assert.ok(!events.some(x=>x.kind==='Artifact'||x.tool==='files_create_markdown'||(x.operationId&&['dispatched','succeeded'].includes(x.outcome))));await assert.rejects(fs.stat(path.join(m.project,`source-result-${c.runId}.md`)),{code:'ENOENT'});caseRows.push({id:c.runId,label:c.label,workerDispatches:0,markdown:false,requests:provider.map(x=>x.requestSHA256)});continue}
 assert.equal(provider.length,lineages.length+1);assert.equal(provider.at(-1).choice.finish_reason,'stop');
 for(const [i,l] of lineages.entries()){
  const [call]=provider[i].choice.message.tool_calls;assert.equal(provider[i].choice.finish_reason,'tool_calls');assert.equal(call.id,l.callId);assert.equal(call.function.name,l.tool);
  const inv=events.find(x=>x.kind==='ModuleInvocation'&&x.actionDigest===l.actionDigest),receipt=events.find(x=>x.operationId===l.operationId&&x.outcome==='succeeded');assert.ok(inv&&receipt);assert.equal(receipt.actionDigest,l.actionDigest);assert.equal(receipt.runId,c.runId);assert.equal(inv.actionDigest,sha(JSON.stringify(inv.action)));assert.equal(inv.action.schemaRevision,l.schemaRevision);assert.equal(inv.action.installationId,m.installation.installationId);
  assert.deepEqual(inv.action.args,JSON.parse(call.function.arguments));assert.equal(worker[i].context.operationId,l.operationId);assert.equal(l.sha256,sha(l.content));assert.deepEqual(JSON.parse(l.content).output,worker[i].result.output);
  assert.ok(provider[i+1].payload.messages.some(x=>x.role==='tool'&&x.tool_call_id===call.id&&x.content===l.content));
 }
 const r=m.runs.find(x=>x.run.id===c.runId);const result=await readResult(c.runId,r.run.result,r.artifact.sha256);assert.ok(r.markdown.startsWith(provider.at(-1).choice.message.content.trim()));
 caseRows.push({id:c.runId,label:c.label,workerDispatches:worker.length,operationIds:lineages.map(x=>x.operationId),requests:provider.map(x=>x.requestSHA256),result});
}
assert.equal(offset,m.wire.length);assert.equal(b.projectRows.length,2);const projects=[];
for(const [i,p] of b.projectRows.entries()){
 const r=await readResult(p.id,p.result,p.sha256);assert.equal(path.dirname(r.path),p.folder);
 for(const q of b.wire.slice(i*2,i*2+2)){assert.equal(sha(q.body),q.bodySHA256);assert.equal(Buffer.from(q.body).toString('base64'),q.bodyBase64);assert.equal(sha(q.response),q.responseSHA256);assert.ok(q.body.includes(p.marker)&&!q.body.includes(p.foreignMarker))}projects.push({id:p.id,...r});
}
assert.equal(b.wire.length,5);const off=b.checks.find(c=>c.actualSocketFailure==='ECONNREFUSED');assert.ok(off);assert.equal(runs.find(r=>r.id===off.id).status,'Ошибка');assert.ok(!getEvents(off.id).some(x=>x.tool==='files_create_markdown'||x.kind==='Artifact'));
const report={status:'PASS',archiveHash:m.archiveHash,moduleEvidenceSHA256:sha(mainBytes),boundariesEvidenceSHA256:sha(boundaryBytes),newProviderRequests:0,caseRows,projects,offlineRun:off.id};await fs.writeFile(out,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:report.status,archiveHash:report.archiveHash,moduleRuns:caseRows.length,projects:projects.length,out}));
