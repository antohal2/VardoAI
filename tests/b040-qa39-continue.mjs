// QA39 combined real packaged project. No build, source patch, real Mail or secret.
// Native answers/pickers are synthetic; every model request is forwarded unchanged.
import {_electron} from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {makeInstalledFixture} from './installed-module-fixture.mjs';
import {pdf,zip,docx,xlsx} from './document-fixtures.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const [inputArg,outArg]=process.argv.slice(2);assert.ok(inputArg&&outArg);
const input=path.resolve(inputArg),e=JSON.parse(await fs.readFile(input,'utf8')),out=path.resolve(outArg);
const {bundle,exe,archive,root,profile,project,model,origin}=e;
const pkg=path.join(root,'Post-build independent module'),skill=path.join(root,'diagnostic-skill');
const sdk='/Users/apetrenko/dev/mail-mcp/node_modules/@modelcontextprotocol/sdk',server=path.join(sdk,'dist/esm/examples/server/mcpServerOutputSchema.js'),observer=path.join(import.meta.dirname,'b049-independent-stdio-observer.mjs');
assert.equal(sha(await fs.readFile(archive)),e.archiveBefore);await fs.mkdir(out,{recursive:false});await fs.cp(path.dirname(input),path.join(out,'prior'),{recursive:true});
e.priorCapture={input,sha256:sha(await fs.readFile(input)),status:e.status,error:e.error};e.out=out;e.status='RUNNING_CONTINUATION';delete e.error;
let observed={wire:0,reviews:0,workers:0,helpers:0,ipc:0};e.ipc??=[];
let app,w,detailBusy=false;
const persist=()=>fs.writeFile(path.join(out,'evidence.json'),JSON.stringify(e,null,2));
async function collect(){if(!app)return;const data=await app.evaluate(()=>{const p=globalThis.__qa39;return {wire:p.wire,reviews:p.reviews,workers:p.workers,helpers:p.helpers,ipc:p.ipc}});for(const k of Object.keys(data)){e[k].push(...data[k].slice(observed[k]));observed[k]=data[k].length}await persist()}
async function pump(){if(!app||detailBusy)return;const d=app.windows().find(p=>p.url().endsWith('/review-details.html'));if(!d)return;detailBusy=true;try{if(!await d.evaluate(()=>typeof document.querySelector('button')?.onclick==='function'))return;const text=await d.locator('pre').textContent();await app.evaluate((_,text)=>{const p=globalThis.__qa39;if(!p.activeReview)throw Error('fresh review missing');p.activeReview.full=text;p.activeReview.inspected=true},text);await d.getByRole('button',{name:'Вернуться к решению'}).click()}finally{detailBusy=false}}
async function wait(f,label,ms=30000){const end=Date.now()+ms;while(Date.now()<end){await pump();const v=await f();if(v)return v;await new Promise(r=>setTimeout(r,70))}throw Error('TIMEOUT '+label)}
async function driven(work,label='IPC',ms=240000){let done=false;const p=work.then(value=>({value}),error=>({error})).finally(()=>done=true);await wait(()=>done,label,ms);const r=await p;if(r.error)throw r.error;return r.value}
const state=()=>w.evaluate(()=>window.vardo.state());
async function shot(name){await w.screenshot({path:path.join(out,name+'.png'),fullPage:true});e.screenshots.push({name:name+'.png',sha256:sha(await fs.readFile(path.join(out,name+'.png')))});await fs.writeFile(path.join(out,name+'.aria.yml'),await w.locator('body').ariaSnapshot())}
async function reveal(id){const l=w.locator(id);const settings=await l.evaluate(el=>!!el.closest('#settingsDrawer'));if(settings&&await w.locator('#settingsDrawer').isHidden())await w.locator('#openSettings').click();if(!settings&&await w.locator('#settingsDrawer').isVisible())await w.locator('#closeSettings').click();await l.evaluate(el=>{for(let p=el.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true});return l}
const click=async id=>(await reveal(id)).click();
const fill=async(id,value)=>(await reveal(id)).fill(value);
async function stage(label,fn){e.phase=label;await persist();const c={label,startedAt:new Date().toISOString()};e.cases.push(c);try{c.result=await fn();c.status='PASS'}catch(err){c.status='FAIL';c.error=err.stack;throw err}finally{c.endedAt=new Date().toISOString();await collect()}}
async function call(method,...args){return driven(w.evaluate(({method,args})=>window.vardo[method](...args),{method,args}),method)}
async function policy(tool,decision){return call('setPolicy',project,{project,scope:'project',resource:'',tool,decision})}
async function send(label,req,{visible=false,expect='Завершено',marker}={}){
 await collect();const before=new Set((await state()).runs.map(r=>r.id)),wireStart=e.wire.length;
 const base={folder:project,dialogId:e.dialogId,model,file:'source.txt',prompt:'Read selected file once and report its literal marker and value in short Markdown.'};
 let pending;if(visible){await fill('#file',req.file??base.file);await fill('#prompt',req.prompt??base.prompt);await click('#send')}else pending=w.evaluate(q=>window.vardo.send(q),{...base,...req});
 const id=await wait(async()=>(await state()).runs.find(r=>!before.has(r.id))?.id,label+' new run');
 await wait(async()=>{const s=await state(),r=s.runs.find(r=>r.id===id);return r&&!s.queue.jobs.some(j=>j.id===id)&&!['Выполняется','В очереди','Ожидает подтверждения'].includes(r.status)},label+' terminal',240000);
 if(pending)await pending;await collect();const run=(await state()).runs.find(r=>r.id===id),r={label,run,wireStart,wireEnd:e.wire.length};e.runs.push(r);
 if(run.artifacts?.length){r.markdown=await fs.readFile(run.artifacts[0].path,'utf8');r.sha256=sha(r.markdown);await fs.writeFile(path.join(out,label+'.md'),r.markdown)}
 await shot(label);await persist();assert.equal(run.status,expect,run.result);assert.equal(run.artifacts.length,1);assert.equal(run.artifacts[0].sha256,r.sha256);if(marker)assert.ok(r.markdown.includes(marker),label+' missing '+marker);return r;
}
async function launch(){observed={wire:0,reviews:0,workers:0,helpers:0,ipc:0};app=await _electron.launch({executablePath:exe,args:['--user-data-dir='+profile],cwd:root,env:{HOME:process.env.HOME,USER:process.env.USER,LOGNAME:process.env.LOGNAME,PATH:'/usr/bin:/bin:/usr/sbin:/sbin',TMPDIR:path.join(process.env.HOME,'.hermes/cache/scratch'),LANG:'en_US.UTF-8'},timeout:40000});
 await app.firstWindow();w=await wait(()=>app.windows().find(p=>/index\.html$/.test(p.url())),'main');await w.locator('#choose').waitFor({state:'attached'});await app.context().tracing.start({screenshots:true,snapshots:true,sources:true});
 await app.evaluate(({app,dialog,ipcMain},q)=>{
  const p=globalThis.__qa39={...q,pick:q.project,wire:[],reviews:[],workers:[],helpers:[],ipc:[],activeReview:null};
  const hash=s=>process.getBuiltinModule('node:crypto').createHash('sha256').update(s).digest('hex');
  dialog.showOpenDialog=async(_w,o)=>({canceled:false,filePaths:[p.pick]});
  dialog.showMessageBox=async(parent,o)=>{const buttons=[...o.buttons],first=buttons.length===3&&buttons[1]==='Все параметры…',second=!first&&buttons.includes('Все параметры…');const row={at:Date.now(),title:o.title,message:o.message,detail:o.detail??'',buttons,defaultId:o.defaultId,cancelId:o.cancelId,parentId:parent?.id,stage:first?'disclosure':second?'decision':'short'};p.reviews.push(row);
   if(first){if(p.activeReview)throw Error('OVERLAPPING_REVIEW');p.activeReview={requestId:p.reviews.length,inspected:false};row.requestId=p.activeReview.requestId;row.answer=1;return {response:1}}
   if(second){const active=p.activeReview;if(!active?.inspected)throw Error('FRESH_DETAILS_REQUIRED');Object.assign(row,{requestId:active.requestId,full:active.full});p.activeReview=null}
   row.answer=1;return {response:1};
  };
  const original=globalThis.fetch;globalThis.fetch=async(url,options)=>{if(!/^http:\/\/127\.0\.0\.1:1234\/v1\/(models|chat\/completions)$/.test(String(url)))throw Error('QA39_PROVIDER_SCOPE');const body=options?.body??null,row={at:Date.now(),url:String(url),body,...(body?{bodyHash:hash(body),bodyBase64:Buffer.from(body).toString('base64')}:{})};p.wire.push(row);try{const r=await original(url,options);row.status=r.status;row.response=await r.clone().text();row.responseHash=hash(row.response);row.responseBase64=Buffer.from(row.response).toString('base64');row.endedAt=Date.now();return r}catch(err){row.error=err.message;throw err}};
  const req=process.getBuiltinModule('node:module').createRequire(app.getAppPath()+'/package.json');
  for(const module of ['./sdk/host.mjs',process.resourcesPath+'/sdk/host.mjs']){const {ModuleWorker}=req(module),invoke=ModuleWorker.prototype.invoke;if(invoke.__qa39)continue;const wrapped=async function(tool,args,context,options){const row={at:Date.now(),tool,args:structuredClone(args),context:structuredClone(context),revision:this.revision,pid:this.pid};p.workers.push(row);try{const r=await invoke.call(this,tool,args,context,options);row.result=structuredClone(r);row.endedAt=Date.now();return r}catch(err){row.error=err.code??err.message;row.endedAt=Date.now();throw err}};wrapped.__qa39=true;ModuleWorker.prototype.invoke=wrapped}
  const cp=process.getBuiltinModule('node:child_process'),sync=cp.spawnSync;cp.spawnSync=function(file,args,options){const row={at:Date.now(),file:String(file)};if(String(file).endsWith('/files-helper')){row.request=JSON.parse(options.input);p.helpers.push(row)}const r=sync.call(this,file,args,options);if(row.request){try{row.response=JSON.parse(r.stdout)}catch{}row.endedAt=Date.now()}return r};process.getBuiltinModule('node:module').syncBuiltinESMExports();
 },{project});
 e.launch={pid:app.process().pid,...await app.evaluate(({app})=>({exe:process.execPath,profile:app.getPath('userData'),versions:process.versions,cwd:process.cwd()}))};assert.equal(e.launch.profile,profile);
}
async function close(){if(!app)return;await collect();await app.context().tracing.stop({path:path.join(out,'trace-'+(e.restarted?'2':'1')+'.zip')});await app.close();app=null}
try{
 await launch();await stage('explicit-project-schedule-connection',async()=>{await call('connection',project,model);return (await state()).project.connection});
 await stage('real-clock-once-schedule',async()=>{const due=new Date(Math.ceil((Date.now()+40000)/60000)*60000),iso=due.toISOString();e.schedule=await call('schedule',project,{id:null,definitionRevision:null,definition:{recurrence:'once',date:iso.slice(0,10),time:iso.slice(11,16),timezone:'UTC',weekdays:[],enabled:true,prompt:'Read source.txt and summarize the literal QA39 marker and shipment in one sentence.',connection:'lmstudio',model,tools:['files_read','files_create_markdown'],missedPolicy:'coalesce_latest',maxLateness:14400000}});await policy('files_create_markdown','allow');e.lifecycleEnabled=await call('lifecycleConfigure',project,{id:e.schedule.id,definitionRevision:e.schedule.definitionRevision,sourceId:e.source.id,enabled:true});assert.equal(e.lifecycleEnabled.enabled,true);const h=await wait(async()=>{const rows=await call('scheduleHistory',project);return rows.find(r=>r.scheduleId===e.schedule.id&&r.origin==='scheduled'&&r.state==='succeeded')},'actual timer scheduled completion',180000);e.scheduleHistory=h;await call('lifecycleConfigure',project,{id:e.schedule.id,definitionRevision:e.schedule.definitionRevision,sourceId:e.source.id,enabled:false});await shot('08-real-schedule');return h});
 await stage('live-documents-project-sources',async()=>{const results=[];for(const [f,marker]of [['budget.pdf','QA39_PDF_2042'],['shipment.docx','QA39_DOCX_3053'],['values.xlsx','QA39_XLSX_4064']]){await fill('#sourceFile',f);await click('#addSource');await wait(async()=>(await state()).project.sources.some(s=>s.file===f&&s.enabled),'source '+f);results.push(await send('09-'+path.extname(f).slice(1),{file:f,prompt:'Analyze only this selected extracted document. Repeat its QA39 marker and actual numeric values; cite exact page / paragraph / sheet-cell locators. Disclose extraction omissions and cached/missing-formula limitations. Brief Markdown.'},{marker}))}return results.map(r=>({id:r.run.id,artifact:r.run.artifacts[0]}))});
 await stage('same-profile-restart-provenance-memory-no-replay',async()=>{e.beforeRestart=await state();const postBefore=e.wire.filter(q=>q.body).length;await close();e.restarted=true;await launch();await new Promise(r=>setTimeout(r,1500));e.afterRestart=await state();await collect();assert.equal(e.wire.filter(q=>q.body).length,postBefore);assert.equal(e.afterRestart.dialogState.activeDialogId,e.dialogId);const proposal=e.afterRestart.runs.find(r=>r.id===e.runs.find(r=>r.label==='06-proposal').run.id);assert.equal(proposal.proposal.sourceHash,e.originals['source.txt']);const m=await call('memory',{operation:'search',query:'QA39_MEMORY_7097'});assert.equal(m.ok,true);assert.ok(m.result.some(x=>x.id===e.memory.id));await shot('10-restarted');return {dialogId:e.dialogId,proposal:proposal.proposal,memoryId:e.memory.id,postCount:0,activationReset:{module:e.afterRestart.moduleModel,skills:e.afterRestart.skills.map(s=>({id:s.id,active:s.active}))}}});
 await stage('visible-proposal-provenance-and-viewer',async()=>{const r=e.runs.find(r=>r.label==='06-proposal'),a=r.run.artifacts[0],before=e.wire.filter(q=>q.body).length;const button=w.locator('[data-artifact-id="'+a.id+'"]').first();await button.click();await wait(async()=>await w.locator('#artifactText').textContent()===r.markdown,'proposal viewer bytes');await w.locator('#artifactViewer details').evaluateAll(ds=>ds.forEach(d=>d.open=true));await shot('11-proposal-viewer-provenance');await collect();assert.equal(e.wire.filter(q=>q.body).length,before);await w.locator('#artifactBack').click();return {creator:r.run.id,artifactId:a.id,sha256:r.sha256,newProviderRequests:0}});
 e.status='PARTIAL_QA39_LM_SLICE_CAPTURED';
}catch(err){e.status='PARTIAL_OR_FAILED';e.error={phase:e.phase,message:err.message,stack:err.stack};process.exitCode=1;await shot('failure').catch(()=>{})}
finally{
 await close().catch(err=>e.closeError=err.message);
 const dbFile=path.join(profile,'vardo.sqlite');if(await fs.stat(dbFile).then(()=>true,()=>false)){const db=new DatabaseSync(dbFile,{readOnly:true});e.durable={quickCheck:db.prepare('pragma quick_check').get().quick_check};for(const table of ['runs','events','project_sources','tool_policies','memory_records','memory_index','schedules','schedule_occurrences','run_dialog_bindings']){try{e.durable[table]=db.prepare('select * from '+table).all()}catch{}}db.close();await fs.copyFile(dbFile,path.join(out,'vardo.sqlite'));}
 e.archiveAfter=sha(await fs.readFile(archive));assert.equal(e.archiveAfter,e.archiveBefore);assert.equal(sha(await fs.readFile(exe)),e.executableHash);e.originalsAfter={};for(const f of Object.keys(e.originals??{}))e.originalsAfter[f]=sha(await fs.readFile(path.join(project,f)));
 try{e.mcpStdio=(await fs.readFile(path.join(root,'weather-stdio.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);await fs.copyFile(path.join(root,'weather-stdio.jsonl'),path.join(out,'weather-stdio.jsonl'))}catch{}
 e.counts={cases:e.cases.length,passed:e.cases.filter(c=>c.status==='PASS').length,failed:e.cases.filter(c=>c.status==='FAIL').length,completionPOSTs:e.wire.filter(q=>q.body).length,interactiveArtifacts:e.runs.filter(r=>r.run.artifacts.length).length,workers:e.workers.length};e.finishedAt=new Date().toISOString();await persist();console.log(JSON.stringify({status:e.status,error:e.error,out,root,counts:e.counts},null,2));
}