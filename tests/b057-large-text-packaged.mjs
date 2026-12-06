#!/usr/bin/env node
// Fresh isolated packaged S05/command palette acceptance; no build or CSS injection.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {rangeReadback,wheelToTail,paletteActive} from './b057-layout-observer.mjs';
import {packageIdentity,fixtureServer,launch,stop,state,observer,arm,settled,until,
  taskUI,navigate,section,closeSettings,database,delay,sha} from './stage3-packaged-common.mjs';

const [bundle,out]=process.argv.slice(2);
assert.equal(process.argv.length,4,'node tests/b057-large-text-packaged.mjs ABSOLUTE.app NEW_OUT');
assert.ok(path.isAbsolute(bundle)&&bundle.endsWith('.app')&&path.isAbsolute(out));
await fs.mkdir(out,{mode:0o700});
const TITLE='B057 · Проверка длинного существенного названия — сохранение выбранной задачи, точного поручения и источника · кафе́ 🧭 · КОНЕЦ НАЗВАНИЯ';
const PROMPT=('Проверить только выбранный синтетический источник. Просмотр и клавиатура не дают согласия.\n').repeat(5)+'КОНЕЦ ПОРУЧЕНИЯ B057';
const FILE='Длинный каталог синтетического источника/Важные параметры проверяемого документа/источник-с-полным-названием-B057.txt';
const DRAFT='Неотправленный черновик B057 · кафе́ 🧭\nВторая строка — сохранить контекст.';
const ctx={root:out,contract:{tasks:['Задачи'],chat:['Диалоги'],settings:['Настройки'],closeSettings:['Закрыть','Закрыть настройки']},sessions:[],observations:[],details:[],origins:[],protectedFiles:[]};
const report={schema:'b057-native-large-text-v1',started:new Date().toISOString(),bundle,out,checks:[],matrix:[],screenshots:[],input:[],
  labels:{fixture:'Синтетический проект; настоящий packaged Core; явные Start/Stop только при подготовке. Нативные ответы подготовки синтетические.',keyboard:'Electron webContents.sendInputEvent; НЕ физическая клавиатура и НЕ DOM dispatchEvent.',geometry:'BrowserWindow.setBounds + webContents.setZoomFactor; без CDP viewport override, CSS injection и изменения системных настроек.',setupInput:'Playwright fill/click/selectOption только для подготовки и явно обозначенных переходов.',physical:'NOT_RUN — самостоятельная операторская полоса.'}};
