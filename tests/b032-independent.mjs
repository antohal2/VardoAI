// B032 harness only: unchanged installed app, persistent main observer, no auto quit/restart.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {Store} from '../desktop/store.cjs';
const self=fileURLToPath(import.meta.url),repo=path.resolve(import.meta.dirname,'..');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const json=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const save=(f,v)=>{fs.writeFileSync(f+'.tmp',JSON.stringify(v,null,2));fs.renameSync(f+'.tmp',f)};
const append=(f,v)=>fs.appendFileSync(f,JSON.stringify(v)+'\n');
const alive=pid=>{try{process.kill(pid,0);return true}catch{return false}};
const sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
async function wait(f,label,ms=40000){const end=Date.now()+ms;while(Date.now()<end){const v=await f();if(v)return v;await pause(100)}throw Error('Timeout: '+label)}
async function port(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p}
function detached(args,out,name){const fd=fs.openSync(path.join(out,name+'.stdio.log'),'a');const p=spawn(process.execPath,[self,...args],{detached:true,stdio:['ignore',fd,fd]});p.unref();fs.closeSync(fd);return p.pid}
async function inspector(url){const ws=new WebSocket(url);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});let id=0;const pending=new Map(),events=[];ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(Error(m.error.message)):p?.resolve(m.result)}else events.push(m)});const send=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}))});return {ws,send,events,async evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value}}}
// Runs entirely inside the actual main process after injection. No renderer reads.
function installMainObserver(out,project,snapshot,mainWindows,mode){
 const f=process.getBuiltinModule('node:fs'),cp=process.getBuiltinModule('node:child_process');
 const req=process.getBuiltinModule('node:module').createRequire(process.resourcesPath+'/app.asar/package.json');
 const {powerMonitor,dialog,app}=req('electron');
 const state={sequence:0,opens:0,helpers:0,posts:0,enableReviews:0,consent:0,ticks:0,ready:false};
 // Harness lifetime guard: Electron otherwise quits by default on last window destruction.
 // No quit interception, scheduling changes, auto restart or production byte changes.
 if(mode==='no-sleep')app.on('window-all-closed',()=>emit('all-windows-closed',{harnessKeepAlive:true}));
 const emit=(kind,detail={})=>f.appendFileSync(out+'/main.jsonl',JSON.stringify({seq:++state.sequence,kind,at:Date.now(),iso:new Date().toISOString(),uptime:process.uptime(),pid:process.pid,...detail})+'\n');
 const sample=kind=>{try{emit(kind,{state:{...state},...snapshot(),files:f.readdirSync(project)})}catch(e){emit('snapshot-error',{error:String(e)})}};
 const {Store}=req('./desktop/store.cjs'),record=Store.prototype.record;
 Store.prototype.record=function(...args){const result=record.apply(this,args);emit('durable-action',{runId:args[0],type:args[1],detail:args[2]});return result};
 globalThis.__b032={state,sample,finish:()=>{emit('explicit-finish');app.quit()},breakRenderer:()=>{if(mode!=='no-sleep')throw Error('rehearsal only');for(const w of mainWindows()){if(!w.isDestroyed())w.destroy()}sample('windows-destroyed')}};
 const open=f.openSync;f.openSync=function(n,...a){if(String(n)===project+'/source.txt'){state.opens++;emit('protected-open')}return open.call(this,n,...a)};
 const spawn=cp.spawnSync;cp.spawnSync=function(n,...a){if(String(n).endsWith('/files-helper')){state.helpers++;emit('helper',{file:String(n)})}return spawn.call(this,n,...a)};
 const fetch0=globalThis.fetch;globalThis.fetch=function(u,o){const method=o?.method??'GET';if(method!=='GET'){state.posts++;emit('blocked-network-write',{url:String(u),method});throw Error('B032_UNEXPECTED_NETWORK_WRITE')}if(new URL(u).origin!=='http://127.0.0.1:1234')throw Error('B032_NETWORK_SCOPE');return fetch0(u,o)};
 dialog.showMessageBox=async(...a)=>{const title=a.at(-1)?.title;if(title==='Фон · явное включение'){state.enableReviews++;emit('enable-review',{title,synthetic:true});return {response:1}}state.consent++;emit('unexpected-consent',{title,syntheticDenial:true});return {response:0}};
 process.getBuiltinModule('node:module').syncBuiltinESMExports();
 const original=globalThis.setInterval;globalThis.setInterval=function(callback,ms,...a){const stack=new Error().stack;const lifecycle=ms===30000&&stack.includes('background-lifecycle.mjs');return original(function(...args){const result=callback(...args);if(lifecycle){state.ticks++;sample('product-tick')}return result},ms,...a)};
 for(const kind of ['suspend','resume'])powerMonitor.on(kind,()=>{emit('os-'+kind);setImmediate(()=>sample('after-'+kind))});
 app.on('browser-window-created',(_e,w)=>{w.on('closed',()=>emit('window-closed'));w.webContents.on('render-process-gone',(_e,d)=>emit('renderer-gone',d))});
 for(const kind of ['before-quit','will-quit'])app.on(kind,()=>emit(kind));
 original(()=>sample('sample'),1000);emit('observer-installed',{beforeReady:!app.isReady(),method:'passive main lexical snapshot + actual lifecycle interval callback; OS events not synthesized'});
}
function readDB(profile){const d=new DatabaseSync(profile.endsWith('.sqlite')?profile:path.join(profile,'vardo.sqlite'),{readOnly:true});try{d.exec('pragma busy_timeout=2000');return Object.fromEntries(['runs','events','schedule_occurrences','background_approvals','background_lifecycle_bindings','schedules'].map(t=>[t,d.prepare('select * from '+t+' order by rowid').all()]))}finally{d.close()}}
export function verify(out,mode='no-sleep'){
 assert(['no-sleep','real-sleep'].includes(mode),'Unsupported verification mode');
 const ready=json(path.join(out,'ready.json')),lines=fs.readFileSync(path.join(out,'main.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
 assert(lines.length>0);lines.forEach((v,i)=>{assert.equal(v.seq,i+1,'continuous sequence');assert.equal(v.pid,ready.appPid)});
 const samples=lines.filter(x=>x.state&&x.life),last=samples.at(-1);assert(last,'main snapshot required');
 assert.equal(last.state.enableReviews,1);for(const n of ['opens','helpers','posts','consent'])assert.equal(last.state[n],0,n);
 assert.deepEqual(last.files,['source.txt']);assert.equal(last.queue.locks,0);assert.equal(last.queue.jobs.length,0);
 const db=readDB(fs.existsSync(path.join(out,'final.sqlite'))?path.join(out,'final.sqlite'):ready.profile);assert.equal(db.background_lifecycle_bindings.length,1);assert.equal(db.schedule_occurrences.length,1);assert.equal(db.background_approvals.length,1);
 const occurrence=db.schedule_occurrences[0],approval=db.background_approvals[0];assert.equal(approval.state,'waiting_approval');
 const payload=JSON.parse(approval.payload);assert.equal(payload.version,3,'metadata-only input-read checkpoint');assert.equal(payload.preview.tool,'files_read');assert.equal(payload.readConsent,null);assert.equal(payload.runId,occurrence.runId);assert.equal(approval.occurrenceId,occurrence.id);assert.equal(occurrence.scheduleId,ready.schedule.id);assert.equal(occurrence.scheduledForUTC,ready.due);assert.equal(db.runs.length,1);assert.equal(db.runs.filter(r=>r.id===occurrence.runId).length,1);
 const first=samples.find(x=>x.approvals?.some(a=>a.state==='waiting_approval'));assert(first,'main observed checkpoint');
 const ticks=lines.filter(x=>x.kind==='product-tick'&&x.at>first.at);assert(ticks.length>=2,'two subsequent real product ticks');assert.equal(new Set(ticks.map(x=>x.state.ticks)).size,ticks.length,'distinct numbered product ticks');for(const t of ticks)assert.equal(t.life.lastEvent.origin,'timer','actual lifecycle timer origin');
 const explicit=lines.find(x=>x.kind==='explicit-finish');assert(!lines.some(x=>['before-quit','will-quit'].includes(x.kind)&&(!explicit||x.seq<explicit.seq)),'no implicit quit');assert(!lines.some(x=>x.kind==='snapshot-error'),'no silent observer gaps');
 const disconnected=json(path.join(out,'renderer-disconnected.json'));assert(disconnected.actualSessionDetached&&disconnected.failedRead);
 assert(lines.some(x=>x.kind==='durable-action'&&x.runId===occurrence.runId),'main independently persisted actual product actions');
 const identity={archive:sha(ready.archive),executable:sha(ready.exe)};assert.deepEqual(identity,ready.identityBefore);
 if(mode==='no-sleep'){
  const fault=json(path.join(out,'collector-fault.json'));assert.equal(fault.appPid,ready.appPid);assert.notEqual(fault.killedPid,fault.restartedPid);assert(fault.afterFault.appAlive);assert(fault.afterFault.mainRecords>fault.beforeFault.mainRecords);
  assert(lines.some(x=>x.kind==='windows-destroyed'),'actual renderer windows destroyed');assert(lines.some(x=>x.kind==='all-windows-closed'),'window lifetime guard exercised');
  const checkpointTick=ticks[1];assert.equal(checkpointTick.approvals.length,1);assert.equal(checkpointTick.queue.jobs.length,0);assert.equal(checkpointTick.queue.locks,0);
 }
 if(mode==='real-sleep'){
  const powerEvents=lines.filter(x=>['os-suspend','os-resume'].includes(x.kind));
  const pair=powerEvents.map((e,i)=>[e,powerEvents[i+1]]).find(([s,r])=>s.kind==='os-suspend'&&s.at<Date.parse(ready.due)&&r?.kind==='os-resume'&&r.at>Date.parse(ready.due)&&r.at-Date.parse(ready.due)<=14400000);
  assert(pair,'real OS suspend before due and resume after due required');const [suspend,resume]=pair;
  const power=fs.readFileSync(path.join(out,'pmset.log'),'utf8').split('\n').map(line=>{const m=line.match(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) ([+-]\d{4})/);return {line,at:m?Date.parse(m[1]+'T'+m[2]+m[3]):NaN}});
  assert(power.some(x=>/\bSleep\b.*Entering Sleep/.test(x.line)&&Math.abs(x.at-suspend.at)<90000),'pmset corroborated suspend required');
  assert(power.some(x=>/\b(?:Wake|DarkWake)\b.*(?:Wake|wake) from/.test(x.line)&&Math.abs(x.at-resume.at)<90000),'pmset corroborated resume required');
 }else assert(!lines.some(x=>x.kind.startsWith('os-')),'no-sleep rehearsal must not claim OS sleep');
 return {status:'PASS',mode,realSleepClaim:mode==='real-sleep',out,appPid:ready.appPid,mainRecords:lines.length,subsequentRealProductTicks:ticks.map(x=>({seq:x.seq,at:x.at,tick:x.state.ticks})),occurrence,approval,payload,last,db,identity:{archive:sha(ready.archive),executable:sha(ready.exe)}};
}
async function setup(out,mode,lead){
 fs.mkdirSync(out,{recursive:true});const root=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/b032-')),project=path.join(root,'Synthetic'),profile=path.join(root,'profile');fs.mkdirSync(project);fs.mkdirSync(profile);fs.writeFileSync(path.join(project,'source.txt'),'B032_SYNTHETIC_PROTECTED_SOURCE\n');
 const app=path.join(repo,'dist/qa05-dialogs-9LxMja/VardoAI-darwin-arm64/VardoAI.app'),exe=path.join(app,'Contents/MacOS/VardoAI'),archive=path.join(app,'Contents/Resources/app.asar');
 const sign=spawnSync('/usr/bin/codesign',['--verify','--deep','--strict',app],{encoding:'utf8'});assert.equal(sign.status,0,sign.stderr);
 const store=new Store(path.join(profile,'vardo.sqlite'));store.createProject(project);const source=store.addSource(project,project,'source.txt');store.setConnection(project,'b032-no-inference');store.select(project);store.setPolicy(project,{project,scope:'project',resource:'',tool:'files_read',decision:'ask'});
 const due=new Date(Math.ceil((Date.now()+lead*60000)/60000)*60000).toISOString();const schedule=store.saveSchedule(project,{id:null,definitionRevision:null,definition:{recurrence:'once',date:due.slice(0,10),time:due.slice(11,16),timezone:'UTC',weekdays:[],enabled:true,prompt:'Read source.txt only after exact approval.',connection:'lmstudio',model:'b032-no-inference',tools:['files_read','files_create_markdown'],missedPolicy:'coalesce_latest',maxLateness:14400000}},Date.now());store.db.close();
 const inspectPort=await port(),debugPort=await port(),fd=fs.openSync(path.join(out,'app.stdio.log'),'a');const child=spawn(exe,['--inspect-brk='+inspectPort,'--remote-debugging-port='+debugPort,'--user-data-dir='+profile],{detached:true,stdio:['ignore',fd,fd]});child.unref();fs.closeSync(fd);
 const meta={mode,out,project,profile,exe,archive,appPid:child.pid,setupPid:process.pid,inspectPort,debugPort,due,dueLocal:new Date(due).toString(),schedule,source,startedAt:Date.now(),identityBefore:{archive:sha(archive),executable:sha(exe)},harnessWindowKeepAlive:mode==='no-sleep',noHarnessAutoQuit:true,noAutoRestart:true};save(path.join(out,'launch.json'),meta);
 meta.watcherPid=detached(['watch',out],out,'watcher');
 const targets=await wait(async()=>{try{return await(await fetch(`http://127.0.0.1:${inspectPort}/json/list`)).json()}catch{return false}},'main inspector');const c=await inspector(targets[0].webSocketDebuggerUrl);
 await c.send('Debugger.enable');await c.send('Runtime.runIfWaitingForDebugger');let ev=await wait(()=>c.events.find(x=>x.method==='Debugger.paused'),'main paused');const script=c.events.find(x=>x.method==='Debugger.scriptParsed'&&x.params.scriptId===ev.params.callFrames[0].location.scriptId)?.params.url;
 if(!script?.endsWith('/desktop/main.cjs')){await c.send('Debugger.setBreakpointByUrl',{urlRegex:'desktop/main\\.cjs$',lineNumber:0});c.events.length=0;await c.send('Debugger.resume');ev=await wait(()=>c.events.find(x=>x.method==='Debugger.paused'),'entry paused')}
 const expression=`(${installMainObserver.toString()})(${JSON.stringify(out)},${JSON.stringify(project)},()=>({life:backgroundLifecycle.status(${JSON.stringify(project)}),queue:scheduler.state(),approvals:store.db.prepare('select * from background_approvals').all(),runs:store.db.prepare('select * from runs').all()}),()=>[main,panel].filter(Boolean),${JSON.stringify(mode)})`;
 const injected=await c.send('Debugger.evaluateOnCallFrame',{callFrameId:ev.params.callFrames[0].callFrameId,expression,returnByValue:true});assert(!injected.exceptionDetails,JSON.stringify(injected));await c.send('Debugger.resume');
 const browser=await wait(async()=>{try{return await chromium.connectOverCDP('http://127.0.0.1:'+debugPort)}catch{return false}},'renderer CDP');
 const page=await wait(()=>browser.contexts()[0]?.pages().find(p=>p.url().includes('index.html')&&!p.url().endsWith('#panel')),'main window');await page.waitForFunction(()=>!!window.vardo);
 const enabled=await page.evaluate(async({project,schedule,source})=>window.vardo.lifecycleConfigure(project,{enabled:true,id:schedule.id,definitionRevision:schedule.definitionRevision,sourceId:source.id}),meta);assert.equal(enabled.enabled,true);
 const initial=await c.evaluate('(()=>{__b032.state.ready=true;__b032.sample("READY");return __b032.state})()');assert.equal(initial.enableReviews,1);assert(Date.now()<Date.parse(due),'due must be future at READY');
 const session=await page.context().newCDPSession(page);await session.send('Runtime.evaluate',{expression:'1'});await session.detach();let failed;try{await session.send('Runtime.evaluate',{expression:'window.vardo.state()'})}catch(e){failed=String(e)}assert(failed);save(path.join(out,'renderer-disconnected.json'),{at:Date.now(),failedRead:failed,actualSessionDetached:true});
 await browser.close(); // connectOverCDP disconnect: never ElectronApplication.close/app.close.
 await c.send('Debugger.disable');c.ws.close();
 meta.readyAt=Date.now();meta.initial=initial;save(path.join(out,'ready.json'),meta);meta.collectorPid=detached(['collect',out],out,'collector');save(path.join(out,'ready.json'),meta);console.log('READY '+JSON.stringify(meta));
}
async function main(){const [cmd,arg,extra]=process.argv.slice(2);
 if(cmd==='arm'||cmd==='rehearse'){
 const base=path.join(repo,'dist/b032-independent');fs.mkdirSync(base,{recursive:true});const out=fs.mkdtempSync(path.join(base,cmd==='arm'?'manual-':'rehearsal-'));
 const setupPid=detached(['setup',out,cmd==='arm'?'real-sleep':'no-sleep',cmd==='arm'?'8':'0.3'],out,'setup');
 console.log('ATTEMPT '+out+' SETUP_PID '+setupPid);const ready=await wait(()=>fs.existsSync(path.join(out,'ready.json'))?json(path.join(out,'ready.json')):false,'READY (processes preserved on failure)',60000);
 await wait(()=>fs.existsSync(path.join(out,'capture.json'))&&json(path.join(out,'capture.json')).appAlive,'read-only collector capture');
 await wait(()=>!alive(setupPid),'setup controller disconnected/exited');
 const capture=json(path.join(out,'capture.json'));assert(alive(ready.watcherPid)&&alive(ready.collectorPid)&&alive(ready.appPid),'independent processes alive at READY');for(const n of ['opens','helpers','posts','consent'])assert.equal(capture.latest.state[n],0,n);assert.equal(capture.latest.state.enableReviews,1);assert.equal(capture.latest.life.bindings.length,1);assert.equal(capture.latest.life.bindings[0].eligible,true);assert.equal(capture.db.background_approvals.length,0);assert.equal(capture.latest.queue.locks,0);assert.equal(capture.latest.queue.jobs.length,0);
 save(path.join(out,'READY-verified.json'),{at:Date.now(),setupControllerExited:true,appAlive:alive(ready.appPid),watcherAlive:alive(ready.watcherPid),collectorAlive:alive(ready.collectorPid),capture});console.log('READY '+JSON.stringify(ready));
 if(cmd==='rehearse'){
 const collector=ready.collectorPid,beforeFault=json(path.join(out,'capture.json'));process.kill(collector,'SIGKILL');await wait(()=>!alive(collector),'collector killed');await pause(2500);const restarted=detached(['collect',out],out,'collector-restarted');await wait(()=>json(path.join(out,'capture.json')).collectorPid===restarted,'restarted collector readback');const afterFault=json(path.join(out,'capture.json'));assert(afterFault.appAlive);assert.equal(afterFault.latest.pid,ready.appPid);assert(afterFault.mainRecords>beforeFault.mainRecords);save(path.join(out,'collector-fault.json'),{killedPid:collector,restartedPid:restarted,appPid:ready.appPid,at:Date.now(),beforeFault,afterFault});
 const c=await inspector((await(await fetch(`http://127.0.0.1:${ready.inspectPort}/json/list`)).json())[0].webSocketDebuggerUrl);await c.evaluate('__b032.breakRenderer();true');c.ws.close();
 await wait(()=>{try{const result=verify(out);save(path.join(out,'verification.json'),result);return result}catch(error){save(path.join(out,'verification-pending.json'),{at:Date.now(),status:'WAITING_OR_FAILED',error:String(error),noAutoQuit:true});return false}},'due + checkpoint + two subsequent actual 30-second product ticks',240000);
 assert(alive(ready.appPid));const report=verify(out);assert.equal(report.identity.archive,ready.identityBefore.archive);assert.equal(report.identity.executable,ready.identityBefore.executable);save(path.join(out,'verification.json'),report);console.log('PASS '+out);await finish(out);console.log('EXPLICIT_FINISH '+out);
 }return;
 }
 if(cmd==='setup')return setup(arg,extra,Number(process.argv[5]));
 if(cmd==='watch'){const m=json(path.join(arg,'launch.json'));append(path.join(arg,'exit-watcher.jsonl'),{kind:'watcher-start',pid:process.pid,appPid:m.appPid,at:Date.now()});while(alive(m.appPid)){append(path.join(arg,'exit-watcher.jsonl'),{kind:'alive',at:Date.now(),appPid:m.appPid});await pause(1000)}append(path.join(arg,'exit-watcher.jsonl'),{kind:'actual-process-exit',at:Date.now(),appPid:m.appPid,noRestart:true});return}
 if(cmd==='collect'){save(path.join(arg,'collector-'+process.pid+'.json'),{pid:process.pid,startedAt:Date.now(),readOnly:true});while(!fs.existsSync(path.join(arg,'FINISHED'))){try{const m=json(path.join(arg,'ready.json'));const text=fs.readFileSync(path.join(arg,'main.jsonl'),'utf8');const lines=text.trim().split('\n');save(path.join(arg,'capture.json'),{at:Date.now(),collectorPid:process.pid,appAlive:alive(m.appPid),mainRecords:lines.length,latest:JSON.parse(lines.at(-1)),db:readDB(m.profile)});}catch(e){append(path.join(arg,'collector-errors.jsonl'),{at:Date.now(),error:String(e)})}await pause(1500)}return}
 if(cmd==='verify'){if(extra==='real-sleep'){const p=spawnSync('/usr/bin/pmset',['-g','log'],{encoding:'utf8',maxBuffer:64*1024*1024});assert.equal(p.status,0,p.stderr);fs.writeFileSync(path.join(arg,'pmset.log'),p.stdout)}const r=verify(path.resolve(arg),extra??'no-sleep');save(path.join(arg,'verification-'+(extra??'no-sleep')+'.json'),r);console.log(JSON.stringify({status:r.status,out:arg,appPid:r.appPid,mainRecords:r.mainRecords,subsequentRealProductTicks:r.subsequentRealProductTicks,realSleepClaim:r.realSleepClaim}));return}
 if(cmd==='status'){const m=json(path.join(arg,'ready.json'));console.log(JSON.stringify({ready:m,appAlive:alive(m.appPid),capture:json(path.join(arg,'capture.json'))}));return}
 if(cmd==='finish')return finish(path.resolve(arg));
 throw Error('Usage: node tests/b032-independent.mjs arm|rehearse|status DIR|verify DIR [real-sleep]|finish DIR');
}
async function finish(out){const m=json(path.join(out,'ready.json'));assert(alive(m.appPid),'app already exited; preserve watcher evidence');const targets=await(await fetch(`http://127.0.0.1:${m.inspectPort}/json/list`)).json(),c=await inspector(targets[0].webSocketDebuggerUrl);await c.evaluate('setImmediate(()=>__b032.finish());true');c.ws.close();await wait(()=>!alive(m.appPid),'explicit finish exit');
 const d=new DatabaseSync(path.join(m.profile,'vardo.sqlite'),{readOnly:true});try{d.exec("VACUUM INTO '"+path.join(out,'final.sqlite').replaceAll("'","''")+"'")}finally{d.close()}
 await wait(()=>fs.readFileSync(path.join(out,'exit-watcher.jsonl'),'utf8').includes('actual-process-exit'),'independent exit watcher confirmation');
 save(path.join(out,'FINISHED'),{at:Date.now(),appPid:m.appPid,explicit:true,snapshot:path.join(out,'final.sqlite'),snapshotSha256:sha(path.join(out,'final.sqlite'))});console.log('FINISHED '+out)}
if(process.argv[1]===self)main().catch(e=>{console.error(e.stack);process.exitCode=1});
