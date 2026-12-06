// Usage: node tests/b052-states-packaged.mjs /absolute/VardoAI.app /absolute/fresh-evidence-dir
// Real packaged Core transitions. Native DENY and expiry clock are synthetic;
// navigation is exercised separately and must never be treated as a decision.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import http from 'node:http';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {seedPanelFixture,sha} from './b038-panel-fixture.mjs';
import {launchPanelObserved,until} from './b038-panel-observer.mjs';
import {firstButtons,decisionButtons,inspectCheckpoint} from './checkpoint-disclosure.mjs';
const repo=path.resolve(import.meta.dirname,'..');
assert.equal(process.argv.length,4,'Supply explicit app and fresh evidence directory');
assert.ok(process.argv.slice(2).every(path.isAbsolute));
const bundle=await fs.realpath(process.argv[2]),evidence=process.argv[3];
await fs.mkdir(evidence,{recursive:true});assert.deepEqual(await fs.readdir(evidence),[],'Do not overwrite evidence');
const archive=path.join(bundle,'Contents/Resources/app.asar'),require=createRequire(import.meta.url),asar=require('@electron/asar');
const hash=async p=>sha(await fs.readFile(p));
const identity=async()=>({archive:await hash(archive),executable:await hash(path.join(bundle,'Contents/MacOS/VardoAI'))});
const report={schema:'B052-packaged-states-v1',bundle,evidence,scenarios:[],synthetic:['Archive-owned Core seeds waiting input checkpoints in separate synthetic profiles/test Runs','Observer injects native response 0: explicit Отклонить, not navigation or real physical input','Expiry uses a separate archive-owned Core approval service with a deterministic clock at the unchanged checkpoint deadline + 1; no SQL/payload/digest edits','No provider inference; loopback server rejects all POSTs'],notRun:['Physical native interaction','Live inference']};
const save=(name,data)=>fs.writeFile(path.join(evidence,name),JSON.stringify(data,null,2));
function core(f){const db=new DatabaseSync(path.join(f.profile,'vardo.sqlite'),{readOnly:true});db.exec('pragma busy_timeout=5000');try{return Object.fromEntries(['runs','events','background_approvals','schedule_occurrences','run_dialog_bindings','tool_policies'].map(t=>[t,JSON.parse(JSON.stringify(db.prepare('select * from '+t+' order by rowid').all()))]))}finally{db.close()}}
const probe=app=>app.evaluate(()=>globalThis.__panelProbe);
async function snapshot(main,name){await main.screenshot({path:path.join(evidence,name+'.png')});await fs.writeFile(path.join(evidence,name+'.aria.yml'),await main.locator('body').ariaSnapshot());return main.evaluate(()=>Object.fromEntries(['requestView','requestStatus','requestReason','requestDecision','taskInspector','inspectorStatus','inspectorReason'].map(id=>{const e=document.getElementById(id);return [id,{text:e.innerText,html:e.outerHTML,visible:!!e.getClientRects().length&&!e.hidden,disabled:e.disabled,hasClickHandler:typeof e.onclick==='function',runId:e.dataset.runId,checkpointId:e.dataset.checkpointId}]})))}
function assertIdentity(s,f){for(const id of ['requestView','taskInspector']){assert.equal(s[id].visible,true,id+' remains open');assert.equal(s[id].runId,f.B.runId);assert.equal(s[id].checkpointId,f.B.id)}}
function assertSafety(before,after,p,posts){assert.equal(after.runs.length,before.runs.length);assert.deepEqual(after.tool_policies,before.tool_policies);assert.deepEqual(after.run_dialog_bindings,before.run_dialog_bindings);assert.equal(p.opens.length,0,'Protected source opens');assert.equal(p.helpers.length,0,'Helper dispatch');assert.equal(p.fetch.filter(x=>x.method==='POST').length,0);assert.equal(posts.length,0);assert.equal(after.events.slice(before.events.length).filter(x=>/input-consent|v1:.*(Grant|Invocation|Receipt)/i.test(x.type)).length,0,'No grant or effect evidence')}
execFileSync('codesign',['--verify','--deep','--strict',bundle]);report.packageBefore=await identity();report.runtimeHashes={};
for(const f of ['desktop/ui.js','desktop/index.html','desktop/ui.css','desktop/main.cjs','core/background-approval.mjs','core/queue.mjs','core/occurrences.mjs','desktop/store.cjs'])report.runtimeHashes[f]=sha(asar.extractFile(archive,f));
report.harnessHashes={};for(const f of ['b052-states-packaged.mjs','b038-panel-fixture.mjs','b038-panel-observer.mjs']){const bytes=await fs.readFile(path.join(repo,'tests',f));report.harnessHashes[f]=sha(bytes);await fs.writeFile(path.join(evidence,f),bytes)}
for(const mode of ['deny','expiry']){
 const row={mode,checks:[]};report.scenarios.push(row);let app,main,server,f;
 const check=(name,fn)=>{try{fn();row.checks.push({name,status:'PASS'})}catch(e){row.checks.push({name,status:'FAIL',error:e.stack})}};
 try{
  const root=await fs.mkdtemp('/Users/apetrenko/.hermes/cache/scratch/b052-states-'+mode+'-');row.root=root;const posts=[];
  server=http.createServer(async(req,res)=>{if(req.method==='POST'){let body='';for await(const b of req)body+=b;posts.push({url:req.url,body});res.writeHead(500)}res.setHeader('content-type','application/json');res.end(JSON.stringify({data:[{id:'panel-fixture'}]}))});await new Promise(r=>server.listen(0,'127.0.0.1',r));
  f=await seedPanelFixture(bundle,root,`http://127.0.0.1:${server.address().port}`);row.fixture=f;
  for(const [name,digest]of Object.entries(f.runtimeHashes))assert.equal(digest,report.runtimeHashes[name]);
  app=await launchPanelObserved(bundle,f.profile,[path.join(f.P,'source.txt'),path.join(f.Q,'source.txt')]);
  await until(()=>{main=app.windows().find(p=>p.url().startsWith('file:')&&!p.url().endsWith('#panel'));return main},'exact main renderer');
  const panel=await until(()=>app.windows().find(p=>p.url().endsWith('#panel')),'exact panel renderer');
  await main.locator('#projects').waitFor({state:'attached'});await until(async()=>(await main.evaluate(()=>window.vardo.state())).folder===f.P,'initial project');await main.context().tracing.start({screenshots:true,snapshots:true});
  await app.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('#panel'));w.show();w.focus()});
  await until(async()=>await panel.locator('#activeTask').getAttribute('data-run-id')===f.B.runId,'exact pending Run');
  row.beforeNavigation=core(f);row.probeBeforeNavigation=await probe(app);
  await panel.locator('#openTask').click();
  await main.locator('#taskInspector').waitFor({state:'visible'});
  await until(async()=>await main.locator('#requestView').getAttribute('data-checkpoint-id')===f.B.id,'exact open checkpoint');
  row.waiting=await snapshot(main,mode+'-01-waiting');row.afterNavigation=core(f);row.probeAfterNavigation=await probe(app);
  check('navigation is not denial/approval: exact immutable pending checkpoint and zero native/effects',()=>{assertIdentity(row.waiting,f);assert.deepEqual(row.afterNavigation,row.beforeNavigation);assert.equal(row.probeAfterNavigation.native.length,0);assertSafety(row.beforeNavigation,row.afterNavigation,row.probeAfterNavigation,posts);assert.equal(row.waiting.requestDecision.visible,true);assert.match(row.waiting.requestReason.text,/Нужно разрешение/);assert.equal(row.waiting.inspectorReason.text,row.waiting.requestReason.text)});
  const checkpoint=row.afterNavigation.background_approvals.find(x=>x.id===f.B.id);row.checkpointBefore=checkpoint;
  if(mode==='deny'){
   await app.evaluate(({dialog})=>{dialog.showMessageBox=async(_w,o)=>{const response=o.buttons[1]==='Все параметры…'?1:0;globalThis.__panelProbe.native.push({...o,synthetic:true,response});return {response}}});
   assert.equal(await main.locator('#requestDecision').isVisible(),true);await main.locator('#requestDecision').click();
   row.disclosed=await inspectCheckpoint(app,checkpoint,main);
  }else{
   // A trusted harness-only clock dependency injection into the actual archive Core.
   // Store and original snapshot stay intact; Core owns the terminal transition.
   row.clockInjection=await app.evaluate(async(_,{bundle,id,project,deadline})=>{const require=process.getBuiltinModule('node:module').createRequire(bundle+'/Contents/Resources/app.asar/package.json');const {createBackgroundApproval}=require('./core/background-approval.mjs');const {RunQueue}=require('./core/queue.mjs');const service=createBackgroundApproval({store:globalThis.__panelStore,queue:new RunQueue({limit:2}),clock:()=>deadline+1});try{return {clock:deadline+1,request:service.inspect(project,id)}}finally{service.stop()}},{bundle,id:f.B.id,project:f.P,deadline:JSON.parse(checkpoint.payload).deadline});
  }
  await until(()=>{const c=core(f).background_approvals.find(x=>x.id===f.B.id);return mode==='deny'?c.state==='denied':c.state==='invalidated'&&c.reason==='DEADLINE_EXPIRED'},'real Core terminal '+mode);
  // Leave the Inspector open. Product metadata polling must update both surfaces;
  // no focusRun, close/reopen, forced renderer draw, or v:changed test event.
  await until(async()=>!(await main.locator('#requestDecision').isVisible()),'product polling removes terminal decision');
  row.terminal=await snapshot(main,mode+'-02-terminal');row.after=core(f);row.probe=await probe(app);row.posts=posts;
  check('both still-open surfaces report same true terminal outcome and identity, never waiting reason',()=>{assertIdentity(row.terminal,f);assert.equal(row.terminal.requestStatus.text,mode==='deny'?'Запрос отклонён':'Срок запроса истёк');assert.equal(row.terminal.inspectorStatus.text,row.terminal.requestStatus.text);assert.equal(row.terminal.inspectorReason.text,row.terminal.requestReason.text);assert.doesNotMatch(row.terminal.requestReason.text,/Нужно разрешение|Нужно ваше решение/);assert.doesNotMatch(row.terminal.inspectorReason.text,/Нужно разрешение|Нужно ваше решение/);assert.equal(row.terminal.requestDecision.visible,false);assert.equal(row.terminal.requestDecision.disabled,true);assert.equal(row.terminal.requestDecision.hasClickHandler,false)});
  check('terminal Core/payload/effects evidence distinguishes explicit denial from clock expiry',()=>{const c=row.after.background_approvals.find(x=>x.id===f.B.id),r=row.after.runs.find(x=>x.id===f.B.runId);assert.equal(c.payload,checkpoint.payload);assert.equal(c.digest,checkpoint.digest);assert.equal(c.runId,checkpoint.runId);assert.equal(c.state,mode==='deny'?'denied':'invalidated');assert.equal(c.reason,mode==='deny'?'APPROVAL_DENIED':'DEADLINE_EXPIRED');assert.equal(r.status,mode==='deny'?'Отклонено':'Остановлено');assertSafety(row.afterNavigation,row.after,row.probe,posts);
   const reviews=row.probe.ipc.filter(x=>x.channel==='v:backgroundReview');assert.equal(reviews.length,mode==='deny'?1:0);assert.deepEqual(row.probe.native.map(n=>[n.buttons,n.response,n.synthetic]),mode==='deny'?[[firstButtons,1,true],[decisionButtons,0,true]]:[]);if(mode==='deny')assert.deepEqual(reviews[0].args,[f.P,{id:f.B.id,digest:checkpoint.digest}]);assert.equal(row.after.background_approvals.filter(x=>x.id===f.B.id).length,1)});
 }catch(e){row.fatal=e.stack;if(main)row.failure=await snapshot(main,mode+'-failure').catch(()=>null)}finally{
  if(app){await main?.context().tracing.stop({path:path.join(evidence,mode+'-trace.zip')}).catch(()=>{});await app.close().catch(e=>row.closeError=e.stack)}
  if(server){server.closeAllConnections();await new Promise(r=>server.close(r))}
  if(f){row.closedCore=core(f);const db=new DatabaseSync(path.join(f.profile,'vardo.sqlite'),{readOnly:true});try{db.exec(`VACUUM INTO '${path.join(evidence,mode+'-frozen.sqlite').replaceAll("'","''")}'`)}finally{db.close()}row.frozenSHA256=await hash(path.join(evidence,mode+'-frozen.sqlite'))}
  await save(mode+'-evidence.json',row);
 }
}
report.packageAfter=await identity();assert.deepEqual(report.packageAfter,report.packageBefore);report.verdict=report.scenarios.some(x=>x.fatal||x.closeError||x.checks.some(c=>c.status==='FAIL'))?'FAIL':'PASS_BOUNDED_SYNTHETIC';await save('report.json',report);console.log(JSON.stringify({verdict:report.verdict,evidence,scenarios:report.scenarios.map(({mode,checks,fatal})=>({mode,checks,fatal}))},null,2));if(report.verdict==='FAIL')process.exitCode=1;
