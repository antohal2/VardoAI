// --prepare is GUI-free. Only the parent may invoke --arm after diagnostics.
import fs from 'node:fs/promises';import path from 'node:path';import net from 'node:net';import http from 'node:http';
import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';import {DatabaseSync} from 'node:sqlite';import * as asar from '@electron/asar';
import {launchReturnObserved} from './b038-return-launch.mjs';import {postCloseExpression} from './b038-return-observer.mjs';
const repo=path.resolve(import.meta.dirname,'..'),base=path.join(repo,'dist/b038-return-only'),scratch='/Users/apetrenko/.hermes/cache/scratch';
const [mode,arg,...rest]=process.argv.slice(2);const delay=ms=>new Promise(r=>setTimeout(r,ms));
const hash=async p=>createHash('sha256').update(await fs.readFile(p)).digest('hex');
async function save(root,name,value){const f=path.join(root,name);await fs.writeFile(f+'.tmp',JSON.stringify(value,null,2));await fs.rename(f+'.tmp',f)}
async function identity(bundle){const executable=path.join(bundle,'Contents/MacOS/VardoAI');return {bundle,archiveSHA256:await hash(path.join(bundle,'Contents/Resources/app.asar')),executableSHA256:await hash(executable)}}
async function prepare(bundle){
 bundle=await fs.realpath(bundle??path.join(repo,'dist/b038-panel-priority/build-final-2/VardoAI-darwin-arm64/VardoAI.app'));
 execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',bundle]);await fs.mkdir(base,{recursive:true});
 const evidence=await fs.mkdtemp(path.join(base,'attempt-')),root=await fs.mkdtemp(path.join(scratch,'b038-return-')),profile=path.join(root,'profile'),project=path.join(root,'Synthetic');
 await fs.mkdir(profile);await fs.mkdir(project);await fs.writeFile(path.join(project,'source.txt'),'SYNTHETIC_RETURN_ONLY_SOURCE\n');
 const archiveRuntime=path.join(root,'archive-runtime');asar.extractAll(path.join(bundle,'Contents/Resources/app.asar'),archiveRuntime);
 const require=createRequire(import.meta.url),{Store}=require(path.join(archiveRuntime,'desktop/store.cjs'));
 const reservation=net.createServer();await new Promise(r=>reservation.listen(0,'127.0.0.1',r));const port=reservation.address().port;await new Promise(r=>reservation.close(r));
 const origin=`http://127.0.0.1:${port}`,model='return-only-fixture';const store=new Store(path.join(profile,'vardo.sqlite'));
 let connection,dialog;try{store.createProject(project);store.addSource(project,project,'source.txt');store.setPolicy(project,{project,tool:'files_read',scope:'resource',resource:path.join(project,'source.txt'),decision:'ask'});connection=store.addLocalConnection(project,{model,origin});dialog=store.createDialog(project);store.select(project)}finally{store.db.close()}
 const passiveObserver=path.join(root,'return-status');execFileSync('/usr/bin/swiftc',[path.join(repo,'tests/b038-return-status.swift'),'-o',passiveObserver],{timeout:120000});
 const manifest={schema:1,passiveObserver,status:'PREPARED_NOT_ARMED_NO_APP_NO_SEND',created:new Date().toISOString(),evidence,root,profile,project,protectedPath:path.join(project,'source.txt'),package:await identity(bundle),origin,port,model,connection,dialog,prompt:'B038 Return-only physical denial '+path.basename(evidence),inputContract:'User sends with visible Send button; once native Deny is clearly expected, physical Return once. No other primary input.',deadlineStarted:false};
 await save(evidence,'prepared.json',manifest);await save(base,'LATEST-PREPARED.json',{evidence});console.log(JSON.stringify(manifest,null,2));return;
}
function dbRead(m){const db=new DatabaseSync(path.join(m.profile,'vardo.sqlite'),{readOnly:true});db.exec('pragma busy_timeout=1000');try{return Object.fromEntries(['runs','events','run_dialog_bindings','tool_policies','project_sources'].map(t=>[t,db.prepare('select * from '+t).all()]))}finally{db.close()}}
async function arm(evidence){
 evidence=await fs.realpath(evidence);assert.ok(path.dirname(evidence)===base,'Only owned prepared attempts');
 const m=JSON.parse(await fs.readFile(path.join(evidence,'prepared.json'),'utf8'));assert.deepEqual(await identity(m.package.bundle),m.package,'Package changed');assert.equal(dbRead(m).runs.length,0,'Prepared profile already has a Run');try{await fs.access(path.join(evidence,'STOP'));throw Error('Attempt already stopped; prepare a new attempt')}catch(error){if(error.code!=='ENOENT')throw error}
 await fs.writeFile(path.join(evidence,'arm.lock'),String(process.pid),{flag:'wx'});let app,server,ready=false;
 const requests=[];try{
 server=http.createServer(async(req,res)=>{let raw='';for await(const b of req)raw+=b;requests.push({at:new Date().toISOString(),method:req.method,url:req.url,raw,syntheticProvider:true});await save(evidence,'provider-requests.json',requests);res.setHeader('content-type','application/json');res.end(JSON.stringify(req.method==='POST'?{model:m.model,choices:[{finish_reason:'stop',message:{role:'assistant',content:'Synthetic fixture completed; no further tool requests.'}}]}:{data:[{id:m.model}]}))});
 await new Promise((r,j)=>{server.once('error',j);server.listen(m.port,'127.0.0.1',r)});
 app=await launchReturnObserved(m.package.bundle,m.profile,evidence,m.protectedPath);await app.firstWindow();
 const end=Date.now()+20000;let main;while(Date.now()<end){main=app.windows().find(p=>!p.url().endsWith('#panel'));if(main&&await main.locator('#prompt').count())break;await delay(60)}assert.ok(main,'No main composer');await main.locator('#prompt').waitFor();
 await main.evaluate(()=>window.vardo.main());await main.locator('#file').fill('source.txt');await main.locator('#prompt').fill(m.prompt);await main.locator('#prompt').focus();
 await delay(350);const baseline=dbRead(m);assert.equal(baseline.runs.length,0,'No run before user Send');
 const draft=await main.evaluate(()=>({prompt:document.querySelector('#prompt').value,file:document.querySelector('#file').value}));assert.deepEqual(draft,{prompt:m.prompt,file:'source.txt'});assert.equal(await main.locator('#send').isEnabled(),true,'Send must be enabled before READY');
 assert.equal(baseline.project_sources.length,1);assert.equal(baseline.tool_policies.filter(x=>x.tool==='files_read'&&x.decision==='ask').length,1);
 assert.equal(JSON.parse(await fs.readFile(path.join(evidence,'native-observer.json'),'utf8')).dialogs.length,0,'No native consent before Send');
 await save(evidence,'READY.json',{...m,status:'ARMED_WAITING_FOR_PHYSICAL_USER_SEND',at:new Date().toISOString(),harnessPID:process.pid,appPID:app.process().pid,baseline,draft,deadlineStarted:false});ready=true;console.log('READY',evidence);
 let row,terminalAt=null,postCaptured=false,latestDialogs=0,postCloseAt=null,stableCaptured=false;
 while(true){
  try{await fs.access(path.join(evidence,'STOP'));break}catch{}
  const db=dbRead(m);row=db.runs.find(x=>x.prompt===m.prompt);const probe=JSON.parse(await fs.readFile(path.join(evidence,'native-observer.json'),'utf8'));
  let frontmost;try{const beforeNs=process.hrtime.bigint().toString();frontmost={sampleBeforeNs:beforeNs,...JSON.parse(execFileSync(m.passiveObserver,[String(app.process().pid)],{encoding:'utf8',timeout:3000})),sampleAfterNs:process.hrtime.bigint().toString()};await fs.appendFile(path.join(evidence,'os-status.jsonl'),JSON.stringify(frontmost)+'\n')}catch(e){frontmost={error:String(e)}}
  const focusReturns=probe.dialogs.filter(x=>x.returned||x.threw).length;
  if(focusReturns>latestDialogs){latestDialogs=focusReturns;const actual=await app.evaluate(async({BrowserWindow},expr)=>Promise.all(BrowserWindow.getAllWindows().map(async w=>({id:w.id,url:w.webContents.getURL(),visible:w.isVisible(),focused:w.isFocused(),dom:await w.webContents.executeJavaScript(expr).catch(e=>({error:String(e)}))}))),postCloseExpression);await save(evidence,'post-close-elements.json',{at:new Date().toISOString(),actual,observationalOnly:true});postCaptured=true;postCloseAt=Date.now();stableCaptured=false}
  if(postCloseAt&&!stableCaptured&&Date.now()-postCloseAt>600){const actual=await app.evaluate(async({BrowserWindow},expr)=>Promise.all(BrowserWindow.getAllWindows().map(async w=>({id:w.id,url:w.webContents.getURL(),visible:w.isVisible(),focused:w.isFocused(),dom:await w.webContents.executeJavaScript(expr).catch(e=>({error:String(e)}))}))),postCloseExpression);await save(evidence,'post-close-settled-elements.json',{at:new Date().toISOString(),actual,observationalOnly:true});stableCaptured=true}
  const events=row?db.events.filter(e=>e.run===row.id):[];
  const summary={at:new Date().toISOString(),run:row??null,binding:row?db.run_dialog_bindings.find(b=>b.run===row.id):null,events,policy:db.tool_policies,native:probe,frontmost,counters:{protectedSourceOpens:probe.opens.length,helperDispatches:probe.helpers.length,providerPOSTs:probe.fetch.filter(x=>x.method==='POST').length},primaryPhysicalInput:'UNKNOWN_UNTIL_USER_REPORT',verdict:'NOT_CLASSIFIED'};
  await save(evidence,'live-results.json',summary);
  if(row&&['Отклонено','Ошибка','Остановлено','Прервано','Завершено','Создана предложенная редакция','Нужна проверка результата'].includes(row.status)){
   if(!terminalAt){terminalAt=Date.now();await save(evidence,'core-terminal.json',summary)}
   // Keep late callback and cleanup distinct from Core terminal/timeout.
   await save(evidence,'outcome.json',{...summary,terminalObservedAt:terminalAt,postCloseCaptured:postCaptured,lateObservationWindowMs:60000});
   if(Date.now()-terminalAt>60000){await save(evidence,'AWAITING-CLEANUP.json',{at:new Date().toISOString(),nativeMayStillBeOpen:probe.dialogs.some(x=>!x.returned&&!x.threw),instruction:'Observer remains running. Record any later Escape/mouse separately; --stop only when evidence is sufficient.'})}
  }
  await delay(300);
 }
 await save(evidence,'cleanup-before-quit.json',{at:new Date().toISOString(),db:dbRead(m),native:JSON.parse(await fs.readFile(path.join(evidence,'native-observer.json'),'utf8'))});
 }catch(error){await save(evidence,'ERROR.json',{at:new Date().toISOString(),ready,error:String(error),stack:error.stack});throw error}finally{
 if(app){await app.close();try{process.kill(app.process().pid,0);await save(evidence,'cleanup.json',{appExited:false})}catch{await save(evidence,'cleanup.json',{appExited:true,at:new Date().toISOString(),packageAfter:await identity(m.package.bundle)})}const db=new DatabaseSync(path.join(m.profile,'vardo.sqlite'),{readOnly:true});try{db.prepare('VACUUM INTO ?').run(path.join(evidence,'core-final.sqlite'))}finally{db.close()}}
 server?.closeAllConnections();if(server)await new Promise(r=>server.close(r));
 }
}
if(mode==='--prepare')await prepare(arg);
else if(mode==='--arm')await arm(arg);
else if(mode==='--stop'){assert.ok(path.dirname(path.resolve(arg))===base);await fs.writeFile(path.join(arg,'STOP'),new Date().toISOString());console.log('STOP requested; this is harness cleanup, NOT physical native input')}
else if(mode==='--note'){assert.ok(path.dirname(path.resolve(arg))===base);const report=JSON.parse(rest.join(' '));assert.ok(report.primary&&Array.isArray(report.laterActions),'Require primary and separate laterActions');await save(arg,'user-report.json',{recordedAt:new Date().toISOString(),...report});console.log(await fs.readFile(path.join(arg,'user-report.json'),'utf8'))}
else{console.error('Usage: node tests/b038-return-manual.mjs --prepare [exact.app] | --arm attempt-dir | --note attempt-dir JSON | --stop attempt-dir');process.exitCode=2}
