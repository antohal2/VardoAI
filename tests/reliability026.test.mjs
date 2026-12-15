import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../desktop/store.cjs';
import {projects} from '../desktop/project023.cjs';
import {complete,connection} from '../core/lmstudio.mjs';
import {failureCodeFor,recovery} from '../desktop/chat-recovery.mjs';

test('generation limit is scoped, explicitly authorized and preserved on legacy edits and reopen',async t=>{
 const dir=realpathSync(mkdtempSync(join(tmpdir(),'budget026-')));
 let store,service,approved=true;
 function start(){
  store=new Store(join(dir,'db'));
  service=projects({store,documents:dir,personal:{state:()=>({connections:[]})},refresh(){},parent:()=>null,
   dialog:{showMessageBox:async()=>({response:Number(approved)})}});
 }
 start();t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true})});
 const event={sender:{isDestroyed:()=>false}};
 const save=(name,folder,extra={})=>service.request(event,{action:folder?'edit':'create',name,description:'',folder,instructions:'',connection:'',...extra});
 const a=await save('a',''),b=await save('b','',{generationTokens:8192});
 assert.equal(service.budget(a),4096);
 for(const generationTokens of [0,8193,1.2,'4096',null,{},true])await assert.rejects(save('a',a,{generationTokens}));
 await assert.rejects(save('a',a,{generationTokens:8192,origin:'external'}));
 approved=false;await save('a',a,{generationTokens:1024});assert.equal(service.budget(a),4096);
 approved=true;await save('a',a,{generationTokens:2048});await save('a',a);
 store.close();start();
 assert.equal(service.budget(a),2048);assert.equal(service.budget(b),8192);
 const options=await service.request(event,{action:'options',folder:a});
 assert.equal(options.generationTokens,2048);assert.deepEqual(options.limits,[1024,2048,4096,8192]);
});
test('incomplete LM responses retain bounded reason and counts only, never raw provider data',async t=>{
 let reason,count;
 t.mock.method(global,'fetch',async(_,o)=>{
  assert.equal(JSON.parse(o.body).max_tokens,4096);
  return Response.json({usage:{completion_tokens:count},choices:[{finish_reason:reason,message:{role:'assistant',content:'SECRET'}}]});
 });
 for(const [input,n,expected] of [['length',4096,'length'],['length',25,'length'],['content_filter',10,'content_filter'],[null,0,'missing'],['SECRET','SECRET','unknown'],['error',-1,'error']]){
  reason=input;count=n;
  await assert.rejects(complete(connection('local'),[],[],undefined,undefined,{maxTokens:4096}),err=>{
   const code=failureCodeFor(err),info=recovery(code);
   assert.equal(err.code,'STREAM_INCOMPLETE');assert.equal(info.finishReason,expected);
   assert.equal(info.message.includes('Достигнут лимит генерации'),n===4096);
   assert(!JSON.stringify([err.message,info,code]).includes('SECRET'));
   return true;
  });
 }
 assert.equal(recovery('STREAM_INCOMPLETE').category,'incomplete');
 assert(!recovery('STREAM_INCOMPLETE:SECRET:2048:2048').message.includes('SECRET'));
});

import {checkChatScope} from '../desktop/dialog-host.mjs';
import {mkdirSync} from 'node:fs';
import {createRunScheduler} from '../desktop/run-queue.mjs';

for(const model of ['Qwen','gpt-6.2-sol'])test('pinned chat after project navigation: '+model,async t=>{
 const root=realpathSync(mkdtempSync(join(tmpdir(),'switch026-')));
 const store=new Store(join(root,'db'));
 t.after(()=>{store.close();rmSync(root,{recursive:true,force:true})});
 const [b,a]=['b','a'].map(name=>{
  const folder=join(root,name);mkdirSync(folder);store.createProject(folder);
  if(model==='Qwen')store.setConnection(folder,model);
  else {store.addCodexConnection(folder,model);store.createDialog(folder)}
  return folder;
 });
 const scheduler=createRunScheduler({store,changed(){},isQuitting:()=>false});
 await scheduler.scoped(async()=>{
  const dialogId=store.dialogState(a).activeDialogId;
  const req={dialogId,model,file:'',prompt:'probe'};
  const id=store.beginDialogRun(a,req),route=store.runRoute(id);
  const ac=new AbortController();
  scheduler.activate({id,ac});
  try{
   await scheduler.start();
   const selected=p=>{if(store.state().folder!==p)throw Error('selection')};
   const check=extra=>{
    scheduler.fresh();
    checkChatScope({store,selected,folder:a,id,route,req,chatOnly:true,prepared:true,...extra});
   };
   check({prepared:false});
   store.select(b);
   for(const extra of [{prepared:false},{ticket:{}},{studying:true},{planOnly:true},{chatOnly:false},{req:{...req,attachmentText:'private'}}])
    assert.throws(()=>check(extra),/selection/);
   assert.throws(()=>check({route:{...route,model:'other'}}),/STALE_DIALOG/);
   check();store.update(id,'Завершено','reply');
   assert.equal(store.state().folder,b);
   assert.equal(store.state().runs.length,0);
   assert.equal(store.dialogRuns(a,dialogId)[0].result,'reply');
   store.bump(a,'capabilityEpoch');
   assert.throws(()=>check(),{code:'STALE_SCOPE'});
   ac.abort();assert.throws(()=>check(),{code:'CANCELLED'});
  }finally{scheduler.finish()}
 })();
});
