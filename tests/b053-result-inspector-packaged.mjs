// Usage: node tests/b053-result-inspector-packaged.mjs /absolute/VardoAI.app /absolute/fresh-evidence-dir
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {seedPanelFixture,sha} from './b038-panel-fixture.mjs';
import {launchPanelObserved,until} from './b038-panel-observer.mjs';

assert.equal(process.argv.length,4);
assert.ok(process.argv.slice(2).every(p=>path.isAbsolute(p)));
const bundle=await fs.realpath(process.argv[2]),out=process.argv[3];
await fs.mkdir(out,{recursive:true});assert.deepEqual(await fs.readdir(out),[]);
const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/b053-'));
const archive=path.join(bundle,'Contents/Resources/app.asar'),require=createRequire(import.meta.url),asar=require('@electron/asar');
const identity=async()=>Object.fromEntries(await Promise.all(['Resources/app.asar','MacOS/VardoAI','Resources/app.asar.unpacked/core/files-helper'].map(async f=>[f,sha(await fs.readFile(path.join(bundle,'Contents',f)))])));
const report={bundle,root,synthetic:'Playwright, deterministic loopback HTTP replies and preconfigured exact fixture read policy; no live inference',requests:[],errors:[]};
const save=(name,data)=>fs.writeFile(path.join(out,name),JSON.stringify(data,null,2)+'\n');
const names=['Раннее поручение B053','Позднее поручение B053','Поручение B053 без файла'];
const outputs=['# Ранний результат\n\nТочные байты результата: cafe\u0301 🧭.\n\n<script>inert</script>\n','# Поздний результат\n\nДругие байты.\n','Ответ остановлен.'];
let app,page,fixture,phase=0,originalTheme;
const server=http.createServer(async(req,res)=>{
 try{
  let raw='';for await(const chunk of req)raw+=chunk;
  const body=raw?JSON.parse(raw):null,read=body&&!body.messages.some(m=>m.role==='tool');
  const response=!body?{data:[{id:'panel-fixture'}]}:{model:'panel-fixture',choices:[read?{finish_reason:'tool_calls',message:{role:'assistant',content:null,tool_calls:[{id:'read-b053-'+phase,type:'function',function:{name:'files_read',arguments:'{"path":"source.txt"}'}}]}}:{finish_reason:phase===2?'length':'stop',message:{role:'assistant',content:outputs[phase]}}]};
  report.requests.push({method:req.method,url:req.url,phase,bodyHash:sha(raw),response});res.setHeader('content-type','application/json');res.end(JSON.stringify(response));
 }catch(e){report.errors.push(e.stack);res.writeHead(500).end()}
});
function readCore(){
 const db=new DatabaseSync(path.join(fixture.profile,'vardo.sqlite'),{readOnly:true});
 try{db.exec('pragma busy_timeout=5000');return {runs:db.prepare('select * from runs order by rowid').all().map(r=>({...r})),events:db.prepare('select * from events order by seq').all().map(r=>({...r}))}}finally{db.close()}
}
const state=()=>page.evaluate(()=>window.vardo.state());
const artifactEvent=(r,db)=>db.events.filter(e=>e.run===r.id).map(e=>{try{return JSON.parse(e.detail)}catch{return null}}).find(e=>e?.kind==='Artifact');
const eventsFor=(id,db)=>db.events.filter(e=>e.run===id).flatMap(e=>{try{return [JSON.parse(e.detail)]}catch{return []}});
const snapshot=async()=>({core:readCore(),probe:await app.evaluate(()=>{const {native,opens,helpers,fetch,ipc}=globalThis.__panelProbe;return {native,opens,helpers,fetch,artifactIPC:ipc.filter(e=>e.channel==='v:artifact').map(({args,error})=>({args,error}))}}),receiverPosts:report.requests.filter(r=>r.method==='POST').length});
function delta(from,to){return {runs:to.core.runs.length-from.core.runs.length,protectedOpens:to.probe.opens.length-from.probe.opens.length,helperDispatches:to.probe.helpers.length-from.probe.helpers.length,modelPOSTs:to.probe.fetch.filter(r=>r.method==='POST').length-from.probe.fetch.filter(r=>r.method==='POST').length,receiverPOSTs:to.receiverPosts-from.receiverPosts,nativePrompts:to.probe.native.length-from.probe.native.length,artifactIPC:to.probe.artifactIPC.length-from.probe.artifactIPC.length}}
const zero={runs:0,protectedOpens:0,helperDispatches:0,modelPOSTs:0,receiverPOSTs:0,nativePrompts:0,artifactIPC:0};
const card=id=>page.locator(`#runs article[data-run-id="${id}"]`);
const inspector=()=>page.locator('#taskInspector');
const openResult=()=>inspector().getByRole('button',{name:'Открыть результат',exact:true});
async function shot(name){
 await page.screenshot({path:path.join(out,name+'.png'),scale:'css'});
 report.appearance??={};report.appearance[name]=await page.evaluate(()=>({dark:matchMedia('(prefers-color-scheme: dark)').matches,inspector:getComputedStyle(document.getElementById('taskInspector')).backgroundColor,viewer:getComputedStyle(document.getElementById('artifactViewer')).backgroundColor}));
}
async function select(id){await card(id).locator('[data-focus-run]').click();await until(async()=>await inspector().getAttribute('data-run-id')===id,'Inspector selected '+id)}
async function theme(value){await app.evaluate(({nativeTheme},v)=>{nativeTheme.themeSource=v},value);await until(()=>page.evaluate(v=>matchMedia('(prefers-color-scheme: '+v+')').matches,value),'theme '+value)}
try{
 execFileSync('codesign',['--verify','--deep','--strict',bundle]);report.packageBefore=await identity();
 report.runtimeHashes=Object.fromEntries(['desktop/ui.js','desktop/ui.css','desktop/result-summary.js','desktop/main.cjs','core/artifacts.mjs'].map(f=>[f,sha(asar.extractFile(archive,f))]));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 fixture=await seedPanelFixture(bundle,root,`http://127.0.0.1:${server.address().port}`);
 const {Store}=require(path.join(fixture.staged,'desktop/store.cjs')),store=Object.create(Store.prototype);
 store.db=new DatabaseSync(path.join(fixture.profile,'vardo.sqlite'));
 try{store.setPolicy(fixture.P,{project:fixture.P,tool:'files_read_text',scope:'project',resource:'',decision:'allow'})}finally{store.db.close()}
 app=await launchPanelObserved(bundle,fixture.profile,[path.join(fixture.P,'source.txt')]);
 page=await until(()=>app.windows().find(p=>p.url().startsWith('file:')&&!p.url().includes('#')),'main URL');
 page.on('pageerror',e=>report.errors.push(e.stack));
 // Disable Playwright's default forced light; renderer inherits the test app's native appearance.
 await page.emulateMedia({colorScheme:null});
 await page.context().tracing.start({screenshots:true,snapshots:true});
 report.nativeDefault=await app.evaluate(({nativeTheme})=>({source:nativeTheme.themeSource,dark:nativeTheme.shouldUseDarkColors}));
 originalTheme=report.nativeDefault.source;assert.equal(originalTheme,'system');assert.equal(await page.evaluate(()=>matchMedia('(prefers-color-scheme: dark)').matches),report.nativeDefault.dark);
 report.setup=[];
 for(phase=0;phase<names.length;phase++){
  const prompt=names[phase];await page.locator('#file').fill('source.txt');await page.locator('#prompt').fill(prompt);
  await until(async()=>{const s=await state();return s.draft?.prompt===prompt&&s.draft?.file==='source.txt'},'draft acknowledged');
  await page.locator('#send').click();
  const r=await until(()=>{const db=readCore(),row=db.runs.find(x=>x.prompt===prompt);return row&&(/Завершено|Неполный ответ|Ошибка|Отклонено/.test(row.status))&&row},'terminal '+prompt);
  assert.match(r.status,phase===2?/Неполный ответ/:/^Завершено$/,(r.result??'')+' '+r.status);
  const db=readCore(),artifact=artifactEvent(r,db);report.setup.push({run:r,artifact:artifact??null});
  assert.equal(!!artifact,phase!==2);
  if(artifact){const bytes=await fs.readFile(artifact.path);assert.ok(bytes.includes(Buffer.from(phase===0?'Точные байты':'Другие байты')));await fs.writeFile(path.join(out,phase===0?'earlier.md':'later.md'),bytes)}
 }
 const [{run:earlier,artifact},{run:later,artifact:laterArtifact},{run:noFile}]=report.setup;
 assert.notEqual(artifact.path,laterArtifact.path);assert.notEqual(artifact.sha256,laterArtifact.sha256);assert.equal(earlier.folder,later.folder);assert.ok(earlier.created<later.created);
 const before=await snapshot(),originalEvents=eventsFor(earlier.id,before.core);
 const receipt=originalEvents.find(e=>e.kind==='Receipt'&&e.outcome==='succeeded'&&e.detail?.path===artifact.path&&e.detail.sha256===artifact.sha256);
 assert.equal(artifact.creatorRunId,earlier.id);assert.equal(receipt?.runId,earlier.id);assert.equal(receipt.projectId,earlier.folder);
 const write=originalEvents.find(e=>e.kind==='ToolInvocation'&&e.invocationId===receipt.invocationId);assert.equal(write?.tool,'files_create_markdown');assert.equal(write.args.sha256,receipt.detail.sha256);assert.equal(path.join(earlier.folder,write.args.name),artifact.path);
 report.creator={run:earlier,artifact,receipt,write};await save('creator-receipt.json',report.creator);
 await theme('light');await select(earlier.id);
 assert.equal(await openResult().count(),1,'B053 missing selected Run result action in Inspector');
 const details=inspector().locator('#inspectorResult details');
 assert.equal(await details.evaluate(e=>e.open),false);assert.equal(await inspector().locator('.inspector-result-name').innerText(),path.basename(artifact.path));
 await shot('inspector-light');await details.locator('summary').click();
 const presented=JSON.parse(await details.locator('pre').textContent());assert.deepEqual(presented,{artifact:{...artifact,eventType:'artifact:Artifact'},receipt:{...receipt,eventType:'v1:Receipt'}});
 await shot('inspector-light-details');await theme('dark');assert.equal(await details.evaluate(e=>e.open),true);await details.locator('summary').click();await shot('inspector-dark');
 const navigated=await snapshot();report.navigation=delta(before,navigated);assert.deepEqual(report.navigation,zero);assert.deepEqual(navigated.core,before.core);
 const text=page.locator('#artifactText'),viewer=page.locator('#artifactViewer');await openResult().click();await viewer.waitFor();
 const displayed=Buffer.from(await text.textContent(),'utf8'),file=await fs.readFile(artifact.path);
 assert.deepEqual(displayed,file);assert.equal(sha(displayed),receipt.detail.sha256);assert.equal(await text.locator('script,a,img').count(),0);
 const meta=JSON.parse(await page.locator('#artifactMeta').textContent());assert.equal(meta.creatorRunId,earlier.id);assert.equal(meta.id,artifact.id);
 await fs.writeFile(path.join(out,'viewer-bytes.md'),displayed);
 await shot('viewer-dark');await theme('light');await shot('viewer-light');
 const opened=await snapshot();report.opening=delta(navigated,opened);
 assert.deepEqual({...report.opening,protectedOpens:0,helperDispatches:0},{...zero,runs:1,artifactIPC:1});
 const helpers=opened.probe.helpers.slice(navigated.probe.helpers.length).map(x=>x.request);
 const targetReads=helpers.filter(x=>x.operation==='read_text');assert.equal(targetReads.length,2);
 assert.ok(targetReads.every(x=>path.join(x.root.folder,x.path)===artifact.path));
 assert.deepEqual(opened.probe.artifactIPC.at(-1).args,[{operation:'open',runId:earlier.id,artifactId:artifact.id}]);
 const newRuns=opened.core.runs.filter(r=>!before.core.runs.some(x=>x.id===r.id));assert.equal(newRuns.length,1);
 const [readRun]=newRuns;assert.equal(readRun.prompt,'Artifact · open');assert.equal(readRun.model,'Core artifacts v1');assert.equal(readRun.status,'Завершено');assert.equal(readRun.file,earlier.id);assert.equal(readRun.result,artifact.path);
 const readEvents=eventsFor(readRun.id,opened.core),reads=readEvents.filter(e=>e.kind==='ToolInvocation');
 const readReceipts=readEvents.filter(e=>e.kind==='Receipt'&&e.outcome==='succeeded');assert.ok(reads.some(i=>i.tool==='files_read_text'&&readReceipts.some(r=>r.invocationId===i.invocationId&&r.runId===readRun.id&&r.detail?.sha256===artifact.sha256)));
 assert.deepEqual(eventsFor(earlier.id,opened.core),originalEvents);
 report.viewer={readRun,readEvents,meta,displayedSHA256:sha(displayed),diskSHA256:sha(file),helperOperations:helpers,protectedOpens:opened.probe.opens.slice(navigated.probe.opens.length)};
 await page.locator('#artifactBack').click();await until(()=>card(earlier.id).evaluate(el=>el===document.activeElement&&document.hasFocus()),'exact creator focus on back');
 report.returnFocus=await page.evaluate(()=>document.activeElement.dataset.runId);assert.equal(await viewer.isVisible(),false);
 const returned=await snapshot();report.back=delta(opened,returned);assert.deepEqual(report.back,zero);assert.deepEqual(returned.core,opened.core);
 await select(noFile.id);assert.match(await inspector().locator('#inspectorReason').innerText(),/лимиту длины.*файл результата не создан/i);
 assert.equal(await openResult().count(),0);assert.equal(await inspector().locator('#inspectorResult details').count(),0);assert.ok(!(await inspector().textContent()).includes(path.basename(artifact.path)));assert.ok(!(await inspector().textContent()).includes(receipt.invocationId));
 await shot('inspector-no-file');const noFileSnapshot=await snapshot();report.noFile=delta(returned,noFileSnapshot);assert.deepEqual(report.noFile,zero);assert.deepEqual(returned.core,noFileSnapshot.core);
 await save('sqlite-readback.json',noFileSnapshot.core);await save('observer.json',noFileSnapshot.probe);
 assert.equal(report.errors.length,0);report.status='PASS';
}catch(e){report.status='FAIL';report.failure=e.stack;if(page)await shot('failure').catch(()=>{})}
finally{
 if(app){if(originalTheme)await app.evaluate(({nativeTheme},v)=>{nativeTheme.themeSource=v},originalTheme).catch(e=>report.errors.push(String(e)));await page?.context().tracing.stop({path:path.join(out,'trace.zip')}).catch(e=>report.errors.push(String(e)));await app.close().catch(e=>report.errors.push(String(e)))}
 server.closeAllConnections();if(server.listening)await new Promise(r=>server.close(r));
 report.packageAfter=await identity();if(JSON.stringify(report.packageBefore)!==JSON.stringify(report.packageAfter)||report.errors.length)report.status='FAIL';
 await save('report.json',report);console.log(JSON.stringify({status:report.status,failure:report.failure,errors:report.errors,navigation:report.navigation,opening:report.opening,back:report.back,noFile:report.noFile,out},null,2));if(report.status!=='PASS')process.exitCode=1;
}
