// Explicit acceptance probes only. Never read an existing user profile.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import {Store} from '../desktop/store.cjs';
import {createSteps} from '../desktop/steps026.cjs';
import {createDraftSession} from '../desktop/draft-session.cjs';
import {withLocalLMRoute,connection,complete} from '../core/lmstudio.mjs';
import {fitPlan,planWindow,checkWindow} from '../core/plan-context.mjs';
const root=fs.mkdtempSync('/private/tmp/vardo-matrix-'),folder=root+'/A',file=root+'/db';
fs.mkdirSync(folder);
const model=process.argv[2];
function seed(StoreClass,service,drafts){
 const store=new StoreClass(file);store.createProject(folder);store.setConnection(folder,model||'fixture');
 store.setPolicy(folder,{scope:'project',project:folder,resource:'',tool:'text_summarize',decision:'deny'});
 const dialogId=store.dialogState(folder).activeDialogId;
 const run=prompt=>store.beginDialogRun(folder,{dialogId,model:model||'fixture',prompt,file:''});
 const id=run('synthetic');store.update(id,'Завершено','1. Reply with exactly VARDO027 | VARDO027'+(model?'':'\n2. Repeat | marker'));
 const steps=service(store);steps.tag(id,folder);
 const action=(op,body)=>steps.command(folder,{id,op,body,rev:steps.command(folder,{id,op:'view'}).rev});
 action('save',action('view').body);action('approve');
 const ticket=action('start'),attempt=run(ticket.prompt);steps.link(ticket,attempt);
 drafts({db:store.db}).update(folder,dialogId,{revision:0,patch:{prompt:'unsent'}});
 return {id,dialogId,store,steps,action,run,ticket,attempt};
}
if(!model){
 const archive=execFileSync('git',['archive','1ebb7bebf823be6feb406c1cec4523d39786dd50','desktop','core'],{maxBuffer:32*1024*1024});
 execFileSync('tar',['-xf','-','-C',root],{input:archive});
 const old=createRequire(root+'/desktop/test.cjs');
 const {store,steps,action,run,ticket,attempt,id,dialogId}=seed(old('./store.cjs').Store,old('./steps026.cjs').createSteps,old('./draft-session.cjs').createDraftSession);
 store.update(attempt,'Завершено','VARDO027');steps.finish(ticket,true);action('accept');
 const second=action('start');steps.link(second,run(second.prompt));const policy=store.policy(folder);store.close();
 fs.copyFileSync(file,file+'.copy');const migrated=new Store(file+'.copy');
 const p=createSteps(migrated).command(folder,{id,op:'view'});
 assert.equal(p.state,'interrupted');assert.equal(p.pos,1);assert.deepEqual(p.outputs,['VARDO027']);
 assert.equal(createDraftSession({db:migrated.db}).read(folder,dialogId).prompt,'unsent');
 assert.deepEqual(migrated.policy(folder),policy);assert.equal(migrated.dialogRuns(folder,dialogId).length,3);
 migrated.close();
 // Restore a closed 0.2.6 backup to a fresh location, never downgrade the migrated database.
 const restoredPath=file+'.restored';
 fs.copyFileSync(file,restoredPath,fs.constants.COPYFILE_EXCL);
 const restored=new (old('./store.cjs').Store)(restoredPath);
 try{
  assert.equal(restored.dialogState(folder).activeDialogId,dialogId);
  assert.deepEqual(restored.policy(folder),policy);
  assert.equal(restored.dialogRuns(folder,dialogId).length,3);
  assert.equal(old('./draft-session.cjs').createDraftSession({db:restored.db}).read(folder,dialogId).prompt,'unsent');
  const previous=old('./steps026.cjs').createSteps(restored).command(folder,{id,op:'view'});
  assert.equal(previous.pos,1);assert.deepEqual(previous.outputs,['VARDO027']);
 }finally{restored.close()}
 console.log({root,migration:p.state,accepted:p.pos,restored026:true});
}else{
 const {store,steps,action,ticket,attempt}=seed(Store,createSteps,createDraftSession);
 const {origin,connectionId}=ticket.route,signal=AbortSignal.timeout(90000),maxTokens=1024;
 await withLocalLMRoute({origin,connectionId,model},async()=>{
  const contextLength=await planWindow({model,signal});
  const ctx=fitPlan({model,text:ticket.text,maxTokens,contextLength});
  const {content}=await complete(connection(model),ctx.messages,[],signal,undefined,{maxTokens,authorizeSend:async send=>{
   checkWindow(ctx.usage.input,maxTokens,await planWindow({model,signal}));steps.dispatch(ticket,attempt,'answer');return send();
  }});
  steps.received(ticket,attempt,'answer');assert.match(content,/VARDO027/);
  steps.recordUsage(ticket,attempt,ctx.usage);store.update(attempt,'Завершено',content);steps.finish(ticket,true);
  const p=action('accept');assert.equal(p.state,'done');assert.equal(p.goalState,'accepted');assert.equal(p.evidence[0].dataCheck,'unchecked');console.log({root,model,origin,contextLength,attempt,accepted:p.pos});
 });store.close();
}
