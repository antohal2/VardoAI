// B044 supplied-package acceptance. NEVER builds or modifies the application.
// Real packaged IPC/Core/SQLite/files and (accept only) live LM Studio inference.
// Synthetic: fixture data, native answers, powerMonitor resume, expired DB timestamps.
// OS notification delivery/click belongs to the separate manual harness.
import {_electron} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import storage from '../desktop/store.cjs';
const args=process.argv.slice(2),exe=await fs.realpath(args[0]??process.env.B044_EXECUTABLE??''),model=args[1]??process.env.B044_MODEL;
assert.ok(exe.endsWith('.app/Contents/MacOS/VardoAI'),'supply unmodified packaged executable');
assert.ok(model,'supply explicit loaded LM Studio model ID');
const selected=(process.env.B044_CASES??'accept,denial,revoke,expiry,cancellation-late,restart').split(',');
const allowed=['accept','denial','revoke','expiry','cancellation-late','restart'];
for(const c of selected)assert.ok(allowed.includes(c),'unknown case '+c);
const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/b044-read-auto-'));
const reportDir=process.env.B044_EVIDENCE?path.resolve(process.env.B044_EVIDENCE):root;
await fs.mkdir(reportDir,{recursive:true});
const reportPath=path.join(reportDir,'automated-'+path.basename(root)+'.json');
const sha=b=>createHash('sha256').update(b).digest('hex');
const archive=path.resolve(path.dirname(exe),'../Resources/app.asar'),archiveBefore=sha(await fs.readFile(archive));
const evidence={status:'RUNNING',root,exe,model,archive,archiveBefore,cases:[],synthetic:['isolated projects/profile and harmless random source markers','native opt-in and exact-action answers, including held late answer','powerMonitor.emit(resume) drives the production scheduler; not real sleep/wake','expiry only: offline checkpoint/occurrence timestamps shifted beyond deadline, digest recomputed'],notRun:['real OS notification delivery/click','real sleep/wake/login/reboot lifecycle'],started:new Date().toISOString()};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(fn,label,ms=30000){const end=Date.now()+ms;while(Date.now()<end){const v=await fn();if(v)return v;await sleep(50)}throw Error('TIMEOUT '+label)}
const read=(filename,fn)=>{const db=new DatabaseSync(filename,{readOnly:true});try{return fn(db)}finally{db.close()}};
async function persist(){evidence.archiveAfter=sha(await fs.readFile(archive));assert.equal(evidence.archiveAfter,archiveBefore,'supplied archive changed');await fs.writeFile(reportPath,JSON.stringify(evidence,null,2));}
let app,w,currentDurable;
async function launch(profile,project){
 app=await _electron.launch({executablePath:exe,args:['--user-data-dir='+profile]});
 await app.firstWindow();await wait(()=>app.windows().length>=2,'main/panel');
 w=app.windows().find(p=>!p.url().endsWith('#panel'));assert.ok(w);
 await app.evaluate(({dialog},project)=>{
  const p=globalThis.__b044Read={opens:[],native:[],wire:[],dialogs:[],held:[],hold:false,answer:1,project};
  const f=process.getBuiltinModule('node:fs'),open=f.openSync;
  f.openSync=function(n,...a){if(typeof n==='string'&&n===project+'/source.txt')p.opens.push({path:n,at:Date.now()});return open.call(this,n,...a)};
  const cp=process.getBuiltinModule('node:child_process'),spawn=cp.spawnSync;
  cp.spawnSync=function(file,args,options){if(String(file).endsWith('/files-helper')){let q;try{q=JSON.parse(options.input)}catch{}if(q?.root?.folder===project)p.native.push(q)}return spawn.call(this,file,args,options)};
  process.getBuiltinModule('node:module').syncBuiltinESMExports();
  dialog.showMessageBox=async(_w,o)=>{p.dialogs.push({title:o.title,message:o.message,detail:o.detail});if(o.title==='Фон · явное включение')return {response:1};if(o.title==='Фоновое действие · точное подтверждение')return p.hold?new Promise(r=>p.held.push(r)):{response:p.answer};return {response:0}};
  const send=globalThis.fetch;globalThis.fetch=async(u,o)=>{
   const url=new URL(u);if(url.origin!=='http://127.0.0.1:1234')throw Error('OUTSIDE_LOOPBACK_TEST_SCOPE');
   if(!url.pathname.endsWith('/chat/completions'))return send(u,o);
   const entry={url:String(u),body:String(o.body),requestSHA256:process.getBuiltinModule('node:crypto').createHash('sha256').update(String(o.body)).digest('hex'),at:Date.now()};p.wire.push(entry);
   const r=await send(u,o);entry.status=r.status;entry.response=await r.clone().text();return r;
  };
 },project);
}
const ipc=(method,...args)=>w.evaluate(({method,args})=>window.vardo[method](...args),{method,args});
const observations=()=>app.evaluate(()=>{const {held,...p}=globalThis.__b044Read;return {...p,held:held.length}});
const close=async()=>{if(app){await app.close();app=null;w=null}};
try{
 for(const mode of selected){
  const c={mode,status:'RUNNING',stages:[]};evidence.cases.push(c);await persist();
  const project=path.join(root,mode),profile=path.join(root,mode+'-profile');await fs.mkdir(project);await fs.mkdir(profile);
  const marker='B044_READ_ONLY_'+randomUUID().replaceAll('-',''),sourcePath=path.join(project,'source.txt');await fs.writeFile(sourcePath,marker+'\n');
  const filename=path.join(profile,'vardo.sqlite'),store=new storage.Store(filename);store.createProject(project);const source=store.addSource(project,project,'source.txt');store.setConnection(project,model);store.select(project);
  store.setPolicy(project,{project,scope:'resource',resource:sourcePath,tool:'files_read',decision:'ask'});
  store.setPolicy(project,{project,scope:'project',resource:'',tool:'files_create_markdown',decision:'ask'});
  const now=Date.now(),due=new Date(now-60000).toISOString(),s=store.saveSchedule(project,{id:null,definitionRevision:null,definition:{recurrence:'once',date:due.slice(0,10),time:due.slice(11,16),timezone:'UTC',weekdays:[],enabled:true,prompt:'Read source.txt with files_read and include its exact synthetic marker in the Markdown result.',connection:'lmstudio',model,tools:['files_read','files_create_markdown'],missedPolicy:'coalesce_latest',maxLateness:14400000}},now-180000);store.db.close();
  Object.assign(c,{project,profile,filename,marker,schedule:s});
  const durable=()=>read(filename,db=>({integrity:db.prepare('pragma quick_check').get().quick_check,actions:db.prepare('select * from background_approvals order by rowid').all().map(r=>({...r,payload:JSON.parse(r.payload)})),occurrences:db.prepare('select * from schedule_occurrences order by rowid').all(),events:db.prepare('select * from events order by rowid').all()}));
  currentDurable=durable;
  const list=()=>ipc('backgroundApprovals',project);
  const zero=async()=>{const p=await observations();assert.deepEqual(p.opens,[],'protected fs.openSync before consent');assert.deepEqual(p.native,[],'protected helper dispatch before consent');assert.deepEqual(p.wire,[],'provider before consent');return p};
  const review=row=>ipc('backgroundReview',project,{id:row.id,digest:row.digest});
  await launch(profile,project);
  try{const enabled=await ipc('lifecycleConfigure',project,{enabled:true,id:s.id,definitionRevision:s.definitionRevision,sourceId:source.id});assert.equal(enabled.enabled,true)}catch(e){c.gap='READ_ASK_OPT_IN_REJECTED';c.error=String(e);c.observations=await zero();c.durable=durable();throw e}
  await app.evaluate(({powerMonitor})=>powerMonitor.emit('resume'));
  let row=await wait(async()=>{const rows=await list();return rows.find(r=>r.preview.tool==='files_read')},'durable files_read checkpoint');
  c.checkpoint=row;const occ=durable().occurrences.find(o=>o.id===row.occurrenceId);assert.ok(occ?.runId);c.runId=occ.runId;
  assert.equal(occ.state,'waiting_approval');
  const q=await wait(async()=>{const q=(await ipc('state')).queue;return q.jobs.length===0&&q.locks===0?q:false},'released execution slot AND resource lease');c.queue=q;
  const initial=durable(),saved=initial.actions.find(a=>a.id===row.id);assert.equal(saved.state,'waiting_approval');assert.equal(sha(JSON.stringify(saved.payload)),row.digest);assert.equal(saved.payload.model,model);
  assert.ok(JSON.stringify(row.preview).includes(sourcePath),'read preview must identify exact source');assert.ok(!JSON.stringify(row.preview).includes(marker),'no protected bytes in pending preview');
  c.beforeConsent=await zero();c.stages.push('durable-read-checkpoint-zero-preopens-zero-provider-released-queue');
  if(mode==='restart'||mode==='expiry'){
   c.beforeRestart=await observations();await close();
   if(mode==='expiry'){
    const db=new DatabaseSync(filename);try{const r=db.prepare('select * from background_approvals where id=?').get(row.id),p=JSON.parse(r.payload),shift=5*60*60*1000;p.deadline-=shift;db.prepare('update schedule_occurrences set startedAt=startedAt-? where id=?').run(shift,row.occurrenceId);db.prepare('update background_approvals set payload=?,digest=? where id=?').run(JSON.stringify(p),sha(JSON.stringify(p)),row.id);c.expiryInjection={shift,deadline:p.deadline}}finally{db.close()}
   }
   await launch(profile,project);await zero();
   const d=durable(),a=d.actions.find(a=>a.id===row.id);
   if(mode==='expiry'){
    assert.equal(a.state,'invalidated');assert.equal(a.reason,'DEADLINE_EXPIRED');assert.deepEqual(await list(),[]);c.stages.push('synthetically-aged-checkpoint-expires-without-read-or-provider');
   }else{
    assert.equal(a.state,'waiting_approval');assert.equal(a.digest,row.digest);assert.deepEqual((await ipc('state')).queue.jobs,[]);row=(await list()).find(r=>r.id===row.id);assert.ok(row);c.stages.push('restart-retains-exact-checkpoint-no-grant-no-replay');
    // Fresh native denial proves restart did not retain an approval.
    await app.evaluate(()=>globalThis.__b044Read.answer=0);assert.equal((await review(row)).state,'denied');await zero();
   }
  }else if(mode==='denial'){
   await app.evaluate(()=>globalThis.__b044Read.answer=0);assert.equal((await review(row)).state,'denied');await zero();c.stages.push('native-denial-zero-protected-opens-zero-provider');
  }else if(mode==='revoke'||mode==='cancellation-late'){
   await app.evaluate(()=>globalThis.__b044Read.hold=true);const pending=review(row).then(value=>({value}),error=>({error:String(error)}));
   await wait(async()=>(await observations()).held===1,'held synthetic native answer');await zero();
   if(mode==='revoke')await ipc('revokeSource',project,source.id);else await ipc('cancel',occ.runId);
   await app.evaluate(()=>{const p=globalThis.__b044Read;p.hold=false;for(const done of p.held.splice(0))done({response:1})});
   c.lateResponse=await pending;await zero();const a=durable().actions.find(a=>a.id===row.id);assert.ok(['cancelled','invalidated','denied'].includes(a.state),'late accept must not resume revoked/cancelled occurrence');c.stages.push(mode+'-late-native-accept-no-read-no-provider');
  }else{
   const accepted=await review(row);c.readResponse=accepted;await wait(async()=>{const p=await observations();return p.wire.length>0},'live provider after fresh read consent',240000);
   const output=await wait(async()=>(await list()).find(r=>r.preview.tool==='files_create_markdown'),'live inference output checkpoint',240000);c.output=output;
   assert.ok(output.preview.markdown.includes(marker));assert.ok(!(await fs.readdir(project)).some(f=>f.endsWith('.md')),'write is still parked');
   const p=await observations();assert.ok(p.opens.length+p.native.length>0,'actual source read required');assert.equal(p.wire.length,2,'complete live two-round read/completion');
   for(const e of p.wire){assert.equal(e.status,200);assert.equal(sha(e.body),e.requestSHA256);assert.equal(JSON.parse(e.body).model,model);assert.ok(e.body.includes(marker),'authorized source disclosure must reach live provider');JSON.parse(e.response)}
   const first=JSON.parse(p.wire[0].response).choices[0],call=first.message.tool_calls?.[0];assert.equal(call?.function.name,'files_read');assert.equal(first.finish_reason,'tool_calls');const second=JSON.parse(p.wire[1].body),result=second.messages.find(m=>m.role==='tool'&&m.tool_call_id===call.id);assert.ok(result?.content.includes(marker));assert.equal(JSON.parse(p.wire[1].response).choices[0].finish_reason,'stop');
   assert.equal((await review(output)).state,'succeeded');const bytes=await fs.readFile(output.preview.resource);assert.equal(sha(bytes),output.preview.sha256);assert.equal(bytes.toString(),output.preview.markdown);const st=await fs.stat(output.preview.resource);c.independentArtifact={path:output.preview.resource,sha256:sha(bytes),dev:String(st.dev),ino:String(st.ino),bytes:bytes.length};
   const receipts=durable().events.filter(e=>e.run===occ.runId&&e.type.endsWith(':Receipt')).map(e=>JSON.parse(e.detail));assert.ok(receipts.some(r=>r.outcome==='succeeded'&&r.detail?.sha256===sha(bytes)),'durable successful write receipt bound to occurrence run');c.receipts=receipts;c.stages.push('live-provider-tool-loop-and-independent-artifact-receipt');
  }
  c.observations=await observations();
  // Every exact read decision must disclose source and transmission purpose.
  const native=c.observations.dialogs.filter(d=>d.title==='Фоновое действие · точное подтверждение'&&d.message.includes('files_read'));
  if(mode!=='expiry')assert.ok(native.length,'fresh native read review required');
  for(const d of native){assert.ok(d.detail.includes(sourcePath));assert.ok(/transmi|disclos|AI context|переда|контекст|модел/i.test(d.detail),'native read review must disclose provider/context purpose');assert.ok(d.detail.includes(row.digest),'native exact digest');}
  await close();c.durable=durable();assert.equal(c.durable.integrity,'ok');
  if(mode!=='accept'){assert.deepEqual(await fs.readdir(project),['source.txt']);assert.ok(!c.durable.actions.some(a=>a.state==='succeeded'),'negative case cannot retain successful checkpoint')}
  c.status='PASS';await persist();
 }
 evidence.status='PASS';
}catch(e){evidence.status='FAIL';evidence.error={message:String(e),stack:e.stack};const c=evidence.cases.at(-1);if(c){c.status='FAIL';if(app)try{c.observations=await observations()}catch{}if(currentDurable)try{c.durable=currentDurable()}catch{}}process.exitCode=1;
}finally{await close();await persist();console.log(JSON.stringify({status:evidence.status,reportPath,root,cases:evidence.cases.map(c=>({mode:c.mode,status:c.status,gap:c.gap})),error:evidence.error?.message},null,2))}
