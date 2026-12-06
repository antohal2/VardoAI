// node tests/b054-selection-packaged.mjs /absolute/VardoAI.app /absolute/fresh-evidence
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {appendPanelWaiting,seedPanelFixture,sha} from './b038-panel-fixture.mjs';
import {launchPanelObserved,refreshFixture,until} from './b038-panel-observer.mjs';
import {verifySnapshotReads} from './stage4-artifact-readback.mjs';

assert.equal(process.argv.length,4);assert.ok(process.argv.slice(2).every(path.isAbsolute));
const bundle=await fs.realpath(process.argv[2]),out=process.argv[3];await fs.mkdir(out,{recursive:true});assert.deepEqual(await fs.readdir(out),[]);
const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/b054-'));
const report={bundle,root,scope:'Synthetic local provider + isolated Core checkpoints, no live inference',wire:[],effects:{},errors:[]};
const A='A · Обзор проекта',B='B · Проверка входящих данных',C='B без файла · Итог проверки',marker='VERIFIED_BYTES_ONLY_B054';
const markdown='# Длинный обзор\n\n'+Array.from({length:160},(_,i)=>`${i+1}. ${marker} · Строка отчёта\n`).join('');
let app,page,fixture,originalTheme;
const server=http.createServer(async(req,res)=>{try{
 let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):null;
 const response=!body?{data:[{id:'panel-fixture'}]}:{model:'panel-fixture',choices:[body.messages.some(m=>m.role==='tool')?{finish_reason:'stop',message:{role:'assistant',content:markdown}}:{finish_reason:'tool_calls',message:{role:'assistant',content:null,tool_calls:[{id:'read-b054',type:'function',function:{name:'files_read',arguments:'{"path":"source.txt"}'}}]}}]};
 report.wire.push({method:req.method,url:req.url,bodySHA256:sha(raw)});res.setHeader('content-type','application/json');res.end(JSON.stringify(response));
}catch(e){report.errors.push(e.stack);res.writeHead(500).end()}});
const identity=async()=>Object.fromEntries(await Promise.all(['Resources/app.asar','MacOS/VardoAI','Resources/app.asar.unpacked/core/files-helper'].map(async f=>[f,sha(await fs.readFile(path.join(bundle,'Contents',f)))])));
const state=()=>page.evaluate(()=>window.vardo.state()),$=s=>page.locator(s),viewer=()=>$('#artifactViewer'),text=()=>$('#artifactText');
const card=id=>$(`#runs article[data-run-id="${id}"]`);
const spot=()=>text().evaluate(el=>({offset:el.scrollTop,focused:document.activeElement?.id,windowFocus:document.hasFocus()}));
const counters=async()=>({...await app.evaluate(()=>{const s=globalThis.__panelStore,p=globalThis.__panelProbe,db=s.db;return {runs:db.prepare('select count(*) as n from runs').get().n,grants:db.prepare('select type from events').all().filter(e=>/consent|grant|approved|authoriz|dispatch/i.test(e.type)).length,helper:p.helpers.length,opens:p.opens.length,native:p.native.length,artifactIPC:p.ipc.filter(e=>e.channel==='v:artifact').length,reviewIPC:p.ipc.filter(e=>e.channel==='v:backgroundReview').length,posts:p.fetch.filter(e=>e.method==='POST').length}}),receiverPosts:report.wire.filter(e=>e.method==='POST').length});
function difference(label,before,after,fixtureRuns=0){const d=report.effects[label]=Object.fromEntries(Object.keys(before).map(k=>[k,after[k]-before[k]]));assert.deepEqual(d,Object.fromEntries(Object.keys(d).map(k=>[k,k==='runs'?fixtureRuns:0])),label)}
async function shot(name){await page.screenshot({path:path.join(out,name+'.png'),scale:'css'})}
async function theme(value){await app.evaluate(({nativeTheme},v)=>{nativeTheme.themeSource=v},value);await until(()=>page.evaluate(v=>matchMedia('(prefers-color-scheme: '+v+')').matches,value),'theme '+value)}
async function selectProject(project){await $('[data-shell-route="projects"]').click();await $('#shellHub .shell-hub-card').filter({hasText:project}).getByRole('button',{name:'Открыть чат',exact:true}).click();await until(async()=>(await state()).folder===project,'selected project');}
async function visibleOnScreen(locator){return locator.evaluate(el=>{const box=el.getBoundingClientRect(),r=box.toJSON();if(r.x<0||r.y<0||r.right>innerWidth||r.bottom>innerHeight||!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))throw Error('Clipped or obscured: '+el.textContent+' '+JSON.stringify(r));return r})}
async function openA(id){
 const before=await counters();await card(id).locator('[data-focus-run]').click();await until(async()=>await $('#taskInspector').getAttribute('data-run-id')===id,'selected A');difference('select before explicit open '+before.runs,before,await counters());
 await $('#taskInspector').getByRole('button',{name:'Открыть результат',exact:true}).click();await viewer().waitFor();
 const after=await counters(),requests=await app.evaluate((_,n)=>globalThis.__panelProbe.helpers.slice(n).map(h=>h.request),before.helper);
 const project=fixture.P,context=(await state()).project,{artifact,receipt}=report.creator;verifySnapshotReads(requests,{project,root:context.roots.find(r=>r.folder===project),source:context.sources.find(s=>s.root===project&&s.file==='source.txt'),sourceHash:sha(await fs.readFile(path.join(project,'source.txt'))),artifact});
 for(const [k,n] of Object.entries({runs:1,helper:4,opens:0,native:0,artifactIPC:1,reviewIPC:0,posts:0,receiverPosts:0}))assert.equal(after[k]-before[k],n,k);
 const bytes=Buffer.from(await text().textContent(),'utf8');assert.deepEqual(bytes,await fs.readFile(artifact.path));assert.equal(sha(bytes),receipt.detail.sha256);assert.equal(receipt.detail.path,artifact.path);(report.explicitOpens??=[]).push({requests,before,after,sha256:sha(bytes)});
}
async function mutateGuard(){await page.evaluate(token=>{const el=document.querySelector('#artifactText');window.__staleB054=[];new MutationObserver(records=>{for(const r of records){if(el.textContent.includes(token)||[...r.addedNodes].some(n=>n.textContent.includes(token)))window.__staleB054.push(r.type)}}).observe(el,{childList:true,subtree:true,characterData:true,characterDataOldValue:true});},marker)}
async function absent(){assert.equal(await viewer().isVisible(),false);assert.equal(await text().textContent(),'');assert.deepEqual(await page.evaluate(()=>window.__staleB054),[])}
async function goB(checkpoint){await $('#otherPending').getByRole('button',{name:'Перейти к поручению',exact:true}).click();await until(async()=>await $('#requestView').getAttribute('data-checkpoint-id')===checkpoint.id,'exact B checkpoint');assert.equal(await $('#taskInspector').getAttribute('data-run-id'),checkpoint.runId);assert.equal(await $('#requestView').getAttribute('data-run-id'),checkpoint.runId);assert.equal(await viewer().isVisible(),false);assert.equal(await text().textContent(),'')}
try{
 execFileSync('codesign',['--verify','--deep','--strict',bundle]);report.packageBefore=await identity();
 const asar=createRequire(import.meta.url)('@electron/asar');report.runtimeHashes=Object.fromEntries(['desktop/ui.js','desktop/ui.css','desktop/main.cjs','core/artifacts.mjs'].map(f=>[f,sha(asar.extractFile(path.join(bundle,'Contents/Resources/app.asar'),f))]));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));fixture=await seedPanelFixture(bundle,root,`http://127.0.0.1:${server.address().port}`,{withPending:false});
 app=await launchPanelObserved(bundle,fixture.profile,[path.join(fixture.P,'source.txt')]);
 page=await until(()=>app.windows().find(p=>p.url().startsWith('file:')&&!p.url().includes('#')),'main window');page.on('pageerror',e=>report.errors.push(e.stack));
 await page.emulateMedia({colorScheme:null});await page.context().tracing.start({screenshots:true,snapshots:true});originalTheme=await app.evaluate(({nativeTheme})=>nativeTheme.themeSource);assert.equal(originalTheme,'system');
 await refreshFixture(app,(_,p)=>globalThis.__panelStore.setPolicy(p,{project:p,tool:'files_read_text',scope:'project',resource:'',decision:'allow'}),fixture.P);
 await $('[data-shell-route="chat"]').click();await $('#file').fill('source.txt');await $('#prompt').fill(A);await until(async()=>{const s=await state();return s.draft?.prompt===A&&s.draft?.file==='source.txt'},'draft');await $('#send').click();
 const a=await until(async()=>{const s=await state();return s.runs.find(r=>r.prompt===A&&r.status==='Завершено'&&r.artifacts?.length)},'saved A');const [artifact]=a.artifacts;report.creator={id:a.id,artifact,receipt:a.technicalEvidence.find(x=>x.kind==='Receipt'&&x.detail?.sha256===artifact.sha256&&x.outcome==='succeeded')};assert.equal(artifact.creatorRunId,a.id);assert.equal(report.creator.receipt.runId,a.id);
 await theme('light');await openA(a.id);assert.equal(await viewer().getByRole('heading',{name:path.basename(artifact.path),exact:true}).count(),1,'B054 viewer heading must name the exact file');
 assert.match(await viewer().innerText(),/A · Обзор проекта/);assert.equal(await card(a.id).getAttribute('aria-current'),'true');assert.equal(await $('#taskInspector').getAttribute('data-run-id'),a.id);
 const start=await counters();report.openBaseline=start;
 const initial=await text().evaluate(el=>{el.focus();el.scrollTop=Math.floor((el.scrollHeight-el.clientHeight)/2);return el.scrollTop});assert.ok(initial>100);
 const mid=await spot();assert.deepEqual(mid,{offset:initial,focused:'artifactText',windowFocus:true});
 // This is a deliberately supplied Core history row (not model inference). Publish its terminal outcome while A remains focused.
 const c=await refreshFixture(app,(_,arg)=>{const s=globalThis.__panelStore,dialogId=s.dialogState(arg.project).activeDialogId,id=s.beginDialogRun(arg.project,{dialogId,model:'panel-fixture',file:'source.txt',prompt:arg.title});s.update(id,'Завершено','Проверка завершена. Отдельный файл не создавался.');return id},{project:fixture.P,title:C});
 await card(c).waitFor();report.noFile=c;assert.match(await card(c).locator('.result-summary').innerText(),/Отдельный файл не создавался/);
 assert.deepEqual(await spot(),mid);assert.equal(await $('#taskInspector').getAttribute('data-run-id'),a.id);assert.equal(await $('#otherPending').isVisible(),false);assert.equal(await $('#activeTask').isVisible(),false);
 assert.equal(await text().evaluate(el=>el.textContent.includes('VERIFIED_BYTES_ONLY_B054')),true);await shot('01-no-file-did-not-interrupt');
 const afterC=await counters();difference('completion-presentation (one fixture row)',start,afterC,1);
 const b=await appendPanelWaiting(fixture,B);await refreshFixture(app,()=>true);report.checkpoint={runId:b.runId,id:b.id,digest:b.actionDigest??b.digest};
 await $('#otherPending').getByRole('button',{name:'Перейти к поручению',exact:true}).waitFor();assert.match(await $('#otherPending').innerText(),/Другое поручение ждёт решения/);assert.match(await $('#otherPending').innerText(),/B · Проверка входящих данных/);
 assert.deepEqual(await spot(),mid);assert.equal(await $('#taskInspector').getAttribute('data-run-id'),a.id);assert.equal(await card(a.id).getAttribute('aria-current'),'true');assert.equal(await $('#activeTask').isVisible(),false);
 report.geometry={strip:await visibleOnScreen($('#otherPending').getByRole('button')),file:await visibleOnScreen(viewer().getByRole('heading',{name:path.basename(artifact.path),exact:true})),inspector:await visibleOnScreen($('#inspectorTitle'))};
 await shot('02-A-and-B-light');await theme('dark');await shot('03-A-and-B-dark');
 const beforeNav=await counters();difference('B arrival (one fixture row)',afterC,beforeNav,1);
 const waiting=(await state()).runs.find(r=>r.id===b.runId).waitingApproval;assert.ok(waiting.digest);
 await goB(b);await $('#resultReturn').waitFor();assert.equal(await card(b.runId).getAttribute('aria-current'),'true');assert.ok((await $('#resultReturn').innerText()).includes(path.basename(artifact.path)));await shot('04-B-return-offered');
 await $('#resultReturn').getByRole('button',{name:'Вернуться к результату',exact:true}).click();await viewer().waitFor();
 assert.deepEqual(await spot(),mid);assert.equal(await $('#taskInspector').getAttribute('data-run-id'),a.id);assert.equal(await card(a.id).getAttribute('aria-current'),'true');assert.equal(sha(Buffer.from(await text().textContent(),'utf8')),artifact.sha256);
 assert.deepEqual((await state()).runs.find(r=>r.id===b.runId).waitingApproval,waiting);await shot('05-A-restored-midway');
 difference('B and back to exact scroll/focus',beforeNav,await counters());report.reading={before:mid,after:await spot()};
 await viewer().getByText('Сведения о файле',{exact:true}).click();
 const outerBefore=await viewer().evaluate(el=>{el.scrollTop=70;return el.scrollTop});assert.ok(outerBefore>0);
 const beforeOuter=await counters();await goB(b);await $('#resultReturnButton').click();await viewer().waitFor();
 const outerAfter=await viewer().evaluate(el=>el.scrollTop);assert.equal(outerAfter,outerBefore);report.outerScroll={before:outerBefore,after:outerAfter};
 difference('B and back to expanded viewer outer scroll',beforeOuter,await counters());
 await goB(b);await mutateGuard();const beforeProject=await counters();
 await selectProject(fixture.Q);await until(async()=>!await $('#resultReturn').isVisible(),'return removed');await absent();
 report.projectSwitch={selected:await $('#projects').inputValue(),staleMutations:await page.evaluate(()=>window.__staleB054)};assert.equal(report.projectSwitch.selected,fixture.Q);await shot('06-project-cache-cleared');
 await selectProject(fixture.P);await absent();difference('project change and back',beforeProject,await counters());
 assert.equal(await $('#resultReturn').isVisible(),false);
 // A new explicit opening starts a separate revocation interval.
 await openA(a.id);await goB(b);await mutateGuard();const beforeRevoke=await counters();
 const beforeAccess=await state(),source=beforeAccess.project.sources.find(s=>s.file==='source.txt');
 await page.evaluate(({p,id})=>window.vardo.revokeSource(p,id),{p:fixture.P,id:source.id});
 await until(async()=>!(await state()).project.sources.find(s=>s.id===source.id).enabled,'source revoked');
 await $('#resultReturn').getByRole('button',{name:'Вернуться к результату',exact:true}).click();
 await until(async()=>await $('#taskInspector').getAttribute('data-run-id')===a.id,'after revoke A card');await absent();
 assert.match(await $('#resultNotice').innerText(),/доступ/i);assert.equal(await card(a.id).getAttribute('aria-current'),'true');await shot('07-revoked-card-only');
 await $('#dialogHistory').evaluate(el=>{el.value='project';el.dispatchEvent(new Event('change',{bubbles:true}))});
 await until(async()=>await card(c).count()===1,'no-file card in project history');assert.match(await card(c).locator('.result-summary').innerText(),/Отдельный файл не создавался/);
 assert.ok(!(await $('#taskInspector').innerText()).includes('Отдельный файл не создавался'));await absent();
 difference('revoke and back to card without publishing',beforeRevoke,await counters());
 report.revocation={sourceId:source.id,beforeEpochs:beforeAccess.artifactEpochs,afterEpochs:(await state()).artifactEpochs,staleMutations:await page.evaluate(()=>window.__staleB054)};report.status='PASS';
}catch(e){report.status='FAIL';report.failure=e.stack;if(page)await shot('failure').catch(()=>{})}
finally{
 if(app){if(originalTheme)await app.evaluate(({nativeTheme},v)=>{nativeTheme.themeSource=v},originalTheme).catch(e=>report.errors.push(String(e)));await page?.context().tracing.stop({path:path.join(out,'trace.zip')}).catch(e=>report.errors.push(String(e)));await app.close().catch(e=>report.errors.push(String(e)))}
 server.closeAllConnections();if(server.listening)await new Promise(r=>server.close(r));
 report.packageAfter=await identity();if(JSON.stringify(report.packageBefore)!==JSON.stringify(report.packageAfter)||report.errors.length)report.status='FAIL';
 await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:report.status,failure:report.failure,errors:report.errors,effects:report.effects,out},null,2));if(report.status!=='PASS')process.exitCode=1;
}
