import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {documentStep} from './pair-fixture028.mjs';
import {createReports} from '../desktop/report026.cjs';
import {researchSource} from '../desktop/research026.mjs';
import {ground,fitPlan} from '../core/plan-context.mjs';
test('B149 restart before and after send never auto-dispatches or bypasses revoked inputs',async t=>{
 for(const sent of [false,true]){
  const f=await documentStep(t),{folder,id,ticket,attempt}=f;
  if(sent)f.service.dispatch(ticket,attempt,'answer');
  const {steps,store}=f.reopen(),p=steps.command(folder,{id,op:'view'});
  assert.equal(p.recovery.action,sent?'inspect':'manual');assert.equal(p.recovery.accepted,0);
  const start=()=>steps.command(folder,{id,rev:p.rev,op:'start'});
  assert.throws(()=>steps.command(folder+'2',{id,op:'view'}));
  if(sent)assert.throws(start,/исход/);
  if(sent)store.revokeSource(folder,f.refs[1].sourceId);else fs.writeFileSync(folder+'/'+f.refs[0].path,'replacement');
  assert.throws(start);assert.ok(steps.command(folder,{id,op:'view'}).hidden);
  assert.equal(store.db.prepare('select count(*) n from plan_send027').get().n,Number(sent));
 }
});
test('B149 restart at write boundary reconciles only durable receipts and prevents duplicates',async t=>{
 for(const receipt of [false,true]){
  const f=await documentStep(t),{folder,id,store,service,attempt,ticket,cmd}=f;
  const study=await researchSource({...f.options,approve:async()=>true});
  const answer='[S1] «Оплата: 100 ₽»\n[S2] «Оплата: 100 ₽»';
  service.dispatch(ticket,attempt,'answer');service.received(ticket,attempt,'answer');
  service.recordUsage(ticket,attempt,ground(fitPlan({items:study.items,text:ticket.text,maxTokens:1024,model:'fixture'}),answer,ticket.input));
  store.update(attempt,'Завершено',answer);service.finish(ticket,true);
  const p=cmd('accept',ticket.rev+1),q={id,rev:p.rev,name:'one-report.md'};
  const reports=createReports(store,service);q.digest=reports.preview(folder,q).digest;
  await assert.rejects(reports.save(folder,q,async(req,ops)=>{
   if(receipt)await f.files(req,null,ops);
   else{ops.before('lost');fs.writeFileSync(folder+'/'+req.path,req.text,{flag:'wx'})}
   throw Error('crash');
  }),/crash/);
  const next=f.reopen(),r=createReports(next.store,next.steps),view=next.steps.command(folder,{id,op:'view'});
  assert.equal(r.history(view).state,receipt?'saved':'unknown');assert.equal(view.recovery.accepted,1);
  await assert.rejects(r.save(folder,{...q,name:'second.md'},assert.fail),/Повтор/);
  assert.equal(fs.readdirSync(folder).filter(n=>n.endsWith('report.md')).length,1);assert.equal(fs.existsSync(folder+'/second.md'),false);
  assert.equal(next.store.db.prepare('select count(*) n from plan_send027').get().n,1);
 }
});
