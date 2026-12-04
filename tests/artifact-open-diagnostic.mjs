// Accepted-package diagnostic: never rebuild, rewrite provenance, or seed files.
// Native consent responses are synthetic; all UI/IPC/Core/helper work is real.
import {_electron} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
const repo=path.resolve(import.meta.dirname,'..');
const appPath=await fs.realpath(process.argv[2]);
const sourceProfile=await fs.realpath(process.argv[3]);
const out=path.resolve(process.argv[4]);
const runId=process.argv[5]??'61fefc9c-499f-4be1-a6e5-15fdea4b2e41';
await fs.mkdir(out,{recursive:true});
// Never overwrite baseline or previous attempts.
const attempt=await fs.mkdtemp(path.join(out,'attempt-'));
const root=await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/artifact-open-'));
const profile=path.join(root,'profile');
const executablePath=path.join(appPath,'Contents/MacOS/VardoAI'),archive=path.join(appPath,'Contents/Resources/app.asar');
const sha=x=>createHash('sha256').update(x).digest('hex');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async(f,label)=>{const end=Date.now()+30000;while(Date.now()<end){if(await f())return;await delay(40)}throw Error('Timeout: '+label)};
const save=async(name,value)=>fs.writeFile(path.join(attempt,name),JSON.stringify(value,null,2));
async function fileIdentity(p){const s=await fs.stat(p,{bigint:true});return {path:p,sha256:sha(await fs.readFile(p)),dev:String(s.dev),ino:String(s.ino),size:String(s.size),mtimeNs:String(s.mtimeNs),ctimeNs:String(s.ctimeNs)}}
async function tree(p){const r=[];async function walk(d){for(const e of (await fs.readdir(d,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){const f=path.join(d,e.name);if(e.isDirectory())await walk(f);else if(e.isFile())r.push(await fileIdentity(f));else r.push({path:f,symlink:await fs.readlink(f)})}}await walk(p);return r}
function dbRead(p){const db=new DatabaseSync(path.join(p,'vardo.sqlite'),{readOnly:true});try{return {runs:db.prepare('select * from runs order by id').all(),events:db.prepare('select * from events order by run,seq').all()}}finally{db.close()}}
const original=dbRead(sourceProfile);
const a=original.events.filter(e=>e.run===runId).map(e=>JSON.parse(e.detail)).find(e=>e.kind==='Artifact');assert.ok(a,'Original durable Artifact required');
const externalPaths=[a.path,...a.lineage.map(s=>path.join(s.rootId,s.path))];
const before={profile:await tree(sourceProfile),package:[await fileIdentity(archive),await fileIdentity(executablePath)],external:await Promise.all(externalPaths.map(fileIdentity))};
assert.equal(before.external[0].sha256,a.sha256);assert.equal(before.external[0].dev+':'+before.external[0].ino,a.identity);
for(const s of a.lineage)assert.equal(before.external.find(f=>f.path===path.join(s.rootId,s.path)).sha256,s.revision);
const report={status:'RUNNING',attempt,root,profile,sourceProfile,appPath,runId,artifact:a,before,synthetic:['native exact-consent response 1; host-generated native previews captured unchanged'],providerInference:'NOT_REQUESTED',invocation:process.argv,startedAt:new Date().toISOString()};
await save('before.json',before);await fs.cp(sourceProfile,profile,{recursive:true,filter:f=>!path.basename(f).startsWith('Singleton')});assert.deepEqual(dbRead(profile),original);
let app,ws;
try{
 const signing=spawnSync('/usr/bin/codesign',['--verify','--deep','--strict',appPath],{encoding:'utf8'});report.codesign={status:signing.status,stderr:signing.stderr};assert.equal(signing.status,0,signing.stderr);
 const listener=net.createServer();await new Promise(r=>listener.listen(0,'127.0.0.1',r));const port=listener.address().port;await new Promise(r=>listener.close(r));
 const launching=_electron.launch({executablePath,args:['--inspect-brk='+port,'--user-data-dir='+profile],timeout:40000});launching.catch(()=>{});
 let targets;await wait(async()=>{try{targets=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();return targets.length}catch{return false}},'inspector');
 ws=new WebSocket(targets[0].webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
 let next=0,onPause;const pending=new Map(),events=[];
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(Error(m.error.message)):p?.resolve(m.result)}else{events.push(m);if(m.method==='Debugger.paused')onPause?.(m.params)}});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++next;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});
 const bounded=p=>Promise.race([p,delay(30000).then(()=>{throw Error('Inspector deadline')})]);
 await send('Debugger.enable');let paused=new Promise(r=>onPause=r);await send('Runtime.runIfWaitingForDebugger');let pause=await bounded(paused);
 const first=events.find(e=>e.method==='Debugger.scriptParsed'&&e.params.scriptId===pause.callFrames[0].location.scriptId)?.params.url;
 if(!first?.endsWith('/desktop/main.cjs')){await send('Debugger.setBreakpointByUrl',{urlRegex:'desktop/main\\.cjs$',lineNumber:0});paused=new Promise(r=>onPause=r);await send('Debugger.resume');pause=await bounded(paused)}
 const expression=`(()=>{const require=process.getBuiltinModule('node:module').createRequire(${JSON.stringify(path.join(appPath,'Contents/Resources/app.asar/package.json'))});const {app,dialog,ipcMain}=require('electron');if(app.isReady())throw Error('Probe too late');const p=globalThis.__artifactDiagnostic={beforeReady:true,phase:'startup',native:[],dialogs:[],ipc:[],fetch:[]};let seq=0;const stamp=()=>({seq:++seq,at:Date.now(),phase:p.phase});const show=dialog.showMessageBox;dialog.showMessageBox=async(_w,o)=>{p.dialogs.push({...stamp(),title:o.title,message:o.message,detail:o.detail,buttons:o.buttons,response:1,syntheticResponse:true});return {response:1}};const handle=ipcMain.handle;ipcMain.handle=function(channel,fn){return handle.call(this,channel,async(e,...args)=>{if(channel!=='v:artifact')return fn(e,...args);const row={...stamp(),channel,sender:e.sender.id,args};p.ipc.push(row);try{const result=await fn(e,...args);row.result=result;return result}catch(error){row.error=String(error);throw error}})};const cp=process.getBuiltinModule('node:child_process'),original=cp.spawnSync;cp.spawnSync=function(file,args,options){const observed=String(file).endsWith('/files-helper');let row;if(observed){row={...stamp(),helper:String(file),request:JSON.parse(options.input)};p.native.push(row)}const result=original.call(this,file,args,options);if(row){row.status=result.status;row.stdout=String(result.stdout);row.stderr=String(result.stderr)}return result};process.getBuiltinModule('node:module').syncBuiltinESMExports();const originalFetch=globalThis.fetch;globalThis.fetch=(url,options)=>{p.fetch.push({...stamp(),url:String(url),method:options?.method??'GET'});return originalFetch(url,options)};return {beforeReady:p.beforeReady}})()`;
 const installed=await send('Debugger.evaluateOnCallFrame',{callFrameId:pause.callFrames[0].callFrameId,expression,returnByValue:true});assert.equal(installed.result?.value?.beforeReady,true,JSON.stringify(installed));await send('Debugger.resume');ws.close();ws=null;app=await launching;
 await app.firstWindow();await wait(()=>app.windows().some(p=>p.url().includes('/desktop/index.html')&&!p.url().endsWith('#panel')),'main window creation');
 const main=app.windows().find(p=>p.url().includes('/desktop/index.html')&&!p.url().endsWith('#panel'));assert.ok(main);await main.locator('#choose').waitFor({state:'attached'});await delay(1000);
 await wait(()=>app.windows().some(p=>p.url().endsWith('#panel')),'panel window creation');
 const panel=app.windows().find(p=>p.url().endsWith('#panel'));assert.ok(panel);
 report.runtime=await app.evaluate(({app,BrowserWindow})=>({appPath:app.getAppPath(),windows:BrowserWindow.getAllWindows().map(w=>({id:w.id,url:w.webContents.getURL(),size:w.getSize(),contentSize:w.getContentSize()}))}));
 report.stateBefore=await main.evaluate(()=>window.vardo.state());
 for(const [page,name,size] of [[main,'main',[1000,788]],[panel,'panel',[540,618]]]){
  assert.deepEqual(await page.evaluate(()=>[innerWidth,innerHeight]),size,'Native baseline viewport changed');
  if(!process.env.VARDO_EXPECT_ARTIFACT_LABELS)await page.locator('#dialogHistory').selectOption('project');
  await page.screenshot({path:path.join(attempt,name+'-before.png'),scale:'css'});
  await page.evaluate(()=>{window.__diagnosticClicks=[];document.addEventListener('click',e=>{const b=e.target.closest('[data-artifact-id]');if(b)window.__diagnosticClicks.push({at:Date.now(),artifactId:b.dataset.artifactId,runId:b.closest('[data-run-id]')?.dataset.runId,isTrusted:e.isTrusted})},true)});
 }
 const button=main.locator(`[data-run-id="${runId}"] [data-artifact-id="${a.id}"]`);await button.waitFor();await button.scrollIntoViewIfNeeded();await main.screenshot({path:path.join(attempt,'card-before.png'),scale:'css'});
 report.idleProbe=await app.evaluate(()=>globalThis.__artifactDiagnostic);assert.equal(report.idleProbe.native.length,0,'Unexpected automatic helper access');
 await app.evaluate(()=>globalThis.__artifactDiagnostic.phase='one-open-click');
 await button.click();await wait(async()=>await main.locator('#artifactText').textContent()===await fs.readFile(a.path,'utf8'),'real artifact text');
 await wait(async()=>{const p=await app.evaluate(()=>globalThis.__artifactDiagnostic);return p.ipc.length===1&&p.ipc[0].result},'artifact IPC finished');
 report.clicks=await main.evaluate(()=>window.__diagnosticClicks);assert.equal(report.clicks.length,1);assert.equal(report.clicks[0].isTrusted,true);
 report.probe=await app.evaluate(()=>globalThis.__artifactDiagnostic);assert.equal(report.probe.ipc.length,1);assert.equal(report.probe.ipc[0].result.ok,true);
 if(process.env.VARDO_EXPECT_ARTIFACT_LABELS==='1'){
  const targetDialogs=report.probe.dialogs.filter(d=>d.phase==='one-open-click'&&d.message==='files_read_text · '+a.path);
  assert.equal(targetDialogs.length,2,'Preserve both exact-action prompts');
  assert.equal(targetDialogs[0].title,'Открыть артефакт · проверка файла');assert.equal(targetDialogs[1].title,'Открыть артефакт · проверка перед показом');
  assert.match(targetDialogs[1].detail,/повторное чтение/);report.distinctNativeLabelsVerified=true;
 }
 report.afterClickDB=dbRead(profile);for(const e of original.events)assert.deepEqual(report.afterClickDB.events.find(n=>n.run===e.run&&n.seq===e.seq),e,'Historical event changed in copy');
 report.newRuns=report.afterClickDB.runs.filter(r=>!original.runs.some(o=>o.id===r.id));assert.equal(report.newRuns.filter(r=>r.model==='Core artifacts v1').length,1);
 report.viewerRun=report.newRuns.find(r=>r.model==='Core artifacts v1');report.viewerEvents=report.afterClickDB.events.filter(e=>e.run===report.viewerRun.id).map(e=>({...e,payload:JSON.parse(e.detail)}));
 report.counts={clicks:report.clicks.length,artifactIPC:report.probe.ipc.length,nativeDialogs:report.probe.dialogs.filter(e=>e.phase==='one-open-click').length,byResource:Object.fromEntries(externalPaths.map(resource=>[resource,{dialogs:report.probe.dialogs.filter(e=>e.phase==='one-open-click'&&e.message.includes(resource)).length,helperCalls:report.probe.native.filter(e=>e.phase==='one-open-click'&&path.join(e.request.root.folder,e.request.path)===resource).length,helperOperations:report.probe.native.filter(e=>e.phase==='one-open-click'&&path.join(e.request.root.folder,e.request.path)===resource).map(e=>e.request.operation)}])),providerPOSTs:report.probe.fetch.filter(e=>e.method==='POST').length};
 await main.locator('#artifactViewer').scrollIntoViewIfNeeded();await main.screenshot({path:path.join(attempt,'opened-before.png'),scale:'css'});
 report.inert={activeElements:await main.locator('#artifactText a,#artifactText script,#artifactText img').count(),textSha256:sha(await main.locator('#artifactText').textContent())};assert.equal(report.inert.textSha256,a.sha256);assert.equal(report.inert.activeElements,0);assert.equal(report.counts.providerPOSTs,0);
 report.status='PASS';
}catch(error){report.status='BLOCKED';report.error=error.stack;throw error}
finally{
 ws?.close();if(app){try{report.finalProbe=await app.evaluate(()=>globalThis.__artifactDiagnostic)}catch{}await app.close()}
 report.after={profile:await tree(sourceProfile),package:[await fileIdentity(archive),await fileIdentity(executablePath)],external:await Promise.all(externalPaths.map(fileIdentity))};
 try{assert.deepEqual(report.after,before);report.originalsUnchanged=true}catch(error){report.status='FAILED';report.integrityError=error.stack}
 report.finishedAt=new Date().toISOString();await save('evidence.json',report);console.log(JSON.stringify({status:report.status,attempt,counts:report.counts,error:report.error,originalsUnchanged:report.originalsUnchanged}));
}
