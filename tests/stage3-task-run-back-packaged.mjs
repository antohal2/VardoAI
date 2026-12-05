#!/usr/bin/env node
/** Frozen-package UI regression; no build, production edits or direct route/focus injection.
 * node tests/stage3-task-run-back-packaged.mjs --help
 * All mutation is confined to a NEW synthetic evidence/profile directory.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {
  Blocked,sha,safePath,packageIdentity,fixtureServer,launch,stop,state,observer,
  arm,settled,until,taskUI,navigate,section,closeSettings,database,discover,delay,
} from './stage3-packaged-common.mjs';

const OLD_ASAR='4bf122cdfc76e2b7c9fd4bbf8c9a05e01578f6065c70a6aee8348f4f49317f1e';
const TITLE='Возврат к остановленной задаче · Ω';
const PROMPT='Синтетический тест навигации. Прочитать только source.txt после отдельного решения.';
export const HELP=`Packaged Task → Run → ONE global Back regression (one GUI owner only).
node tests/stage3-task-run-back-packaged.mjs --app /absolute/VardoAI.app --out /absolute/NEW-DIRECTORY [--expect-asar SHA256]
OUT must be a NEW child of ~/VardoAI-QA-evidence/ui09-stage3/candidate-02.
No build/sign/package writes. With candidate-01 supply --expect-asar ${OLD_ASAR}.
Setup: real visible UI creates a separate synthetic project/source/loopback catalogue
connection/confirm policy and Task with TWO actual stopped attempts. A second Task
parks at input-read ask solely to exercise real periodic metadata redraws; it never
receives consent. Native picker and connection/confirm-mode answers are synthetic.
All setup finishes BEFORE the navigation baseline. No model response is simulated.
Case: select older stopped attempt in Kanban with non-default search/filter; reach
Open Run by ordinary Tab, press Enter, then click ONE visible global ‹ Назад.
Never focus()/navigate()/IPC a route in page JS. Public state/DOM/SQLite readback
and pre-entry guards are harness-only. No Keychain/OS changes/Codex/paid inference.
PASS requires exact Run destination; return to Tasks and exact older attempt;
Open Run invoker focus, view/search/filter/context retained across >=2 observed
product metadata redraws; no new Runs, grants, reads, native prompts or POSTs.
Exit 0 PASS; 1 genuine assertion RED; 2 setup/observer BLOCKED. All failures and
NOT_RUN checks remain in manifest.json; cleanup reaps only this harness's app.
`;

export function args(argv){
  const o={};
  for(let i=0;i<argv.length;i++){
    const k=argv[i];if(k==='--help'){o.help=true;continue;}
    assert.ok(['--app','--out','--expect-asar'].includes(k),'Unknown option '+k);
    assert.ok(argv[i+1]&&!argv[i+1].startsWith('--'),'Missing '+k);assert.equal(o[k.slice(2)],undefined);
    o[k.slice(2)]=argv[++i];
  }
  if(o.help)return o;
  safePath(o.app);safePath(o.out);
  if(o['expect-asar'])assert.match(o['expect-asar'],/^[0-9a-f]{64}$/);
  const root=path.join(os.homedir(),'VardoAI-QA-evidence/ui09-stage3/candidate-02');
  assert.ok(path.normalize(o.out).startsWith(root+'/'),'Evidence restricted to NEW candidate-02 child');
  return o;
}
const write=(ctx,name,value)=>fs.writeFile(path.join(ctx.root,name),JSON.stringify(value,null,2));
const checkIds=['packaged-isolated-identity','ui-stopped-task-fixture','prior-view-and-older-attempt',
  'enter-opens-exact-run','one-back-returns-tasks','one-back-restores-exact-task-attempt',
  'one-back-restores-invoker-focus','one-back-retains-view-context','return-survives-product-refreshes',
  'navigation-zero-effects','closed-durable-readback','unchanged-package','owned-process-cleanup'];
async function criterion(ctx,id,fn){
  const row=ctx.results.find(r=>r.id===id);row.startedAt=new Date().toISOString();
  try{row.detail=await fn();row.status='PASS';return true;}
  catch(e){row.status=e instanceof Blocked||e.name==='TimeoutError'||['packaged-isolated-identity','ui-stopped-task-fixture','prior-view-and-older-attempt'].includes(id)?'BLOCKED':'FAIL';row.error=e.stack;return false;}
  finally{row.finishedAt=new Date().toISOString();await write(ctx,'checks.json',ctx.results);}
}
function requirePass(ok,label){if(!ok)throw new Blocked('Prerequisite failed: '+label);}
async function picture(ctx,label){await ctx.main.screenshot({path:path.join(ctx.root,label+'.png'),fullPage:true});}
async function snapshot(ctx,label){
  const dom=await ctx.main.evaluate(()=>{
    const visible=e=>!!e&&!!e.getClientRects().length&&!e.closest('[hidden]');
    const ui=document.querySelector('[aria-label="Задачи проекта"]'),inspector=ui?.querySelector('[aria-label="Инспектор задачи"]');
    const e=document.activeElement;
    return {
      route:document.getElementById('mainCard')?.dataset.shellView,
      currentRoutes:[...document.querySelectorAll('[data-shell-route][aria-current="page"]')].map(e=>e.dataset.shellRoute),
      focus:{tag:e?.tagName,id:e?.id,key:e?.getAttribute('data-task-key'),text:e?.textContent?.trim(),visible:visible(e)},
      taskVisible:visible(ui),inspectorVisible:visible(inspector),
      selectedTasks:[...(ui?.querySelectorAll('[data-task-id][aria-current="true"]')??[])].map(e=>e.dataset.taskId),
      pressedAttempt:ui?.querySelector('[data-task-key^="attempt-"][aria-pressed="true"]')?.dataset.taskKey,
      pressedView:ui?.querySelector('[data-task-key^="view-"][aria-pressed="true"]')?.dataset.taskKey,
      query:ui?.querySelector('[data-task-key="search"]')?.value,
      filter:ui?.querySelector('[data-task-key="filter"]')?.value,
      month:ui?.querySelector('[data-task-key="calendar-month"]')?.value??null,
      inspector:inspector?.textContent,
      context:document.getElementById('contextBar')?.textContent,
      projectControl:document.getElementById('projects')?.value,
      recipient:document.getElementById('shellTaskConnectionSummary')?.textContent,
      sourceControl:document.getElementById('file')?.value,
      dialogHistory:document.getElementById('dialogHistory')?.value,
      selectedRun:document.querySelector('#runs [data-background-opened="true"]')?.dataset.runId??null,
      notice:document.getElementById('shellNotice')?.textContent,
      drawProof:{...globalThis.__taskRunBackDrawProof},
    };
  });
  const result={label,at:new Date().toISOString(),dom,state:await state(ctx.main),database:database(ctx.profile),observer:await observer(ctx)};
  ctx.steps.push({label,at:result.at,dom});await write(ctx,label+'.json',result);
  await fs.writeFile(path.join(ctx.root,label+'.yml'),await ctx.main.locator('body').ariaSnapshot());
  await picture(ctx,label);await write(ctx,'steps.json',ctx.steps);return result;
}
function exactTask(ctx,s){
  const t=s.tasks?.find(t=>t.id===ctx.taskId);assert.ok(t,'Exact Task remains in Core');
  assert.equal(t.projectId,ctx.project);assert.equal(t.title,TITLE);assert.equal(t.attempts.length,2);
  assert.deepEqual(t.attempts.map(a=>a.runId),ctx.runIds);
  for(const a of t.attempts){assert.equal(a.taskId,ctx.taskId);assert.equal(a.projectId,ctx.project);assert.equal(a.status,'Остановлено');}
  return t;
}
function returnedTask(ctx,shot){
  assert.equal(shot.dom.route,'tasks');assert.deepEqual(shot.dom.currentRoutes,['tasks']);
  assert.equal(shot.dom.taskVisible,true);assert.equal(shot.dom.inspectorVisible,true);
  assert.deepEqual(shot.dom.selectedTasks,[ctx.taskId]);assert.equal(shot.dom.pressedAttempt,'attempt-'+ctx.runId);
  assert.ok(shot.dom.inspector.includes('Задача · '+ctx.taskId));assert.ok(shot.dom.inspector.includes('Run · '+ctx.runId));
  exactTask(ctx,shot.state);
}
function retained(ctx,shot){
  const b=ctx.before.dom,d=shot.dom;
  for(const field of ['pressedView','query','filter','month','projectControl','recipient','sourceControl'])assert.deepEqual(d[field],b[field],'Retained '+field);
  assert.equal(shot.state.folder,ctx.before.state.folder);
  assert.deepEqual(shot.state.draft,ctx.before.state.draft,'Shared draft/context retained');
  assert.deepEqual(shot.state.dialogState,ctx.before.state.dialogState,'Dialog/connection context retained');
}
async function tabTo(ctx,predicate,label,max=90){
  // Chromium keyboard traversal only. Read activeElement, NEVER focus it via JS.
  for(let i=0;i<max;i++){
    const f=await ctx.main.evaluate(()=>({key:document.activeElement?.dataset.taskKey,id:document.activeElement?.id,text:document.activeElement?.textContent?.trim()}));
    if(predicate(f))return {tabs:i,focus:f};await ctx.main.keyboard.press('Tab');
  }
  throw new Blocked('Ordinary Tab traversal could not reach '+label);
}
async function createTask(ctx,title){
  const ui=taskUI(ctx.main);await ui.getByRole('button',{name:'Новая задача',exact:true}).click();
  await ui.getByLabel('Название',{exact:true}).fill(title);await ui.getByLabel('Поручение агенту',{exact:true}).fill(PROMPT);
  await ui.getByRole('combobox',{name:'Получатель задачи · подключение',exact:true}).selectOption(ctx.connection.connectionId);
  await ui.getByRole('checkbox',{name:'source.txt',exact:true}).check();
  await ui.getByRole('button',{name:'Создать задачу',exact:true}).click();
  const t=await until(async()=>(await state(ctx.main)).tasks.find(t=>t.title===title),'UI saved Task');
  await until(async()=>await ui.getByRole('button',{name:'Запустить',exact:true}).isEnabled(),'Task create command settled');return t;
}
async function startWaiting(ctx,task){
  const ui=taskUI(ctx.main),start=ui.getByRole('button',{name:task.attempts.length?'Повторить · новый Run':'Запустить',exact:true});
  await start.click();
  return settled(ctx,async()=>{
    const t=(await state(ctx.main)).tasks.find(t=>t.id===task.id),a=t?.attempts.at(-1);
    if(a&&['Ошибка','Нужна проверка результата'].includes(a.status))throw new Blocked('Task setup failed before input ask: '+JSON.stringify(a));
    return a?.checkpoint?.state==='waiting_approval'&&t;
  },'real durable input-read ask');
}
async function setup(ctx){
  const ui=taskUI(ctx.main);
  const projectSettings=await section(ctx,'Проекты и контекст');
  await ctx.app.evaluate((_,p)=>{globalThis.__stage3.picker=p},ctx.project);
  await projectSettings.getByRole('button',{name:'Выбрать / создать проект…',exact:true}).click();
  await until(async()=>(await state(ctx.main)).folder===ctx.project,'UI selected synthetic project');await closeSettings(ctx);
  const sourceSettings=await section(ctx,'Папки и источники контекста');
  await sourceSettings.getByRole('combobox',{name:'Папка источника',exact:true}).selectOption(ctx.project);
  await sourceSettings.getByLabel('Относительный путь',{exact:true}).fill('source.txt');
  await sourceSettings.getByRole('button',{name:'Добавить источник',exact:true}).click();
  ctx.source=await until(async()=>(await state(ctx.main)).project.sources.find(s=>s.file==='source.txt'&&s.enabled),'UI synthetic source');await closeSettings(ctx);
  const connectionSettings=await section(ctx,'Модель и подключения');
  await connectionSettings.getByLabel('Точная модель',{exact:true}).fill(ctx.route.model);
  await connectionSettings.getByLabel('Локальный origin',{exact:true}).fill(ctx.route.origin);
  await arm(ctx,{kind:'connection',need:[ctx.project,ctx.route.origin,ctx.route.model]});
  await connectionSettings.getByRole('button',{name:'Подтвердить новое соединение…',exact:true}).click();
  ctx.connection=await settled(ctx,async()=>(await state(ctx.main)).dialogState.connections.find(c=>c.origin===ctx.route.origin&&c.model===ctx.route.model),'synthetic catalogue-only connection');await closeSettings(ctx);
  const policy=await section(ctx,'Права и самостоятельность');
  await policy.getByRole('combobox',{name:'Режим',exact:true}).selectOption('confirm');await arm(ctx,{kind:'policy',need:['Режим: confirm']});
  await policy.getByRole('button',{name:'Сохранить режим…',exact:true}).click();
  await settled(ctx,async()=>(await state(ctx.main)).policy.mode==='confirm','exact synthetic confirm-mode setup');await closeSettings(ctx);
  await navigate(ctx,'tasks');await ui.waitFor({state:'visible'});
  let t=await createTask(ctx,TITLE);ctx.taskId=t.id;
  for(let i=0;i<2;i++){
    t=await startWaiting(ctx,t);const a=t.attempts.at(-1);
    assert.equal(a.checkpoint.preview.tool,'files_read');assert.equal(a.checkpoint.taskId,t.id);assert.equal(a.checkpoint.runId,a.runId);
    await ui.getByRole('button',{name:'Остановить Run',exact:true}).click();
    t=await settled(ctx,async()=>{const t=(await state(ctx.main)).tasks.find(t=>t.id===ctx.taskId);return t?.attempts.at(-1)?.status==='Остановлено'&&t;},'visible Stop durable readback');
    await until(async()=>await ui.getByRole('button',{name:'Повторить · новый Run',exact:true}).isEnabled(),'Stop command settled');
  }
  ctx.runIds=t.attempts.map(a=>a.runId);ctx.runId=ctx.runIds[0];
  // Keep the product's unmodified timer active; this synthetic sibling is NEVER reviewed.
  const sentinel=await startWaiting(ctx,await createTask(ctx,'Синтетический таймер обновления · не разрешать'));
  ctx.sentinel={taskId:sentinel.id,runId:sentinel.attempts[0].runId,checkpoint:sentinel.attempts[0].checkpoint};
  exactTask(ctx,await state(ctx.main));
  const o=await observer(ctx);assert.equal(o.opens.length,0);assert.equal(o.helpers.length,0);
  assert.equal(o.fetch.filter(r=>r.method.toUpperCase()==='POST').length,0,'No inference even during setup');assert.deepEqual(o.blocked,[]);
  assert.equal(database(ctx.profile).tables.runs.length,3,'Only explicitly started synthetic attempts');
  return {taskId:ctx.taskId,runIds:ctx.runIds,selectedOlderRun:ctx.runId,sentinel:ctx.sentinel,setup:'Visible UI; synthetic native picker/connection/confirm-mode responses only',inferenceRequests:0,protectedReads:0};
}
async function exercise(ctx){
  requirePass(await criterion(ctx,'ui-stopped-task-fixture',()=>setup(ctx)),'stopped Task setup');
  requirePass(await criterion(ctx,'prior-view-and-older-attempt',async()=>{
    const ui=taskUI(ctx.main);
    await ui.getByRole('button',{name:'Канбан',exact:true}).click();
    await ui.getByRole('searchbox',{name:'Поиск по названию',exact:true}).fill('Возврат');
    await ui.getByRole('combobox',{name:'Состояние на доске',exact:true}).selectOption('todo');
    await ui.getByRole('button',{name:TITLE,exact:true}).click();
    await ui.getByRole('button',{name:'Попытка 1 · Остановлено',exact:true}).click();
    ctx.tabEntry=await tabTo(ctx,f=>f.key==='open-run-'+ctx.runId,'older attempt Open Run');
    // Passive DOM observer only: replacement of the task heading proves actual draw().
    await ctx.main.evaluate(()=>{
      const p=globalThis.__taskRunBackDrawProof={count:0,lastAt:null};
      const host=document.querySelector('[aria-label="Задачи проекта"]');
      const observer=new MutationObserver(records=>{if(records.some(r=>r.target===host&&r.type==='childList'&&r.addedNodes.length)){p.count++;p.lastAt=Date.now();}});
      observer.observe(host,{childList:true});
    });
    ctx.before=await snapshot(ctx,'01-before-enter');returnedTask(ctx,ctx.before);
    assert.equal(ctx.before.dom.focus.key,'open-run-'+ctx.runId);assert.equal(ctx.before.dom.pressedView,'view-board');
    ctx.baseline=database(ctx.profile);ctx.baselineObserver=await observer(ctx);
    return {taskId:ctx.taskId,runId:ctx.runId,attempt:1,view:'Kanban',search:'Возврат',filter:'todo',tabEntry:ctx.tabEntry};
  }),'source view');
  requirePass(await criterion(ctx,'enter-opens-exact-run',async()=>{
    await ctx.main.keyboard.press('Enter');
    await until(async()=>{
      const s=await state(ctx.main),r=await ctx.main.locator('#mainCard').getAttribute('data-shell-view');
      return r==='runs'&&s.backgroundOpen?.runId===ctx.runId;
    },'Enter exact Run destination');
    await delay(350);ctx.opened=await snapshot(ctx,'02-run-opened');
    assert.equal(ctx.opened.state.backgroundOpen.runId,ctx.runId);assert.equal(ctx.opened.state.backgroundOpen.projectId,ctx.project);
    assert.equal(ctx.opened.dom.route,'runs');assert.equal(ctx.opened.dom.dialogHistory,'project');
    assert.equal(await ctx.main.locator('#runs > [data-run-id="'+ctx.runId+'"]').count(),1);
    exactTask(ctx,ctx.opened.state);return {backgroundOpen:ctx.opened.state.backgroundOpen,trigger:'Ordinary Tab then Enter, one activation'};
  }),'Run destination');
  // Exactly one global Back. No retry, route injection, focus injection or manual correction.
  await ctx.main.getByRole('button',{name:'‹ Назад',exact:true}).click();ctx.backClicks=1;
  await delay(450);ctx.returned=await snapshot(ctx,'03-after-one-back');
  await criterion(ctx,'one-back-returns-tasks',async()=>{
    assert.equal(ctx.returned.dom.route,'tasks','ONE global Back must return from Run to originating Tasks route');
    assert.deepEqual(ctx.returned.dom.currentRoutes,['tasks']);return {route:ctx.returned.dom.route,globalBackActivations:ctx.backClicks};
  });
  await criterion(ctx,'one-back-restores-exact-task-attempt',async()=>{returnedTask(ctx,ctx.returned);return {taskId:ctx.taskId,runId:ctx.runId,olderAttempt:1};});
  await criterion(ctx,'one-back-restores-invoker-focus',async()=>{
    assert.equal(ctx.returned.dom.taskVisible,true);assert.equal(ctx.returned.dom.focus.key,'open-run-'+ctx.runId,'Return restores exact keyboard invoker, not latest attempt/title/Run article');
    assert.equal(ctx.returned.dom.focus.visible,true);return ctx.returned.dom.focus;
  });
  await criterion(ctx,'one-back-retains-view-context',async()=>{returnedTask(ctx,ctx.returned);retained(ctx,ctx.returned);return {view:ctx.returned.dom.pressedView,search:ctx.returned.dom.query,filter:ctx.returned.dom.filter};});
  // Do not touch focus/route. Observe real timer-driven draws with the stopped task selected.
  const count=ctx.returned.dom.drawProof.count;
  await until(async()=>(await ctx.main.evaluate(()=>globalThis.__taskRunBackDrawProof.count))>=count+2,'two actual periodic product draws',6500);
  ctx.refreshed=await snapshot(ctx,'04-after-product-refreshes');
  await criterion(ctx,'return-survives-product-refreshes',async()=>{
    returnedTask(ctx,ctx.refreshed);retained(ctx,ctx.refreshed);
    assert.equal(ctx.refreshed.dom.focus.key,'open-run-'+ctx.runId);assert.equal(ctx.refreshed.dom.focus.visible,true);
    assert.ok(ctx.refreshed.dom.drawProof.count>=count+2);
    return {beforeDrawCount:count,afterDrawCount:ctx.refreshed.dom.drawProof.count,route:ctx.refreshed.dom.route,focus:ctx.refreshed.dom.focus};
  });
  await criterion(ctx,'navigation-zero-effects',async()=>{
    const after=database(ctx.profile),o=await observer(ctx),b=ctx.baselineObserver;
    const delta=Object.fromEntries(['native','opens','helpers','blocked'].map(k=>[k,o[k].length-b[k].length]));
    delta.postAttempts=o.fetch.slice(b.fetch.length).filter(r=>r.method.toUpperCase()==='POST').length;
    delta.newRuns=after.tables.runs.length-ctx.baseline.tables.runs.length;
    await write(ctx,'navigation-deltas.json',{delta,ipc:o.ipc.slice(b.ipc.length),fetch:o.fetch.slice(b.fetch.length)});
    for(const [k,v]of Object.entries(delta))assert.equal(v,0,'Navigation-only '+k);
    const mutations=o.ipc.slice(b.ipc.length).filter(r=>/^v:(send|taskCreate|taskUpdate|taskStart|taskCancel|taskReview|setMode|setPolicy|removePolicy)$/.test(r.channel));
    assert.deepEqual(mutations,[],'No mutation IPC from navigation');
    assert.deepEqual(after,ctx.baseline,'Durable Tasks/attempts/Runs/checkpoints/events/policies unchanged');
    const s=await state(ctx.main);exactTask(ctx,s);
    const sentinel=s.tasks.find(t=>t.id===ctx.sentinel.taskId).attempts[0];
    assert.equal(sentinel.checkpoint.state,'waiting_approval');assert.equal(sentinel.checkpoint.digest,ctx.sentinel.checkpoint.digest);
    assert.equal(sentinel.runId,ctx.sentinel.runId);return delta;
  });
}
export async function run(options){
  const root=safePath(options.out),parent=await fs.realpath(path.dirname(root));assert.equal(parent,path.dirname(root),'No symlinked evidence parents');
  await fs.mkdir(root,{mode:0o700}); // exclusive: never reuse old profile or evidence
  const ctx={root,contract:{tasks:['Задачи'],settings:['Настройки'],closeSettings:['Закрыть','Закрыть настройки']},
    sessions:[],observations:[],details:[],steps:[],results:checkIds.map(id=>({id,status:'NOT_RUN'})),protectedFiles:[],origins:[],backClicks:0};
  let server;
  try{
    ctx.identity=await packageIdentity(options.app);if(options['expect-asar'])assert.equal(ctx.identity.archiveSHA256,options['expect-asar']);
    ctx.harnessHashes=Object.fromEntries(await Promise.all(['stage3-task-run-back-packaged.mjs','stage3-packaged-common.mjs'].map(async n=>[n,sha(await fs.readFile(new URL(n,import.meta.url)))])));
    ctx.project=path.join(root,'SyntheticProject');await fs.mkdir(ctx.project);await fs.writeFile(path.join(ctx.project,'source.txt'),'SYNTHETIC_NAVIGATION_ONLY_NOT_AUTHORIZED_TO_READ\n',{flag:'wx'});
    ctx.protectedFiles=[path.join(ctx.project,'source.txt')];server=await fixtureServer();ctx.route={origin:server.origin,model:server.model};ctx.origins=[server.origin];
    await write(ctx,'prepared.json',{status:'PREPARED_NOT_EXECUTED',identity:ctx.identity,syntheticNative:true,network:'owned catalogue only; NO INFERENCE'});
    await launch(ctx);
    requirePass(await criterion(ctx,'packaged-isolated-identity',async()=>{
      const facts=await ctx.app.evaluate(({app,BrowserWindow})=>({pid:process.pid,packaged:app.isPackaged,userData:app.getPath('userData'),windows:BrowserWindow.getAllWindows().map(w=>({id:w.id,url:w.webContents.getURL(),visible:w.isVisible()}))}));
      assert.equal(facts.packaged,true);assert.equal(facts.userData,ctx.profile);assert.equal(facts.windows.find(w=>w.url===ctx.main.url()).visible,true);
      assert.deepEqual((await state(ctx.main)).runs,[]);return facts;
    }),'package identity');
    await exercise(ctx);
  }catch(e){ctx.error=e.stack;ctx.blocked=true;if(ctx.main)try{await snapshot(ctx,'failure');await write(ctx,'failure-dom.json',await discover(ctx.main));}catch(capture){ctx.captureError=String(capture);}}
  finally{
    await criterion(ctx,'owned-process-cleanup',async()=>{await stop(ctx);if(ctx.launchedPid)assert.throws(()=>process.kill(ctx.launchedPid,0),e=>e.code==='ESRCH');return {pid:ctx.launchedPid,exited:true};});
    if(ctx.profile)await criterion(ctx,'closed-durable-readback',async()=>{
      ctx.closed=database(ctx.profile);await write(ctx,'closed-database.json',ctx.closed);
      if(!ctx.baseline)throw new Blocked('Navigation baseline not reached');assert.deepEqual(ctx.closed,ctx.baseline);
      return {exactTablesUnchanged:true,runs:ctx.closed.tables.runs.length,attempts:ctx.closed.tables.task_attempts.length};
    });
    if(ctx.identity)await criterion(ctx,'unchanged-package',async()=>{ctx.finalIdentity=await packageIdentity(options.app);assert.deepEqual(ctx.finalIdentity,ctx.identity);return {archiveSHA256:ctx.finalIdentity.archiveSHA256,executableSHA256:ctx.finalIdentity.executableSHA256,codesign:ctx.finalIdentity.signature};});
    if(server){ctx.requests=server.requests;await server.close();}
    const status=ctx.results.some(r=>r.status==='FAIL')?'RED':ctx.blocked||ctx.results.some(r=>r.status!=='PASS')?'BLOCKED':'PASS';
    const summary={format:'vardo-stage3-task-run-back-v1',status,options,root:ctx.root,profile:ctx.profile,identity:ctx.identity,finalIdentity:ctx.finalIdentity,harnessHashes:ctx.harnessHashes,
      taskId:ctx.taskId,runIds:ctx.runIds,runId:ctx.runId,sentinel:ctx.sentinel,globalBackActivations:ctx.backClicks,results:ctx.results,steps:ctx.steps,
      sessions:ctx.sessions,observations:ctx.observations,fixtureRequests:ctx.requests,error:ctx.error,captureError:ctx.captureError,
      limitations:['Synthetic native responses ONLY during visible setup; route case uses ordinary visible product controls and Chromium keyboard, NOT physical-key acceptance.','No product build/edit; no Codex, paid inference, real user resources, Keychain or OS configuration.','In-memory route/view retention across actual draws is tested; app-restart route persistence is NOT asserted.']};
    await write(ctx,'manifest.json',summary);
    const command='node tests/stage3-task-run-back-packaged.mjs --app '+JSON.stringify(options.app)+' --out '+JSON.stringify(root+'-rerun')+(options['expect-asar']?' --expect-asar '+options['expect-asar']:'');
    await fs.writeFile(path.join(root,'README.txt'),`Status: ${status}\nExact rerun (fresh sibling directory):\n${command}\n\nSee checks.json, steps.json, 01-before-enter.*, 02-run-opened.*, 03-after-one-back.*, 04-after-product-refreshes.*, navigation-deltas.json, closed-database.json and manifest.json.\nSetup is synthetic and native answers are instrumented. No inference completions are simulated. RED is a failing assertion, never a successful product verdict.\n`);
    console.log(JSON.stringify({status,evidence:path.join(root,'manifest.json'),taskId:ctx.taskId,runId:ctx.runId,results:ctx.results.map(({id,status,error})=>({id,status,error}))},null,2));return summary;
  }
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  try{const o=args(process.argv.slice(2));if(o.help)console.log(HELP);else{const r=await run(o);process.exitCode=r.status==='PASS'?0:r.status==='RED'?1:2;}}
  catch(e){console.error(e.stack);process.exitCode=2;}
}