let bw,server;
const write=(name,value)=>fs.writeFile(path.join(out,name),JSON.stringify(value,null,2)+'\n');
async function check(id,fn){try{const facts=await fn();report.checks.push({id,status:'PASS',facts:facts??null});return facts;}catch(e){report.checks.push({id,status:'FAIL',error:e.stack});return null;}finally{await write('report.json',report);}}
const keySelector=key=>'[data-task-key="'+key+'"]';
async function key(keyCode,modifiers=[]){
  await bw.evaluate((w,{keyCode,modifiers})=>{w.webContents.sendInputEvent({type:'keyDown',keyCode,modifiers});if(keyCode==='Enter')w.webContents.sendInputEvent({type:'char',keyCode:'\r',modifiers});w.webContents.sendInputEvent({type:'keyUp',keyCode,modifiers});},{keyCode,modifiers});
  report.input.push({at:Date.now(),keyCode,modifiers,via:'Electron.sendInputEvent'});await delay(60);
}
async function focusInfo(reading=false){return ctx.main.evaluate(reading=>{
  const e=document.activeElement,r=e.getBoundingClientRect(),s=getComputedStyle(e);
  let clip={left:0,top:0,right:innerWidth,bottom:innerHeight};const scroll=[];
  for(let p=e.parentElement;p;p=p.parentElement){const b=p.getBoundingClientRect(),c=getComputedStyle(p);scroll.push({id:p.id,class:p.className,top:p.scrollTop,left:p.scrollLeft,sh:p.scrollHeight,ch:p.clientHeight});
    if(c.overflowX!=='visible'){clip.left=Math.max(clip.left,b.left+p.clientLeft);clip.right=Math.min(clip.right,b.left+p.clientLeft+p.clientWidth);}
    if(c.overflowY!=='visible'){clip.top=Math.max(clip.top,b.top+p.clientTop);clip.bottom=Math.min(clip.bottom,b.top+p.clientTop+p.clientHeight);}}
  const points=[[.1,.25],[.9,.25],[.5,.5],[.1,.75],[.9,.75]].map(([x,y])=>{x=r.left+x*r.width;y=r.top+y*r.height;return {x,y,hit:e.contains(document.elementFromPoint(x,y))};});
  const focus={id:e.id,key:e.dataset.taskKey,tag:e.tagName,text:e.textContent?.trim().slice(0,200),rect:r.toJSON(),clip,scroll,points,focusVisible:e.matches(':focus-visible'),outline:{style:s.outlineStyle,width:s.outlineWidth,color:s.outlineColor,offset:s.outlineOffset},visible:!!e.getClientRects().length&&!e.closest('[hidden]'),fullyVisible:r.width>0&&r.height>0&&r.left>=clip.left-1&&r.right<=clip.right+1&&r.top>=clip.top-1&&r.bottom<=clip.bottom+1,hit:points.every(p=>p.hit),inPalette:!!e.closest('#shellPalette')};
  if(!reading)return focus;
  const pre=document.querySelector('.stage3-tasks-checkpoint pre');
  if(!pre?.isConnected||pre!==e||pre.clientHeight<=0||pre.scrollHeight<=0)throw Error('Invalid reading measurement: current connected focused PRE with positive dimensions required');
  return {text:pre.textContent,top:pre.scrollTop,height:pre.clientHeight,total:pre.scrollHeight,key:pre.dataset.taskScroll,connected:pre.isConnected,focused:pre===e,draws:globalThis.__b057Draws,focus};
},reading);}
async function tabTo(selector,backwards=false){const steps=[];for(let i=0;i<100;i++){if(await ctx.main.locator(selector).evaluateAll(es=>es.some(e=>e===document.activeElement)))return steps;await key('Tab',backwards?['shift']:[]);steps.push(await focusInfo());}throw Error('Tab target not reached '+selector);}
function visibleFocus(f){assert.ok(f.visible&&f.fullyVisible&&f.hit,'Invisible/clipped focused target '+JSON.stringify(f));assert.ok(f.focusVisible&&f.outline.style!=='none'&&parseFloat(f.outline.width)>=2,'Focus indicator missing '+JSON.stringify(f));}
async function shot(name,caption){await delay(160);const encoded=await bw.evaluate(async w=>(await w.capturePage()).toPNG().toString('base64')),bytes=Buffer.from(encoded,'base64');await fs.writeFile(path.join(out,name+'.png'),bytes);const row={file:name+'.png',caption,sha256:sha(bytes),width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)};report.screenshots.push(row);return row;}
async function geometry(){return {native:await bw.evaluate(w=>({outer:w.getBounds(),content:w.getContentBounds(),zoom:w.webContents.getZoomFactor(),visible:w.isVisible(),focused:w.isFocused()})),dom:await ctx.main.evaluate(()=>({viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},document:{width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight},theme:document.documentElement.dataset.effectiveTheme,route:document.querySelector('#mainCard').dataset.shellView,selected:[...document.querySelectorAll('[data-task-id][aria-current="true"]')].map(e=>e.dataset.taskId),attempt:document.querySelector('[data-task-key^="attempt-"][aria-pressed="true"]')?.dataset.taskKey,view:document.querySelector('[data-task-key^="view-"][aria-pressed="true"]')?.dataset.taskKey,containers:[...document.querySelectorAll('#workspace,#mainCard,#shellTasks,.stage3-tasks,.stage3-tasks-layout,.stage3-tasks-table-scroll,.stage3-tasks-board,.stage3-tasks-calendar,.shell-palette-box,#shellSearchResults')].map(e=>({id:e.id,class:e.className,rect:e.getBoundingClientRect().toJSON(),sw:e.scrollWidth,cw:e.clientWidth,sh:e.scrollHeight,ch:e.clientHeight,top:e.scrollTop,left:e.scrollLeft}))}))};}
async function counters(){const o=await observer(ctx),d=database(ctx.profile);return {runs:d.tables.runs.length,events:d.tables.events.length,policies:sha(JSON.stringify(d.tables.tool_policies)),opens:o.opens.length,helpers:o.helpers.length,native:o.native.length,blocked:o.blocked.length,posts:o.fetch.filter(x=>x.method.toUpperCase()==='POST').length,executions:o.ipc.filter(x=>/^v:(send|taskStart|taskCancel|taskReview|backgroundReview|setMode|setPolicy|removePolicy)$/.test(x.channel)).length};}
async function selection(){return ctx.main.evaluate(()=>({task:document.querySelector('[data-task-id][aria-current="true"]')?.dataset.taskId,attempt:document.querySelector('[data-task-key^="attempt-"][aria-pressed="true"]')?.dataset.taskKey,title:document.querySelector('[data-task-key="inspector-title"]')?.textContent,view:document.querySelector('[data-task-key^="view-"][aria-pressed="true"]')?.dataset.taskKey,query:document.querySelector('[data-task-key="search"]')?.value,filter:document.querySelector('[data-task-key="filter"]')?.value}));}
async function setup(){
  await bw.evaluate(w=>w.setBounds({width:1440,height:900}));
  let pane=await section(ctx,'Проекты и контекст');await ctx.app.evaluate((_,p)=>{globalThis.__stage3.picker=p},ctx.project);await pane.getByRole('button',{name:'Выбрать / создать проект…',exact:true}).click();await until(async()=>(await state(ctx.main)).folder===ctx.project,'project');await closeSettings(ctx);
  pane=await section(ctx,'Папки и источники контекста');await pane.getByRole('combobox',{name:'Папка источника',exact:true}).selectOption(ctx.project);await pane.getByLabel('Относительный путь',{exact:true}).fill(FILE);await pane.getByRole('button',{name:'Добавить источник',exact:true}).click();await until(async()=>(await state(ctx.main)).project.sources.some(s=>s.file===FILE),'source');await closeSettings(ctx);
  pane=await section(ctx,'Модель и подключения');await pane.getByLabel('Точная модель',{exact:true}).fill(server.model);await pane.getByLabel('Локальный origin',{exact:true}).fill(server.origin);await arm(ctx,{kind:'connection',need:[ctx.project,server.origin,server.model]});await pane.getByRole('button',{name:'Подтвердить новое соединение…',exact:true}).click();ctx.connection=await settled(ctx,async()=>(await state(ctx.main)).dialogState.connections.find(c=>c.origin===server.origin),'connection');await closeSettings(ctx);
  pane=await section(ctx,'Права и самостоятельность');await pane.getByRole('combobox',{name:'Режим',exact:true}).selectOption('confirm');await arm(ctx,{kind:'policy',need:['Режим: confirm']});await pane.getByRole('button',{name:'Сохранить режим…',exact:true}).click();await settled(ctx,async()=>(await state(ctx.main)).policy.mode==='confirm','confirm');await closeSettings(ctx);
  await ctx.main.locator('[data-shell-route="chat"]').click();await ctx.main.locator('#file').fill(FILE);await ctx.main.locator('#prompt').fill(DRAFT);await until(async()=>(await state(ctx.main)).draft?.prompt===DRAFT,'shared draft');
  await navigate(ctx,'tasks');const ui=taskUI(ctx.main);await ui.getByRole('button',{name:'Новая задача',exact:true}).click();await ui.getByLabel('Название',{exact:true}).fill(TITLE);await ui.getByLabel('Поручение агенту',{exact:true}).fill(PROMPT);await ui.getByRole('combobox',{name:'Получатель задачи · подключение',exact:true}).selectOption(ctx.connection.connectionId);await ui.getByRole('checkbox',{name:FILE,exact:true}).check();await ui.getByRole('button',{name:'Создать задачу',exact:true}).click();ctx.task=await until(async()=>(await state(ctx.main)).tasks.find(t=>t.title===TITLE),'task');
  for(let n=0;n<3;n++){
    const start=ui.getByRole('button',{name:n?'Повторить · новый Run':'Запустить',exact:true});await until(()=>start.isEnabled(),'start settled');await start.click();
    ctx.task=await settled(ctx,async()=>{const t=(await state(ctx.main)).tasks.find(t=>t.id===ctx.task.id);return t?.attempts.at(-1)?.checkpoint?.state==='waiting_approval'&&t},'input-read ask');
    if(n<2){await ui.getByRole('button',{name:'Остановить Run',exact:true}).click();await settled(ctx,async()=>(await state(ctx.main)).tasks.find(t=>t.id===ctx.task.id)?.attempts.at(-1)?.status==='Остановлено','stopped');}
  }
  ctx.run=ctx.task.attempts[0].runId;ctx.latest=ctx.task.attempts[2];await ui.locator(keySelector('attempt-'+ctx.run)).click();
  report.fixture={title:TITLE,prompt:PROMPT,file:FILE,draft:DRAFT,project:ctx.project,taskId:ctx.task.id,runId:ctx.run,latest:ctx.latest,attempts:ctx.task.attempts};
  report.baselineCounters=await counters();report.baselineState=await state(ctx.main);report.baselineDatabase=database(ctx.profile);await write('baseline-database.json',report.baselineDatabase);
}
async function palette(row){
  await tabTo(keySelector('open-run-'+ctx.run));row.paletteInvoker=await focusInfo();await key('K',['meta']);await ctx.main.locator('#shellPalette').waitFor({state:'visible'});
  row.paletteOpen=await geometry();row.paletteFocus=await focusInfo();await check(row.id+' / палитра открылась и фокус виден',()=>{assert.equal(row.paletteFocus.id,'shellSearch');visibleFocus(row.paletteFocus);});
  row.paletteTabs=[];for(const modifiers of [[],[],['shift'],['shift']]){await key('Tab',modifiers);row.paletteTabs.push(await focusInfo());}
  await check(row.id+' / Tab и Shift-Tab замкнуты в палитре',()=>{for(const f of row.paletteTabs){assert.ok(f.inPalette);visibleFocus(f);}});
  // Text entry via Electron, not fill/DOM input events.
  await tabTo('#shellSearch');await bw.evaluate(w=>w.webContents.insertText('B057'));report.input.push({via:'Electron.insertText',text:'B057'});await delay(120);
  row.paletteResults=await ctx.main.locator('#shellSearchResults').innerText();row.activeResults=[await paletteActive(ctx.main)];
  for(const arrow of ['Down','Down','Down','Up','Up','Up']){await key(arrow);row.activeResults.push(await paletteActive(ctx.main));}
  await check(row.id+' / активный результат после поиска и стрелок виден',()=>{for(const r of row.activeResults)assert.ok(r?.visible&&r.selected==='true','Active option clipped '+JSON.stringify(r));});
  for(let n=0;n<4;n++)await key('Backspace');assert.equal(await ctx.main.locator('#shellSearch').inputValue(),'','Electron Backspace clears B057');await bw.evaluate((w,text)=>w.webContents.insertText(text),'Проверка длинного существенного названия');await delay(100);
  row.taskResult=await paletteActive(ctx.main);assert.ok(row.taskResult,'Task search result');
  row.paletteTitleBefore=await rangeReadback(ctx.main,'#'+row.taskResult.id+' strong',TITLE,'КОНЕЦ НАЗВАНИЯ');
  if(!row.paletteTitleBefore.fullyVisible||!row.paletteTitleBefore.hit){await key('PageDown');await key('End',['meta']);}
  row.paletteTitleAfter=await rangeReadback(ctx.main,'#'+row.taskResult.id+' strong',TITLE,'КОНЕЦ НАЗВАНИЯ');
  await check(row.id+' / полный существенный заголовок результата доступен клавиатурой',()=>{const r=row.paletteTitleAfter;assert.ok(r.expectedPresent&&r.tailFound&&r.fullyVisible&&r.hit,JSON.stringify(r));});
  row.paletteSearched=await geometry();await shot(row.id+'-palette','Палитра ⌘K, полное название задачи и хвост, '+row.id+'; ввод через Electron, не физический.');
  await key('Escape');await ctx.main.locator('#shellPalette').waitFor({state:'hidden'});row.afterEscape=await focusInfo();
  await check(row.id+' / Escape возвращает точный фокус',()=>{assert.equal(row.afterEscape.key,'open-run-'+ctx.run);visibleFocus(row.afterEscape);});
}
async function readingSnapshot(){const value=await focusInfo(true);return {...value,textSHA256:sha(value.text)};}
async function stableReading(row,phase){
  const before=await readingSnapshot();await until(async()=>await ctx.main.evaluate(()=>globalThis.__b057Draws)>=before.draws+2,'two actual periodic S05 redraws',6000);const after=await readingSnapshot();
  row.reading??=[];row.reading.push({phase,before,after});await check(row.id+' / чтение '+phase+' переживает два фоновых обновления',()=>{assert.ok(before.top>0);if(phase==='середина')assert.ok(before.top/(before.total-before.height)>=.4&&before.top/(before.total-before.height)<=.65);else assert.ok(before.top+before.height>=before.total-2);assert.equal(after.top,before.top);assert.equal(after.key,before.key);assert.equal(after.text,before.text);assert.ok(after.focused);visibleFocus(after.focus);});await shot(row.id+'-reading-'+row.reading.length,'Клавиатурное чтение: '+phase+', после двух реальных фоновых обновлений; '+row.id);
}
async function identityTransitions(){
  // Deliberate lifecycle/revocation commands are OUTSIDE the pure navigation interval.
  const result=report.identityTransitions={label:'Явные Stop / новый Start / отзыв синтетического источника, не просмотр',before:await counters(),old:ctx.latest};
  await tabTo(keySelector('attempt-'+ctx.latest.runId));await key('Enter');await tabTo('.stage3-tasks-checkpoint pre');await key('PageDown');await delay(200);result.oldReading=await readingSnapshot();
  await tabTo(keySelector('cancel-'+ctx.latest.runId));await key('Enter');await until(async()=>(await state(ctx.main)).tasks.find(t=>t.id===ctx.task.id).attempts.at(-1).status==='Остановлено','explicit old cancel');
  await tabTo(keySelector('retry'));await key('Enter');ctx.latest=await until(async()=>{const a=(await state(ctx.main)).tasks.find(t=>t.id===ctx.task.id).attempts.at(-1);return a.runId!==result.old.runId&&a.checkpoint?.state==='waiting_approval'&&a},'explicit replacement request');result.new=ctx.latest;
  await tabTo(keySelector('attempt-'+ctx.latest.runId));await key('Enter');
  result.newReading=await ctx.main.evaluate(()=>{const e=document.querySelector('.stage3-tasks-checkpoint pre');if(!e?.isConnected||e.clientHeight<=0)throw Error('New request is not measurable');return {text:e.textContent,top:e.scrollTop,key:e.dataset.taskScroll}});
  await check('новая попытка/точный запрос открываются с начала',()=>{assert.notEqual(result.new.runId,result.old.runId);assert.notEqual(result.new.checkpoint.id,result.old.checkpoint.id);assert.notEqual(result.new.checkpoint.digest,result.old.checkpoint.digest);assert.equal(result.newReading.top,0);assert.ok(result.newReading.text.includes(result.new.checkpoint.id)&&!result.newReading.text.includes(result.old.checkpoint.id));});
  await tabTo('.stage3-tasks-checkpoint pre');await key('PageDown');await delay(150);result.beforeRevoke=await readingSnapshot();
  const pane=await section(ctx,'Папки и источники контекста');await pane.getByRole('button',{name:'Отозвать источник',exact:true}).click();await until(async()=>!(await state(ctx.main)).project.sources.find(s=>s.file===FILE)?.enabled,'source revoked');await closeSettings(ctx);
  await until(async()=>await ctx.main.locator('.stage3-tasks-checkpoint pre').count()===0,'revoked request disappears');await delay(2200);
  result.afterRevoke={state:await state(ctx.main),preCount:await ctx.main.locator('.stage3-tasks-checkpoint pre').count(),inspector:await ctx.main.locator('.stage3-tasks-inspector').innerText(),focus:await focusInfo()};
  await key('K',['meta']);await key('Escape');await delay(300);result.afterReturn={preCount:await ctx.main.locator('.stage3-tasks-checkpoint pre').count(),text:await ctx.main.locator('.stage3-tasks-inspector').innerText()};
  await check('отзыв не возвращает текст точного запроса при refresh/палитре/Escape',()=>{assert.equal(result.afterRevoke.preCount,0);assert.equal(result.afterReturn.preCount,0);assert.ok(!result.afterReturn.text.includes(result.new.checkpoint.digest));const a=result.afterRevoke.state.tasks.find(t=>t.id===ctx.task.id).attempts.at(-1);assert.notEqual(a.checkpoint?.state,'waiting_approval');});
  result.after=await counters();await check('явная смена запроса не выдала согласие и не прочитала источник',()=>{for(const field of ['posts','native','opens','helpers','blocked'])assert.equal(result.after[field],result.before[field]);assert.equal(result.after.runs-result.before.runs,1);});await shot('scope-revoked','После явного отзыва источник недоступен, точные параметры удалены; старый bookmark не возвращает их.');
}
async function quickAccessRegression(){
  const before=await counters(),s=await state(ctx.main);report.b056={before:s.quickAccess};await tabTo('#openSettings');await key('Enter');await tabTo('#quickAccessChoice');report.b056.focus=await focusInfo();await key('K',['meta']);await ctx.main.locator('#shellPalette').waitFor({state:'visible'});await key('Escape');report.b056.returnFocus=await focusInfo();await key('Escape');await ctx.main.locator('#settingsDrawer').waitFor({state:'hidden'});
  report.b056.after=(await state(ctx.main)).quickAccess;report.b056.registration=await ctx.app.evaluate(({globalShortcut,Menu},q)=>({registered:globalShortcut.isRegistered(q.choices.find(c=>c.id===q.activeId).accelerator),menus:Menu.getApplicationMenu()?.items.map(m=>m.role)}),s.quickAccess);
  await check('B056: настройки → палитра → Escape не переназначают сочетание',async()=>{assert.deepEqual(report.b056.after,report.b056.before);assert.equal(report.b056.returnFocus.id,'quickAccessChoice');assert.ok(report.b056.registration.registered);assert.deepEqual(await counters(),before);});
}
async function matrixRow(theme,width,height,zoom){
  const row={id:`${theme}-${width}x${height}-${zoom*100}`,requested:{theme,width,height,zoom},focusSteps:[]};report.matrix.push(row);
  const before=await counters();const beforeState=await state(ctx.main);
  row.beforeResize=await geometry();await ctx.app.evaluate(({nativeTheme},theme)=>{nativeTheme.themeSource=theme},theme);await bw.evaluate((w,{width,height,zoom})=>{w.setBounds({width,height});w.webContents.setZoomFactor(zoom)},{width,height,zoom});await delay(250);
  row.geometry=await geometry();await check(row.id+' / реальные bounds, zoom, тема и viewport',()=>{assert.equal(row.geometry.native.outer.width,width);assert.equal(row.geometry.native.outer.height,height);assert.equal(row.geometry.native.zoom,zoom);assert.equal(row.geometry.dom.theme,theme);assert.ok(Math.abs(row.geometry.dom.viewport.width-width/zoom)<=1);assert.ok(row.geometry.dom.document.width<=row.geometry.dom.viewport.width);});
  row.selection=await selection();await check(row.id+' / выбранная задача и полное название',()=>{assert.equal(row.selection.task,ctx.task.id);assert.equal(row.selection.title,TITLE);assert.equal(row.selection.attempt,'attempt-'+ctx.run);});
  row.views=[];for(const view of ['board','calendar','table']){await tabTo(keySelector('view-'+view));await key('Enter');const value={view,selection:await selection(),focus:await focusInfo()};row.views.push(value);await check(row.id+' / клавиатурное представление '+view,()=>{assert.equal(value.selection.view,'view-'+view);assert.equal(value.selection.task,ctx.task.id);assert.equal(value.selection.attempt,'attempt-'+ctx.run);assert.equal(value.selection.title,TITLE);visibleFocus(value.focus);});if(zoom===2&&view!=='table')await shot(row.id+'-'+view,'S05: переключение представления '+view+' клавиатурой, выбор/попытка сохранены; '+row.id);}
  await shot(row.id+'-entry','S05 после изменения реальных внешних границ/масштаба: '+row.id);
  if(zoom===2){
    row.focusSteps.push(...await tabTo(keySelector('select-'+ctx.task.id)));await key('Enter');row.selectedFromKeyboard=await focusInfo();
    await check(row.id+' / выбор задачи Enter показывает фокус и название',()=>{assert.equal(row.selectedFromKeyboard.key,'inspector-title');visibleFocus(row.selectedFromKeyboard);});await shot(row.id+'-selected','Выбор задачи через Tab/Enter, фокус заголовка; '+row.id);
    await tabTo(keySelector('attempt-'+ctx.run));await key('Enter');
  }
  for(const target of ['edit','attempt-'+ctx.run,'open-run-'+ctx.run]){
    const steps=await tabTo(keySelector(target));row.focusSteps.push(...steps);const f=await focusInfo();await check(row.id+' / фокус '+target,()=>visibleFocus(f));
  }
  // One reverse traversal checks that scrolling follows backwards keyboard focus too.
  await key('Tab',['shift']);row.reverse=await focusInfo();await check(row.id+' / обратный Tab',()=>visibleFocus(row.reverse));
  await palette(row);
  await tabTo(keySelector('open-run-'+ctx.run));row.beforeRun=await selection();await key('Enter');await until(async()=>(await state(ctx.main)).backgroundOpen?.runId===ctx.run&&await ctx.main.locator('#mainCard').getAttribute('data-shell-view')==='runs','exact Run');row.openedRun=(await state(ctx.main)).backgroundOpen;await shot(row.id+'-run','Переход Enter к точному старому Run, '+row.id);
  await tabTo('#shellBack');await key('Enter');await until(async()=>await ctx.main.locator('#mainCard').getAttribute('data-shell-view')==='tasks','one Back');await delay(150);row.returned=await selection();row.returnFocus=await focusInfo();
  await check(row.id+' / один Back сохраняет задачу/попытку/фокус',()=>{assert.deepEqual(row.returned,row.beforeRun);assert.equal(row.returnFocus.key,'open-run-'+ctx.run);visibleFocus(row.returnFocus);});await shot(row.id+'-return','Возврат к точной попытке и фокусу, '+row.id);
  // All relevant actions of the real waiting attempt, without activating any.
  await tabTo(keySelector('attempt-'+ctx.latest.runId));await key('Enter');
  for(const target of ['open-run-'+ctx.latest.runId,'cancel-'+ctx.latest.runId,'review-'+ctx.latest.checkpoint.id]){row.focusSteps.push(...await tabTo(keySelector(target)));const f=await focusInfo();await check(row.id+' / доступно действие '+target,()=>visibleFocus(f));}
  if(zoom===2){
    await tabTo('.stage3-tasks-checkpoint pre');await key('PageDown');await until(async()=>(await readingSnapshot()).top>0,'actual keyboard scroll');
    for(let n=0;n<40;n++){await delay(150);const r=await readingSnapshot();if(r.top>=(r.total-r.height)*.45)break;await key('PageDown');}await stableReading(row,'середина');
    for(let n=0;n<60;n++){const r=await readingSnapshot();if(r.top+r.height>=r.total-2)break;await key('PageDown');}await delay(150);await stableReading(row,'конец');
    row.longFields=[];
    for(const [selector,expected,tail] of [
      ['[data-task-key="inspector-title"]',TITLE,'КОНЕЦ НАЗВАНИЯ'],
      ['[data-task-key="recipient"]',ctx.connection.connectionId,ctx.connection.connectionId.slice(-20)],
      ['[data-task-key="selected-sources"]',FILE,'источник-с-полным-названием-B057.txt'],
      ['.stage3-tasks-inspector>.stage3-tasks-prompt',PROMPT,'КОНЕЦ ПОРУЧЕНИЯ B057'],
      ['.stage3-tasks-checkpoint pre',FILE,'источник-с-полным-названием-B057.txt']]){
      const evidence=Object.assign(await wheelToTail(ctx.main,selector,expected,tail),{selector,expected,tail});row.longFields.push(evidence);await check(row.id+' / ожидаемый хвост доступен нормальной прокруткой '+selector,()=>{const r=evidence.final;assert.ok(r.expectedPresent&&r.tailFound&&r.fullyVisible&&r.hit,JSON.stringify(r));});await shot(row.id+'-field-'+row.longFields.length,'Хвост существенного поля '+selector+'; реальная wheel-прокрутка без изменения DOM/CSS; '+row.id);
      if(selector==='.stage3-tasks-checkpoint pre'){const count=await ctx.main.evaluate(()=>globalThis.__b057Draws);await until(async()=>await ctx.main.evaluate(()=>globalThis.__b057Draws)>=count+2,'tail after two real redraws',6000);evidence.afterRefresh=await rangeReadback(ctx.main,selector,expected,tail);await check(row.id+' / существенный хвост остаётся после фонового обновления',()=>assert.ok(evidence.afterRefresh.expectedPresent&&evidence.afterRefresh.fullyVisible&&evidence.afterRefresh.hit));await shot(row.id+'-tail-refreshed','Полный конец существенного пути после двух фоновых обновлений; '+row.id);}
    }
  }
  await tabTo(keySelector('attempt-'+ctx.run));await key('Enter');
  await check(row.id+' / все промежуточные S05 Tab-фокусы видимы',()=>{for(const f of row.focusSteps.filter(f=>f.key))visibleFocus(f);return {checked:row.focusSteps.filter(f=>f.key).length};});
  row.afterCounters=await counters();row.afterState=await state(ctx.main);row.counterDelta=Object.fromEntries(Object.keys(before).filter(k=>typeof before[k]==='number').map(k=>[k,row.afterCounters[k]-before[k]]));
  await check(row.id+' / просмотр не запускает агент и сохраняет контекст',()=>{assert.deepEqual(row.afterCounters,before);assert.deepEqual(row.afterState.draft,beforeState.draft);assert.deepEqual(row.afterState.dialogState,beforeState.dialogState);assert.equal(row.afterState.folder,beforeState.folder);});
  await write('report.json',report);
}
try{
  report.harnessHashes={};for(const name of ['b057-large-text-packaged.mjs','b057-layout-observer.mjs','stage3-packaged-common.mjs']){const bytes=await fs.readFile(new URL(name,import.meta.url));report.harnessHashes[name]=sha(bytes);await fs.writeFile(path.join(out,name),bytes);}
  ctx.identity=await packageIdentity(bundle);report.identityBefore=ctx.identity;ctx.project=path.join(out,'SyntheticProject');await fs.mkdir(path.dirname(path.join(ctx.project,FILE)),{recursive:true});await fs.writeFile(path.join(ctx.project,FILE),'B057_SYNTHETIC_PROTECTED_SOURCE_NOT_READ\n');ctx.protectedFiles=[path.join(ctx.project,FILE)];server=await fixtureServer();ctx.origins=[server.origin];await launch(ctx);bw=await ctx.app.browserWindow(ctx.main);
  report.process=await ctx.app.evaluate(({app})=>({pid:process.pid,packaged:app.isPackaged,userData:app.getPath('userData')}));
  await ctx.main.evaluate(()=>{globalThis.__b057Resize=[];window.addEventListener('resize',()=>__b057Resize.push({at:Date.now(),width:innerWidth,height:innerHeight,dpr:devicePixelRatio}));globalThis.__b057Keys=[];document.addEventListener('keydown',e=>__b057Keys.push({at:Date.now(),key:e.key,code:e.code,trusted:e.isTrusted,target:e.target.id,taskKey:e.target.dataset?.taskKey}),true);});await setup();
  await ctx.main.evaluate(()=>{globalThis.__b057Draws=0;const host=document.querySelector('.stage3-tasks');new MutationObserver(records=>{if(records.some(r=>r.target===host&&r.addedNodes.length))__b057Draws++;}).observe(host,{childList:true});});
  report.caseFilter=process.env.B057_ONLY??null;
  for(const theme of ['light','dark'])for(const [width,height]of [[960,640],[1440,900]])for(const zoom of [1,1.25,2]){if(report.caseFilter&&report.caseFilter!==`${theme}-${width}x${height}-${zoom*100}`)continue;await matrixRow(theme,width,height,zoom);}
  report.finalCounters=await counters();await check('вся матрица: нулевые эффекты',()=>assert.deepEqual(report.finalCounters,report.baselineCounters));
  await quickAccessRegression();report.navigationDatabase=database(ctx.profile);await write('navigation-database.json',report.navigationDatabase);
  await identityTransitions();
}catch(e){report.fatal=e.stack;if(bw)await shot('failure','Незавершённый прогон: см. fatal, не PASS.').catch(()=>{});}
finally{
  if(ctx.app){report.resizeEvents=await ctx.main.evaluate(()=>globalThis.__b057Resize);report.observedKeys=await ctx.main.evaluate(()=>globalThis.__b057Keys);report.observer=await observer(ctx).catch(()=>null);await stop(ctx).catch(e=>{report.cleanupError=e.stack});}
  if(ctx.profile){report.closedDatabase=database(ctx.profile);await write('closed-database.json',report.closedDatabase);const db=new DatabaseSync(path.join(ctx.profile,'vardo.sqlite'),{readOnly:true});db.exec(`VACUUM INTO '${path.join(out,'frozen.sqlite').replaceAll("'","''")}'`);db.close();}
  if(server){report.requests=server.requests;await server.close();}
  report.identityAfter=await packageIdentity(bundle);await check('пакет неизменён',()=>assert.deepEqual(report.identityAfter,report.identityBefore));
  report.ended=new Date().toISOString();report.status=report.fatal||report.cleanupError||report.checks.some(c=>c.status==='FAIL')?'FAIL':'PASS_ELECTRON_SYNTHETIC_INPUT';report.totals={pass:report.checks.filter(c=>c.status==='PASS').length,fail:report.checks.filter(c=>c.status==='FAIL').length,rows:report.matrix.length};await write('report.json',report);await fs.writeFile(path.join(out,'CAPTIONS.md'),'# B057 — реальные снимки packaged окна\n\n'+report.screenshots.map(s=>`- ${s.file}: ${s.caption} SHA-256 ${s.sha256}; PNG ${s.width}×${s.height}.`).join('\n')+'\n');console.log(JSON.stringify({status:report.status,totals:report.totals,fatal:report.fatal,failures:report.checks.filter(c=>c.status==='FAIL'),out},null,2));if(report.status==='FAIL')process.exitCode=1;
}
