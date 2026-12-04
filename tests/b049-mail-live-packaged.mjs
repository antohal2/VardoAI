// LIVE runner: invoke ONLY after parent builds the new final app.
// Usage: node tests/b049-mail-live-packaged.mjs /absolute/New.app [exact-qwen-model-id]
// Two preplanned UI Sends, no retries. No build, source rewrite, Mail IPC or real weather.
import {_electron} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {execFileSync} from 'node:child_process';
import {selectedDialogId} from './selected-dialog.mjs';
import {sha,parseStdio,parsePreview} from './b049-weather-evidence.mjs';
const repo=path.resolve(import.meta.dirname,'..');
if(!process.argv[2]||!path.isAbsolute(process.argv[2])||process.argv.length>4)throw Error('Usage: node tests/b049-mail-live-packaged.mjs /absolute/New.app [exact-qwen-model-id]');
const specified=process.argv[2],executablePath=specified.endsWith('.app')?path.join(specified,'Contents/MacOS/VardoAI'):specified;
const model=process.argv[3]??'qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive';assert.match(model,/qwen/i);
await fs.mkdir(path.join(repo,'dist'),{recursive:true});
const out=await fs.mkdtemp(path.join(repo,'dist/b049-mail-live-'));
const root=await fs.realpath(await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/b049-mail-live-'))),project=path.join(root,'Synthetic'),profile=path.join(root,'profile');
await fs.mkdir(project);await fs.writeFile(path.join(project,'source.txt'),'B049 synthetic QA; use only the selected FakeMail mailbox catalogue. No personal data.\n');
const sdk=path.resolve(repo,'../mail-mcp/node_modules/@modelcontextprotocol/sdk'),entry=path.resolve(repo,'../mail-mcp/tests/stdio-fixture.ts'),observer=path.join(repo,'tests/b049-mail-live-pipe.mjs'),node=await fs.realpath(process.execPath);
const archive=path.resolve(path.dirname(executablePath),'../Resources/app.asar');
const plan=[{label:'deny'},{label:'allow-once'}];
const e={version:1,scope:'B049-fakemail-live',status:'RUNNING',observedAt:new Date().toISOString(),out,root,profile,project,executablePath,archive,model,origin:'http://127.0.0.1:1234',plan,noAutomaticRetry:true,provenance:{entry,observer,sdkVersion:null,files:{}},cases:[],dialogs:[],wire:[],journal:[],networkBlocked:[],lifecycle:{},warnings:[],synthetic:['isolated project/profile and authored source','injected native picker and exact native-consent answers; host previews are real','unmodified Mail MCP shipped stdio-fixture.ts uses FakeMail without Mail.app','passive forwarding fetch and existing real stdio byte observer'],liveInference:'NOT_RUN',mailIPC:'NOT_RUN_FORBIDDEN',oauth:'NOT_RUN_FORBIDDEN'};
let app,w,currentCase,archiveBefore,phase='preflight';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async(f,label,ms=30000)=>{const end=Date.now()+ms;while(Date.now()<end){const v=await f();if(v)return v;await sleep(60)}throw Error('BLOCKED_DEADLINE: '+label)};
const state=()=>w.evaluate(()=>window.vardo.state());
async function reveal(selector){await w.locator(selector).evaluate(el=>{for(let p=el.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true})}
// Exclusive writes preserve every failed attempt; journal is incremental until finalization.
async function record(type,value){await fs.appendFile(path.join(out,'harness-journal.jsonl'),JSON.stringify({time:new Date().toISOString(),type,value})+'\n')}
async function screenshot(name){const file=path.join(out,name+'.png');await w.screenshot({path:file,fullPage:true});e.screenshots??=[];e.screenshots.push({file:path.basename(file),sha256:sha(await fs.readFile(file))});return file}
async function wireRows(){try{return (await fs.readFile(path.join(root,'fake-mail-stdio.jsonl'),'utf8')).split('\n').filter(Boolean).map(JSON.parse)}catch(err){if(err.code==='ENOENT')return [];throw err}}
async function collect(){if(!app)return;const data=await app.evaluate(()=>{const p=globalThis.__weatherProbe;return p?{dialogs:p.dialogs,wire:p.wire,networkBlocked:p.networkBlocked}:null}).catch(()=>null);if(data)Object.assign(e,data)}
async function controls(values){await app.evaluate((_,values)=>Object.assign(globalThis.__weatherProbe,values),values)}
async function reviewPump(){
 const pending=await app.evaluate(()=>{const p=globalThis.__weatherProbe;return p?.pending?{index:p.pending.index,record:p.dialogs[p.pending.index]}:null});
 if(!pending)return;
  await screenshot('review-'+pending.index);pending.record.pipeCallsWhileHeld=parseStdio(await wireRows()).calls.length;await record('native-review',pending.record);
  await app.evaluate((_,entry)=>{const p=globalThis.__weatherProbe;if(p.pending?.index!==entry.index)throw Error('STALE_REVIEW');p.dialogs[entry.index].pipeCallsWhileHeld=entry.record.pipeCallsWhileHeld;},pending);
 await app.evaluate((_,index)=>{const p=globalThis.__weatherProbe;if(p.pending?.index!==index)throw Error('STALE_REVIEW');const {resolve,response}=p.pending;p.dialogs[index].response=response;p.dialogs[index].answeredAt=new Date().toISOString();p.pending=null;resolve({response})},pending.index);
}
async function finishRun(id){
 return wait(async()=>{await reviewPump();const s=await state(),r=s.runs.find(r=>r.id===id);if(!r)return false;const active=s.queue?.jobs?.some(j=>j.id===id);return !active&&!['Выполняется','Ожидает подтверждения','В очереди'].includes(r.status)&&r},'terminal Run '+id,240000);
}
async function setAsk(){
 const before=await state();if(before.policy?.rules?.some(r=>r.scope==='project'&&r.project===project&&r.tool==='mcp_call'&&r.decision==='ask')){assert.equal(before.busy,false,'policy may not race another active operation');return}
 await reveal('#policyScope');await w.locator('#policyScope').selectOption('project');await w.locator('#policyTool').selectOption('mcp_call');await w.locator('#policyDecision').selectOption('ask');await w.locator('#setPolicy').click();
 await wait(async()=>{await reviewPump();const s=await state();return !s.busy&&s.policy?.rules?.some(r=>r.scope==='project'&&r.tool==='mcp_call'&&r.decision==='ask')},'persist ask');
}
async function selectMail(){
 // Discover the runtime's actual model tool selector. Never inject mcpSelection or patch Send.
 const candidates=await w.locator('select').evaluateAll(els=>els.filter(el=>[...el.options].some(o=>o.value==='list_mailboxes')).map(el=>({id:el.id,options:[...el.options].map(o=>({value:o.value,text:o.text}))})));
 assert.equal(candidates.length,1,'BLOCKED_MODEL_TOOL_UI: need exactly one real select with list_mailboxes option');assert.ok(candidates[0].id);
 const selector='#'+candidates[0].id;await reveal(selector);await w.locator(selector).selectOption('list_mailboxes');assert.equal(await w.locator(selector).inputValue(),'list_mailboxes');
 return {selector,candidates};
}
try{
 archiveBefore=e.archiveBefore=sha(await fs.readFile(archive));e.executableSHA256=sha(await fs.readFile(executablePath));
 const bundle=path.resolve(path.dirname(executablePath),'../..');execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',bundle]);e.signatureVerified=true;
 e.provenance.sdkVersion=JSON.parse(await fs.readFile(path.join(sdk,'package.json'),'utf8')).version;assert.equal(e.provenance.sdkVersion,'1.32.1');
 for(const f of [entry,observer,path.join(sdk,'package.json')])e.provenance.files[f]=sha(await fs.readFile(f));
 const source=await fs.readFile(entry,'utf8');assert.ok(source.includes('new FakeMail()'));assert(!source.includes('new MailApp('));
 const resources=path.resolve(path.dirname(executablePath),'../Resources');e.physical={};
 async function inventory(relative){const directory=path.join(resources,relative);for(const d of await fs.readdir(directory,{withFileTypes:true})){const f=path.join(relative,d.name);if(d.isDirectory())await inventory(f);else if(d.isFile())e.physical[f]=sha(await fs.readFile(path.join(resources,f)))}}
 for(const dir of ['sdk','modules'])await inventory(dir);
 e.configuration={transport:'stdio',command:node,args:[observer,root,entry],cwd:root,protocolVersion:'2025-11-25'};
 await record('preflight',e);phase='launch';
 const launchEnv={...process.env};delete launchEnv.ELECTRON_RUN_AS_NODE;delete launchEnv.NODE_OPTIONS;
 app=await _electron.launch({executablePath,args:['--user-data-dir='+profile],env:launchEnv});e.lifecycle.appPid=app.process().pid;
 await app.evaluate(({dialog,session},project)=>{
  const p=globalThis.__weatherProbe={dialogs:[],wire:[],networkBlocked:[],label:null,pending:null};
  const hash=s=>process.getBuiltinModule('node:crypto').createHash('sha256').update(s).digest('hex');
  // No credentials imported, no original-profile reads, no nonlocal provider routes.
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[project]});
  dialog.showMessageBox=async(_window,options)=>{
   if(p.pending)throw Error('OVERLAPPING_NATIVE_REVIEW');
   const action=options.title==='Разрешение MCP';
   const known=['Разрешение MCP','Доверие MCP','Права VardoAI','Разрешение VardoAI','Локальное соединение · новый диалог'];
   // Unknown setup dialogs default to deny and remain evidence, never automatic approval.
   const response=action?(p.label==='allow-once'?1:0):(known.includes(options.title)?1:0);
   const row={title:options.title,message:options.message,detail:options.detail??'',buttons:options.buttons,defaultId:options.defaultId,cancelId:options.cancelId,label:p.label,time:new Date().toISOString(),syntheticAnswer:true};
   const index=p.dialogs.push(row)-1;
   return new Promise(resolve=>{p.pending={index,resolve,response};options.signal?.addEventListener('abort',()=>{if(p.pending?.index===index){p.pending=null;row.response=0;row.aborted=true;resolve({response:0})}},{once:true})});
  };
  const original=globalThis.fetch;
  globalThis.fetch=async(url,options)=>{
   const target=String(url),ok=/^http:\/\/127\.0\.0\.1:1234\/v1\/(models|chat\/completions)$/.test(target);
   if(!ok){p.networkBlocked.push({target:'REDACTED_NONALLOWLIST_ENDPOINT',label:p.label});throw Error('NETWORK_SCOPE_BLOCKED')}
   const body=options?.body??null;if(options?.headers&&Object.keys(options.headers).some(k=>/authorization|cookie/i.test(k)))throw Error('SENSITIVE_HEADERS_FORBIDDEN');
   const q={label:p.label,url:target,body,...(body?{bodySHA256:hash(body),bodyBase64:Buffer.from(body).toString('base64')}:{})};p.wire.push(q);
   try{const response=await original(url,options);q.status=response.status;q.response=await response.clone().text();q.responseSHA256=hash(q.response);return response}catch(error){q.error=error.code??error.name;throw error}
  };
  session.defaultSession.webRequest.onBeforeRequest((details,callback)=>{const allowed=/^(file:|devtools:)/.test(details.url)||/^http:\/\/127\.0\.0\.1:1234\/v1\/(models|chat\/completions)$/.test(details.url);if(!allowed)p.networkBlocked.push({target:'REDACTED_NONALLOWLIST_RENDERER',label:p.label});callback({cancel:!allowed})});
 },project);
 w=await wait(()=>app.windows().find(p=>p.url().includes('index.html')&&!p.url().endsWith('#panel')),'main window');await w.locator('#choose').waitFor();await w.locator('#choose').click();await wait(async()=>(await state()).folder===project,'synthetic project');
 phase='QA05 setup';await w.locator('#localModel').fill(model);await w.locator('#localOrigin').fill(e.origin);await w.locator('#localConnection').click();await wait(async()=>{await reviewPump();return (await state()).dialogState.connections.length===1},'QA05 connection');await w.locator('#dialogCreate').click();await wait(async()=>(await state()).dialogState.activeDialogId,'QA05 dialog');e.dialogId=await selectedDialogId(w,project,model);
 await reveal('#sourceFile');await w.locator('#sourceFile').fill('source.txt');await w.locator('#addSource').click();await wait(async()=>(await state()).project.sources.some(s=>s.file==='source.txt'),'source');await w.locator('#file').fill('source.txt');
 // These source/write policies only remove ancillary prompts, never grant MCP calls.
 for(const tool of ['files_read','files_create_markdown']){await reveal('#policyScope');await w.locator('#policyScope').selectOption('project');await w.locator('#policyTool').selectOption(tool);await w.locator('#policyDecision').selectOption('allow');await w.locator('#setPolicy').click();await wait(async()=>{await reviewPump();return (await state()).policy?.rules?.some(r=>r.tool===tool&&r.decision==='allow')},'synthetic source/output policy '+tool)}
 await setAsk();phase='MCP discovery';await w.locator('#mcpPanel').evaluate(el=>el.open=true);await w.locator('#mcpConfig').fill(JSON.stringify(e.configuration));await w.locator('#mcpConnect').click();
 await wait(async()=>{await reviewPump();const text=await w.locator('#mcpResult').textContent();try{const r=JSON.parse(text);return typeof r.ok==='boolean'&&r}catch{return false}},'SDK discovery');
 const connected=JSON.parse(await w.locator('#mcpResult').textContent());assert.equal(connected.ok,true,'BLOCKED_DISCOVERY: '+JSON.stringify(connected));e.connection=connected.result;assert.deepEqual(e.connection.serverInfo,{name:'mail-mcp',version:'2.0.0'});
 assert.equal(parseStdio(await wireRows()).calls.length,0);await w.locator('#mcpConnection').selectOption(e.connection.id);
 await w.locator('#modelFamily').selectOption('mcp');e.toolUI=await selectMail();await screenshot('ready-selected-weather');
 // Exactly two independent Sends. No per-case retry and no synthetic provider responses.
 for(const p of plan){
  phase=p.label;await setAsk();await selectedDialogId(w,project,model);await controls({label:p.label});
  await w.locator('#modelFamily').selectOption('mcp');await w.locator('#mcpConnection').selectOption(e.connection.id);const selection=await selectMail();
  const prompt=`${p.label==='deny'?'First independent test':'Second independent test'}. Use the selected list_mailboxes tool exactly once with the empty JSON object {}. List all synthetic fixture mailboxes; omit both optional filters, do not read any message or file. After the tool result give a very short list of the returned mailbox paths, without speculation. If denied, stop.`;
  await w.locator('#prompt').fill(prompt);const before=(await state()).runs.map(r=>r.id);currentCase={label:p.label,startedAt:new Date().toISOString(),prompt,policyDecision:'ask',toolSelection:'list_mailboxes',selection,pipeCallsBefore:parseStdio(await wireRows()).calls.length,warnings:[]};e.cases.push(currentCase);
  await record('ui-send-intent',currentCase);await w.locator('#send').click();e.liveInference='ATTEMPTED';
  currentCase.id=await wait(async()=>{await reviewPump();const r=(await state()).runs.find(r=>!before.includes(r.id));return r?.id},'new user Run',15000);
  currentCase.run=await finishRun(currentCase.id);currentCase.finishedAt=new Date().toISOString();currentCase.pipeCallsAfter=parseStdio(await wireRows()).calls.length;
  const s=await state();currentCase.route=s.dialogRuns?.find(r=>r.id===currentCase.id)?.route;
  const article=w.locator(`[data-run-id="${currentCase.id}"]`);await article.waitFor({state:'attached'});currentCase.uiText=await article.innerText();currentCase.warnings=s.runs.find(r=>r.id===currentCase.id)?.events??'';
  currentCase.uiResults=await article.locator('.mcp-validated-result').evaluateAll(els=>els.map(el=>({tool:el.dataset.tool,callId:el.dataset.callId,text:el.textContent})));
  currentCase.validatedMCPResults=s.dialogRuns?.find(r=>r.id===currentCase.id)?.validatedMCPResults??[];
  if(currentCase.run.status==='Завершено'&&currentCase.run.artifacts?.length){
   const a=currentCase.run.artifacts[0];currentCase.artifact=a;currentCase.artifactMarkdown=await fs.readFile(a.path,'utf8');assert.equal(sha(currentCase.artifactMarkdown),a.sha256);
   await fs.writeFile(path.join(out,p.label+'-artifact.md'),currentCase.artifactMarkdown,{flag:'wx'}); // Dialog field equality is independently checked from uiResults, not from an ancillary viewer.
  }
  await screenshot(p.label+'-terminal');await collect();await record('user-run-terminal',currentCase);
  // Unexpected dispatch in denial, unknown effects or active timeout are safety blockers;
  // never launch another run to chase a desired outcome after those states.
  if(p.label==='deny'&&currentCase.pipeCallsAfter!==0)throw Error('BLOCKED_DENIAL_DISPATCHED');
  if(currentCase.run.status==='Нужна проверка результата')throw Error('BLOCKED_UNKNOWN_NO_REPLAY');
  currentCase=null;
 }
 e.status='CAPTURED_PENDING_OFFLINE_VERIFICATION';
}catch(error){e.status='BLOCKED';e.blocker={phase,message:error.message};await record('blocker',e.blocker);process.exitCode=1;}
finally{
 try{
  if(app){await collect();e.finalState=await state().catch(()=>null);if(w)await screenshot('final-ui').catch(err=>e.warnings.push('final screenshot: '+err.message));
   const owned=app.process();let timer;const clean=await Promise.race([app.close().then(()=>true,()=>false),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),15000)})]);clearTimeout(timer);e.lifecycle.gracefulClose=clean;
   if(!clean){e.warnings.push('Harness SIGKILL fallback; not a graceful lifecycle PASS');owned.kill('SIGKILL');await Promise.race([new Promise(resolve=>owned.once('exit',resolve)),sleep(5000)])}e.lifecycle.appExitCode=owned.exitCode;e.lifecycle.appSignal=owned.signalCode;
  }
  // Allow a bounded drain/reap interval, never another inference or tool dispatch.
  if(app){const until=Date.now()+5000;while(Date.now()<until){const log=await wireRows().catch(()=>[]);if(log.some(r=>r.event==='exit'))break;await sleep(50)}}
  // Preserve raw bytes before parsing, including malformed/partial frames on blockers.
  const rawSource=path.join(root,'fake-mail-stdio.jsonl'),rawTarget=path.join(out,'fake-mail-stdio.jsonl');
  await fs.copyFile(rawSource,rawTarget,fs.constants.COPYFILE_EXCL).catch(async err=>{if(err.code==='ENOENT')await fs.writeFile(rawTarget,'',{flag:'wx'});else throw err});
  if(await fs.stat(profile).then(()=>true,()=>false))await fs.cp(profile,path.join(out,'profile'),{recursive:true,errorOnExist:true,force:false});
  await fs.cp(project,path.join(out,'project'),{recursive:true,errorOnExist:true,force:false});
  const rows=await wireRows();
  e.lifecycle.stdioEvents=rows.filter(r=>r.event);e.lifecycle.children=[];
  for(const spawn of rows.filter(r=>r.event==='spawn')){assert.ok(Number.isSafeInteger(spawn.childPid)&&spawn.childPid>0);let alive;try{process.kill(spawn.childPid,0);alive=true}catch(err){alive=err.code!=='ESRCH'}e.lifecycle.children.push({pid:spawn.childPid,alive});if(alive)e.warnings.push('Owned SDK example child still alive after close: '+spawn.childPid)}
  // Read only the retained closed-profile database, never instantiate production Store.
  const dbPath=path.join(out,'profile/vardo.sqlite');if(await fs.stat(dbPath).then(()=>true,()=>false)){
   const db=new DatabaseSync(dbPath,{readOnly:true});try{e.journal=db.prepare('select * from events order by seq').all();e.durableRuns=db.prepare('select * from runs order by created').all();e.quickCheck=db.prepare('pragma quick_check').get();e.databaseSHA256=sha(await fs.readFile(dbPath));}finally{db.close()}
  }
  for(const d of e.dialogs){if(d.title==='Разрешение MCP')d.runId=parsePreview(d.detail).action.runId}
  for(const q of e.wire){if(q.label)q.runId=e.cases.find(c=>c.label===q.label)?.id}
  if(archiveBefore){e.archiveAfter=sha(await fs.readFile(archive));assert.equal(e.archiveAfter,archiveBefore,'specified app archive changed');assert.equal(sha(await fs.readFile(executablePath)),e.executableSHA256,'specified executable changed')}
  if(e.physical){const resources=path.resolve(path.dirname(executablePath),'../Resources');for(const [f,h]of Object.entries(e.physical))assert.equal(sha(await fs.readFile(path.join(resources,f))),h,'physical runtime changed: '+f)}
  e.provenance.unchanged=true;for(const [f,h]of Object.entries(e.provenance.files))if(sha(await fs.readFile(f))!==h)e.provenance.unchanged=false;
  e.counts={userRuns:e.cases.filter(c=>c.id).length,completionRequests:e.wire.filter(q=>q.url.endsWith('/chat/completions')).length,pipeCalls:parseStdio(rows).calls.length,actionReviews:e.dialogs.filter(d=>d.title==='Разрешение MCP').length};
  if(e.status==='CAPTURED_PENDING_OFFLINE_VERIFICATION')e.status='CAPTURED';
 }catch(error){e.status='BLOCKED';e.collectionError=error.message;process.exitCode=1}
 await fs.writeFile(path.join(out,'evidence.json'),JSON.stringify(e,null,2),{flag:'wx'});
 console.log(JSON.stringify({status:e.status,out,blocker:e.blocker,collectionError:e.collectionError,counts:e.counts,warnings:e.warnings}));
}
