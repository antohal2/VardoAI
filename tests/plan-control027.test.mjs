import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import {Store} from '../desktop/store.cjs';
import {createSteps} from '../desktop/steps026.cjs';
import {advance} from '../core/plan-execution.cjs';
function fixture(t){
 const root=fs.realpathSync(fs.mkdtempSync(os.tmpdir()+'/control027-')),folder=root+'/A',file=root+'/db';fs.mkdirSync(folder);
 let store=new Store(file),now=1000,steps;
 store.createProject(folder);store.setConnection(folder,'fixture');
 const dialogId=store.dialogState(folder).activeDialogId;
 const run=prompt=>store.beginDialogRun(folder,{dialogId,model:'fixture',prompt,file:''});
 const id=run('goal');store.update(id,'Завершено','1. First | one\n2. Second | two');
 const tools=[{kind:'mcp',id:'local',name:'test',digest:'abc'}];
 const init=()=>steps=createSteps(store,()=>null,()=>tools,()=>now);init();steps.tag(id,folder);
 t.after(()=>{store.close();fs.rmSync(root,{recursive:true,force:true})});
 const view=()=>steps.command(folder,{id,op:'view'});
 const cmd=(op,body,rev=view().rev)=>steps.command(folder,{id,op,body,rev});
 const ready=(mode,body=view().body)=>{cmd('save',body);if(mode)cmd('mode',mode);return cmd('approve')};
 const start=()=>{const ticket=cmd('start'),attempt=run(ticket.prompt);steps.link(ticket,attempt);return {ticket,attempt}};
 const answer=(value='one')=>{const a=start();store.update(a.attempt,'Завершено',value);steps.finish(a.ticket,true);return a};
 return {id,folder,dialogId,run,cmd,view,start,answer,ready,tools,get store(){return store},get steps(){return steps},
  reopen(){store.close();store=new Store(file);init()},tick(ms){now+=ms}};
}
test('hard bounds before enabling modes: time, attempts, revisions and mandatory context',async t=>{
 const {limits,deadline,admit}=await import('../core/plan-control.cjs');
 assert.equal(limits.steps,8);assert.equal(limits.revisions,2);assert.equal(limits.attempts,2);
 assert.equal(deadline(1000),121000);assert.equal(deadline(1000,1200),1200);
 assert.throws(()=>admit('start',1,2));assert.throws(()=>admit('save',3,0));
 const {fitPlan}=await import('../core/plan-context.mjs');
 assert.throws(()=>fitPlan({model:'test',text:'x'.repeat(131072),maxTokens:1024}));
});
test('mode selection is explicit, revision-bound and cannot change project policy',async t=>{
 for(const [mode,count] of [['controlled',0],['rules',1],['autonomous',2]]){
  const f=fixture(t),policy=f.store.policy(f.folder),p=f.ready(mode);let calls=0;
  assert.equal(p.mode,mode);assert.throws(()=>f.cmd('mode','autonomous'));
  const result=await advance({...p,steps:f.steps,current(){},refresh(){},execute:async ticket=>{
   const run=f.run(ticket.prompt);f.steps.link(ticket,run);calls++;
   f.steps.recordReview(ticket,run,{pass:true});f.store.update(run,'Завершено',ticket.criteria.expected);
   f.steps.finish(ticket,true);return true;
  }});
  if(count){assert.equal(result.evidence[0].modelReview,'positive');assert.equal(result.evidence[0].dataCheck,'unchecked')}
  assert.equal(result.pos,count);assert.equal(calls,count);assert.deepEqual(f.store.policy(f.folder),policy);
 }
});
test('expiry blocks dispatch and retry counts survive reopening',t=>{
 const f=fixture(t);f.ready('rules');const first=f.cmd('start');f.tick(120000);
 assert.throws(()=>f.steps.check(first));f.reopen();f.cmd('start');f.reopen();assert.throws(()=>f.cmd('start'),/попытки/);
});
function withTool(f){return {goal:'goal',steps:[{action:'read',expected:'report',kind:'tool',tool:f.tools[0],argument:'x'}]}}
test('revision preserves accepted prefix, invalidates grants and limits edits',t=>{
 const f=fixture(t);f.ready();f.answer();const p=f.cmd('accept');
 const bad=structuredClone(p.body);bad.steps[0].action='replace';assert.throws(()=>f.cmd('replan',bad));
 const edit=structuredClone(p.body);edit.steps[1].action='new';const next=f.cmd('replan',edit);
 assert.equal(next.state,'draft');assert.equal(next.pos,1);assert.deepEqual(next.outputs,['one']);
 assert.throws(()=>f.cmd('start'));assert.throws(()=>f.cmd('approve',null,p.rev));
 const last=f.cmd('replan',next.body);assert.throws(()=>f.cmd('replan',last.body),/пересмотра/);
 f.reopen();f.cmd('approve');assert.match(f.cmd('start').prompt,/new/);
});
test('unknown and completed calls survive edits, new ids and restart without replay',t=>{
 for(const outcome of ['unknown','completed']){
  const f=fixture(t);f.ready(null,withTool(f));const {ticket}=f.start();
  f.steps.effect(ticket,'call');if(outcome==='completed')f.steps.completeEffect(ticket,'call');
  f.reopen();assert.throws(()=>f.cmd('start'),/повтор/i);
  f.cmd('save',withTool(f));f.cmd('approve');
  if(outcome==='unknown')assert.equal(f.view().goalState,'unknown');
  assert.throws(()=>f.cmd('start'),/повтор/i);
 }
});
import {createReports} from '../desktop/report026.cjs';
test('export with unknown outcome blocks a renamed second write after reopening',async t=>{
 const f=fixture(t);f.ready();f.answer();f.cmd('accept');f.answer('two');const p=f.cmd('accept');
 const reports=createReports(f.store,f.steps),q={id:f.id,rev:p.rev,name:'one.md'};
 q.digest=reports.preview(f.folder,q).digest;
 await assert.rejects(reports.save(f.folder,q,async(_,ops)=>{ops.before('lost');throw Error('lost')}));
 f.reopen();await assert.rejects(createReports(f.store,f.steps).save(f.folder,{...q,name:'two.md'},assert.fail),/Повтор/);
});
test('model pass alone cannot confirm a tool result, refused and unknown are distinct',t=>{
 for(const state of ['refused','unknown','partial']){
  const f=fixture(t);f.ready(null,withTool(f));const {ticket,attempt}=f.start();
  if(state==='unknown')f.steps.effect(ticket,'lost');
  if(state==='refused')f.steps.refuse(ticket,'STEP_DECLINED');
  if(state==='partial'){
   f.steps.recordReview(ticket,attempt,{pass:true});f.store.update(attempt,'Завершено','claim');
  }
  f.steps.finish(ticket,state==='partial');if(state==='partial')f.cmd('accept');
  const p=f.view();assert.equal(p.goalState,state);assert.equal(p.evidence[0].expected,'report');
 }
});
test('accepted run evidence distinguishes partial and complete text goals',t=>{
 const f=fixture(t);f.ready();f.answer();assert.equal(f.cmd('accept').goalState,'partial');
 const {attempt}=f.answer('two');const p=f.cmd('accept');assert.equal(p.goalState,'accepted');
 f.reopen();assert.equal(f.view().goalState,'accepted');assert.equal(f.view().evidence[1].dataCheck,'unchecked');
 assert.equal(p.evidence[1].run,attempt);
});

