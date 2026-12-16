import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {state,task,attempt,checkpoint,ids} from './stage3-task-ui-fixture.mjs';

const chrome=process.env.VARDO_HEADLESS_CHROME??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
// Isolated headless Chromium, synthetic DOM/IPC only; not packaged/OS acceptance.
test('S05 real DOM keyboard controls, inherited CSS, bounded overflow and inert view navigation',{skip:process.env.VARDO_MATRIX_CHROME||!fs.existsSync(chrome)},async t=>{
 const scratch=path.join(process.env.HOME,'.hermes/cache/scratch');fs.mkdirSync(scratch,{recursive:true});const profile=fs.mkdtempSync(path.join(scratch,'vardo-s3-tasks-headless-'));let browser;
 try {
  browser=await chromium.launchPersistentContext(profile,{executablePath:chrome,headless:true,chromiumSandbox:true,viewport:{width:1280,height:1000},env:{...process.env,TMPDIR:scratch}});const page=await browser.newPage();
  const errors=[];page.on('pageerror',error=>errors.push(String(error)));await page.route('**/*',route=>route.abort());
  await page.setContent('<style>body{margin:0}#mount{width:100%;height:100vh;min-height:0}</style><div id="mount"></div>');
  await page.addStyleTag({content:fs.readFileSync(new URL('../desktop/ui.css',import.meta.url),'utf8')});await page.addStyleTag({content:fs.readFileSync(new URL('../desktop/stage3-task-ui.css',import.meta.url),'utf8')});await page.addScriptTag({content:fs.readFileSync(new URL('../desktop/stage3-task-ui.js',import.meta.url),'utf8')});
  await page.evaluate(snapshot=>{window.snapshot=snapshot;window.effects=[];const api=Object.fromEntries(['taskCreate','taskStart','taskReview','taskCancel'].map(name=>[name,async(...args)=>{window.effects.push({name,args});throw Error('This view test must not execute');}]));api.taskUpdate=async(project,request)=>{window.effects.push({name:'taskUpdate',project,request});const row=window.snapshot.tasks.find(t=>t.id===request.id);Object.assign(row,request.patch,{revision:row.revision+1});return row;};window.tasks=window.stage3Tasks.create({mount:document.getElementById('mount'),getState:async()=>structuredClone(window.snapshot),refresh:async()=>{},navigate:async target=>{window.effects.push({name:'navigate',target});},api});window.tasks.render(window.snapshot);},state([task({title:'Длинное синтетическое название без сокращения '+ 'Контекст'.repeat(12),attempts:[attempt({status:'Ожидает подтверждения',checkpoint:checkpoint()})],latestRunId:ids.run,executionStatus:'Ожидает подтверждения'}),task({id:ids.other,title:'Без срока',dueDate:null})]));
  const key=name=>page.locator(`[data-task-key="${name}"]`);
  await t.test('table / board / calendar and inspector fit wide, narrow and nested mounts',async()=>{
   for(const width of [1280,900,740,380]){
    await page.setViewportSize({width,height:1000});
    for(const view of ['table','board','calendar']){
     await key('view-'+view).click();await key('select-'+ids.task).first().click();
     const layout=await page.locator('#mount').evaluate(mount=>{const h=mount.querySelector('.stage3-tasks'),inspector=mount.querySelector('.stage3-tasks-inspector');return {width:mount.clientWidth,scroll:mount.scrollWidth,hostWidth:h.getBoundingClientRect().width,hostScroll:h.scrollWidth,inspectorRight:inspector.getBoundingClientRect().right,contentRight:h.getBoundingClientRect().right};});
     assert.ok(layout.scroll<=layout.width+1,JSON.stringify({width,view,...layout}));assert.ok(layout.hostScroll<=layout.hostWidth+1,JSON.stringify({width,view,...layout}));assert.ok(layout.inspectorRight<=layout.contentRight+1);
    }
   }
   await page.setViewportSize({width:1280,height:1000});await page.locator('#mount').evaluate(el=>{el.style.width='360px';});await key('view-board').click();
   const nested=await page.locator('#mount').evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}));assert.ok(nested.scroll<=nested.width+1,JSON.stringify(nested));
  });
  await t.test('search keeps focus and exact multiline draft survives trusted render',async()=>{
   await page.locator('#mount').evaluate(el=>{el.style.width='100%';});await key('search').fill('Без срока');assert.equal(await page.evaluate(()=>document.activeElement?.dataset.taskKey),'search');assert.equal(await key('select-'+ids.task).count(),0);await key('search').fill('');
   await page.evaluate(()=>window.tasks.createFromDraft('Первая строка\n\nВторая строка',{title:'Синтетический черновик'}));await key('prompt').focus();await page.evaluate(()=>{const n=document.activeElement;n.setSelectionRange(3,8);window.tasks.render(window.snapshot);});assert.equal(await key('prompt').inputValue(),'Первая строка\n\nВторая строка');assert.deepEqual(await key('prompt').evaluate(n=>[n.selectionStart,n.selectionEnd]),[3,8]);await key('discard').click();
  });
  await t.test('keyboard-accessible board move writes only metadata, all other views are inert',async()=>{
   await key('view-board').click();await key('move-'+ids.task).selectOption('done');assert.deepEqual(await page.evaluate(()=>window.effects),[{name:'taskUpdate',project:'/synthetic/task-A',request:{id:ids.task,revision:1,patch:{boardStatus:'done'}}}]);
   await key('view-calendar').click();await key('calendar-month').fill('2026-12');await key('calendar-month').dispatchEvent('change');assert.ok(await key('day-2026-12-06').locator(`[data-task-id="${ids.task}"]`).count());assert.equal((await page.evaluate(()=>window.effects)).length,1);assert.deepEqual(errors,[]);
  });
 } finally {await browser?.close();fs.rmSync(profile,{recursive:true,force:true});}
});
