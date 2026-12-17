import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {assessStep,goalState,effectKey} from '../core/plan-control.cjs';
import {ground} from '../core/plan-context.mjs';

const step={action:'Ответить',expected:'Перечисли три даты'};
const input={attempt:{accepted:true,run:'r'},events:[],answer:'Не знаю.'};
test('B147 F1: acceptance and positive model advice do not verify content',()=>{
 for(const review of [undefined,{pass:true},{pass:false}]){
  const e=assessStep(step,{...input,review});
  assert.equal(e.status,'accepted');assert.equal(goalState([e]),'accepted');
  assert.equal(e.accepted,true);assert.equal(e.dataCheck,'unchecked');
  assert.equal(e.modelReview,review?(review.pass?'positive':'negative'):'none');
 }
 assert.equal(assessStep(step,{...input,answer:'  '}).status,'partial');
 assert.equal(assessStep(step,{...input,answer:'  '}).accepted,false);
 assert.equal(assessStep(step,{...input,attempt:{accepted:0}}).accepted,false);
 assert.notEqual(goalState([{status:'success'}]),'success');
});
test('B147 completed action is separate from prose, stop and unresolved delivery',()=>{
 const tool={...step,tool:{id:'write'},argument:'demo'};
 const effect={item:'write',call:'call',fingerprint:effectKey(tool),outcome:'completed'};
 const e=assessStep(tool,{...input,effect});
 assert.equal(assessStep(tool,{...input,effect:{...effect,call:' '}}).status,'partial');
 assert.equal(e.actionOutcome,'completed');assert.equal(e.status,'accepted');
 assert.equal(e.dataCheck,'unchecked');assert.equal(goalState([e]),'accepted');
 assert.equal(assessStep(tool,{...input,effect:{...effect,fingerprint:'wrong'}}).status,'partial');
 const stopped=assessStep(tool,{...input,effect,reason:'CANCELLED'});
 assert.equal(stopped.status,'cancelled');assert.equal(stopped.actionOutcome,'completed');
 const lost=assessStep(tool,{...input,effect,unreceived:true,reason:'CANCELLED'});
 assert.equal(lost.actionOutcome,'completed');assert.equal(goalState([stopped,lost]),'unknown');
 assert.equal(assessStep(step,{...input,events:[{outcome:'cancelled_before_dispatch'}]}).status,'cancelled');
});
test('B147 F2 boundary: matching read and quoted text do not prove the adjacent amount',()=>{
 const answer='Оплата 900 ₽ [S1] «Оплата 100 ₽»';
 const usage=ground({usage:{sources:[{omitted:0}]},fragments:[{id:'S1',text:'Оплата 100 ₽\nОплата 100 ₽'}]},answer);
 const source={rootId:'/fixture',path:'a.txt',revision:'a'.repeat(64)};
 const events=[{kind:'ToolInvocation',tool:'files_read',args:{path:source.path},invocationId:'i'},
  {kind:'Receipt',invocationId:'i',outcome:'succeeded',detail:{path:'/fixture/a.txt',sha256:source.revision}}];
 const inspect=()=>assessStep({kind:'documents',sources:[source]},{...input,events,usage,answer});
 assert.equal(inspect().readOutcome,'completed');assert.equal(inspect().dataCheck,'unchecked');
 assert.equal(inspect().status,'partial');assert.equal(goalState([inspect()]),'partial');
 assert.equal(usage.ambiguous,true);assert.equal(usage.contradiction,true);assert.deepEqual(usage.citations,[]);
 usage.sources[0].omitted=1;assert.equal(inspect().status,'partial');
 usage.sources[0].omitted=0;events[1].detail.path='/other/a.txt';assert.equal(inspect().status,'partial');
 events[1].detail.path='/fixture/a.txt';events[1].detail.sha256='b'.repeat(64);
 assert.equal(inspect().readOutcome,'unconfirmed');assert.equal(inspect().status,'partial');
});
test('B147 renderer labels F1, model advice and saved file separately',{skip:process.env.VARDO_MATRIX_CHROME},async t=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true});
 t.after(()=>browser.close());const page=await browser.newPage();
 await page.addScriptTag({path:'desktop/steps026.js'});
 const review={pass:true,reason:'OK'},e=assessStep(step,{...input,review});
 const plan={state:'done',version:1,pos:1,body:{goal:'Даты',steps:[step]},route:{origin:'codex:subscription',model:'fixture'},
  outputs:[input.answer],reviews:[review],evidence:[e],goalState:goalState([e]),exported:{state:'saved',name:'test.md'}};
 async function render(p){return page.evaluate(async p=>{
  await window.openSteps026({steps026:async()=>p},'project','id',()=>{});
  const dialog=document.querySelector('dialog[open]'),text=dialog.innerText;dialog.close();return text;
 },p)}
 const cancelled=await render({...plan,state:'cancelled',goalState:'accepted',pos:0,outputs:[],reviews:[],evidence:[{status:'cancelled'}]});
 assert.match(cancelled,/Остановлено/);assert.doesNotMatch(cancelled,/Ответ принят,/);
 const missing=await render({...plan,goalState:'partial',evidence:[{...e,status:'partial',actionOutcome:'unconfirmed'}]});
 assert.match(missing,/Нет подтверждения действия/);assert.doesNotMatch(missing,/Подтверждено/);
 const old=await render({...plan,goalState:'success',evidence:[{status:'success'}],reviews:[]});
 assert.doesNotMatch(old,/Итог · Подтверждено/);
 const text=await render(plan);
 assert.match(text,/Ответ принят, содержание не проверено/);assert.match(text,/Мнение модели · положительное/);
 assert.match(text,/Сохранено в проекте · test.md/);assert.doesNotMatch(text,/Подтверждено|Модель подтвердила/);
 const legacy=await render({...plan,goalState:'success',evidence:[{status:'success'}]});
 assert.match(legacy,/не проверено/);assert.doesNotMatch(legacy,/Подтверждено|undefined/);
 assert.match(await render({...plan,goalState:'unknown',exported:{state:'unknown',name:'test.md'}}),/Исход неизвестен/);
});
