// Real separate packaged slot; test issuer/CA/browser dependencies only.
// No real account, mail, inference, global trust changes or secret log output.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
import {_electron} from 'playwright-core';
import {DatabaseSync} from 'node:sqlite';
import {cleanupSyntheticSecret} from './secret-isolated-launch.mjs';
import {heldNativeAnswer} from './b040-native-answer.mjs';
const build=JSON.parse(await fs.readFile(process.argv[2],'utf8')),out=path.resolve(process.argv[3]);await fs.mkdir(out,{recursive:false});
const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/b040-oauth-ui-')),project=path.join(root,'Synthetic'),profile=path.join(root,'profile');await fs.mkdir(project);
const archive=path.join(build.app,'Contents/Resources/app.asar'),sha=b=>createHash('sha256').update(b).digest('hex');
const e={version:1,scope:'Packaged OAuth candidate, test-only issuer/CA/browser; NO model inference',build,root,profile,project,observedAt:new Date().toISOString(),cases:[],screenshots:[],status:'RUNNING'};
let application,w,detailBusy=false;const logs=[];
const wait=async(f,label,ms=30000)=>{const end=Date.now()+ms;while(Date.now()<end){await pump();const v=await f();if(v)return v;await new Promise(r=>setTimeout(r,25))}throw Error('DEADLINE '+label)};
async function pump(){if(!application||detailBusy)return;const d=application.windows().find(p=>p.url().endsWith('/review-details.html'));if(!d)return;detailBusy=true;try{if(!await d.evaluate(()=>typeof document.querySelector('button')?.onclick==='function'))return;const text=await d.locator('pre').textContent();await application.evaluate((_,text)=>{const q=globalThis.__oauthQA;if(q.fixture.scan(text))throw Error('SECRET_IN_REVIEW');q.active.inspected=true;q.active.full=text},text);if(!e.screenshots.some(s=>s.name==='review-details.png')){const name='review-details.png';await d.screenshot({path:path.join(out,name)});e.screenshots.push({name,sha256:sha(await fs.readFile(path.join(out,name)))})}await d.getByRole('button',{name:'Вернуться к решению'}).click()}finally{detailBusy=false}}
async function driven(work){let done=false;const settled=work.then(value=>({value}),error=>({error})).finally(()=>done=true);await wait(()=>done,'host operation',70000);const r=await settled;if(r.error)throw r.error;return r.value}
const state=()=>w.evaluate(()=>window.vardo.state());
const control=p=>application.evaluate((_,p)=>Object.assign(globalThis.__oauthQA,p),p);
const rows=()=>application.evaluate(()=>structuredClone(globalThis.__oauthQA.fixture.rows));
const delivered=()=>application.evaluate(()=>globalThis.__oauthQA.fixture.deliveries.length);
async function reveal(id){const l=w.locator(id);if(await l.evaluate(el=>!!el.closest('#settingsDrawer'))&&await w.locator('#settingsDrawer').isHidden())await w.locator('#openSettings').click();await l.evaluate(el=>{for(let p=el.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true});return l}
async function click(id){await reveal(id);await w.locator(id).click()}
async function shot(name){await w.screenshot({path:path.join(out,name),fullPage:true});e.screenshots.push({name,sha256:sha(await fs.readFile(path.join(out,name)))})}
async function call(label,text){await control({label});const before=new Set((await state()).runs.map(r=>r.id)),count=await delivered();const response=await driven(w.evaluate(q=>window.vardo.mcpCall(q),{connectionId:e.connection.id,tool:'echo',args:{text}}));const run=(await state()).runs.find(r=>!before.has(r.id));const c={label,response,run,deliveries:await delivered()-count};e.cases.push(c);return c}
try{
 assert.equal(sha(await fs.readFile(archive)),build.archiveSHA256);e.archiveBefore=build.archiveSHA256;execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',build.app]);
 application=await _electron.launch({executablePath:path.join(build.app,'Contents/MacOS/VardoAI'),args:['--user-data-dir='+profile],timeout:30000});application.process().stdout?.on('data',b=>logs.push(b));application.process().stderr?.on('data',b=>logs.push(b));
 await wait(()=>application.evaluate(()=>!!globalThis.__oauthQA?.fixture),'synthetic issuer ready');
 await application.evaluate(({app,dialog,safeStorage},q)=>{
  const p=globalThis.__oauthQA;if(!globalThis.__secretIsolation?.beforeReady||app.getName()!==q.namespace)throw Error('ISOLATION_REQUIRED');Object.assign(p,{reviews:[],native:[],label:'setup',allowOAuth:true,allowTrust:true,allowAction:false,hold:false});
  const held=eval('('+q.held+')');
  for(const name of ['isEncryptionAvailable','encryptString','decryptString'])safeStorage[name]=()=>{throw Error('SYNC_SECRET_FALLBACK_FORBIDDEN')};
  for(const name of ['isAsyncEncryptionAvailable','encryptStringAsync','decryptStringAsync']){const fn=safeStorage[name];safeStorage[name]=async function(...args){const row={name,label:p.label};p.native.push(row);try{const result=await fn.apply(this,args);row.ok=true;return result}catch(err){row.ok=false;throw err}}}
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[q.project]});
  dialog.showMessageBox=async(_parent,o)=>{
   const first=o.buttons.length===3&&o.buttons[1]==='Все параметры…'&&o.buttons[2]==='Отмена',second=!first&&o.buttons.includes('Все параметры…');const row={title:o.title,detail:o.detail??'',buttons:o.buttons,label:p.label,stage:first?'disclosure':second?'decision':'short'};p.reviews.push(row);
   if(first){if(p.active)throw Error('OVERLAPPING_REVIEW');p.active={id:p.reviews.length,inspected:false};row.id=p.active.id;return {response:1}}
   if(second){if(!p.active?.inspected)throw Error('FRESH_DETAILS_REQUIRED');Object.assign(row,p.active);p.active=null}
   if(o.title==='Разрешение MCP'&&p.hold){const h=held(row,o.signal);p.pending=h;return h.promise}
   const value=o.title==='MCP · OAuth'?p.allowOAuth:o.title==='Доверие MCP'?p.allowTrust:o.title==='Разрешение MCP'?p.allowAction:false;row.answer=value?1:0;return {response:row.answer};
  };
 },{namespace:build.namespace,project,held:heldNativeAnswer.toString()});
 w=await wait(()=>application.windows().find(p=>/index\.html$/.test(p.url())),'main window');await click('#choose');await wait(async()=>(await state()).folder===project,'synthetic project');
 e.configuration=await application.evaluate(()=>globalThis.__oauthQA.fixture.config);await reveal('#mcpConfig');await w.locator('#mcpConfig').fill(JSON.stringify(e.configuration));
 await control({allowOAuth:false,label:'oauth-deny'});let result=await driven(w.evaluate(c=>window.vardo.mcpOAuthAuthorize(c),e.configuration));assert.equal(result.code,'APPROVAL_DENIED');assert.equal((await rows()).length,0);e.cases.push({label:'oauth-native-deny',result,requests:0});
 await control({allowOAuth:true,label:'oauth-authorize'});await click('#mcpCredentialImport');e.imported=await wait(async()=>{try{const r=JSON.parse(await w.locator('#mcpResult').textContent());return r.ok===true&&r}catch{return false}},'OAuth credential',45000);e.configuration=e.imported.configuration;
 e.syntheticKeyExists=spawnSync('/usr/bin/security',['find-generic-password','-s',build.namespace+' Safe Storage','-a',build.namespace+' Key'],{stdio:'ignore'}).status===0;assert.equal(e.syntheticKeyExists,true);await shot('01-authorized.png');
 await control({allowTrust:false,label:'trust-deny'});const before=(await rows()).filter(r=>r.path==='/mcp').length;result=await driven(w.evaluate(c=>window.vardo.mcpConnect(c),e.configuration));assert.equal(result.code,'HOST_TRUST_DENIED');assert.equal((await rows()).filter(r=>r.path==='/mcp').length,before);e.cases.push({label:'connection-trust-deny',result,requests:0});
 await control({allowTrust:true,label:'connect'});await click('#mcpConnect');e.connection=await wait(async()=>(await state()).mcp[0],'connected');assert.equal(e.connection.authentication,'oauth');assert.equal(e.connection.protocolVersion,'2025-11-25');assert.equal(await delivered(),0);await shot('02-connected.png');
 let c=await call('ask-deny','B040_OAUTH_DENY');assert.equal(c.response.code,'APPROVAL_DENIED');assert.equal(c.deliveries,0);
 await control({allowAction:true});c=await call('ask-allow','B040_OAUTH_ALLOW');assert.equal(c.response.ok,true);assert.equal(c.deliveries,1);assert.deepEqual(c.response.result.structuredContent,{text:'B040_OAUTH_ALLOW'});await shot('03-allow.png');
 await control({clockOffset:31000});c=await call('refresh-allow','B040_OAUTH_REFRESH');assert.equal(c.response.ok,true);assert.equal(c.deliveries,1);assert.equal((await rows()).filter(r=>r.rotationValidated).length,1);await shot('04-refresh.png');
 await application.evaluate(()=>globalThis.__oauthQA.fixture.fault('reflect-refresh'));c=await call('reflected-refresh','B040_OAUTH_PUBLIC');assert.equal(c.response.code,'EFFECT_UNKNOWN');assert.equal(c.deliveries,1);assert.equal(c.run.technicalEvidence.some(r=>r.outcome==='succeeded'),false);await application.evaluate(()=>globalThis.__oauthQA.fixture.fault(null));await shot('05-reflection-blocked.png');
 await control({hold:true,label:'held-revoke'});const count=await delivered();const pending=w.evaluate(q=>window.vardo.mcpCall(q),{connectionId:e.connection.id,tool:'echo',args:{text:'B040_OAUTH_REVOKED'}});await wait(()=>application.evaluate(()=>!!globalThis.__oauthQA.pending),'held exact action');await shot('06-held-before-revoke.png');assert.equal(await delivered(),count);
 e.revoked=await w.evaluate(ref=>window.vardo.mcpCredentialRevoke(ref),e.configuration.auth.credentialRef);await application.evaluate(()=>{const q=globalThis.__oauthQA;q.lateAffirmative=q.pending.answer(1);q.hold=false});result=await driven(pending);assert.equal(result.ok,false);assert.equal(await delivered(),count);e.cases.push({label:'held-revoke',result,revocation:e.revoked,deliveries:0});await shot('07-revoked.png');
 result=await driven(w.evaluate(c=>window.vardo.mcpConnect(c),e.configuration));assert.equal(result.code,'MCP_CREDENTIAL_DENIED');e.cases.push({label:'revoked-reconnect',result});
 // Cancellation of a NEW OAuth grant while the real issuer holds its token response.
 await control({label:'oauth-cancel'});await application.evaluate(()=>{const q=globalThis.__oauthQA;q.fixture.holdToken(async()=>{q.tokenHeld=true;await new Promise(r=>q.releaseToken=r)})});const cancellation=w.evaluate(c=>window.vardo.mcpOAuthAuthorize(c),e.configuration);await wait(()=>application.evaluate(()=>globalThis.__oauthQA.tokenHeld),'token exchange held');await w.evaluate(()=>window.vardo.cancel());result=await driven(cancellation);await application.evaluate(()=>globalThis.__oauthQA.releaseToken());assert.equal(result.code,'CANCELLED');e.cases.push({label:'oauth-cancel',result});await shot('08-cancelled.png');
 e.finalState=await state();e.visible=await w.evaluate(()=>({body:document.body.innerText,values:[...document.querySelectorAll('input,textarea')].map(e=>e.value)}));e.rows=await rows();e.deliveries=await application.evaluate(()=>globalThis.__oauthQA.fixture.deliveries);
 e.capture=await application.evaluate(({app})=>{const q=globalThis.__oauthQA;return {reviews:q.reviews,native:q.native,isolation:globalThis.__secretIsolation,actualName:app.getName(),lateAffirmative:q.lateAffirmative}});
 const files=[];async function walk(dir){for(const ent of await fs.readdir(dir,{withFileTypes:true})){const p=path.join(dir,ent.name);if(ent.isDirectory())await walk(p);else if(ent.isFile())files.push(p)}}await walk(profile);let scanned=0;
 for(const file of files){const stat=await fs.stat(file);if(stat.size>8*1024*1024)continue;const bytes=await fs.readFile(file);assert.equal(await application.evaluate((_,bytes)=>globalThis.__oauthQA.fixture.scan(Buffer.from(bytes)),[...bytes]),false);scanned++}
 assert.equal(await application.evaluate((_,text)=>globalThis.__oauthQA.fixture.scan(text),JSON.stringify(e)),false);assert.equal(await application.evaluate((_,text)=>globalThis.__oauthQA.fixture.scan(text),Buffer.concat(logs).toString()),false);e.scan={profileFiles:scanned,capture:true,processOutput:true,matches:0,screenshotsOCR:'NOT_RUN'};e.status='PASS_BOUNDED_PACKAGED_OAUTH';
}catch(error){e.status='BLOCKED_OR_FAILED';e.blocker={message:error.message,stack:error.stack};process.exitCode=1}
finally{
 if(application){try{await application.evaluate(async()=>{await globalThis.__oauthQA.fixture.close()})}catch{}await application.close().catch(()=>{});}
 e.keychainCleanup=cleanupSyntheticSecret(build.namespace);assert.equal(e.keychainCleanup.status,'ABSENT_VERIFIED');e.archiveAfter=sha(await fs.readFile(archive));assert.equal(e.archiveAfter,e.archiveBefore);execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',build.app]);
 const database=path.join(profile,'vardo.sqlite');try{await fs.copyFile(database,path.join(out,'vardo.sqlite'));const db=new DatabaseSync(database,{readOnly:true});e.readback={quickCheck:db.prepare('pragma quick_check').get(),runs:db.prepare('select id,status,result from runs order by created').all(),events:db.prepare('select run,type,detail from events order by seq').all()};db.close()}catch(error){e.readbackError=error.message}
 await fs.writeFile(path.join(out,'process.log'),Buffer.concat(logs),{flag:'wx'});await fs.writeFile(path.join(out,'evidence.json'),JSON.stringify(e,null,2),{flag:'wx'});console.log(JSON.stringify({status:e.status,blocker:e.blocker??null,archive:e.archiveAfter,out,cases:e.cases.length,screenshots:e.screenshots.length,cleanup:e.keychainCleanup.status}));
}
