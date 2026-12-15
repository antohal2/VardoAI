import test from 'node:test';
import assert from 'node:assert/strict';
import {realpathSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../desktop/store.cjs';
import {createPersonal} from '../desktop/personal.mjs';
import {projects} from '../desktop/project023.cjs';
import {catalog} from '../desktop/catalog023.mjs';
import codex from '../desktop/codex-route.cjs';

test('B086: snapshot, explicit subscription, restart, refusal, rollback and old route',async t=>{
 const dir=realpathSync(mkdtempSync(join(tmpdir(),'routes024-'))),file=join(dir,'db');
 let online=true,approved=true,store,personal,request,access;
 function open(){
  store=new Store(file);
  personal=createPersonal({db:store.db,userData:dir},{lm:{models:async()=>['Qwen','text-embedding-nomic','reranker-v2','unknown']},codex:{models:async()=>online?['gpt-6.2-sol']:[]}});
  access=catalog({store,personal,revoke(){}});
  request=projects({store,personal,documents:dir,dialog:{showMessageBox:async()=>({response:Number(approved)})},parent:()=>null,refresh(){}}).request;
 }
 open();t.after(()=>{store.db.close();rmSync(dir,{recursive:true,force:true})});
 assert.deepEqual(await personal.request({action:'models',provider:'lm'}),['Qwen','unknown']);
 const lm=await personal.request({action:'connect',provider:'lm',model:'Qwen'}),remote=await personal.request({action:'connect',provider:'codex',model:'gpt-6.2-sol'});
 const e={sender:{isDestroyed:()=>false}},save=(name,folder='',connection='default')=>request(e,{action:folder?'edit':'create',name,folder,connection,description:'',instructions:''});
 const a=await save('A'),b=await save('B'),old=store.dialogState(a).activeDialogId;
 const route=p=>store.dialogRoute(p,store.createDialog(p).id).model;
 assert.equal((await request(e,{action:'options',folder:a})).inherited,true);
 approved=false;assert.equal(await save('A',a,remote),null);assert.equal(route(a),'Qwen');approved=true;
 online=false;await assert.rejects(save('A',a,remote),/недоступна/);assert.equal(route(a),'Qwen');online=true;
 await save('A',a,remote);store.db.close();open();
 assert.equal(route(a),'gpt-6.2-sol');assert.equal(route(b),'Qwen');assert.equal(personal.state().defaultId,lm);assert.equal(store.dialogRoute(a,old).model,'Qwen');
 access.set(a,remote,false);assert.throws(()=>route(a),/Недоступно/);await assert.rejects(save('A',a,remote),/Недоступно/);
 await save('A',a,lm);assert.equal(route(a),'Qwen');
});
