import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {Store} from '../desktop/store.cjs';
import {createFilesService} from '../core/files.mjs';
import {createToolBroker} from '../core/broker.mjs';
import {makeRun} from '../core/contracts.mjs';
function sources(t,lines){
 const temp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'plan027-'))),folder=path.join(temp,'project');
 fs.mkdirSync(folder);let store=new Store(path.join(temp,'db'));
 t.after(()=>{store.close();fs.rmSync(temp,{recursive:true,force:true})});
 store.createProject(folder);store.select(folder);store.setMode(folder,'autonomous');
 for(const [i,name] of ['one.md','two.txt'].entries()){
  fs.writeFileSync(path.join(folder,name),lines[i]);store.addSource(folder,folder,name);
 }

 const project=()=>store.project(folder),currentEpochs=()=>store.epochs(folder);
 async function files(request,guard,ops){
  const runId=store.begin('test','Files v1','',folder),signal=new AbortController().signal;
  const snapshot=makeRun({runId,projectId:folder,model:'Files v1',connectionId:'files',...currentEpochs()});
  const broker=createToolBroker({snapshot,signal,currentEpochs,policy:ops?.policy??(()=>store.policy(folder)),journal:m=>store.record(m.runId,'v1:'+m.kind,JSON.stringify(m)),approve:async()=>true});
  guard?.();return {ok:true,runId,...await createFilesService({broker,signal,currentEpochs,projectId:folder,projectContext:project}).execute(request,false,()=>ops?.before(runId))};
 }
 return {folder,store,project,files,currentEpochs,reopen(){store.close();store=new Store(path.join(temp,'db'));return {store,steps:createSteps(store)}}};
}

import {createSteps} from '../desktop/steps026.cjs';
export async function documentStep(t,lines=['Оплата: 100 ₽','Оплата: 100 ₽']){
 const f=sources(t,lines),{store,folder}=f;
 const {pinSource}=await import('../core/plan-sources.cjs');
 const refs=[];for(const row of f.project().sources)refs.push(await pinSource(row.id,f));
 store.setConnection(folder,'synthetic');const dialogId=store.dialogState(folder).activeDialogId;
 const run=prompt=>store.beginDialogRun(folder,{dialogId,model:'synthetic',file:'',prompt});
 const service=createSteps(store),id=run('goal');store.update(id,'Завершено','1. test | ok');service.tag(id,folder);
 const cmd=(op,rev,body)=>service.command(folder,{id,rev,op,body});
 cmd('save',0,{goal:'test',steps:[{action:'read',expected:'compare',kind:'documents',sources:refs,comparison:{field:'Оплата',type:'amount'}}]});cmd('approve',1);
 const ticket=cmd('start',2),attempt=run(ticket.prompt);service.link(ticket,attempt);
 const options={folder,id:attempt,model:'synthetic',step:ticket.input,projectContext:f.project,signal:new AbortController().signal,
  epochs:f.currentEpochs(),currentEpochs:f.currentEpochs,policy:()=>store.policy(folder),journal:m=>store.record(m.runId,'v1:'+m.kind,JSON.stringify(m)),check:()=>service.check(ticket)};
 return {...f,refs,id,options,cmd,attempt,service,ticket};
}
