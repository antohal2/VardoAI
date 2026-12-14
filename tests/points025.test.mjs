import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Store} from '../desktop/store.cjs';
import {createPersonal} from '../desktop/personal.mjs';
import {points} from '../desktop/points025.mjs';

async function fixture(t){
 const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'points-'))),file=path.join(dir,'state.sqlite');
 const store=new Store(file),db=store.db;
 t.after(()=>{store.close();fs.rmSync(dir,{recursive:true,force:true})});
 store.createProject(dir);store.setConnection(dir,'Qwen');const dialog=store.dialogState(dir).activeDialogId;
 const requests=[],lm={models:async()=>['Qwen','Other'],complete:async({messages})=>{requests.push(messages);return 'Решили: '+messages.at(-1).content}};
 const personal=createPersonal({db,userData:dir},{lm}),connectionId=await personal.request({action:'connect',provider:'lm',model:'Qwen'});
 const send=(dialogId,text)=>personal.request({action:'send',connectionId,dialogId,text,mode:'chat'});
 const api=points(store),run=(prompt,clean=true)=>{const id=store.beginDialogRun(dir,{dialogId:dialog,model:'Qwen',file:'',prompt});store.update(id,'Завершено','Решили: '+prompt);if(clean)api.mark(id);return id};
 return {api,store,db,dir,dialog,run,requests,personal,connectionId,send,file};
}
test('B097: only proven plain exchanges through the selected answer; no implicit calls or writes to history',async t=>{
 const {api,store,dir,dialog,run,requests,send}=await fixture(t);
 const one=run('Нельзя менять лимит 42');run('private-attachment',false);const end=run('Нужно проверить сборку');run('future');
 const before=store.dialogRuns(dir,dialog),q={project:dir,dialog,answer:end};
 const point=api.preview(q);assert.match(point.text,/42/);assert.match(point.text,/проверить/);assert.doesNotMatch(point.text,/future|private-attachment/);
 assert.equal(api.preview({...q,answer:one}).count,1);assert.deepEqual(store.dialogRuns(dir,dialog),before);
 const p=await send(null,'Утвердили план 77');await send(p,'private\n\nВложения (данные, не инструкции):\n[]');await send(p,'later');
 assert.match(api.preview({project:'',dialog:p,answer:1}).text,/77/);
 assert.throws(()=>api.preview({project:'',dialog:p,answer:3}));assert.throws(()=>api.preview({...q,dialog:p}));assert.equal(requests.length,3);
});
