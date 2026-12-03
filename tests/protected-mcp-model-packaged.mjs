// Protected MCP ONLY against an unmodified specified final app or executable.
// Real LM Studio and Core/HTTP. No scripts or Terminal calls. Only authored data and native answers are synthetic.
import {launchSecretIsolated,cleanupSyntheticSecret} from './secret-isolated-launch.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {protectedFixture} from './protected-mcp-fixture.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
if(!process.argv[2])throw Error('Usage: node tests/protected-mcp-model-packaged.mjs /absolute/final.app [/absolute/evidence.json]');
if(process.argv[4]!==undefined)throw Error('No additional flags supported');
const sequentialOnly=false;
const specified=path.resolve(process.argv[2]),executablePath=specified.endsWith('.app')?path.join(specified,'Contents/MacOS/VardoAI'):specified;
const root=await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/interactive-lane-')),profile=path.join(root,'profile'),project=path.join(root,'Synthetic'),fixturePath=path.join(root,'Skill'),tokenPath=path.join(root,'ephemeral-token');
const output=path.resolve(process.argv[3]??path.join(root,'evidence.json')),archive=path.resolve(path.dirname(executablePath),'../Resources/app.asar'),archiveBefore=sha(await fs.readFile(archive));
await fs.mkdir(project);await fs.writeFile(path.join(project,'source.txt'),'SYNTHETIC_UI_BINDING_ONLY');
const source='',script=''; // No skill/script fixture or execution in this lane.
const physicalFiles=['sdk/host.mjs','sdk/protocol.mjs','sdk/broker.mjs','sdk/bootstrap.mjs','sdk/electron-transport.mjs','modules/terminal/index.mjs','modules/terminal/worker.mjs','modules/terminal/contract.mjs'],resources=path.resolve(path.dirname(executablePath),'../Resources'),physical=Object.fromEntries(await Promise.all(physicalFiles.map(async f=>[f,sha(await fs.readFile(path.join(resources,f)))])));
const fixture=await protectedFixture(),namespace='VardoAI Protected Diagnostic Synthetic '+randomUUID(),wire=[],worker=[],dialogs=[],cases=[],runs=[],logs=[];
let secretDiagnostics;
let app,w,model,entry,connection,credentialConfig,packaged,status='FAIL',blocker;
const wait=async(fn,ms=180000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await new Promise(r=>setTimeout(r,40))}throw Error('Interactive acceptance deadline')};
const state=()=>w.evaluate(()=>window.vardo.state());
async function collect(){const q=await app.evaluate(()=>{const p=globalThis.__interactive;const q={wire:p.wire,worker:p.worker,dialogs:p.dialogs};p.wire=[];p.worker=[];p.dialogs=[];return q});wire.push(...q.wire);worker.push(...q.worker);dialogs.push(...q.dialogs)}
async function controls(values){await app.evaluate((_,v)=>Object.assign(globalThis.__interactive,v),values)}
async function policy(tool,decision){await w.evaluate(({project,tool,decision})=>window.vardo.setPolicy(project,{project,scope:'project',resource:'',tool,decision}),{project,tool,decision})}
async function start(family){await collect();const before=(await state()).runs[0]?.id,start=wire.length,dispatch=worker.length,call=fixture.requests.filter(r=>r.rpc==='tools/call').length;await w.locator('#modelFamily').selectOption(family);await w.locator('#file').fill('source.txt');await w.locator('#prompt').fill(family==='skill'?'First read source.txt with files_read. Next call skill_selected_diagnostic with {}. Then briefly report its numeric count and exit code as Markdown.':'Call mcp_selected_echo exactly once with {"text":"INTERACTIVE_PROTECTED_ECHO"}. Report actual echoed text as Markdown. Do not call files_read.');await w.locator('#send').click();await wait(async()=>(await state()).runs[0]?.id!==before,15000);return {id:(await state()).runs[0].id,family,start,dispatch,call}}
async function finish(label,started,{status='Завершено',requests=started.family==='skill'?3:2,effects=1,actionAsks=undefined}={}){
 await wait(async()=>{const s=await state();return !s.busy&&s.runs.find(r=>r.id===started.id)?.status!=='Выполняется'});await collect();const r=(await state()).runs.find(r=>r.id===started.id),req=wire.slice(started.start),actual=worker.slice(started.dispatch).filter(e=>e.context.runId===r.id&&e.tool==='execute_command'),calls=fixture.requests.filter(e=>e.rpc==='tools/call').slice(started.call);
 assert.equal(r.status,status,JSON.stringify(r));assert.equal(req.length,requests);assert.equal(started.family==='skill'?actual.length:calls.length,effects);
 if(actionAsks!==undefined){const observed=dialogs.filter(d=>d.kind===(started.family==='skill'?'skill':'mcp')&&d.runId===r.id);assert.equal(observed.length,actionAsks,label+' action prompts')}
 if(status==='Завершено'){
  const markdown=await fs.readFile(r.result,'utf8'),artifact=r.artifacts[0];assert.equal(artifact.sha256,sha(markdown));const tool=JSON.parse(req.at(-1).body).messages.filter(m=>m.role==='tool').at(-1);assert.ok(tool);const data=JSON.parse(tool.content);
  assert.equal(data.output.content[0].text,'INTERACTIVE_PROTECTED_ECHO');
  await w.locator(`[data-artifact-id="${artifact.id}"]`).click();await wait(async()=>await w.locator('#artifactText').textContent()===markdown,15000);runs.push({label,run:r,artifact,markdown});
 }else{assert.equal(r.artifacts.length,0);assert.ok(!(await fs.readdir(project)).some(f=>f.includes(r.id)))}
 cases.push({label,runId:r.id,family:started.family,status:r.status,requests:req.length,effects:started.family==='skill'?actual.length:calls.length});return r;
}
try{
 app=await launchSecretIsolated({executablePath,root,namespace});app.process().stdout?.on('data',b=>logs.push(b));app.process().stderr?.on('data',b=>logs.push(b));
 await app.evaluate(({app,dialog,safeStorage},p)=>{
  // Before the lazy secret service's first operation; no production credential import.
  app.setName(p.namespace);
  const req=process.getBuiltinModule('node:module').createRequire(app.getAppPath()+'/package.json'),secret=req('./desktop/secrets.cjs').getSecretService();
  globalThis.__secretDiagnostics={initial:secret.status(),isolation:globalThis.__secretIsolation,events:[],native:[],electron:process.versions.electron,appReady:app.isReady()};
  for(const name of ['isAsyncEncryptionAvailable','encryptStringAsync','decryptStringAsync']){
   const original=safeStorage[name];if(typeof original!=='function')continue;
   safeStorage[name]=async function(...args){const start=performance.now(),e={stage:name,startMs:start};globalThis.__secretDiagnostics.native.push(e);try{const r=await original.apply(this,args);Object.assign(e,{durationMs:performance.now()-start,nativeError:null,resultType:Buffer.isBuffer(r)?'Buffer':typeof r,available:typeof r==='boolean'?r:undefined});return r}catch(error){Object.assign(e,{durationMs:performance.now()-start,nativeError:{name:error?.name??null,message:error?.message??null,code:error?.code??null,isTemporarilyUnavailable:error?.isTemporarilyUnavailable??null}});throw error}};
  }
  for(const name of ['encrypt','decrypt']){const original=secret[name].bind(secret);secret[name]=async function(input){const start=performance.now(),e={stage:name,startMs:start,before:secret.status()};globalThis.__secretDiagnostics.events.push(e);const r=await original(input);Object.assign(e,{durationMs:performance.now()-start,status:r.status,code:r.code??null,readinessMs:r.readinessMs??null,operationMs:r.operationMs??null,after:secret.status()});return r}}
  const hash=b=>process.getBuiltinModule('node:crypto').createHash('sha256').update(b).digest('hex');
  const probe=globalThis.__interactive={...p,wire:[],worker:[],dialogs:[],pick:p.project,hold:null,decline:null,runId:null};
  dialog.showOpenDialog=async(_w,o)=>({canceled:false,filePaths:[o.title==='MCP · приватный Bearer файл'?probe.tokenPath:probe.pick]});
  dialog.showMessageBox=async(_w,o)=>{const kind=o.title==='Разрешение VardoAI'&&o.message==='Прочитать файл для AI?'?'read':o.title==='Разрешение диагностики навыка'?'skill':o.title==='Разрешение MCP'?'mcp':o.title==='Доверие MCP'?'trust':o.title==='Активация навыка'?'activation':o.title==='Права VardoAI'?'policy':'other';const d={kind,title:o.title,detail:o.detail,runId:probe.runId};probe.dialogs.push(d);if(probe.decline===kind){d.response=0;return {response:0}}if(probe.hold===kind)return new Promise(r=>{probe.release=a=>{delete probe.release;d.response=a.response;r(a)};o.signal?.addEventListener('abort',()=>probe.release?.({response:0}),{once:true})});d.response=1;return {response:1}};
  const original=globalThis.fetch;globalThis.fetch=async(url,options)=>{if(!String(url).startsWith('http://127.0.0.1:1234/v1/'))throw Error('No external provider endpoint allowed');const q={url:String(url),body:options?.body??null};if(q.body){q.bodySHA256=hash(q.body);q.bodyBase64=Buffer.from(q.body).toString('base64');probe.wire.push(q)}const response=await original(url,options);q.status=response.status;q.response=await response.clone().text();q.responseSHA256=hash(q.response);return response};
  const require=process.getBuiltinModule('node:module').createRequire(app.getAppPath()+'/package.json'),{ModuleWorker}=require(process.resourcesPath+'/sdk/host.mjs'),invoke=ModuleWorker.prototype.invoke;
  ModuleWorker.prototype.invoke=async function(tool,args,context,options){const e={tool,args:structuredClone(args),context:structuredClone(context),revision:this.revision,pid:this.pid};probe.worker.push(e);try{const r=await invoke.call(this,tool,args,context,options);e.result=structuredClone(r);return r}catch(error){e.error=error.code??error.message;throw error}};
  const {Store}=require(app.getAppPath()+'/desktop/store.cjs'),record=Store.prototype.record;Store.prototype.record=function(id,type,detail){probe.runId=id;return record.call(this,id,type,detail)};
 },{project,tokenPath,namespace});
 await wait(async()=>app.windows().some(p=>p.url().includes('index.html')&&!p.url().endsWith('#panel')),15000);w=app.windows().find(p=>p.url().includes('index.html')&&!p.url().endsWith('#panel'));await w.locator('#choose').waitFor();await w.locator('#choose').click();await wait(async()=>(await state()).folder===project,15000);await w.waitForFunction(()=>document.querySelector('#model').options.length>1);model=await w.locator('#model option').nth(1).getAttribute('value');await w.locator('#model').selectOption(model);await wait(async()=>(await state()).project.connection?.id===model,15000);
 // Protected lane starts without importing, activating or executing any skill/script.
 await w.locator('#sourceFile').fill('source.txt');await w.locator('#addSource').click();await wait(async()=>(await state()).project.sources.some(s=>s.file==='source.txt'),15000);await w.locator('#file').fill('source.txt');await w.evaluate(p=>window.vardo.setMode(p,'confirm'),project);
 // Import only the ephemeral synthetic bearer through production UI.
 await w.locator('#mcpPanel summary').click();await fs.writeFile(tokenPath,fixture.token,{mode:0o600});const config={transport:'http',url:fixture.url,protocolVersion:'2025-11-25',allowInsecureLoopback:true,auth:{type:'bearer',credentialRef:'pending'}};await w.locator('#mcpConfig').fill(JSON.stringify(config));await w.locator('#mcpCredentialImport').click();
 await wait(async()=>{try{return typeof JSON.parse(await w.locator('#mcpResult').textContent()).ok==='boolean'}catch{return false}},45000);const imported=JSON.parse(await w.locator('#mcpResult').textContent());await fs.rm(tokenPath,{force:true});
 if(!imported.ok){blocker=imported.code;throw Error('Protected MCP prerequisite: '+blocker)}credentialConfig=imported.configuration;
 await controls({decline:'trust'});const beforeTrust=fixture.requests.length;const trust=await w.evaluate(c=>window.vardo.mcpConnect(c),credentialConfig);assert.equal(trust.code,'HOST_TRUST_DENIED');assert.equal(fixture.requests.length,beforeTrust);await controls({decline:null});cases.push({label:'protected-connection-trust-deny-no-HTTP'});
 await w.locator('#mcpConnect').click();await wait(async()=>(await state()).mcp.length===1,15000);connection=(await state()).mcp[0];await w.locator('#mcpConnection').selectOption(connection.id);
 await policy('mcp_call','allow');await finish('live-model-Core-protected-bearer-MCP-actual-echo-approved-Markdown-allow',await start('mcp'),{actionAsks:0});
 await policy('mcp_call','ask');await controls({decline:'mcp'});await finish('live-protected-MCP-ask-decline-no-HTTP-call',await start('mcp'),{status:'Отклонено',requests:1,effects:0,actionAsks:1});await controls({decline:null});await finish('live-protected-MCP-ask-accept',await start('mcp'),{actionAsks:1});
 await policy('mcp_call','deny');await finish('live-protected-MCP-policy-deny-no-HTTP-call',await start('mcp'),{status:'Отклонено',requests:1,effects:0,actionAsks:0});await policy('mcp_call','ask');
 await controls({hold:'mcp'});const held=await start('mcp');await wait(()=>app.evaluate(()=>typeof globalThis.__interactive.release==='function'));await w.evaluate(ref=>window.vardo.mcpCredentialRevoke(ref),credentialConfig.auth.credentialRef);await controls({hold:null});await app.evaluate(()=>globalThis.__interactive.release?.({response:1}));await finish('live-protected-MCP-credential-revoke-held-consent-no-HTTP-call',held,{status:'Остановлено',requests:1,effects:0,actionAsks:1});
 assert.ok(fixture.requests.every(r=>r.authenticated));await collect();
 const files=['core/model-tools.mjs','core/run.mjs','core/policy.cjs','core/mcp.mjs','core/terminal.mjs','core/skills.mjs','desktop/main.cjs','desktop/ui.js','desktop/index.html','desktop/preload.cjs'];
 packaged=await app.evaluate(({app},files)=>{const fs=process.getBuiltinModule('node:fs'),crypto=process.getBuiltinModule('node:crypto');return Object.fromEntries(files.map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(app.getAppPath()+'/'+f)).digest('hex')]))},files);
 const visible=await w.evaluate(()=>({body:document.body.innerText,inputs:[...document.querySelectorAll('input,textarea')].map(e=>e.value)}));assert.ok(!JSON.stringify([visible,await state(),wire,worker,dialogs,fixture.requests]).includes(fixture.token));assert.ok(!wire.some(q=>q.body.includes('INTERACTIVE_UNSELECTED_MUST_NOT_TRANSMIT')));status='PASS';
}catch(error){blocker??=error.message;console.error(JSON.stringify({status:'FAILED',blocker}));}
finally{
 if(app)secretDiagnostics=await app.evaluate(({app})=>({...globalThis.__secretDiagnostics,final:process.getBuiltinModule('node:module').createRequire(app.getAppPath()+'/package.json')('./desktop/secrets.cjs').getSecretService().status()}));
 if(app)await collect().catch(()=>{});if(app){const owned=app.process();let timer;const clean=await Promise.race([app.close().then(()=>true,()=>false),new Promise(r=>{timer=setTimeout(()=>r(false),10000)})]);clearTimeout(timer);if(!clean){owned.kill('SIGKILL');await new Promise(r=>owned.exitCode!==null?r():owned.once('exit',r))}}await fs.rm(tokenPath,{force:true});await fixture.close();
 const db=new DatabaseSync(path.join(profile,'vardo.sqlite'),{readOnly:true});let journal,durable;try{journal=db.prepare('select run,type,detail from events order by seq').all();durable=db.prepare('select * from runs order by created').all()}finally{db.close()}
 assert.ok(!JSON.stringify([journal,durable]).includes(fixture.token));assert.ok(!Buffer.concat(logs).includes(Buffer.from(fixture.token)));
 assert.equal(sha(await fs.readFile(archive)),archiveBefore,'specified final app was not modified');
 for(const [f,h]of Object.entries(physical))assert.equal(sha(await fs.readFile(path.join(resources,f))),h,'physical runtime unchanged: '+f);
 for(const name of await fs.readdir(profile)){const full=path.join(profile,name);if((await fs.stat(full)).isFile())assert.ok(!(await fs.readFile(full)).includes(Buffer.from(fixture.token)),'profile raw-file secret scan')}
 assert.equal(await fs.stat(tokenPath).then(()=>true,()=>false),false);
 const syntheticCleanup=cleanupSyntheticSecret(namespace);
 const evidence={syntheticCleanup,secretDiagnostics,status,blocker,scope:'protected-MCP-only',protectedMCP:sequentialOnly?'NOT_RUN_EXPLICIT_SCOPE':status==='PASS'?'PASS':'BLOCKED_OR_INCOMPLETE',kind:'protected-only-real-model-Core-synthetic-bearer-MCP',observedAt:new Date().toISOString(),executablePath,archiveHash:archiveBefore,finalAppUnchanged:true,packaged,physical,root,profile,project,source,script,model,entry,connection,namespace,synthetic:['ephemeral random bearer and protected loopback fixture','native picker/consent answers and held dialogs','passive forwarding fetch/worker/journal observation; no model/transport response substitution'],secretScans:{rendererStateDialogsWireWorkers:true,durableEventsRuns:true,processOutput:true,profileTopLevelRawFiles:true,ephemeralTokenFileRemoved:true},cases,runs,wire,worker,dialogs,journal,durable,mcpRequests:fixture.requests};evidence.counts={cases:cases.length,completedRuns:runs.length,requests:wire.length,terminalEffects:worker.filter(w=>w.tool==='execute_command').length,mcpCalls:fixture.requests.filter(r=>r.rpc==='tools/call').length};assert.ok(!JSON.stringify(evidence).includes(fixture.token));await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(evidence,null,2));console.log(JSON.stringify({status,blocker,output,counts:evidence.counts,root}));if(status!=='PASS')process.exitCode=1;
}