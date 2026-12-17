import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {state as taskState,task,attempt,ids,project} from './stage3-task-ui-fixture.mjs';

// Real source renderer in an isolated headless browser, never the packaged GUI.
// Host boundary matches main.cjs: even CLOSED task checkpoints are projected
// into backgroundOpen by state(), and every explicit focus has a new navigation.
const desktop=new URL('../desktop/',import.meta.url);
const chrome=process.env.VARDO_HEADLESS_CHROME??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
function snapshot(){
 const closed={id:ids.checkpoint,runId:ids.run,projectId:project,taskId:ids.task,origin:'task',digest:'a'.repeat(64),state:'cancelled',reason:'USER_CANCELLED',deadline:1};
 const first=attempt({status:'Остановлено',result:'STOPPED_SYNTHETIC',checkpoint:closed});
 const second=attempt({runId:ids.next,previousRunId:ids.run,status:'Ошибка'});
 const s=taskState([task({title:'Return target Ω',attempts:[first,second]})]);
 return {...s,core:{available:true},appearance:{theme:'system',effectiveTheme:'light'},queue:{limit:2,running:0,jobs:[]},policy:{rules:[]},
  runs:[first,second].map(a=>({id:a.runId,folder:project,prompt:'Synthetic stopped task',status:a.status,artifacts:[]})),dialogRuns:[],
  dialogState:{...s.dialogState,activeDialogId:'dialog-a',dialogs:[{id:'dialog-a',projectId:project,connectionId:'fixture-local'}]},
  draft:{revision:0,prompt:'',file:'fixture.txt',runMode:'result',proposalDestination:'',modelFamily:'builtin'},
  artifactEpochs:{contextEpoch:1,capabilityEpoch:1},modules:[],skills:[],mcp:[],schedules:[],
  checkpointByRun:{[ids.run]:ids.checkpoint}};
}

