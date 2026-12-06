// Usage: node tests/b052-route-packaged.mjs /absolute/VardoAI.app /absolute/fresh-evidence-dir
// Synthetic packaged acceptance only. Never patches the archive or production sources.
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {createRequire} from 'node:module';
import {seedPanelFixture,sha} from './b038-panel-fixture.mjs';
import {launchPanelObserved,until,delay} from './b038-panel-observer.mjs';

const repo=path.resolve(import.meta.dirname,'..');
assert.equal(process.argv.length,4,'Supply explicit app and fresh evidence directory');
assert.ok(path.isAbsolute(process.argv[2])&&path.isAbsolute(process.argv[3]),'Arguments must be absolute');
const bundle=await fs.realpath(process.argv[2]),evidence=path.resolve(process.argv[3]);
await fs.mkdir(evidence,{recursive:true});
assert.deepEqual(await fs.readdir(evidence),[],'Evidence directory must be empty; never overwrite a red run');
const root=await fs.mkdtemp('/Users/apetrenko/.hermes/cache/scratch/b052-route-');
const require=createRequire(import.meta.url),asar=require('@electron/asar');
const archive=path.join(bundle,'Contents/Resources/app.asar');
const hash=async p=>sha(await fs.readFile(p));
const save=(name,data)=>fs.writeFile(path.join(evidence,name),JSON.stringify(data,null,2));
const runtimeFiles=['package.json','desktop/main.cjs','desktop/preload.cjs','desktop/ui.js','desktop/index.html','desktop/ui.css','desktop/draft-session.cjs','desktop/run-navigation.cjs','desktop/store.cjs','core/background-approval.mjs','core/queue.mjs','core/occurrences.mjs'];
const report={schema:'B052-packaged-route-v1',bundle,evidence,root,startedAt:new Date().toISOString(),checks:[],requests:[],snapshots:{},synthetic:['Exact supplied archive Core services seed independent B/D unapproved input checkpoints; no inference','Existing b038 observer installed before app readiness; unexpected native prompt gets DENY and fails zero-native assertion','Playwright renderer clicks/keyboard, not physical input','Only initial panel presentation uses BrowserWindow.show/focus before measurement; both route transitions use renderer buttons'],notRun:['Physical tray/shortcut/OS notification click','Live inference','Real native decision or physical keyboard input'],returnedDraftNotReached:true};
let app,main,panel,server,fixture,beforeCore,beforeProbe;
async function check(name,fn){try{const facts=await fn();report.checks.push({name,status:'PASS',facts:facts??null});return facts}catch(e){report.checks.push({name,status:'FAIL',error:e.stack});throw e}}
function readCore(){
 const db=new DatabaseSync(path.join(fixture.profile,'vardo.sqlite'),{readOnly:true});
 db.exec('pragma busy_timeout=5000');
 try{return Object.fromEntries(['runs','events','background_approvals','schedule_occurrences','run_dialog_bindings','tool_policies','dialog_selection'].map(t=>[t,JSON.parse(JSON.stringify(db.prepare('select * from '+t+' order by rowid').all()))]))}finally{db.close()}
}
const state=()=>main.evaluate(()=>window.vardo.state());
const probe=()=>app.evaluate(()=>globalThis.__panelProbe);
async function shot(page,name){
 await page.screenshot({path:path.join(evidence,name+'.png')});
 await fs.writeFile(path.join(evidence,name+'.aria.yml'),await page.locator('body').ariaSnapshot());
 report.snapshots[name]=await page.evaluate(()=>({at:Date.now(),url:location.href,viewport:{width:innerWidth,height:innerHeight},active:document.activeElement?.id,hasFocus:document.hasFocus(),prompt:document.getElementById('prompt')?.value,selectionStart:document.getElementById('prompt')?.selectionStart,selectionEnd:document.getElementById('prompt')?.selectionEnd,inspector:document.getElementById('taskInspector')?.outerHTML??null}));
}
const composer=()=>panel.evaluate(()=>{const p=document.getElementById('prompt');return {prompt:p.value,file:document.getElementById('file').value,start:p.selectionStart,end:p.selectionEnd,direction:p.selectionDirection,active:document.activeElement?.id,hasFocus:document.hasFocus()}});
async function visibleElement(locator){assert.equal(await locator.count(),1);assert.equal(await locator.isVisible(),true);return locator.evaluate(e=>({id:e.id,tag:e.tagName,runId:e.dataset.runId,checkpointId:e.dataset.checkpointId,text:e.innerText,html:e.outerHTML}));}
async function identity(){return {archive:await hash(archive),executable:await hash(path.join(bundle,'Contents/MacOS/VardoAI')),infoPlist:await hash(path.join(bundle,'Contents/Info.plist'))}}
async function safety(){
 const after=readCore(),p=await probe();report.coreAfter=after;report.probeAfter=p;
 await save('core-after.json',after);await save('observer-after.json',p);
 const deltas={newRuns:after.runs.length-beforeCore.runs.length,newGrants:after.events.slice(beforeCore.events.length).filter(e=>/consent|grant|approved|authoriz|dispatch/i.test(e.type)).length,opens:p.opens.length-beforeProbe.opens.length,helpers:p.helpers.length-beforeProbe.helpers.length,posts:p.fetch.filter(x=>x.method==='POST').length-beforeProbe.fetch.filter(x=>x.method==='POST').length,native:p.native.length-beforeProbe.native.length,dispatchIPC:p.ipc.slice(beforeProbe.ipc.length).filter(x=>/^v:(send|backgroundReview|backgroundRespond|files|terminal|mcpCall|cancel)$/.test(x.channel)).length};
 report.zeroEffects=deltas;
 for(const [name,value]of Object.entries(deltas))assert.equal(value,0,'Unexpected '+name);
 assert.equal(report.requests.filter(x=>x.method==='POST').length,0,'Loopback POST');
 for(const t of ['runs','events','background_approvals','schedule_occurrences','run_dialog_bindings','tool_policies'])assert.deepEqual(after[t],beforeCore[t],'Navigation mutated Core '+t);
 const b=after.background_approvals.find(x=>x.id===fixture.B.id),original=beforeCore.background_approvals.find(x=>x.id===fixture.B.id);
 assert.equal(b.state,'waiting_approval');assert.equal(b.payload,original.payload);assert.equal(b.digest,original.digest);
 assert.equal(p.opens.length,0);assert.equal(p.helpers.length,0);assert.equal(p.native.length,0);assert.equal(p.fetch.filter(x=>x.method==='POST').length,0);
 return deltas;
}
try{
 execFileSync('codesign',['--verify','--deep','--strict',bundle]);
 report.packageBefore=await identity();
 report.source={head:execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim(),status:execFileSync('git',['status','--short'],{cwd:repo,encoding:'utf8'}),acceptedReference:execFileSync('git',['show','-s','--format=%H %s','bfd2641'],{cwd:repo,encoding:'utf8'}).trim(),files:{}};
 report.packagedFiles={};
 for(const f of runtimeFiles){report.packagedFiles[f]=sha(asar.extractFile(archive,f));try{report.source.files[f]=await hash(path.join(repo,f))}catch{report.source.files[f]=null}}
 report.packagedManifest=JSON.parse(asar.extractFile(archive,'package.json').toString());
 report.harnessHashes={};
 for(const f of ['b052-route-packaged.mjs','b038-panel-fixture.mjs','b038-panel-observer.mjs']){const bytes=await fs.readFile(path.join(repo,'tests',f));report.harnessHashes[f]=sha(bytes);await fs.writeFile(path.join(evidence,f),bytes)}
 server=http.createServer(async(req,res)=>{let raw='';for await(const b of req)raw+=b;report.requests.push({at:Date.now(),method:req.method,url:req.url,raw});res.setHeader('content-type','application/json');if(req.method==='POST'){res.writeHead(500);res.end(JSON.stringify({error:'B052 navigation must never dispatch'}))}else res.end(JSON.stringify({data:[{id:'panel-fixture'}]}))});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 fixture=await seedPanelFixture(bundle,root,`http://127.0.0.1:${server.address().port}`);report.fixture=fixture;
 await save('core-seed.json',readCore());
 for(const [f,digest]of Object.entries(fixture.runtimeHashes))assert.equal(digest,report.packagedFiles[f],'Seed uses supplied archive '+f);
 report.projectFilesBefore=Object.fromEntries(await Promise.all([fixture.P,fixture.Q].map(async p=>[p,{entries:await fs.readdir(p),sourceHash:await hash(path.join(p,'source.txt'))}])));
 app=await launchPanelObserved(bundle,fixture.profile,[path.join(fixture.P,'source.txt'),path.join(fixture.Q,'source.txt')]);
 main=app.windows().find(p=>!p.url().endsWith('#panel'));panel=app.windows().find(p=>p.url().endsWith('#panel'));
 await main.locator('#projects').waitFor({state:'attached'});await until(async()=>(await state()).folder===fixture.P,'initial P');
 await main.context().tracing.start({screenshots:true,snapshots:true});
 // Bootstrap presentation only: no route callback, test-only draft mutation or focus after return.
 await app.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('#panel'));w.setContentSize(540,618);w.show();w.focus()});
 await panel.locator('#prompt').waitFor();
 await until(async()=>await panel.locator('#activeTask').getAttribute('data-run-id')===fixture.B.runId,'panel exact B');
 await panel.locator('#file').fill('source.txt');
 const draft='Мой черновик — café e\u0301 🧭 漢字\nВернуться сюда; хвост ABCDEFGHIJKLM';
 await panel.locator('#prompt').fill(draft);
 await panel.keyboard.press('Meta+ArrowRight');for(let i=0;i<7;i++)await panel.keyboard.press('ArrowLeft');
 report.originalComposer=await composer();
 assert.equal(report.originalComposer.prompt,draft);assert.equal(report.originalComposer.active,'prompt');assert.equal(report.originalComposer.hasFocus,true);
 assert.equal(report.originalComposer.start,draft.length-7);assert.equal(report.originalComposer.end,report.originalComposer.start);
 // Await authoritative host draft, not a local renderer value or a timing sleep.
 report.originalState=await until(async()=>{const s=await state();return s.folder===fixture.P&&s.dialogState?.activeDialogId===fixture.routes[fixture.P].dialog.id&&s.draft?.prompt===draft&&s.draft?.file==='source.txt'?s:null},'host acknowledged original Unicode draft');
 report.originalDraft=report.originalState.draft;
 beforeCore=readCore();beforeProbe=await probe();report.coreBefore=beforeCore;report.probeBefore=beforeProbe;
 await save('core-before.json',beforeCore);await save('observer-before.json',beforeProbe);
 await check('panel B is an exact visible Core input checkpoint, independent of draft',async()=>{
  report.panelElement=await visibleElement(panel.locator('#activeTask'));
  assert.equal(report.panelElement.runId,fixture.B.runId);assert.equal(report.panelElement.checkpointId,fixture.B.id);
  report.realReason=await panel.locator('#taskReason').innerText();assert.match(report.realReason,/source\.txt/);assert.match(report.realReason,/разрешение.*прочитать/i);
  const b=beforeCore.background_approvals.find(x=>x.id===fixture.B.id);report.B={run:beforeCore.runs.find(x=>x.id===fixture.B.runId),checkpoint:b,payload:JSON.parse(b.payload)};
  assert.equal(report.B.payload.preview.tool,'files_read');assert.equal(report.B.payload.preview.resource,path.join(fixture.P,'source.txt'));
  assert.equal(report.B.payload.runId,report.panelElement.runId);assert.equal(sha(b.payload),b.digest);
  await shot(panel,'01-panel');return {runId:report.panelElement.runId,checkpointId:report.panelElement.checkpointId,reason:report.realReason};
 });
 await panel.locator('#openTask').click();
 await until(async()=>(await state()).backgroundOpen?.runId===fixture.B.runId,'main B host route');
 await until(()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().some(w=>!w.webContents.getURL().endsWith('#panel')&&w.isVisible()&&w.isFocused())),'main visible and focused');
 await shot(main,'02-inspector');
 await check('openTask opens visible dedicated Inspector, not merely main request card',async()=>{
  assert.equal(await main.locator('#taskInspector').count(),1,'B052 missing #taskInspector: opening the main request alone is not Inspector routing');
  await main.locator('#taskInspector').waitFor({state:'visible',timeout:10000});
  report.inspectorElement=await visibleElement(main.locator('#taskInspector'));
  const request=main.locator(`#requestView[data-run-id="${fixture.B.runId}"][data-checkpoint-id="${fixture.B.id}"]`);
  const card=await request.count()===1?request:main.locator(`#runs article[data-run-id="${fixture.B.runId}"]`);
  report.mainCardElement=await visibleElement(card);
  assert.equal(report.mainCardElement.runId,fixture.B.runId);assert.equal(report.mainCardElement.checkpointId,fixture.B.id);
  assert.equal(report.inspectorElement.runId,fixture.B.runId);assert.equal(report.inspectorElement.checkpointId,fixture.B.id);
  assert.ok(report.mainCardElement.text.includes(report.realReason),'Main card has actual B reason');
  assert.ok(report.inspectorElement.text.includes(report.realReason),'Inspector has actual B reason, not generic status');
  // B054 moved the full IDs into an explicit user-visible disclosure. The
  // same route still accepts the original B052 package's inline IDs.
  const ids=main.locator('#taskInspector').getByText('Технические ID',{exact:true});
  if(await ids.count())await ids.click();
  const runId=main.locator('#inspectorRunId'),checkpointId=main.locator('#inspectorCheckpoint');
  assert.ok(await runId.isVisible(),'Run ID is visible after disclosure');assert.ok((await runId.innerText()).includes(fixture.B.runId));
  assert.ok(await checkpointId.isVisible(),'Checkpoint ID is visible after disclosure');assert.ok((await checkpointId.innerText()).includes(fixture.B.id));
  const cardId=report.mainCardElement.id;
  assert.equal(await main.locator('#taskInspector').evaluate((e,{id,runId})=>{const card=id?document.getElementById(id):document.querySelector(`#runs article[data-run-id="${runId}"]`);return !!card&&e!==card&&!e.contains(card)&&!card.contains(e)},{id:cardId,runId:fixture.B.runId}),true,'Main card and Inspector must be distinct, non-nested elements');
  assert.notEqual(report.panelElement.id,report.inspectorElement.id);assert.notEqual(report.mainCardElement.id,report.inspectorElement.id);
  report.inspectedState=await state();const r=report.inspectedState.backgroundRequest;
  assert.equal(r.id,fixture.B.id);assert.equal(r.runId,fixture.B.runId);assert.equal(r.digest,report.B.checkpoint.digest);assert.deepEqual(r.preview,report.B.payload.preview);
  assert.equal(report.inspectedState.folder,fixture.P);assert.equal(report.inspectedState.dialogState.activeDialogId,report.originalState.dialogState.activeDialogId);
  await shot(main,'02-inspector');return {panel:report.panelElement.id,mainCard:report.mainCardElement.id,inspector:report.inspectorElement.id,runId:r.runId,checkpointId:r.id,digest:r.digest};
 });
 await check('renderer returnToDraft restores original compact draft, non-end caret and focus',async()=>{
  assert.equal(await main.locator('#returnToDraft').isVisible(),true);
  await main.locator('#returnToDraft').click();
  // No focus(), fill(), click(), bringToFront(), or BrowserWindow focus from here onward.
  await until(async()=>{const c=await composer();return c.hasFocus&&c.active==='prompt'?c:null},'automatic compact prompt focus');
  await until(()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().some(w=>w.webContents.getURL().endsWith('#panel')&&w.isVisible()&&w.isFocused())),'compact window foreground');
  report.returnedComposer=await composer();report.returnedState=await state();
  assert.equal(report.returnedComposer.prompt,draft);assert.equal(report.returnedComposer.file,report.originalComposer.file);
  assert.equal(report.returnedComposer.start,report.originalComposer.start);assert.equal(report.returnedComposer.end,report.originalComposer.end);
  assert.equal(report.returnedState.folder,fixture.P);assert.equal(report.returnedState.dialogState.activeDialogId,report.originalState.dialogState.activeDialogId);
  assert.deepEqual(report.returnedState.draft,report.originalDraft);
  assert.equal(await panel.locator('#taskInspector').isVisible(),false);
  report.returnedDraftNotReached=false;await shot(panel,'03-returned-draft');return report.returnedComposer;
 });
 await check('actual character types at preserved caret without test focus after return',async()=>{
  const marker='Z',index=report.originalComposer.start,expected=draft.slice(0,index)+marker+draft.slice(index);
  await panel.keyboard.type(marker);
  await until(async()=>(await state()).draft?.prompt===expected,'host received typed insertion');
  report.afterTypedComposer=await composer();report.afterTypedState=await state();
  assert.equal(report.afterTypedComposer.prompt,expected);assert.equal(report.afterTypedComposer.start,index+1);assert.equal(report.afterTypedComposer.end,index+1);
  assert.equal(report.afterTypedComposer.active,'prompt');assert.equal(report.afterTypedComposer.hasFocus,true);
  assert.equal(report.afterTypedState.folder,fixture.P);assert.equal(report.afterTypedState.dialogState.activeDialogId,report.originalState.dialogState.activeDialogId);
  assert.equal((await panel.evaluate(()=>window.vardo.state())).draft.prompt,expected);
  await shot(panel,'04-typed-at-caret');return {marker,index,expected};
 });
}catch(e){report.fatal=e.stack;if(main)await shot(main,'failure-main').catch(()=>{});if(panel)await shot(panel,'failure-panel').catch(()=>{})}
finally{
 if(app&&beforeCore)await check('independent before/after Core and observer: zero route effects',safety).catch(e=>{report.safetyError=e.stack});
 if(app){report.windowBounds=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().map(w=>({url:w.webContents.getURL(),visible:w.isVisible(),focused:w.isFocused(),contentBounds:w.getContentBounds()}))).catch(()=>null);await main?.context().tracing.stop({path:path.join(evidence,'trace.zip')}).catch(()=>{});await app.close().catch(e=>{report.closeError=e.stack})}
 if(server){server.closeAllConnections();await new Promise(r=>server.close(r))}
 if(fixture){
  const db=new DatabaseSync(path.join(fixture.profile,'vardo.sqlite'),{readOnly:true});try{db.exec(`VACUUM INTO '${path.join(evidence,'frozen.sqlite').replaceAll("'","''")}'`)}finally{db.close()}
  report.frozenSHA256=await hash(path.join(evidence,'frozen.sqlite'));
  report.projectFilesAfter=Object.fromEntries(await Promise.all([fixture.P,fixture.Q].map(async p=>[p,{entries:await fs.readdir(p),sourceHash:await hash(path.join(p,'source.txt'))}])));
  await check('synthetic source contents and project entries unchanged',()=>assert.deepEqual(report.projectFilesAfter,report.projectFilesBefore)).catch(()=>{});
 }
 report.packageAfter=await identity();await check('exact supplied package unchanged',()=>assert.deepEqual(report.packageAfter,report.packageBefore)).catch(()=>{});
 report.verdict=report.fatal||report.closeError||report.checks.some(c=>c.status==='FAIL')?'FAIL':'PASS_BOUNDED_SYNTHETIC';report.finishedAt=new Date().toISOString();
 await save('report.json',report);console.log(JSON.stringify({verdict:report.verdict,evidence,checks:report.checks.map(({name,status,error})=>({name,status,error})),fatal:report.fatal},null,2));
 if(report.verdict==='FAIL')process.exitCode=1;
}
