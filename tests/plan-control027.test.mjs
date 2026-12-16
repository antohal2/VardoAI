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
  assert.equal(result.pos,count);assert.equal(calls,count);assert.deepEqual(f.store.policy(f.folder),policy);
 }
});
test('expiry blocks dispatch and retry counts survive reopening',t=>{
 const f=fixture(t);f.ready('rules');const first=f.cmd('start');f.tick(120000);
 assert.throws(()=>f.steps.check(first));f.reopen();f.cmd('start');f.reopen();assert.throws(()=>f.cmd('start'),/попытки/);
});