test('restart on step two distinguishes pre-send, lost response and durable answer; never resumes',t=>{
 for(const stage of ['linked','sent','answered']){
  const f=fixture(t);f.ready('autonomous');f.answer();f.cmd('accept');
  const {ticket,attempt}=f.start();
  if(stage!=='linked'){
   assert.throws(()=>f.steps.dispatch(ticket,f.id,'answer'));
   f.steps.dispatch(ticket,attempt,'answer');assert.throws(()=>f.steps.dispatch(ticket,attempt,'answer'));
  }
  if(stage==='answered'){f.steps.received(ticket,attempt,'answer');f.store.update(attempt,'Завершено','two')}
  f.reopen();const p=f.view();assert.equal(p.pos,1);assert.equal(p.outputs[0],'one');
  assert.equal(p.state,stage==='answered'?'review':'interrupted');assert.throws(()=>f.steps.check(ticket));
  if(stage==='sent'){
   assert.equal(p.goalState,'unknown');assert.throws(()=>f.cmd('start'),/исход/);
   f.cmd('replan',p.body);f.cmd('approve');assert.equal(f.view().goalState,'unknown');assert.throws(()=>f.cmd('start'),/исход/);
  }else if(stage==='linked')assert.ok(f.cmd('start'));
  else assert.equal(f.cmd('accept').state,'done');
 }
});

