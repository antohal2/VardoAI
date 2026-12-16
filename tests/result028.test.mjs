import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {documentStep} from './pair-fixture028.mjs';
import {researchSource} from '../desktop/research026.mjs';
import {ground,fitPlan} from '../core/plan-context.mjs';
import {createReports} from '../desktop/report026.cjs';
import fs from 'node:fs';
async function result(t){
 const f=await documentStep(t),{folder,id,store,service,attempt,ticket,cmd}=f;
 const study=await researchSource({...f.options,approve:async()=>true});
 const answer='[S1] «Оплата: 100 ₽»\n[S2] «Оплата: 100 ₽»';
 service.dispatch(ticket,attempt,'answer');service.received(ticket,attempt,'answer');
 service.recordUsage(ticket,attempt,ground(fitPlan({items:study.items,text:ticket.text,maxTokens:1024,model:'fixture'}),answer,ticket.input));
 store.update(attempt,'Завершено',answer);service.finish(ticket,true);
 const p=cmd('accept',ticket.rev+1),q={id,rev:p.rev,name:'result.md'};
 const reports=createReports(store,service),doc=reports.preview(folder,q);q.digest=doc.digest;
 return {...f,p,q,doc,reports};
}
const golden=`# Сверка · версия 1

## Шаг 1 · Оплата

Значения совпадают

- S1 · строка 1 · 100.00 RUB
- S2 · строка 1 · 100.00 RUB

Передача: получен ответ · LM Studio

Файл: снимок до сохранения
`;
test('B150 exact standalone report, collision, one file, unchanged sources and restart',async t=>{
 const {p,q,doc,reports,folder,files,reopen}=await result(t);
 assert.equal(doc.text,golden);assert.equal(p.comparisonText,golden);assert.ok(!doc.text.includes(folder));
 const write=(req,ops)=>files(req,null,ops).catch(error=>({ok:false,code:error.code}));
 fs.writeFileSync(folder+'/taken.md','keep');
 await assert.rejects(reports.save(folder,{...q,name:'taken.md'},write),/уже существует/);
 assert.equal(fs.readFileSync(folder+'/taken.md','utf8'),'keep');
 await reports.save(folder,q,write);assert.equal(fs.readFileSync(folder+'/result.md','utf8'),golden);
 for(const source of p.body.steps[0].sources)assert.equal(fs.readFileSync(folder+'/'+source.path,'utf8'),'Оплата: 100 ₽');
 const {store,steps}=reopen();assert.equal(createReports(store,steps).preview(folder,q).text,golden);
});
test('B150 Chrome keyboard navigation in both themes and guarded long line', {skip:process.env.VARDO_MATRIX_CHROME},async t=>{
 const {p,doc}=await result(t);
 const browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true});t.after(()=>browser.close());
 for(const colorScheme of ['light','dark']){
  const page=await browser.newPage({colorScheme,viewport:{width:520,height:650}});
  await page.addStyleTag({path:'desktop/workspace020.css'});await page.addScriptTag({path:'desktop/steps026.js'});
  await page.evaluate(({p,doc})=>window.openSteps026({steps026:async q=>{
   if(q.op==='view')return p;if(q.op==='preview')return doc;
   if(q.op==='comparisonLine'&&q.body.id==='S1')return {line:1,text:'X'.repeat(4000)};
   throw Error('Доступ отозван');
  }},'test','test',()=>{}),{p,doc});
  assert.equal(await page.locator('.comparison028').textContent(),golden);
  const press=async name=>{await page.getByRole('button',{name}).focus();await page.keyboard.press('Enter')};
  await press(/^S1/);await page.waitForSelector('pre:focus',{timeout:2000});
  assert.ok(await page.evaluate(()=>document.activeElement.scrollWidth<=document.activeElement.clientWidth+1));
  await press(/^S2/);assert.match(await page.locator('[role=alert]').innerText(),/отозван/);
  assert.doesNotMatch(await page.locator('dialog').innerText(),/XXXX/);
  await press(/Предпросмотр/);assert.equal(await page.locator('pre.report026').textContent(),golden);await page.close();
 }
});