test('source renderer: global Back from Task Run is a single read-only return',{skip:process.env.VARDO_MATRIX_CHROME||!fs.existsSync(chrome)},async t=>{
 const scratch=path.join(process.env.HOME,'.hermes/cache/scratch');
 const profile=fs.mkdtempSync(path.join(scratch,'vardo-run-return-'));
 const browser=await chromium.launchPersistentContext(profile,{executablePath:chrome,headless:true,chromiumSandbox:true,viewport:{width:1440,height:1000},env:{...process.env,TMPDIR:scratch}});
 t.after(async()=>{await browser.close();fs.rmSync(profile,{recursive:true,force:true});});
 async function open(){
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://vardo.synthetic/**',route=>{
   const name=new URL(route.request().url()).pathname.slice(1)||'index.html';
   if(!/^[a-z0-9.-]+$/.test(name))return route.abort();const file=new URL(name,desktop);
   return fs.existsSync(file)?route.fulfill({body:fs.readFileSync(file),contentType:name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':'text/html'}):route.fulfill({status:404,body:''});
  });
  await page.addInitScript(s=>{
   localStorage.clear();window.snapshot=s;window.calls=[];window.listeners=[];
   const record=(name,args)=>window.calls.push({name,args:structuredClone(args)});
   window.vardo=new Proxy({
    state:async()=>{const s=structuredClone(window.snapshot),cp=s.checkpointByRun[s.backgroundOpen?.runId];if(cp){s.backgroundOpen={...s.backgroundOpen,checkpointId:cp};s.backgroundRequest=s.tasks.flatMap(t=>t.attempts).find(a=>a.runId===s.backgroundOpen.runId)?.checkpoint??null;}return s;},
    models:async()=>{record('models',[]);return [];},changed:fn=>window.listeners.push(fn),onComposerFocus:()=>{},backgroundApprovals:async()=>{record('backgroundApprovals',[]);return [];},scheduleHistory:async()=>{record('scheduleHistory',[]);return [];},lifecycleStatus:async()=>{record('lifecycleStatus',[]);return {loginItem:{openAtLogin:false},loginItemMutable:false};},
    focusRun:async(id,cp)=>{record('focusRun',[id,...(cp?[cp]:[])]);window.snapshot.backgroundOpen={projectId:window.snapshot.folder,runId:id,...(cp?{checkpointId:cp}:{}),navigation:(window.snapshot.backgroundOpen?.navigation??0)+1};await Promise.all(window.listeners.map(fn=>fn()));},
   },{get:(target,key)=>target[key]??(async(...args)=>{record(key,args);return {};})});
   window.vardo.onQuickAccessSettings=()=>{};
  },snapshot());
  await page.goto('https://vardo.synthetic/index.html');await page.waitForSelector('body.stage3-shell');
  return {page,errors};
 }
 const key=(page,id)=>page.locator('[data-task-key="'+id+'"]');
 const view=page=>page.locator('#mainCard').getAttribute('data-shell-view');
 const redraw=page=>page.evaluate(async()=>{await Promise.all(window.listeners.map(fn=>fn()));});
 // Independent redraw listeners may read metadata, including the model
 // catalogue (not inference), during navigation. Unknown IPC is never ignored.
 const operations=calls=>calls.filter(c=>!['models','scheduleHistory','backgroundApprovals','lifecycleStatus'].includes(c.name));
 const currentOperations=async page=>operations(await page.evaluate(()=>window.calls));
 async function selectTask(page,deep=false){
  if(deep){await page.locator('#shellSearchButton').click();await page.locator('#shellSearch').fill('Return target Ω');await page.keyboard.press('Enter');}
  else{await page.locator('[data-shell-route="tasks"]').click();await key(page,'select-'+ids.task).click();}
  await key(page,'attempt-'+ids.run).click();
 }
 async function openRun(page){
  await key(page,'open-run-'+ids.run).focus();await page.keyboard.press('Enter');
  await page.waitForFunction(()=>document.getElementById('taskInspector').dataset.runId==='00000000-0000-4000-8000-000000000004');
  assert.equal(await view(page),'runs');
 }
 for(const deep of [false,true])await t.test('one Back restores '+(deep?'deep-linked':'sidebar-selected')+' Task and historical attempt after closed-checkpoint acknowledgement',async()=>{
  const {page,errors}=await open();await selectTask(page,deep);await openRun(page);
  assert.equal(await page.locator('#taskInspector').getAttribute('data-checkpoint-id'),ids.checkpoint);
  const calls=await page.evaluate(()=>structuredClone(window.calls)),core=await page.evaluate(()=>structuredClone(window.snapshot));
  assert.deepEqual(calls.filter(c=>c.name==='focusRun').map(c=>c.args),[[ids.run]],'opening a stopped Task does not request/review its closed checkpoint');
  await page.locator('#shellBack').click();
  assert.equal(await view(page),'tasks','one global Back must not reopen the Run');
  assert.equal(await key(page,'inspector-title').textContent(),'Return target Ω');
  assert.equal(await key(page,'attempt-'+ids.run).getAttribute('aria-pressed'),'true');
  assert.equal(await key(page,'open-run-'+ids.run).evaluate(n=>n===document.activeElement),true,'focus returns to the invoking Open Run button after redraw');
  assert.deepEqual(await currentOperations(page),operations(calls),'Back must not repeat focusRun, submit inference, review, or perform any other non-metadata operation');
  await redraw(page);assert.equal(await view(page),'tasks','unchanged backgroundOpen must not hijack Back on later refresh');
  assert.equal(await key(page,'open-run-'+ids.run).evaluate(n=>n===document.activeElement),true);
  assert.deepEqual(await currentOperations(page),operations(calls),'Back and redraw must not focusRun, start work, call a model or approve');
  assert.deepEqual(await page.evaluate(()=>window.snapshot),core,'Core Task, attempt, request and draft state is unchanged');
  await page.locator('#shellBack').click();assert.equal(await view(page),'home','acknowledgement must not duplicate history');
  assert.deepEqual(errors,[]);await page.close();
 });
 await t.test('Back preserves calendar/filter/month, Inspector visibility and task scroll despite replacement draws',async()=>{
  const {page,errors}=await open();await selectTask(page);
  await key(page,'view-calendar').click();await key(page,'calendar-month').fill('2027-02');await key(page,'filter').selectOption('todo');await key(page,'search').fill('Return target Ω');
  await key(page,'open-run-'+ids.run).focus();
  const before=await page.locator('#mainCard').evaluate(n=>{n.scrollTop=180;return n.scrollTop;});
  assert.ok(before>0,'fixture must exercise actual scrolling');await page.keyboard.press('Enter');await page.waitForFunction(()=>document.getElementById('mainCard').dataset.shellView==='runs');
  await page.locator('#shellInspectorToggle').click();assert.equal(await page.locator('#taskInspector').isVisible(),false);
  const calls=await page.evaluate(()=>structuredClone(window.calls));await page.locator('#shellBack').click();
  assert.equal(await view(page),'tasks');assert.equal(await key(page,'view-calendar').getAttribute('aria-pressed'),'true');assert.equal(await key(page,'calendar-month').inputValue(),'2027-02');assert.equal(await key(page,'filter').inputValue(),'todo');assert.equal(await key(page,'search').inputValue(),'Return target Ω');
  assert.equal(await page.locator('#stage3TaskInspector').isVisible(),true);assert.equal(await page.locator('#shellInspectorToggle').getAttribute('aria-expanded'),'true');
  assert.deepEqual(await page.locator('#mainCard').evaluate(n=>n.scrollTop),before);
  assert.equal(await key(page,'open-run-'+ids.run).evaluate(n=>n===document.activeElement),true);
  await redraw(page);assert.deepEqual(await page.locator('#mainCard').evaluate(n=>n.scrollTop),before);
  assert.deepEqual(await currentOperations(page),operations(calls));assert.deepEqual(errors,[]);await page.close();
 });
 await t.test('board horizontal scroll survives busy draws, Back and subsequent Core redraw',async()=>{
  const {page,errors}=await open();await page.setViewportSize({width:900,height:1000});await selectTask(page);await key(page,'view-board').click();
  await key(page,'open-run-'+ids.run).focus();const board=page.locator('.stage3-tasks-board');
  const left=await board.evaluate(n=>{n.scrollLeft=80;return n.scrollLeft;});assert.ok(left>0,'fixture must exercise actual horizontal scrolling');
  await page.keyboard.press('Enter');await page.waitForFunction(()=>document.getElementById('mainCard').dataset.shellView==='runs');
  const calls=await page.evaluate(()=>structuredClone(window.calls));await page.locator('#shellBack').click();
  assert.equal(await view(page),'tasks');assert.equal(await key(page,'view-board').getAttribute('aria-pressed'),'true');assert.equal(await board.evaluate(n=>n.scrollLeft),left);
  assert.equal(await key(page,'open-run-'+ids.run).evaluate(n=>n===document.activeElement),true);
  await redraw(page);assert.equal(await board.evaluate(n=>n.scrollLeft),left);assert.deepEqual(await currentOperations(page),operations(calls));assert.deepEqual(errors,[]);await page.close();
 });
 await t.test('history captures current Inspector state rather than a stale content focusout',async()=>{
  const {page,errors}=await open();await selectTask(page);await openRun(page);
  await page.locator('#shellInspectorToggle').click();await page.locator('[data-shell-route="tasks"]').click();
  const calls=await page.evaluate(()=>structuredClone(window.calls));await page.locator('#shellBack').click();
  assert.equal(await view(page),'runs');assert.equal(await page.locator('#taskInspector').isVisible(),false,'Back restores the Run Inspector state at departure, not at an earlier focusout');
  assert.deepEqual(await currentOperations(page),operations(calls));assert.deepEqual(errors,[]);await page.close();
 });
 await t.test('new same-Run host notification still navigates after Back and focuses the Run, without dispatch',async()=>{
  const {page,errors}=await open();await selectTask(page);await openRun(page);await page.locator('#shellInspectorToggle').click();await page.locator('#shellBack').click();assert.equal(await view(page),'tasks');
  const calls=await page.evaluate(()=>structuredClone(window.calls));
  await page.evaluate(async()=>{window.snapshot.backgroundOpen.navigation++;await Promise.all(window.listeners.map(fn=>fn()));});
  assert.equal(await view(page),'runs');assert.equal(await page.locator('#taskInspector').isVisible(),true);
  assert.equal(await page.locator('#requestView').evaluate(n=>n===document.activeElement),true,'legacy host-focus path remains active for new navigation tokens');
  await page.locator('#shellBack').click();assert.equal(await view(page),'tasks');assert.equal(await key(page,'open-run-'+ids.run).evaluate(n=>n===document.activeElement),true);
  assert.deepEqual(await currentOperations(page),operations(calls));assert.deepEqual(errors,[]);await page.close();
 });
});
