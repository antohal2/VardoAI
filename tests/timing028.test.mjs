import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {documentStep} from './pair-fixture028.mjs';
import {recovery} from '../desktop/chat-recovery.mjs';
import {createReports} from '../desktop/report026.cjs';
test('B153 slow local wait exposes phases, timeout and cancel without payloads',async t=>{
 for(const outcome of ['timeout','cancelled','done']){
  const {attempt,service,store,id}=await documentStep(t);
  const timer=service.phases(attempt,id);
  timer.enter('read');await Promise.resolve();assert.equal(service.badge(id).phase,'read');
  timer.enter('model');await delay(35);assert.equal(service.badge(attempt).phase,'model');
  assert.throws(()=>timer.enter('MARKER-SECRET'));timer.finish(outcome);timer.finish('done');
  assert.ok(!service.badge(id).phase);
  const logs=store.db.prepare("select detail from events where run=? and type='plan:duration028'").all(attempt);
  assert.equal(logs.length,1);const record=JSON.parse(logs[0].detail);
  assert.equal(record.outcome,outcome);assert.ok(record.ms.model>=30);assert.ok(record.ms.read>=0);
  assert.deepEqual(Object.keys(record).sort(),['ms','outcome']);assert.doesNotMatch(logs[0].detail,/MARKER|Оплата|synthetic|\//);
 }
 assert.equal(recovery('PROVIDER_TIMEOUT').category,'timeout');
});
test('B153 save cancellation is scoped to the current project plan and run',async t=>{
 const {service,store,attempt,id,folder,ticket,cmd}=await documentStep(t);
 const reports=createReports(store,service);assert.throws(()=>reports.cancel(folder,{id,rev:3},assert.fail));
 store.update(attempt,'Завершено','draft');service.finish(ticket,true);
 const p=cmd('accept',ticket.rev+1),q={id,rev:p.rev,name:'draft.md'};q.digest=reports.preview(folder,q).digest;
 let stops=0;
 await assert.rejects(reports.save(folder,q,async(_,ops)=>{
  ops.started('active-save');
  assert.throws(()=>reports.cancel(folder+'2',q,assert.fail));assert.throws(()=>reports.cancel(folder,{...q,rev:1},assert.fail));
  reports.cancel(folder,q,(project,run)=>{assert.equal(project,folder);assert.equal(run,'active-save');stops++});
  return {ok:false,code:'CANCELLED'};
 }),/остановлено/);
 assert.equal(stops,1);assert.throws(()=>reports.cancel(folder,q,assert.fail));
 const timer=service.phases(attempt,id);timer.enter('save');assert.equal(service.badge(id).phase,'save');timer.finish('cancelled');
 assert.equal(JSON.parse(store.db.prepare("select detail from events where type='plan:duration028'").get().detail).outcome,'cancelled');
});
import {createServer} from 'node:http';
import {requestJSON} from '../core/lmstudio.mjs';
import {failureCodeFor} from '../desktop/chat-recovery.mjs';
test('B153 loopback slow transport separates cancellation and timeout from response',async t=>{
 const server=createServer((req,res)=>{setTimeout(()=>res.end(JSON.stringify({text:'MARKER-SECRET'})),90)});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>{server.closeAllConnections();server.close()});
 const url='http://127.0.0.1:'+server.address().port;
 for(const expected of ['done','timeout','cancelled']){
  const f=await documentStep(t),timer=f.service.phases(f.attempt,f.id),ac=new AbortController();
  timer.enter('model');if(expected==='cancelled')setTimeout(()=>ac.abort(),25);
  let outcome='done';
  try{const response=await requestJSON(url,{timeout:expected==='timeout'?25:2000,signal:ac.signal});assert.equal(response.text,'MARKER-SECRET')}
  catch(e){outcome=({PROVIDER_TIMEOUT:'timeout',CANCELLED:'cancelled'})[failureCodeFor(e)]}
  timer.finish(outcome);assert.equal(outcome,expected);
  const evidence=f.cmd('view').evidence[0];assert.equal(evidence.timing.outcome,expected);assert.ok(evidence.timing.ms.model>=15);
  assert.ok(!f.store.db.prepare("select 1 from events where detail like '%MARKER-SECRET%'").get());
 }
});
import {chromium} from 'playwright-core';
import {readFileSync} from 'node:fs';
test('B153 Chrome shows model wait and allows stopping the exact step and pending save',{skip:process.env.VARDO_MATRIX_CHROME},async t=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true});t.after(()=>browser.close());
 const page=await browser.newPage();await page.setContent('<div id="composer"></div>');
 const src=readFileSync('desktop/ui.js','utf8');
 await page.addScriptTag({content:`const $=id=>document.getElementById(id),state={folder:'test',dialogState:{activeDialogId:'d'}},v={cancel:id=>window.stopped=id};
 function action(name,fn){return Object.assign(document.createElement('button'),{textContent:name,onclick:fn})}
 ${src.slice(src.indexOf('function primaryPlan('),src.indexOf('\n}',src.indexOf('function primaryPlan('))+2)}
 ${src.slice(src.indexOf('function renderWork026('),src.indexOf('async function sendProject('))}
 renderWork026([{id:'attempt',dialogId:'d',plan026:{state:'running',id:'plan',phase:'model'}}]);`});
 assert.match(await page.locator('#composer').innerText(),/Ожидание ответа модели/);
 await page.getByText('Остановить шаг').click({timeout:2000});assert.equal(await page.evaluate(()=>window.stopped),'attempt');
 await page.addScriptTag({path:'desktop/steps026.js'});
 await page.evaluate(()=>window.openSteps026({steps026:async q=>{
  if(q.op==='view')return {version:1,rev:4,state:'done',pos:1,goalState:'accepted',body:{goal:'g',steps:[{action:'a',expected:'b'}]},route:{origin:'codex:subscription'},evidence:[{status:'accepted',timing:{ms:{model:36},outcome:'done'}}],outputs:['ok']};
  if(q.op==='preview')return {name:'a.md',text:'doc'};
  if(q.op==='export')return new Promise((_,reject)=>window.refuse=()=>reject(Error('Остановлено')));
  if(q.op==='cancelExport'){window.stopRequest=q;window.refuse()}
 }},'test','plan',()=>{}));
 assert.match(await page.locator('dialog').innerText(),/Ответ модели: 36 мс/);
 for(const name of ['Предпросмотр итога','Сохранить в проект','Остановить сохранение'])await page.getByRole('button',{name}).click({timeout:2000});
 assert.deepEqual(await page.evaluate(()=>window.stopRequest),{folder:'test',id:'plan',rev:4,op:'cancelExport'});
});
