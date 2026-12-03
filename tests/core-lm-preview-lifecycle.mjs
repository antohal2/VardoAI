// B011/B017/B032/B043: run against one existing, immutable packaged app.
// The only provider here is a deterministic fixture, never LM Studio inference.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {_electron} from 'playwright-core';

const [appPath,out]=process.argv.slice(2);
assert.ok(appPath&&out&&path.isAbsolute(appPath)&&path.isAbsolute(out),'Usage: node tests/core-lm-preview-lifecycle.mjs /absolute/VardoAI.app /absolute/evidence.json');
const executablePath=path.join(appPath,'Contents/MacOS/VardoAI'),archive=path.join(appPath,'Contents/Resources/app.asar');
const sha=b=>createHash('sha256').update(b).digest('hex'), archiveHash=sha(await fs.readFile(archive));
const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/vardo-preview-life-'));
const profile=path.join(root,'profile'),project=path.join(root,'Synthetic'),dbPath=path.join(profile,'vardo.sqlite');
await fs.mkdir(project);const sourcePath=path.join(project,'source.txt'),source='CORE_LM_PREVIEW_SYNTHETIC_SOURCE\n';await fs.writeFile(sourcePath,source);
const sourceIdentity=async()=>{const s=await fs.stat(sourcePath);return {dev:s.dev,ino:s.ino,size:s.size,mtimeMs:s.mtimeMs,sha256:sha(await fs.readFile(sourcePath))}};
const originalSource=await sourceIdentity();
const cases=[],provider=[];let app,main,panel,runtime,error;
const wait=async(fn,label)=>{const end=Date.now()+15000;while(Date.now()<end){const result=await fn();if(result)return result;await new Promise(r=>setTimeout(r,40))}throw Error('Timed out: '+label)};
const state=w=>w.evaluate(()=>window.vardo.state());
const runBy=async(w,id)=>(await state(w)).runs.find(r=>r.id===id);
const stateIs=(w,id,status)=>wait(async()=>{const r=await runBy(w,id);return r?.status===status&&r},id+' '+status);
const dbRead=fn=>{const db=new DatabaseSync(dbPath,{readOnly:true});db.exec('pragma busy_timeout=2000');try{return fn(db)}finally{db.close()}};
const events=id=>dbRead(db=>db.prepare('select type,detail from events where run=? order by seq').all(id).map(r=>({type:r.type,data:JSON.parse(r.detail)})));
const runRow=id=>dbRead(db=>({...db.prepare('select * from runs where id=?').get(id)}));
const outputFor=id=>path.join(project,`source-result-${id}.md`);
const noFile=id=>assert.rejects(fs.stat(outputFor(id)),{code:'ENOENT'});
async function launch(){
 app=await _electron.launch({executablePath,args:['--user-data-dir='+profile],timeout:30000});
 main=await wait(()=>app.windows().find(w=>w.url().endsWith('index.html')),'main');
 panel=await wait(()=>app.windows().find(w=>w.url().endsWith('#panel')),'panel');
 runtime=await app.evaluate(({app,dialog},project)=>{
  const require=process.getBuiltinModule('node:module').createRequire(app.getAppPath()+'/package.json');
  const h=globalThis.__previewLife={mode:'success',requests:[],writes:new Set(),release:null};
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[project]});
  dialog.showMessageBox=async()=>({response:1});
  globalThis.fetch=async(url,options)=>{
   if(String(url)==='http://127.0.0.1:1234/v1/models')return Response.json({data:[{id:'preview-lifecycle-fixture'}]});
   if(String(url)!=='http://127.0.0.1:1234/v1/chat/completions')throw Error('Unexpected non-fixture destination');
   const body=JSON.parse(options.body),toolResult=body.messages.some(m=>m.role==='tool');
   h.requests.push({mode:h.mode,toolResult,body});
   if(!toolResult)return Response.json({choices:[{finish_reason:'tool_calls',message:{role:'assistant',content:null,tool_calls:[{id:'preview-fixture-read',type:'function',function:{name:'files_read',arguments:'{"path":"source.txt"}'}}]}}]});
   if(h.mode==='hold')await new Promise((resolve,reject)=>{
    const signal=options.signal;if(signal?.aborted)return reject(signal.reason);
    h.release=()=>{h.release=null;resolve()};signal?.addEventListener('abort',()=>{h.release=null;reject(signal.reason)},{once:true});
   });
   return Response.json({choices:[{finish_reason:h.mode==='length'?'length':'stop',message:{role:'assistant',content:'# Synthetic preview result\nCORE_LM_PREVIEW_SYNTHETIC_SOURCE'}}]});
  };
  const {Store}=require('./desktop/store.cjs'),record=Store.prototype.record;
  Store.prototype.record=function(id,type,detail){
   if(h.mode==='crash'&&type==='v1:ToolInvocation'){const m=JSON.parse(detail);if(m.tool==='files_create_markdown')h.writes.add(m.invocationId)}
   if(h.mode==='crash'&&type==='v1:Receipt'){const m=JSON.parse(detail);if(m.outcome==='succeeded'&&h.writes.has(m.invocationId))process.kill(process.pid,'SIGKILL')}
   return record.apply(this,arguments);
  };
  const db=new (process.getBuiltinModule('node:sqlite').DatabaseSync)(':memory:');
  try{return {version:app.getVersion(),electron:process.versions.electron,node:process.versions.node,chrome:process.versions.chrome,sqlite:db.prepare('select sqlite_version() v').get().v,packaged:app.isPackaged}}finally{db.close()}
 },project);
 assert.equal(runtime.packaged,true);
 await wait(async()=>{try{return await state(main)}catch{return false}},'Core state');
}
const mode=value=>app.evaluate((_,value)=>{globalThis.__previewLife.mode=value},value);
const capture=async()=>provider.push(...await app.evaluate(()=>{const h=globalThis.__previewLife;return h.requests.splice(0)}));
const holding=()=>wait(()=>app.evaluate(()=>typeof globalThis.__previewLife.release==='function'),'pending final provider response');
const present=async(w,id)=>wait(async()=>{const r=await runBy(w,id);return r},'same Run '+id);
async function submit(w,label){
 const prior=(await state(w)).runs[0]?.id;
 await w.locator('#reload').click();
 await w.locator('#file').fill('source.txt');await w.locator('#prompt').fill(label);await w.locator('#send').click();
 return wait(async()=>{const id=(await state(w)).runs[0]?.id;return id&&id!==prior&&id},label);
}
async function reopen(){await launch();assert.equal((await state(main)).folder,project);assert.equal((await state(main)).project.connection.id,'preview-lifecycle-fixture');}
try{
 await launch();await main.locator('#choose').click();await wait(async()=>(await state(main)).folder===project,'selected project');
 await main.locator('#reload').click();await main.locator('#model').selectOption('preview-lifecycle-fixture');
 await wait(async()=>(await state(main)).project.connection?.id==='preview-lifecycle-fixture','selected fixture model');
 await main.locator('#sourceFile').fill('source.txt');await main.locator('#addSource').click();await wait(async()=>(await state(main)).project.sources.some(s=>s.file==='source.txt'),'selected source');
 await main.locator('#swap').click();await mode('hold');const shared=await submit(panel,'Read fixture from quick panel');await holding();
 await panel.locator('#swap').click();await present(main,shared);
 const visible=await app.evaluate(({BrowserWindow})=>{for(const w of BrowserWindow.getAllWindows())w.close();return BrowserWindow.getAllWindows().filter(w=>w.isVisible()).length});assert.equal(visible,0);
 await app.evaluate(()=>globalThis.__previewLife.release());
 await stateIs(main,shared,'Завершено');assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().filter(w=>w.isVisible()).length),0);
 const saved=await fs.readFile(outputFor(shared),'utf8');assert.match(saved,/CORE_LM_PREVIEW_SYNTHETIC_SOURCE/);assert.match(saved,/\[source\.txt\]/);
 assert.ok(events(shared).some(e=>e.type==='v1:Receipt'&&e.data.outcome==='succeeded'&&e.data.detail?.sha256===sha(saved)));
 await main.evaluate(()=>window.vardo.main());await main.locator('#swap').click();assert.equal((await present(panel,shared)).result,outputFor(shared));
 cases.push({label:'actual-panel-submit-shared-run-actual-window-close-and-completion',id:shared,path:outputFor(shared),sha256:sha(saved)});
 await mode('hold');const stopped=await submit(main,'Stop fixture at pending final response');await holding();await main.locator('#cancel').click();await stateIs(main,stopped,'Остановлено');await noFile(stopped);
 assert.ok(!events(stopped).some(e=>e.type==='v1:ToolInvocation'&&e.data.tool==='files_create_markdown'));
 cases.push({label:'actual-Stop-aborts-provider-no-new-write',id:stopped,status:runRow(stopped).status});
 await mode('length');const incomplete=await submit(main,'Fixture token limit');await stateIs(main,incomplete,'Неполный ответ · файл не создан');await noFile(incomplete);
 cases.push({label:'fixture-finish-reason-length-no-artifact',id:incomplete,status:runRow(incomplete).status});
 await mode('hold');const quit=await submit(main,'Quit with pending provider');await holding();await capture();const quitProcess=app.process();await app.close();assert.equal(quitProcess.exitCode,0);app=null;
 assert.equal(runRow(quit).status,'Остановлено');await noFile(quit);await reopen();await stateIs(main,quit,'Остановлено');await stateIs(main,shared,'Завершено');assert.equal((await present(panel,shared)).result,outputFor(shared));assert.equal((await app.evaluate(()=>globalThis.__previewLife.requests)).length,0);
 cases.push({label:'graceful-quit-with-inflight-provider-restart-no-replay',id:quit,restoredCompleted:shared,status:runRow(quit).status,exitCode:quitProcess.exitCode});
 await mode('crash');await main.locator('#reload').click();const prior=(await state(main)).runs[0]?.id,owned=app.process(),exited=once(owned,'exit',{signal:AbortSignal.timeout(20000)});
 void exited.catch(()=>{});
 await main.locator('#file').fill('source.txt');await main.locator('#prompt').fill('Crash after real creation before receipt');await main.locator('#send').click({noWaitAfter:true}).catch(()=>{});
 const [code,signal]=await exited;assert.equal(code,null);assert.equal(signal,'SIGKILL');app=null;
 const lost=dbRead(db=>({...db.prepare('select * from runs order by created desc limit 1').get()}));assert.notEqual(lost.id,prior);
 const cutEvents=events(lost.id),write=cutEvents.find(e=>e.type==='v1:ToolInvocation'&&e.data.tool==='files_create_markdown').data;
 const receipts=cutEvents.filter(e=>e.type==='v1:Receipt'&&e.data.invocationId===write.invocationId).map(e=>e.data.outcome);
 assert.ok(receipts.includes('dispatched'));assert.ok(!receipts.includes('succeeded'));const target=outputFor(lost.id),effect=await fs.readFile(target),hash=sha(effect),effectInode=(await fs.stat(target)).ino;
 await reopen();await stateIs(main,lost.id,'Нужна проверка результата');const first=events(lost.id);assert.ok(first.some(e=>e.type==='v1:Receipt'&&e.data.invocationId===write.invocationId&&e.data.outcome==='unknown'));
 assert.equal((await app.evaluate(()=>globalThis.__previewLife.requests)).length,0);await app.close();app=null;
 await reopen();await stateIs(main,lost.id,'Нужна проверка результата');assert.deepEqual(events(lost.id),first);assert.equal(sha(await fs.readFile(target)),hash);assert.equal((await fs.stat(target)).ino,effectInode);assert.equal((await app.evaluate(()=>globalThis.__previewLife.requests)).length,0);
 cases.push({label:'actual-SIGKILL-after-file-before-receipt-two-restarts-no-replay',id:lost.id,operation:write.invocationId,signal,target,sha256:hash,inode:effectInode,receipts,status:runRow(lost.id).status});
 assert.deepEqual(await sourceIdentity(),originalSource);cases.push({label:'original-file-identity-and-bytes-unchanged',sourcePath,...originalSource});
 assert.equal(dbRead(db=>db.prepare('pragma quick_check').get().quick_check),'ok');
}catch(e){error=e.stack;process.exitCode=1;console.error(e)}finally{
 await app?.close().catch(()=>{});
 assert.equal(sha(await fs.readFile(archive)),archiveHash);
 const evidence={status:error?'FAIL':'PASS',error,archiveHash,appPath,runtime,root,profile,project,dbPath,cases,provider,synthetic:['provider responses','picker and consent answers','crash trigger immediately before durable success receipt'],actual:['packaged UI and IPC','Core and SQLite','native file writes','BrowserWindow close and graceful Quit','OS SIGKILL and two restarts']};
 await fs.writeFile(out,JSON.stringify(evidence,null,2)+'\n');console.log(JSON.stringify({status:evidence.status,out,root,cases:cases.map(c=>c.label),runtime}));
}
