// Real packaged runtime; use after verify-installed-model-evidence, which expects the original DB.
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import {DatabaseSync} from 'node:sqlite';
import {_electron} from 'playwright-core';
const [input,out]=process.argv.slice(2);assert.ok(path.isAbsolute(input)&&path.isAbsolute(out));
const moduleEvidence=JSON.parse(await fs.readFile(input));assert.equal(moduleEvidence.status,'PASS');
const {executablePath,model,root,profile,project,installation}=moduleEvidence;
const scratch=await fs.realpath(path.join(os.homedir(),'.hermes/cache/scratch'));
assert.ok((await fs.realpath(root)).startsWith(path.join(scratch,'installed-model-live-')));assert.equal(await fs.realpath(profile),path.join(root,'profile'));assert.equal(await fs.realpath(project),path.join(root,'Project'));
const archive=path.resolve(path.dirname(executablePath),'../Resources/app.asar'),sha=b=>createHash('sha256').update(b).digest('hex'),archiveHash=sha(await fs.readFile(archive));assert.equal(archiveHash,moduleEvidence.archiveHash);
const dbpath=path.join(profile,'vardo.sqlite'),projectRows=[],wire=[],checks=[];let app,w,runtime,error;
const dbRead=fn=>{const db=new DatabaseSync(dbpath,{readOnly:true});db.exec('pragma busy_timeout=2000');try{return JSON.parse(JSON.stringify(fn(db)))}finally{db.close()}};
const oldRuns=()=>dbRead(db=>db.prepare('select * from runs order by created').all()).filter(r=>moduleEvidence.durable.some(o=>o.id===r.id));
const oldJournal=()=>dbRead(db=>db.prepare('select run,type,detail from events order by seq').all()).filter(r=>moduleEvidence.durable.some(o=>o.id===r.run));
const events=id=>dbRead(db=>db.prepare('select type,detail from events where run=? order by seq').all(id)).map(e=>({...JSON.parse(e.detail),eventType:e.type}));
const start=async()=>{
 app=await _electron.launch({executablePath,args:['--user-data-dir='+profile],timeout:30000});
 w=await wait(()=>app.windows().find(p=>p.url().endsWith('index.html')),'main');
 runtime=await app.evaluate(({app,dialog},project)=>{
  const p=globalThis.__boundaries={pick:project,requests:[],fault:null};
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[p.pick]});dialog.showMessageBox=async()=>({response:1});
  const original=globalThis.fetch;globalThis.fetch=async(url,options)=>{
   const target=String(url),body=options?.body??null,record={target,body,destination:p.fault&&body?p.fault:target};
   if(body||!target.startsWith('http://127.0.0.1:1234/v1/'))p.requests.push(record);
   if(!target.startsWith('http://127.0.0.1:1234/v1/'))throw Error('Non-local destination forbidden by acceptance harness');
   try{const r=await original(record.destination,options);record.status=r.status;if(body)record.response=await r.clone().text();return r}catch(e){record.error=e.cause?.code??e.code??e.message;throw e;}
  };
  const db=new (process.getBuiltinModule('node:sqlite').DatabaseSync)(':memory:');try{return {app:app.getVersion(),electron:process.versions.electron,node:process.versions.node,sqlite:db.prepare('select sqlite_version() as v').get().v}}finally{db.close()}
 },project);
 await wait(async()=>{try{return await state()}catch{return null}},'state');
};
const state=()=>w.evaluate(()=>window.vardo.state());
async function wait(fn,label,ms=20000){const end=Date.now()+ms;while(Date.now()<end){const r=await fn();if(r)return r;await new Promise(r=>setTimeout(r,40))}throw Error('Deadline: '+label)}
const close=async()=>{if(app){await app.close();app=null}};
const collect=async()=>{const r=await app.evaluate(()=>globalThis.__boundaries.requests.splice(0));wire.push(...r);return r;};
const sources=async()=>{await w.locator('#sourceFile').fill('source.txt');await w.locator('#addSource').click();await wait(async()=>(await state()).project.sources.some(x=>x.file==='source.txt'&&x.enabled),'source enabled')};
async function submit(label,expected='Завершено'){
 await w.locator('#file').fill('source.txt');await w.locator('#prompt').fill(label);
 const previous=new Set((await state()).runs.map(r=>r.id));await w.locator('#send').click();
 const r=await wait(async()=>{const s=await state();return !s.busy&&s.runs.find(x=>!previous.has(x.id)&&['Завершено','Ошибка','Остановлено','Отклонено','Неполный ответ · файл не создан'].includes(x.status))},label,140000);
 assert.equal(r.status,expected,JSON.stringify(r));return r;
}
try{
 assert.deepEqual(oldRuns(),moduleEvidence.durable);assert.deepEqual(oldJournal(),moduleEvidence.journal);
 await start();let s=await state();assert.equal(s.folder,project);assert.equal(s.project.connection.id,model);
 const installed=s.modules.find(x=>x.id===installation.id);assert.deepEqual(installed.origin,installation.origin);assert.equal(installed.revision,installation.revision);assert.equal(installed.installationId,installation.installationId);assert.equal(installed.state,'installed_disabled');assert.deepEqual(s.moduleModel,[]);
 for(const a of moduleEvidence.runs){const restored=s.runs.find(x=>x.id===a.run.id);assert.equal(restored?.status,'Завершено');assert.equal(restored.result,a.run.result);assert.equal(restored.artifacts[0].sha256,a.artifact.sha256);assert.equal(sha(await fs.readFile(restored.result)),a.artifact.sha256)}
 assert.deepEqual(await collect(),[]);assert.deepEqual(oldRuns(),moduleEvidence.durable);assert.deepEqual(oldJournal(),moduleEvidence.journal);
 checks.push({label:'module-installation-results-runs-and-receipts-persist-after-restart',revision:installed.revision,runIds:moduleEvidence.runs.map(r=>r.run.id)});
 await w.locator('#installPanel summary').click();await w.locator('#installedModules button').filter({hasText:'Активировать для модели'}).click();await wait(async()=>(await state()).moduleModel.some(x=>x.id===installed.id&&x.state==='ready'),'fresh activation');
 await close();await start();s=await state();assert.equal(s.modules.find(x=>x.id===installed.id).state,'installed_disabled');assert.deepEqual(s.moduleModel,[]);assert.deepEqual(await collect(),[]);
 checks.push({label:'active-module-does-not-regain-activation-after-second-restart',revision:installed.revision});
 if(process.argv[4]!=='--restart-only'){
 const folders=['A','B'].map(x=>path.join(root,'Isolation-'+x)),markers=folders.map(()=>`SYNTHETIC_OWN_${randomUUID().replaceAll('-','')}`);
 for(const [i,folder] of folders.entries()){
  await fs.mkdir(folder);await fs.writeFile(path.join(folder,'source.txt'),markers[i]+'\n');
  await app.evaluate((_,p)=>{globalThis.__boundaries.pick=p},folder);await w.locator('#choose').click();await wait(async()=>(await state()).folder===folder,'project');
  await w.locator('#reload').click();await w.locator('#model').selectOption(model);await wait(async()=>(await state()).project.connection?.id===model,'model');await sources();
  const r=await submit('Call files_read for source.txt exactly once. Then return only a Markdown heading containing the marker from the actual tool result.');
  const trace=await collect();assert.equal(trace.length,2);for(const q of trace){assert.equal(q.status,200);assert.equal(q.target,q.destination);assert.ok(q.body.includes(markers[i]));assert.ok(!q.body.includes(markers[1-i]));assert.equal(JSON.parse(q.body).model,model);q.bodySHA256=sha(q.body);q.bodyBase64=Buffer.from(q.body).toString('base64');q.responseSHA256=sha(q.response)}
  const first=JSON.parse(trace[0].response).choices[0],last=JSON.parse(trace[1].response).choices[0];assert.equal(first.finish_reason,'tool_calls');assert.equal(last.finish_reason,'stop');assert.equal(first.message.tool_calls.length,1);const call=first.message.tool_calls[0];assert.equal(call.function.name,'files_read');assert.deepEqual(JSON.parse(call.function.arguments),{path:'source.txt'});
  const item=JSON.parse(trace[1].body).messages.find(x=>x.role==='tool');assert.equal(item.tool_call_id,call.id);assert.equal(JSON.parse(item.content).text,markers[i]+'\n');
  const b=await fs.readFile(r.result,'utf8'),j=events(r.id),write=j.find(x=>x.kind==='ToolInvocation'&&x.tool==='files_create_markdown');assert.equal(path.dirname(r.result),folder);assert.ok(b.includes(markers[i])&&!b.includes(markers[1-i]));assert.ok(j.some(x=>x.kind==='Receipt'&&x.invocationId===write.invocationId&&x.outcome==='succeeded'&&x.detail.sha256===sha(b)));
  assert.ok((await state()).runs.every(x=>x.folder===folder));projectRows.push({id:r.id,folder,marker:markers[i],foreignMarker:markers[1-i],callId:call.id,writeInvocation:write.invocationId,result:r.result,sha256:sha(b)});
 }
 checks.push({label:'two-synthetic-projects-four-real-wire-calls',runs:projectRows.map(r=>r.id)});
 // Do not stop or reconfigure the shared LM Studio service. Emulate an outage only
 // for this synthetic app POST, with real TCP refusal instead of a provider reply.
 const server=net.createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;await new Promise(r=>server.close(r));
 await app.evaluate((_,url)=>{globalThis.__boundaries.fault=url},`http://127.0.0.1:${port}/v1/chat/completions`);
 const off=await submit('Synthetic offline probe; do not write without a completed response.','Ошибка');
 assert.match(off.result,/LM Studio unavailable/);const attempted=await collect();assert.equal(attempted.length,1);assert.equal(attempted[0].target,'http://127.0.0.1:1234/v1/chat/completions');assert.equal(attempted[0].error,'ECONNREFUSED');assert.ok(!events(off.id).some(x=>x.tool==='files_create_markdown'||x.kind==='Artifact'));assert.ok(!(await fs.readdir(folders[1])).some(n=>n.includes(off.id)));
 checks.push({label:'local-transport-fault-no-fallback-attempt-and-no-write',id:off.id,actualSocketFailure:attempted[0].error,uiResult:off.result});
 }
 assert.deepEqual(oldRuns(),moduleEvidence.durable);assert.deepEqual(oldJournal(),moduleEvidence.journal);assert.equal(dbRead(db=>db.prepare('pragma quick_check').get().quick_check),'ok');
}catch(e){error=e.stack;process.exitCode=1;console.error(e)}finally{
 if(app){await collect().catch(()=>{});await close()}
 assert.equal(sha(await fs.readFile(archive)),archiveHash);
 await fs.writeFile(out,JSON.stringify({status:error?'FAIL':'PASS',error,input,archiveHash,executablePath,profile,dbpath,model,runtime,checks,projectRows,wire,scope:'native answers synthetic; provider forwarded unchanged for live; offline changes only destination for one TCP fault'},null,2)+'\n');console.log(JSON.stringify({status:error?'FAIL':'PASS',out,checks}));
}
