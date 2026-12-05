// Unchanged signed final app; synthetic-only protected official SDK + REAL LM.
// Usage: node tests/b040-protected-mcp-packaged.mjs /absolute/final.app /absolute/new-evidence-dir [--revoke-only]
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {spawnSync,execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {launchSecretIsolated,cleanupSyntheticSecret} from './secret-isolated-launch.mjs';
import {protectedSDK,sdkRoot} from './b040-protected-sdk-fixture.mjs';
import {selectedDialogId} from './selected-dialog.mjs';
import {heldNativeAnswer} from './b040-native-answer.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const revokeOnly=process.argv[4]==='--revoke-only';assert.ok(process.argv.length===4||(process.argv.length===5&&revokeOnly));const bundle=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);assert.ok(bundle.endsWith('.app'));await fs.mkdir(out,{recursive:false});
const executablePath=path.join(bundle,'Contents/MacOS/VardoAI'),archive=path.join(bundle,'Contents/Resources/app.asar');
const root=await fs.realpath(await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/b040-mcp-'))),profile=path.join(root,'profile'),project=path.join(root,'Synthetic'),tokenFile=path.join(root,'private-import');await fs.mkdir(project);await fs.writeFile(path.join(project,'source.txt'),'B040_SYNTHETIC_PUBLIC_CONTEXT_ONLY\n');
const namespace='VardoAI Protected Diagnostic Synthetic '+randomUUID(),fixture=await protectedSDK(),model='qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive';
const e={version:1,plan:revokeOnly?'revoke-only':'full',scope:'static Bearer numeric-loopback SDK server; NOT OAuth/full B049',observedAt:new Date().toISOString(),bundle,executablePath,archive,root,profile,project,namespace,model,status:'RUNNING',phase:'preflight',cases:[],wire:[],reviews:[],screenshots:[],synthetic:['random ephemeral credential and authored SDK loopback service','native picker and native answers; details inspected using packaged UI','held native answer/decrypt fault/server credential rotation/secret reflection'],liveModel:'NOT_RUN',noAutomaticRetry:true};
let app,w,currentCase;const logs=[];let detailBusy=false;
const wait=async(f,label,ms=30000)=>{const end=Date.now()+ms;while(Date.now()<end){await pump();const v=await f();if(v)return v;await new Promise(r=>setTimeout(r,40))}throw Error('DEADLINE: '+label)};
const state=()=>w.evaluate(()=>window.vardo.state());
async function driven(work){let done=false;const result=work.then(value=>({value}),error=>({error})).finally(()=>{done=true});await wait(()=>done,'awaited host IPC',60000);const r=await result;if(r.error)throw r.error;return r.value}
async function reveal(id){const l=w.locator(id);const settings=await l.evaluate(el=>!!el.closest('#settingsDrawer'));if(settings&&await w.locator('#settingsDrawer').isHidden())await w.locator('#openSettings').click();if(!settings&&!['#openSettings','#closeSettings'].includes(id)&&await w.locator('#settingsDrawer').isVisible())await w.locator('#closeSettings').click();await l.evaluate(el=>{for(let p=el.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true});return l}
async function click(id){await reveal(id);await w.locator(id).click()}
async function fill(id,value){await reveal(id);await w.locator(id).fill(value)}
async function select(id,value){await reveal(id);await w.locator(id).selectOption(value)}
async function control(p){await app.evaluate((_,p)=>Object.assign(globalThis.__b040,p),p)}
async function collect(){if(!app)return;const p=await app.evaluate(({app})=>{const p=globalThis.__b040;return {wire:p.wire,reviews:p.reviews,native:p.native,isolation:globalThis.__secretIsolation,activeName:app.getName(),syncFallbacks:p.syncFallbacks}});Object.assign(e,p)}
async function checkpoint(){await collect();const v=JSON.stringify(e);assert.equal(fixture.scan(v).length,0,'secret excluded from evidence');await fs.writeFile(path.join(out,'progress.json'),v)}
async function pump(){if(!app||detailBusy)return;const details=app.windows().find(p=>p.url().endsWith('/review-details.html'));if(!details)return;detailBusy=true;try{
 const ready=await details.evaluate(()=>typeof document.querySelector('button')?.onclick==='function');if(!ready)return;
 const text=await details.locator('pre').textContent();assert.ok(text);assert.equal(fixture.scan(text).length,0,'secret excluded from trusted review');
 await app.evaluate((_,text)=>{const p=globalThis.__b040,entry=p.activeReview;if(!entry)throw Error('No fresh request for trusted details');entry.full=text;entry.inspected=true;p.detailsRead=(p.detailsRead??0)+1},text);
 await details.getByRole('button',{name:'Вернуться к решению'}).click();
 }finally{detailBusy=false}}
async function policy(tool,decision){await select('#policyScope','project');await select('#policyTool',tool);await select('#policyDecision',decision);await click('#setPolicy');await wait(async()=>(await state()).policy.rules.some(r=>r.scope==='project'&&r.tool===tool&&r.decision===decision),'policy '+tool)}
async function shot(name){const file=path.join(out,name+'.png');await w.screenshot({path:file,fullPage:true});e.screenshots.push({file:path.basename(file),sha256:sha(await fs.readFile(file))})}
async function modelRun(label,text,answer){
 e.phase=label;await control({label,holdAction:true});await select('#modelFamily','mcp');await select('#mcpConnection',e.connection.id);await select('#mcpModelTool','echo');await fill('#file','source.txt');await fill('#prompt',`Call mcp_selected_echo exactly once with {"text":${JSON.stringify(text)}}. Do not call files_read or any other tool. This is synthetic public data. After the tool result give one short sentence quoting the actual returned text. If denied stop, do not retry.`);
 const before=(await state()).runs.map(r=>r.id),calls=fixture.deliveries.length,requests=fixture.requests.length;await selectedDialogId(w,project,model);const c=currentCase={label,text,mode:'visible Send / real LM',callsBefore:calls,requestsBefore:requests};e.cases.push(c);await click('#send');e.liveModel='ATTEMPTED';
 c.id=await wait(async()=>(await state()).runs.find(r=>!before.includes(r.id))?.id,'new model Run');await checkpoint();
 await wait(()=>app.evaluate(()=>!!globalThis.__b040.pendingAction),'exact held action',180000);
 c.whileHeld={deliveries:fixture.deliveries.length-calls,requests:fixture.requests.length-requests};assert.equal(c.whileHeld.deliveries,0);await shot(label+'-held');
 if(label==='revoke'){await app.evaluate(()=>{globalThis.__b040.revocationStartedAt=performance.now()});c.revocation=await w.evaluate(ref=>window.vardo.mcpCredentialRevoke(ref),e.configuration.auth.credentialRef);assert.equal(c.revocation.ok,true);await app.evaluate(()=>{globalThis.__b040.revocationCompletedAt=performance.now()})}
 c.answerAttempt=await app.evaluate((_,answer)=>{const p=globalThis.__b040;p.holdAction=false;const pending=p.pendingAction;p.answerAttempt={value:answer,at:performance.now(),revocationStartedAt:p.revocationStartedAt??null,revocationCompletedAt:p.revocationCompletedAt??null,pending:!!pending};if(pending){pending.resolve({response:answer});p.pendingAction=null}else p.lateAnswerAttempted=true;return p.answerAttempt},answer);
 c.run=await wait(async()=>{const s=await state(),r=s.runs.find(r=>r.id===c.id);return r&&!s.queue.jobs.some(j=>j.id===r.id)&&!['Выполняется','В очереди','Ожидает подтверждения'].includes(r.status)&&r},'terminal model Run',240000);
 c.deliveries=fixture.deliveries.length-calls;c.requests=fixture.requests.length-requests;c.ui=await w.locator(`article[data-run-id="${c.id}"]`).innerText();c.validated=(await state()).dialogRuns.find(r=>r.id===c.id)?.validatedMCPResults??[];
 if(label==='allow'){
  assert.equal(c.run.status,'Завершено',c.run.result);assert.equal(c.deliveries,1);assert.equal(c.run.artifacts.length,1);c.artifact=c.run.artifacts[0];c.markdown=await fs.readFile(c.artifact.path,'utf8');assert.equal(sha(c.markdown),c.artifact.sha256);assert.ok(c.markdown.includes(text));await fs.writeFile(path.join(out,'allow-artifact.md'),c.markdown,{flag:'wx'});
 }else{assert.equal(c.deliveries,0);assert.equal(c.run.artifacts.length,0);assert.equal(c.run.status,label==='deny'?'Отклонено':'Остановлено')}
 await shot(label+'-terminal');await checkpoint();currentCase=null;return c;
}
async function direct(label,text,expected,setup=()=>{}){
 e.phase=label;await control({label,holdAction:false});setup();const before=new Set((await state()).runs.map(r=>r.id)),calls=fixture.deliveries.length,requests=fixture.requests.length;const c={label,text,mode:'host/Core IPC; no inference'};e.cases.push(c);
 try{c.result=await driven(w.evaluate(q=>window.vardo.mcpCall(q),{connectionId:e.connection.id,tool:'echo',args:{text}}));c.id=(await state()).runs.find(r=>!before.has(r.id))?.id;c.deliveries=fixture.deliveries.length-calls;c.requests=fixture.requests.length-requests;assert.equal(c.result.code,expected);c.run=(await state()).runs.find(r=>r.id===c.id);assert.equal(c.run.artifacts.length,0)}finally{fixture.restore();await control({decryptFault:false})}await checkpoint();
}
try{
 e.archiveBefore=sha(await fs.readFile(archive));e.executableHash=sha(await fs.readFile(executablePath));execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',bundle]);e.signatureBefore=true;
 e.sdk={version:JSON.parse(await fs.readFile(path.join(sdkRoot,'package.json'),'utf8')).version,files:{}};assert.equal(e.sdk.version,'1.32.1');for(const f of ['package.json','dist/esm/server/mcp.js','dist/esm/server/streamableHttp.js','dist/esm/server/webStandardStreamableHttp.js'])e.sdk.files[f]=sha(await fs.readFile(path.join(sdkRoot,f)));
 // No real Mail backend is imported. This fixture has no external data dependencies.
 e.phase='isolated launch';app=await launchSecretIsolated({executablePath,root,namespace});app.process().stdout?.on('data',b=>logs.push(b));app.process().stderr?.on('data',b=>logs.push(b));e.pid=app.process().pid;
 await app.evaluate(({app,dialog,safeStorage},q)=>{
  if(!globalThis.__secretIsolation?.beforeReady||app.getName()!==q.namespace)throw Error('ISOLATED_SECRET_NAMESPACE_REQUIRED');
  const p=globalThis.__b040={...q,wire:[],reviews:[],native:[],label:'setup',holdAction:false,syncFallbacks:0,activeReview:null},heldNativeAnswer=eval('('+q.heldAnswerSource+')');
  const hash=s=>process.getBuiltinModule('node:crypto').createHash('sha256').update(s).digest('hex');
  for(const name of ['isEncryptionAvailable','encryptString','decryptString'])safeStorage[name]=()=>{p.syncFallbacks++;throw Error('SYNC_FALLBACK_FORBIDDEN')};
  for(const name of ['isAsyncEncryptionAvailable','encryptStringAsync','decryptStringAsync']){const original=safeStorage[name];safeStorage[name]=async function(...args){const row={name,label:p.label,start:performance.now()};p.native.push(row);try{if(p.decryptFault&&name==='decryptStringAsync'){row.injected=true;throw Object.assign(Error('Synthetic unavailable'),{isTemporarilyUnavailable:true})}const r=await original.apply(this,args);Object.assign(row,{ms:performance.now()-row.start,ok:true,type:Buffer.isBuffer(r)?'Buffer':typeof r});return r}catch(err){Object.assign(row,{ms:performance.now()-row.start,ok:false,code:err?.code??null,isTemporarilyUnavailable:err?.isTemporarilyUnavailable??null});throw err}}}
  dialog.showOpenDialog=async(_w,o)=>({canceled:false,filePaths:[o.title==='MCP · приватный Bearer файл'?q.tokenFile:q.project]});
  dialog.showMessageBox=async(parent,o)=>{
   const buttons=[...o.buttons],first=buttons.length===3&&buttons[1]==='Все параметры…'&&buttons[2]==='Отмена',second=!first&&buttons.includes('Все параметры…');
   const row={title:o.title,message:o.message,detail:o.detail??'',buttons,defaultId:o.defaultId,cancelId:o.cancelId,label:p.label,parentId:parent?.id,stage:first?'disclosure':second?'decision':'short'};p.reviews.push(row);
   if(first){if(p.activeReview)throw Error('OVERLAPPING_REVIEW');p.activeReview={requestId:p.reviews.length,inspected:false};row.requestId=p.activeReview.requestId;row.answer=1;return {response:1}}
   if(second){const active=p.activeReview;if(!active?.inspected)throw Error('FRESH_DETAILS_REQUIRED');Object.assign(row,{requestId:active.requestId,full:active.full});p.activeReview=null}
   if(o.title==='Разрешение MCP'&&p.holdAction){const held=heldNativeAnswer(row,o.signal);p.pendingAction={row,resolve:({response})=>held.answer(response)};return held.promise}
   const allowed=['Локальное соединение · новый диалог','Права VardoAI','MCP · импорт Bearer','Доверие MCP','Разрешение VardoAI','Разрешение MCP'];const answer=o.title==='Доверие MCP'&&p.denyTrust?0:allowed.includes(o.title)?1:0;row.answer=answer;return {response:answer};
  };
  const original=globalThis.fetch;globalThis.fetch=async(url,options)=>{
   if(!/^http:\/\/127\.0\.0\.1:1234\/v1\/(models|chat\/completions)$/.test(String(url)))throw Error('PROVIDER_SCOPE_DENIED');
   const body=options?.body??null,row={url:String(url),label:p.label,body,...(body?{bodyHash:hash(body),bodyBase64:Buffer.from(body).toString('base64')}:{})};p.wire.push(row);
   try{const response=await original(url,options);row.status=response.status;row.response=await response.clone().text();row.responseHash=hash(row.response);return response}catch(error){row.error=error.name;throw error}
  };
 },{namespace,project,tokenFile,heldAnswerSource:heldNativeAnswer.toString()});
 w=await wait(()=>app.windows().find(p=>/index\.html$/.test(p.url())),'main window');await click('#choose');await wait(async()=>(await state()).folder===project,'project');
 await fill('#localModel',model);await fill('#localOrigin','http://127.0.0.1:1234');await click('#localConnection');await wait(async()=>(await state()).dialogState.connections.length===1,'local connection');await reveal('#dialogCreate');if(await w.locator('#dialogCreate').isVisible())await click('#dialogCreate');else await click('#setupNext');await wait(async()=>(await state()).dialogState.activeDialogId,'dialog');e.dialogId=await selectedDialogId(w,project,model);
 await fill('#sourceFile','source.txt');await click('#addSource');await wait(async()=>(await state()).project.sources.some(s=>s.file==='source.txt'),'source');for(const tool of ['files_read','files_create_markdown'])await policy(tool,'allow');await policy('mcp_call','ask');
 e.phase='credential import';await fixture.writeCredential(tokenFile);const configuration={transport:'http',url:fixture.url,protocolVersion:'2025-11-25',allowInsecureLoopback:true,auth:{type:'bearer',credentialRef:'pending'}};await fill('#mcpConfig',JSON.stringify(configuration));await click('#mcpCredentialImport');
 const imported=await wait(async()=>{try{const r=JSON.parse(await w.locator('#mcpResult').textContent());return typeof r.ok==='boolean'&&r}catch{return false}},'credential import',45000);await fs.rm(tokenFile,{force:true});e.imported=imported;assert.equal(imported.ok,true,imported.code);e.configuration=imported.configuration;
 e.syntheticKeyExists=spawnSync('/usr/bin/security',['find-generic-password','-s',namespace+' Safe Storage','-a',namespace+' Key'],{stdio:'ignore'}).status===0;assert.equal(e.syntheticKeyExists,true,'actual isolated Keychain item must exist');assert.equal(fixture.requests.length,0);
 await control({denyTrust:true});e.trustDenied=await driven(w.evaluate(c=>window.vardo.mcpConnect(c),e.configuration));assert.equal(e.trustDenied.code,'HOST_TRUST_DENIED');assert.equal(fixture.requests.length,0);await control({denyTrust:false});
 await click('#mcpConnect');e.connection=await wait(async()=>(await state()).mcp[0],'protected connection');assert.equal(e.connection.serverInfo.name,'b040-protected-official-sdk-synthetic');assert.equal(e.connection.protocolVersion,'2025-11-25');assert.equal(fixture.deliveries.length,0);e.discoveryRequests=structuredClone(fixture.requests);assert.ok(e.discoveryRequests.every(r=>r.authenticated));
 if(!revokeOnly){await modelRun('deny','B040_SYNTHETIC_DENY',0);await modelRun('allow','B040_SYNTHETIC_ALLOW',1);
 await control({decryptFault:true});await direct('backend-unavailable','B040_SYNTHETIC_BACKEND','MCP_SECRET_BACKEND_UNAVAILABLE');assert.equal(e.cases.at(-1).requests,0);
 await direct('wrong-bearer','B040_SYNTHETIC_WRONG','EFFECT_UNKNOWN',()=>fixture.rotate());assert.equal(e.cases.at(-1).deliveries,0);assert.equal(fixture.requests.at(-1).status,401);
 await direct('reflected-secret-response','B040_SYNTHETIC_REFLECTION','EFFECT_UNKNOWN',()=>fixture.reflect());assert.equal(e.cases.at(-1).deliveries,1);}
 await modelRun('revoke','B040_SYNTHETIC_REVOKE',1);assert.equal((await state()).mcp.length,0);e.reconnectAfterRevoke=await driven(w.evaluate(c=>window.vardo.mcpConnect(c),e.configuration));assert.equal(e.reconnectAfterRevoke.code,'MCP_CREDENTIAL_DENIED');
 e.packaged=await app.evaluate(({app},files)=>{const fs=process.getBuiltinModule('node:fs'),crypto=process.getBuiltinModule('node:crypto');return Object.fromEntries(files.map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(app.getAppPath()+'/'+f)).digest('hex')]))},['core/mcp.mjs','core/mcp-client.mjs','desktop/mcp-credentials.cjs','core/model-tools.mjs','desktop/main.cjs','desktop/mcp-auth.mjs','desktop/secrets.cjs','desktop/native-review.cjs']);
 e.finalState=await state();e.visible=await w.evaluate(()=>({body:document.body.innerText,values:[...document.querySelectorAll('input,textarea')].map(e=>e.value)}));e.status='CAPTURED';
}catch(error){e.status='BLOCKED_OR_FAILED';e.blocker={phase:e.phase,message:error.message};process.exitCode=1;}
finally{
 try{
  if(app){await collect();e.finalState??=await state().catch(()=>null);const owned=app.process();await app.close();e.closed=owned.exitCode!==null||owned.signalCode!==null;app=null}
  await fs.rm(tokenFile,{force:true});e.tokenInputAbsent=!await fs.stat(tokenFile).then(()=>true,()=>false);e.syntheticCleanup=cleanupSyntheticSecret(namespace);await fixture.close();e.mcpRequests=fixture.requests;e.deliveries=fixture.deliveries;
  const dbFile=path.join(profile,'vardo.sqlite');if(await fs.stat(dbFile).then(()=>true,()=>false)){const db=new DatabaseSync(dbFile,{readOnly:true});e.durable={quickCheck:db.prepare('pragma quick_check').get().quick_check,runs:db.prepare('select * from runs order by created').all(),events:db.prepare('select * from events order by seq').all()};db.close();await fs.copyFile(dbFile,path.join(out,'vardo.sqlite'),fs.constants.COPYFILE_EXCL);e.databaseHash=sha(await fs.readFile(path.join(out,'vardo.sqlite')))}
  e.processOutputBytes=Buffer.concat(logs).length;const surfaces=[['structured evidence',Buffer.from(JSON.stringify(e))],['process output',Buffer.concat(logs)]];async function scan(dir){for(const node of await fs.readdir(dir,{withFileTypes:true})){const f=path.join(dir,node.name);if(node.isDirectory())await scan(f);else if(node.isFile())surfaces.push([f,await fs.readFile(f)])}}await scan(profile);await scan(project);e.secretScans={encodings:['UTF-8','UTF-16LE','Base64','hex'],surfaces:surfaces.length,matches:surfaces.reduce((n,[,b])=>n+fixture.scan(b).length,0),responseAndJournalIncluded:true};assert.equal(e.secretScans.matches,0,'credential leakage detected; no secret bytes printed');
  e.archiveAfter=sha(await fs.readFile(archive));assert.equal(e.archiveAfter,e.archiveBefore);assert.equal(sha(await fs.readFile(executablePath)),e.executableHash);execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',bundle]);e.signatureAfter=true;assert.equal(e.syncFallbacks??0,0);
  e.counts={cases:e.cases.length,modelRuns:e.cases.filter(c=>c.mode.startsWith('visible')).length,completionPOSTs:e.wire.filter(q=>q.url.endsWith('/chat/completions')).length,deliveredCalls:fixture.deliveries.length,ordinarySuccesses:fixture.deliveries.filter(d=>!d.secretReflectionInjected).length,reflectedResponses:fixture.deliveries.filter(d=>d.secretReflectionInjected).length,artifacts:e.cases.filter(c=>c.artifact).length};assert.equal(fixture.scan(JSON.stringify(e)).length,0);await fs.writeFile(path.join(out,'evidence.json'),JSON.stringify(e,null,2),{flag:'wx'});
 }catch(error){e.collectionError=error.message;e.status='COLLECTION_FAILED';process.exitCode=1;await fs.writeFile(path.join(out,'collection-failure.json'),JSON.stringify({status:e.status,phase:e.phase,message:error.message},null,2))}
 console.log(JSON.stringify({status:e.status,blocker:e.blocker,collectionError:e.collectionError,out,root,counts:e.counts}));
}