test('pause during auto survives restart; resume never dispatches, stale cancel fails',async t=>{
 const f=fixture(t),p=f.ready('autonomous');let calls=0;
 const stopped=await advance({...p,steps:f.steps,current(){},refresh(){},execute:async ticket=>{
  const run=f.run(ticket.prompt);f.steps.link(ticket,run);calls++;f.cmd('pause');
  f.steps.recordReview(ticket,run,{pass:true});f.store.update(run,'Завершено','one');f.steps.finish(ticket,true);return true;
 }});
 assert.equal(calls,1);assert.equal(stopped.state,'review');f.reopen();assert.ok(f.view().paused);
 assert.throws(()=>f.cmd('accept'));f.cmd('resume');assert.throws(()=>f.cmd('cancel',undefined,stopped.rev));
 assert.equal(f.cmd('accept').pos,1);f.cmd('pause');assert.throws(()=>f.cmd('start'));f.cmd('resume');
 const {ticket,attempt}=f.start();assert.equal(f.cmd('cancel').cancelRun,attempt);assert.throws(()=>f.steps.dispatch(ticket,attempt,'answer'));
 f.steps.finish(ticket,false);f.reopen();assert.equal(f.view().state,'cancelled');assert.equal(f.view().goalState,'cancelled');assert.throws(()=>f.cmd('start'));assert.deepEqual(f.view().outputs,['one']);
});

test('history links are read-only and revoked tool results cannot leave via view or export',t=>{
 const f=fixture(t);f.ready(null,withTool(f));const {attempt}=f.answer('private-output');f.cmd('accept');
 const p=f.view();assert.equal(p.evidence[0].run,attempt);assert.equal(f.steps.hidden(attempt),false);
 f.tools.length=0;f.reopen();assert.ok(f.steps.hidden(attempt));assert.ok(f.view().hidden);
 assert.doesNotMatch(JSON.stringify(f.view()),/private-output|argument/);
 assert.throws(()=>createReports(f.store,f.steps).preview(f.folder,{id:f.id,rev:p.rev}));
 assert.equal(f.store.db.prepare('select count(*) n from attempts026').get().n,1);
});
test('each cloud projection requires fresh separate approval of exactly the transmitted messages',async()=>{
 const {sendPlanProjection}=await import('../desktop/personal-codex.mjs');
 let valid=true;const messages=[{role:'user',content:'synthetic'}],sent=[],shown=[];
 const send=value=>sent.push(JSON.stringify(value)),fresh=()=>assert.ok(valid);
 const ask=confirm=>sendPlanProjection({messages,fresh,confirm,send});
 await assert.rejects(ask(async()=>false),{code:'STEP_DECLINED'});
 await ask(async(_,text)=>{shown.push(text);messages[0].content='mutated';return true});
 assert.deepEqual(sent,shown);assert.match(sent[0],/synthetic/);
 await assert.rejects(ask(async()=>{valid=false;return true}));assert.equal(sent.length,1);
});

test('schema 1 save cannot reset accepted history or replace the goal; replan preserves the Run',t=>{
 const f=fixture(t);const initial=f.ready();
 assert.throws(()=>f.cmd('save',{...initial.body,goal:'replacement'}));
 const first=f.answer();const p=f.cmd('accept');f.reopen();
 const changed=structuredClone(p.body);changed.steps[0].action='replacement';
 for(const body of [p.body,changed,{...p.body,goal:'replacement'},{goal:'other',steps:[{action:'x',expected:'y'}]}])assert.throws(()=>f.cmd('save',body));
 assert.deepEqual(f.view(),p);assert.throws(()=>f.cmd('replan',changed));
 const next=structuredClone(p.body);next.steps[1].action='new suffix';f.cmd('replan',next);f.reopen();
 assert.equal(f.view().evidence[0].run,first.attempt);assert.deepEqual(f.view().outputs,['one']);
 assert.throws(()=>f.cmd('start'));f.cmd('approve');assert.match(f.cmd('start').text,/new suffix/);
});
test('done schema 1 rejects both edit paths before and after restart without losing export history',t=>{
 const f=fixture(t);f.ready();f.answer();f.cmd('accept');f.answer('two');const p=f.cmd('accept');
 const preview=()=>createReports(f.store,f.steps).preview(f.folder,p);const original=preview();
 for(const op of ['save','replan']){
  assert.throws(()=>f.cmd(op,{...p.body,goal:'other'}));assert.throws(()=>f.cmd(op,p.body));f.reopen();
  assert.deepEqual(f.view(),p);assert.deepEqual(preview(),original);assert.equal(f.store.dialogRuns(f.folder,f.dialogId).length,3);
 }
});
