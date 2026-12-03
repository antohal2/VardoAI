// Real packaged queue/SQLite/worker acceptance. Only locally authored harmless
// commands and text. Native answers and provider replies are explicitly synthetic.
import {_electron} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
const sha=b=>createHash('sha256').update(b).digest('hex');
const root=await fs.realpath(await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/b027-packaged-'))),profile=path.join(root,'profile');
const projects=await Promise.all(['A','B','C','D'].map(async n=>{const p=path.join(root,n);await fs.mkdir(p);await fs.writeFile(path.join(p,'source.txt'),'LOCAL_SOURCE_'+n+'\n');return p}));
const executable=await fs.realpath(process.execPath),fixture=path.join(root,'harmless.cjs'),trace=path.join(root,'process-trace.jsonl');
await fs.writeFile(fixture,"const fs=require('node:fs');const [trace,marker,ms]=process.argv.slice(2);function log(kind){const e={kind,marker,pid:process.pid,at:Date.now(),cwd:process.cwd()};fs.appendFileSync(trace,JSON.stringify(e)+'\\n');console.log(JSON.stringify(e))}log('start');setTimeout(()=>log('end'),Number(ms));");
const executablePath=path.resolve('dist/VardoAI-darwin-arm64/VardoAI.app/Contents/MacOS/VardoAI'),archive=path.join(path.dirname(executablePath),'../Resources/app.asar'),archiveHash=sha(await fs.readFile(archive));
const cases=[],measures=[],dbpath=path.join(profile,'vardo.sqlite');let app,w,panel;
const wait=async(f,ms=20000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await f())return;await new Promise(r=>setTimeout(r,20))}throw Error('B027 timeout')};
const state=()=>w.evaluate(()=>window.vardo.state());
const probe=()=>app.evaluate(()=>globalThis.__queueProbe);
const select=async p=>{await w.evaluate(p=>window.vardo.select(p),p);await wait(async()=>(await state()).folder===p)};
const setLimit=async n=>{await w.locator('#queueLimit').fill(String(n));await w.locator('#queueApply').click();await wait(async()=>(await state()).queue.limit===n)};
const submit=async(page,key,method,request)=>page.evaluate(({key,method,request})=>{window.__queueResults??={};window.vardo[method](request).then(value=>window.__queueResults[key]=value,error=>window.__queueResults[key]={error:error.message})},{key,method,request});
const result=async(page,key)=>{await wait(()=>page.evaluate(k=>Object.hasOwn(window.__queueResults??{},k),key),40000);return page.evaluate(k=>window.__queueResults[k],key)};
const command=(p,marker,ms=600)=>({executable,argv:[fixture,trace,marker,String(ms)],cwd:p,env:{},timeoutMs:10000,maxOutputBytes:8192});
const events=async()=>{try{return (await fs.readFile(trace,'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse)}catch(e){if(e.code==='ENOENT')return [];throw e}};
const dbread=fn=>{const db=new DatabaseSync(dbpath,{readOnly:true});try{return fn(db)}finally{db.close()}};
const rows=()=>dbread(db=>db.prepare('select * from runs order by created').all());
const queueRow=async(key,states=['queued','waiting_resource'])=>{let row;await wait(async()=>{row=(await state()).queue.jobs.find(j=>states.includes(j.state)&&rows().find(r=>r.id===j.id)?.file===projects[1]);return !!row});return row};
const peak=ev=>{let n=0,max=0;for(const e of [...ev].sort((a,b)=>a.at-b.at||(a.kind==='end'?-1:1))){n+=e.kind==='start'?1:-1;max=Math.max(n,max)}return max};
async function launch(){
 app=await _electron.launch({executablePath,args:['--user-data-dir='+profile]});await app.firstWindow();await wait(()=>app.windows().length>=2);w=app.windows().find(p=>!p.url().endsWith('#panel'));panel=app.windows().find(p=>p.url().endsWith('#panel'));await w.locator('#queueApply').waitFor();
 await app.evaluate(({dialog},p)=>{
  const q=globalThis.__queueProbe={pick:p,dialogs:[],held:[],hold:null,deny:null,requests:[],active:0,peak:0};
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[q.pick]});
  dialog.showMessageBox=async(_w,o)=>{q.dialogs.push({title:o.title,detail:o.detail,at:Date.now()});if(q.hold&&o.detail?.includes(q.hold))return new Promise(resolve=>{q.held.push({resolve,marker:q.hold});o.signal?.addEventListener('abort',()=>resolve({response:0}),{once:true})});return {response:q.deny&&o.detail?.includes(q.deny)?0:1}};
  globalThis.fetch=async(url,options)=>{
   if(String(url).endsWith('/models'))return new Response(JSON.stringify({data:['fixture-A','fixture-B','fixture-C','fixture-D'].map(id=>({id}))}));
   const body=JSON.parse(options.body),wire={url:String(url),body,at:Date.now()};q.requests.push(wire);q.active++;q.peak=Math.max(q.active,q.peak);
   try{await new Promise((resolve,reject)=>{const t=setTimeout(resolve,200);options.signal?.addEventListener('abort',()=>{clearTimeout(t);reject(Error('synthetic aborted'))},{once:true})});
    const first=body.tools.length>0,content=first?null:'# Result '+body.model+' '+body.messages.find(m=>m.role==='tool')?.content;
    return new Response(JSON.stringify({choices:[{finish_reason:first?'tool_calls':'stop',message:{role:'assistant',content,...(first?{tool_calls:[{id:'call-'+body.model,type:'function',function:{name:'files_read',arguments:JSON.stringify({path:'source.txt'})}}]}:{})}}]}));
   }finally{q.active--}
  };
 },projects[0]);
}
try{
 await launch();
 for(let i=0;i<projects.length;i++){
  await app.evaluate((_,p)=>globalThis.__queueProbe.pick=p,projects[i]);await w.locator('#choose').click();await wait(async()=>(await state()).folder===projects[i]);await w.evaluate(p=>window.vardo.addSource(p,{root:p,file:'source.txt'}),projects[i]);await w.evaluate(()=>window.vardo.models());await w.evaluate(({p,id})=>window.vardo.connection(p,id),{p:projects[i],id:'fixture-'+['A','B','C','D'][i]});
 }
 for(const limit of [1,2,4]){
  await setLimit(limit);const markers=[];let observedPeak=0,queued=false;
  for(let i=0;i<4;i++){const marker=`limit-${limit}-${i}`,page=i%2?panel:w;markers.push({marker,page});await select(projects[i]);await submit(page,marker,'terminal',command(projects[i],marker,700));}
  await wait(async()=>{const s=await state();observedPeak=Math.max(observedPeak,s.queue.running);queued ||=s.queue.jobs.some(j=>['queued','waiting_resource'].includes(j.state));return s.queue.jobs.length===0});
  for(const {marker,page} of markers){const r=await result(page,marker);assert.equal(r.ok,true,JSON.stringify(r));assert.equal(r.output.groupGone,true);assert.equal(r.output.exitCode,0)}
  const ev=(await events()).filter(e=>markers.some(m=>m.marker===e.marker)),actualPeak=peak(ev);assert.equal(actualPeak,limit);assert.ok(observedPeak<=limit);if(limit<4)assert.equal(queued,true);measures.push({limit,actualProcessPeak:actualPeak,observedCorePeak:observedPeak,elapsedMs:Math.max(...ev.map(e=>e.at))-Math.min(...ev.map(e=>e.at)),events:ev});
 }
 cases.push({label:'real-main-and-panel-shared-queue-configured-1-2-4',measures});
 // Same-project Terminal lock, independent project continues.
 await setLimit(2);const contention=[];
 for(const [i,p]of [projects[0],projects[0],projects[1]].entries()){const marker='contention-'+i;await select(p);await submit(w,marker,'terminal',command(p,marker,700));contention.push(marker)}
 await wait(async()=>(await state()).queue.jobs.some(j=>j.state==='waiting_resource'));
 for(const marker of contention)assert.equal((await result(w,marker)).ok,true);
 const cev=(await events()).filter(e=>contention.includes(e.marker));const time=(marker,kind)=>cev.find(e=>e.marker===marker&&e.kind===kind).at;assert.ok(time('contention-1','start')>=time('contention-0','end'));assert.ok(time('contention-2','start')<time('contention-0','end'));assert.equal(peak(cev),2);cases.push({label:'same-project-Terminal-lock-FIFO-independent-project-continues',events:cev});
 // A waiting native answer cannot monopolize limit=1.
 await setLimit(1);await app.evaluate(()=>globalThis.__queueProbe.hold='held-consent');await select(projects[0]);await submit(w,'held-consent','terminal',command(projects[0],'held-consent',100));await wait(()=>app.evaluate(()=>globalThis.__queueProbe.held.length===1));assert.equal((await state()).queue.running,0);
 await submit(w,'held-same-project','terminal',command(projects[0],'held-same-project',100));await wait(async()=>(await state()).queue.jobs.some(j=>j.state==='waiting_resource'));assert.equal((await events()).some(e=>e.marker==='held-same-project'),false);
 await select(projects[1]);await submit(panel,'independent-consent','terminal',command(projects[1],'independent-consent',150));assert.equal((await result(panel,'independent-consent')).ok,true);await select(projects[0]);await app.evaluate(()=>{const q=globalThis.__queueProbe;q.hold=null;q.held.splice(0).forEach(h=>h.resolve({response:1}))});assert.equal((await result(w,'held-consent')).ok,true);assert.equal((await result(w,'held-same-project')).ok,true);const heldEvents=(await events()).filter(e=>['held-consent','held-same-project'].includes(e.marker));assert.ok(heldEvents.find(e=>e.marker==='held-same-project'&&e.kind==='start').at>=heldEvents.find(e=>e.marker==='held-consent'&&e.kind==='end').at);cases.push({label:'held-native-consent-releases-slot-retains-bounded-resource-lease-and-own-identity',events:heldEvents});
 // Block queue with real fixture process. Queued Stop/deny/root revoke dispatch no command.
 for(const mutation of ['cancel','deny','revoke']){
  const blocker='blocker-'+mutation,blocked='blocked-'+mutation;await select(projects[0]);await submit(w,blocker,'terminal',command(projects[0],blocker,1200));await wait(async()=>(await events()).some(e=>e.marker===blocker&&e.kind==='start'));
  await select(projects[1]);await submit(w,blocked,'terminal',command(projects[1],blocked,100));const j=await queueRow(blocked);
  if(mutation==='cancel'){await w.locator(`[data-queue-run="${j.id}"] button`).click()}
  if(mutation==='deny')await w.evaluate(p=>window.vardo.setPolicy(p,{project:p,tool:'terminal_execute',scope:'project',resource:'',decision:'deny'}),projects[1]);
  if(mutation==='revoke')await w.evaluate(p=>window.vardo.revokeRoot(p,p),projects[1]);
  const out=await result(w,blocked);assert.equal(out.ok,false,JSON.stringify(out));assert.equal((await events()).some(e=>e.marker===blocked),false);const dispatched=dbread(db=>db.prepare("select * from events where run=? and type='terminal:ModuleInvocation'").all(j.id));assert.equal(dispatched.length,0);assert.equal((await result(w,blocker)).ok,true);cases.push({label:'queued-'+mutation+'-zero-command-and-zero-SDK-invocations',runId:j.id,out});
  if(mutation==='deny')await w.evaluate(p=>window.vardo.setPolicy(p,{project:p,tool:'terminal_execute',scope:'project',resource:'',decision:'allow'}),projects[1]);
  if(mutation==='revoke'){await app.evaluate((_,p)=>globalThis.__queueProbe.pick=p,projects[1]);await w.evaluate(p=>window.vardo.addRoot(p),projects[1]);const s=(await state()).project.sources[0];await w.evaluate(({p,id})=>window.vardo.restoreSource(p,id),{p:projects[1],id:s.id})}
 }
 // Different adapters and both windows use the SAME execution budget, not
 // separate per-tool queues. Inspect durable invocations before freeing the slot.
 await select(projects[0]);await submit(w,'shared-adapters-holder','terminal',command(projects[0],'shared-adapters-holder',1200));await wait(async()=>(await events()).some(e=>e.marker==='shared-adapters-holder'&&e.kind==='start'));await select(projects[1]);await submit(panel,'shared-text','text',{text:'BENIGN_B_ONLY'});await submit(w,'shared-files','files',{operation:'read_text',rootId:projects[1],path:'source.txt'});await wait(async()=>(await state()).queue.jobs.filter(j=>j.projectId===projects[1]&&j.state==='queued').length===2);const sharedWaiters=(await state()).queue.jobs.filter(j=>j.projectId===projects[1]);for(const j of sharedWaiters)assert.equal(dbread(db=>db.prepare("select count(*) as n from events where run=? and type in ('sdk:ModuleInvocation','v1:ToolInvocation')").get(j.id).n),0);assert.equal((await result(w,'shared-adapters-holder')).ok,true);assert.equal((await result(panel,'shared-text')).ok,true);const sharedFile=await result(w,'shared-files');assert.equal(sharedFile.ok,true,JSON.stringify(sharedFile));assert.ok(sharedFile.text.includes('LOCAL_SOURCE_B'));cases.push({label:'Terminal-Text-Files-and-main-panel-share-one-slot-budget',waiters:sharedWaiters.map(j=>j.id)});
 // Declining exact native consent must not dispatch; another task still runs.
 await app.evaluate(()=>globalThis.__queueProbe.deny='deny-consent');await select(projects[0]);await submit(w,'deny-consent','terminal',command(projects[0],'deny-consent',100));const denied=await result(w,'deny-consent');assert.equal(denied.code,'APPROVAL_DENIED');assert.equal((await events()).some(e=>e.marker==='deny-consent'),false);await app.evaluate(()=>globalThis.__queueProbe.deny=null);cases.push({label:'native-denial-before-dispatch',denied});
 // Default real wall-clock limits: a held native answer and blocked resource
 // both settle after 30 seconds; the queue never launches the timed-out work.
 await setLimit(1);await app.evaluate(()=>globalThis.__queueProbe.hold='timeout-approval');await select(projects[0]);const approvalStart=Date.now();await submit(w,'timeout-approval','terminal',command(projects[0],'timeout-approval',100));await wait(()=>app.evaluate(()=>globalThis.__queueProbe.held.length===1));
 await select(projects[1]);await submit(w,'timeout-holder','terminal',{...command(projects[1],'timeout-holder',35000),timeoutMs:45000});await wait(async()=>(await events()).some(e=>e.marker==='timeout-holder'&&e.kind==='start'));const queueStart=Date.now();await submit(w,'timeout-resource','terminal',command(projects[1],'timeout-resource',100));await wait(async()=>(await state()).queue.jobs.some(j=>j.state==='waiting_resource'));
 const timeoutApproval=await result(w,'timeout-approval'),approvalElapsed=Date.now()-approvalStart;assert.equal(timeoutApproval.code,'APPROVAL_TIMEOUT');const timeoutResource=await result(w,'timeout-resource'),queueElapsed=Date.now()-queueStart;assert.equal(timeoutResource.code,'QUEUE_TIMEOUT');assert.ok(approvalElapsed>=29500&&approvalElapsed<35000);assert.ok(queueElapsed>=29500&&queueElapsed<35000);assert.equal((await events()).some(e=>['timeout-approval','timeout-resource'].includes(e.marker)),false);await w.locator('#cancel').click();await result(w,'timeout-holder');await app.evaluate(()=>{globalThis.__queueProbe.hold=null;globalThis.__queueProbe.held=[]});cases.push({label:'real-default-30s-resource-and-approval-timeouts-no-late-dispatch',approvalElapsedMs:approvalElapsed,resourceWaitElapsedMs:queueElapsed,timeoutApproval,timeoutResource});
 // Real Files no-clobber known target contention, and multi-key moves.
 await select(projects[0]);await setLimit(2);const target='contended.txt';
 await Promise.all(['one','two'].map(key=>submit(w,'write-'+key,'files',{operation:'write_text',rootId:projects[0],path:target,text:key,expectedRevision:null})));
 const writes=await Promise.all(['one','two'].map(key=>result(w,'write-'+key)));assert.equal(writes.filter(r=>r.ok).length,1);const saved=await fs.readFile(path.join(projects[0],target),'utf8');assert.ok(['one','two'].includes(saved));
 const rev=sha(Buffer.from(saved));const move=await w.evaluate(({p,rev})=>window.vardo.files({operation:'move',rootId:p,path:'contended.txt',destinationRootId:p,destination:'moved.txt',expectedRevision:rev}),{p:projects[0],rev});assert.equal(move.ok,true,JSON.stringify(move));assert.equal(await fs.readFile(path.join(projects[0],'moved.txt'),'utf8'),saved);await assert.rejects(fs.stat(path.join(projects[0],target)),{code:'ENOENT'});cases.push({label:'Files-same-canonical-target-no-clobber-and-atomic-multi-key-move',writes,move,saved});
 // Separate sources, models and approvals across genuinely overlapping provider loops.
 for(let i=0;i<2;i++){await select(projects[i]);await submit(i?panel:w,'ai-'+i,'send',{folder:projects[i],file:'source.txt',prompt:'LOCAL_TASK_'+['A','B'][i],model:'fixture-'+['A','B'][i],mode:'result'})}
 for(let i=0;i<2;i++)await result(i?panel:w,'ai-'+i);
 const ai=rows().filter(r=>r.prompt.startsWith('LOCAL_TASK_'));assert.equal(ai.length,2);const wire=(await probe()).requests;assert.equal(wire.length,4);
 for(let i=0;i<2;i++){const letter=['A','B'][i],other=['B','A'][i],row=ai.find(r=>r.folder===projects[i]);assert.equal(row.status,'Завершено',JSON.stringify(row));const text=await fs.readFile(row.result,'utf8');assert.ok(text.includes('LOCAL_SOURCE_'+letter));assert.ok(!text.includes('LOCAL_SOURCE_'+other));for(const request of wire.filter(r=>r.body.model==='fixture-'+letter)){const body=JSON.stringify(request.body);assert.ok(!body.includes('LOCAL_SOURCE_'+other));assert.ok(!body.includes('LOCAL_TASK_'+other));assert.ok(request.body.tools.every(t=>t.function.name==='files_read'))}}
 assert.equal((await probe()).peak,2);cases.push({label:'overlapping-provider-loops-project-model-source-tool-authorization-isolated',runs:ai,wire,syntheticInference:true});
 const beforeLimit=(await state()).queue.limit;for(const value of [0,17,1.5,'2']){const invalid=await w.evaluate(async value=>{try{await window.vardo.queueLimit(value);return false}catch{return true}},value);assert.equal(invalid,true);assert.equal((await state()).queue.limit,beforeLimit)}
 const foreign=await app.evaluate(async({app,BrowserWindow})=>{const path=process.getBuiltinModule('node:path'),f=new BrowserWindow({show:false,webPreferences:{preload:path.join(app.getAppPath(),'desktop/preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}});try{await f.loadFile(path.join(app.getAppPath(),'desktop/index.html'));return await f.webContents.executeJavaScript('window.vardo.queueLimit(16).then(()=>true,()=>false)')}finally{f.destroy()}});assert.equal(foreign,false);assert.equal((await state()).queue.limit,beforeLimit);const forged=await w.evaluate(request=>window.vardo.terminal(request),{...command(projects[1],'forged',100),approved:true,resources:[]});assert.equal(forged.code,'INVALID_INPUT');cases.push({label:'foreign-sender-invalid-limits-and-forged-authority-never-expand-rights',foreign,forged});
 // Stop an executing managed command: Core retains slot until real process cleanup.
 await setLimit(1);await select(projects[0]);await submit(w,'running-stop','terminal',command(projects[0],'running-stop',8000));await wait(async()=>(await events()).some(e=>e.marker==='running-stop'&&e.kind==='start'));const owned=(await events()).find(e=>e.marker==='running-stop'&&e.kind==='start');await w.locator('#cancel').click();const stopped=await result(w,'running-stop');assert.equal(stopped.ok,false);await wait(async()=>{try{process.kill(owned.pid,0);return false}catch(e){return e.code==='ESRCH'}});cases.push({label:'actual-UI-running-Stop-owned-PID-reaped-no-rollback-claim',stopped,pid:owned.pid});
 await wait(async()=>(await state()).queue.jobs.length===0);assert.equal((await state()).queue.locks,0);await setLimit(4);
 const files=['core/queue.mjs','core/run.mjs','core/proposal.mjs','desktop/run-queue.mjs','desktop/main.cjs','desktop/store.cjs','desktop/preload.cjs','desktop/ui.js','desktop/index.html'];const packaged=await app.evaluate(({app},files)=>{const fs=process.getBuiltinModule('node:fs'),crypto=process.getBuiltinModule('node:crypto');return Object.fromEntries(files.map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(app.getAppPath()+'/'+f)).digest('hex')]))},files);for(const [f,h]of Object.entries(packaged))assert.equal(sha(await fs.readFile(f)),h,f);
 const observed=await probe();delete observed.held;await app.close();app=null;
 const durable=dbread(db=>({runs:db.prepare('select * from runs').all(),events:db.prepare("select * from events where type like 'queue:%'").all(),integrity:db.prepare('pragma quick_check').get().quick_check,limit:db.prepare("select value from preferences where key='parallelLimit'").get().value}));assert.equal(durable.integrity,'ok');assert.equal(durable.limit,4);
 for(const p of new Set((await events()).filter(e=>e.kind==='start').map(e=>e.pid)))assert.throws(()=>process.kill(p,0),{code:'ESRCH'});
 await launch();assert.equal((await state()).queue.limit,4);assert.equal((await state()).queue.jobs.length,0);assert.equal((await state()).queue.locks,0);await app.close();app=null;assert.equal(sha(await fs.readFile(archive)),archiveHash);cases.push({label:'independent-SQLite-integrity-queue-journal-limit-restart-no-auto-replay-and-all-fixture-PIDs-gone'});
 const evidence={status:'PASS',kind:'real-packaged-B027-queue',observedAt:new Date().toISOString(),root,executablePath,archiveHash,packaged,synthetic:['authored harmless command and source fixtures','native picker and exact consent answers/held answer','provider responses at original fetch boundary; NOT live inference'],liveInference:'NOT_RUN',measures,cases,caseCount:cases.length,observed,durable,trace:await events()};await fs.writeFile('docs/reports/B027_PACKAGED_EVIDENCE.json',JSON.stringify(evidence,null,2));console.log(JSON.stringify({status:'PASS',cases:cases.length,measures,root}));
}finally{if(app)await app.close()}
