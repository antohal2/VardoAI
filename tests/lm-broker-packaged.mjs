// Real packaged UI -> live loopback LM Studio -> trusted builtin utility worker
// -> unchanged wire result -> exact consent -> native Files -> SQLite/readback.
// Only picker/consent answers and passive fetch/worker observers are injected.
import {_electron} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
const sha=x=>createHash('sha256').update(x).digest('hex');
const root=await fs.realpath(await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/lm-broker-packaged-'))),profile=path.join(root,'profile');
const projects=['A','B'].map(x=>path.join(root,x)),markers=['LM_BROKER_ALPHA_637591','LM_BROKER_BETA_948263'];
for(let i=0;i<projects.length;i++){await fs.mkdir(projects[i]);await fs.writeFile(path.join(projects[i],'source.txt'),markers[i]+'\n🌍');await fs.writeFile(path.join(projects[i],'extra.txt'),'REVOKE_TOOL_CONTEXT_327159');}
const executablePath=path.resolve('dist/VardoAI-darwin-arm64/VardoAI.app/Contents/MacOS/VardoAI'),archive=path.join(path.dirname(executablePath),'../Resources/app.asar');
let app,w,model;const wire=[],worker=[],dialogs=[],runs=[],cases=[];
const wait=async(fn,ms=240000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await new Promise(r=>setTimeout(r,60))}throw Error('LM Broker packaged timeout')};
const state=()=>w.evaluate(()=>window.vardo.state());
async function collect(){const p=await app.evaluate(()=>{const p=globalThis.__lmBroker;const out={wire:p.wire,worker:p.worker,dialogs:p.dialogs};p.wire=[];p.worker=[];p.dialogs=[];return out});wire.push(...p.wire);worker.push(...p.worker);dialogs.push(...p.dialogs)}
async function launch(){
 app=await _electron.launch({executablePath,args:['--user-data-dir='+profile]});await wait(async()=>app.windows().some(p=>!p.url().endsWith('#panel')&&p.url().includes('index.html')),30000);w=app.windows().find(p=>!p.url().endsWith('#panel')&&p.url().includes('index.html'));await w.locator('#choose').waitFor();
 await app.evaluate(async({app,dialog})=>{
  const crypto=process.getBuiltinModule('node:crypto'),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
  const p=globalThis.__lmBroker={pick:null,wire:[],worker:[],dialogs:[],declineTool:false,holdTool:false};
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[p.pick]});
  dialog.showMessageBox=async(_w,o)=>{p.dialogs.push({title:o.title,message:o.message,detail:o.detail,buttons:o.buttons});if(o.title==='Разрешение инструмента модели'){if(p.declineTool)return {response:0};if(p.holdTool)return new Promise(r=>{p.release=r;o.signal?.addEventListener('abort',()=>r({response:0}),{once:true})})}return {response:1}};
  const original=globalThis.fetch;globalThis.fetch=async(url,options)=>{
   if(!String(url).startsWith('http://127.0.0.1:1234/v1/'))throw Error('Harness forbids external transport');
   const entry={url:String(url),body:options?.body??null,at:new Date().toISOString()};if(options?.body){entry.bodyBase64=Buffer.from(options.body).toString('base64');entry.bodySHA256=hash(options.body);p.wire.push(entry)}
   const response=await original(url,options);entry.status=response.status;entry.response=await response.clone().text();entry.responseBase64=Buffer.from(entry.response).toString('base64');entry.responseSHA256=hash(entry.response);return response;
  };
  const {ModuleWorker}=process.getBuiltinModule('node:module').createRequire(app.getAppPath()+'/package.json')(process.resourcesPath+'/sdk/host.mjs');
  const originalInvoke=ModuleWorker.prototype.invoke;
  ModuleWorker.prototype.invoke=async function(tool,args,context,options){const e={tool,args:structuredClone(args),context:structuredClone(context),revision:this.revision,state:this.state,pid:this.pid};p.worker.push(e);try{const result=await originalInvoke.call(this,tool,args,context,options);e.result=structuredClone(result);return result}catch(error){e.error=error.code??error.message;throw error}};
 });
}
async function choose(i){await app.evaluate((_,p)=>globalThis.__lmBroker.pick=p,projects[i]);await w.locator('#choose').click();await wait(async()=>(await state()).folder===projects[i]);await w.waitForFunction(()=>document.querySelector('#model').options.length>1);if(!model)model=await w.locator('#model option').nth(1).getAttribute('value');await w.locator('#model').selectOption(model);await wait(async()=>(await state()).project.connection?.id===model);await w.locator('#sourceFile').fill('source.txt');await w.locator('#addSource').click();await wait(async()=>(await state()).project.sources.some(s=>s.file==='source.txt'&&s.enabled));}
async function submit(label,i,{panel=false,cancel=false,expected='Завершено'}={}){
 await collect();const start=wire.length;let surface=w;
 if(panel){await w.evaluate(()=>window.vardo.panel());surface=app.windows().find(p=>p.url().endsWith('#panel'));await surface.locator('#send').waitFor()}
 await surface.locator('#file').fill('source.txt');await surface.locator('#prompt').fill('Use text_summarize exactly once on the exact source.txt text from the explicit project context (including its newline and globe). Do not use files_read; Core already supplied source data. Then write Markdown reporting the ACTUAL returned character and line counts, not a guess.');
 await surface.locator('#send').click();
 if(cancel){await wait(()=>app.evaluate(()=>typeof globalThis.__lmBroker.release==='function'));await w.evaluate(()=>window.vardo.cancel());}
 await wait(async()=>{const s=await state();return !s.busy&&s.runs[0]?.model===model&&s.runs[0]?.status!== 'Выполняется'&&s.runs[0]?.status!=='Ожидает подтверждения'});
 const s=await state(),r=s.runs[0];assert.equal(r.status,expected,JSON.stringify(r));await collect();const requests=wire.slice(start);
 if(expected==='Завершено'){
  assert.equal(requests.length,2);const first=JSON.parse(requests[0].response).choices[0].message,call=first.tool_calls[0];assert.equal(first.tool_calls.length,1);assert.equal(call.function.name,'text_summarize');
  const second=JSON.parse(requests[1].body),returned=second.messages.find(m=>m.role==='tool');assert.equal(returned.tool_call_id,call.id);
  const dispatched=worker.find(e=>e.context.runId===r.id);assert.ok(dispatched);assert.equal(returned.content,JSON.stringify({output:dispatched.result.output}));
  const markdown=await fs.readFile(r.result,'utf8'),artifact=r.artifacts[0];assert.ok(artifact);assert.equal(artifact.sha256,sha(markdown));assert.ok(markdown.includes(dispatched.context.operationId));assert.equal(dispatched.args.text,markers[i]+'\n🌍');assert.ok(markdown.includes(sha(markers[i]+'\n🌍')));assert.ok(!markdown.includes(markers[1-i]));
  await surface.locator(`[data-artifact-id="${artifact.id}"]`).click();await wait(async()=>await surface.locator('#artifactText').textContent()===markdown);
  runs.push({label,run:r,artifact,markdown,requests:requests.map(e=>wire.indexOf(e))});
  if(panel){await surface.evaluate(()=>window.vardo.main());await wait(async()=>await w.locator(`[data-artifact-id="${artifact.id}"]`).count()===1)}
 }else{assert.ok(!worker.some(e=>e.context.runId===r.id));assert.equal(requests.length,1);assert.ok(!(await fs.readdir(projects[i])).some(f=>f.includes(r.id)))}
 cases.push({label,status:r.status,runId:r.id,requests:requests.length});return r;
}
try{
 await launch();await choose(0);await w.locator('#sourceFile').fill('extra.txt');await w.locator('#addSource').click();await wait(async()=>(await state()).project.sources.length===2);await submit('A-live-worker-exact-save-readback',0);
 await choose(1);await submit('B-live-panel-isolated',1,{panel:true});
 await collect();await app.close();app=null;await launch();assert.equal((await state()).folder,projects[1]);assert.equal((await state()).project.connection.id,model);assert.ok((await state()).runs.some(r=>r.id===runs[1].run.id));
 await w.locator(`[data-artifact-id="${runs[1].artifact.id}"]`).click();await wait(async()=>await w.locator('#artifactText').textContent()===runs[1].markdown);cases.push({label:'restart-durable-artifact-fresh-authorized-readback'});
 await w.locator('#projects').selectOption(projects[0]);await wait(async()=>(await state()).folder===projects[0]);await w.locator('#sources > div').filter({hasText:'extra.txt'}).getByRole('button',{name:'Отозвать источник'}).click();await wait(async()=>(await state()).project.sources.find(s=>s.file==='extra.txt').enabled===0);
 await collect();await app.close();app=null;await launch();assert.equal((await state()).folder,projects[0]);assert.equal((await state()).project.sources.find(s=>s.file==='extra.txt').enabled,0);await app.evaluate((_,p)=>globalThis.__lmBroker.pick=p,projects[0]);await w.locator('#choose').click();assert.equal((await state()).project.sources.find(s=>s.file==='extra.txt').enabled,0);cases.push({label:'revocation-persists-second-restart-and-reselection'});
 const after=wire.length;await submit('A-live-after-source-revocation',0);for(const q of wire.slice(after))assert.ok(!q.body.includes('REVOKE_TOOL_CONTEXT_327159'));
 await app.evaluate(()=>globalThis.__lmBroker.declineTool=true);await submit('A-live-choice-declined-no-worker-no-file',0,{expected:'Отклонено'});await app.evaluate(()=>globalThis.__lmBroker.declineTool=false);
 await app.evaluate(()=>globalThis.__lmBroker.holdTool=true);await submit('A-live-choice-cancelled-before-worker',0,{cancel:true,expected:'Остановлено'});await app.evaluate(()=>{globalThis.__lmBroker.holdTool=false;globalThis.__lmBroker.release?.({response:1});delete globalThis.__lmBroker.release});
 // Trusted policy UI path; allow is durable but cannot override a deny.
 await w.evaluate(project=>window.vardo.setPolicy(project,{project,tool:'text_summarize',resource:'',scope:'project',decision:'deny'}),projects[0]);await submit('A-live-choice-policy-denied-no-worker',0,{expected:'Отклонено'});
 await w.evaluate(project=>window.vardo.setPolicy(project,{project,tool:'text_summarize',resource:'',scope:'project',decision:'allow'}),projects[0]);await submit('A-live-choice-policy-allow',0);
 await collect();
 const files=['core/model-tools.mjs','core/run.mjs','core/module-broker.mjs','sdk/broker.mjs','desktop/main.cjs','core/broker.mjs','core/artifacts.mjs','core/files.mjs'];const packaged=await app.evaluate(({app},files)=>{const f=process.getBuiltinModule('node:fs'),c=process.getBuiltinModule('node:crypto');return Object.fromEntries(files.map(x=>[x,c.createHash('sha256').update(f.readFileSync(app.getAppPath()+'/'+x)).digest('hex')]))},files);for(const [f,h]of Object.entries(packaged))assert.equal(sha(await fs.readFile(f)),h,f);
 assert.ok(worker.length);const archiveHash=sha(await fs.readFile(archive));
 await app.close();app=null;
 const db=new DatabaseSync(path.join(profile,'vardo.sqlite'),{readOnly:true});let journal;try{journal=db.prepare('select run,type,detail from events order by seq').all().map(row=>({...row,payload:JSON.parse(row.detail)}))}finally{db.close()}
 const evidence={status:'PASS',kind:'live-packaged-LM-Studio-builtin-broker',observedAt:new Date().toISOString(),root,profile,executablePath,archiveHash,model,markers,projects,packaged,synthetic:['isolated authored sources/projects','native picker and exact consent responses','passive forwarding fetch/worker observers'],liveInference:'COMPLETED',capture:'at main-process fetch; NOT packet capture',cases,runs,wire,worker,dialogs,journal,counts:{cases:cases.length,runs:runs.length,requests:wire.length,workerDispatches:worker.length}};
 await fs.writeFile('docs/reports/LM_BROKER_EVIDENCE.json',JSON.stringify(evidence,null,2));console.log(JSON.stringify({status:'PASS',root,model,counts:evidence.counts}));
}catch(error){await collect().catch(()=>{});await fs.writeFile('docs/reports/LM_BROKER_ATTEMPT.json',JSON.stringify({status:'FAILED',root,model,error:{message:error.message,stack:error.stack},cases,runs,wire,worker,dialogs},null,2));throw error}finally{if(app)await app.close()}
