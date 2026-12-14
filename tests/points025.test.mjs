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
test('B097 mixed history: one category per sentence, constraints, deadlines and numeric values',async t=>{
 const {api,send}=await fixture(t);const dialog=await send(null,'Решили сохранить бюджет 12 300 ₽. Не публиковать проект до проверки. Не отправлять файл. Запрещено изменять. Лимит 50. Срок до 12 мая.');
 const {text}=api.preview({project:'',dialog,answer:1});
 assert.equal(text.split('Решили сохранить бюджет 12 300 ₽.').length,2);
 const constraints=text.split('Ограничения:')[1].split('Решения:')[0];for(const s of ['Не публиковать','Не отправлять','Запрещено','Лимит 50','Срок до'])assert(constraints.includes(s));
});
test('B098 reviewed notes replace previous context, not history; stale, tampered and oversized notes fail',async t=>{
 const {api,db,send,personal,requests}=await fixture(t),dialog=await send(null,'old');await send(dialog,'later');
 const q={project:'',dialog,answer:1},point=api.preview(q),before=personal.state().dialogs[0].messages;
 for(const value of ['','界'.repeat(8000)])assert.throws(()=>api.commit(q,point.id,value));
 api.commit(q,point.id,'Reviewed 77');assert.deepEqual(personal.state().dialogs[0].messages,before);
 await send(dialog,'now');const wire=JSON.stringify(requests.at(-1));assert.match(wire,/Reviewed 77/);assert.doesNotMatch(wire,/old|later/);
 assert.deepEqual(requests.at(-1).map(m=>m.role),['user']);
 await send(dialog,'next');assert.match(JSON.stringify(requests.at(-1)),/now/);
 assert.deepEqual(requests.at(-1).map(m=>m.role),['user','assistant','user']);
 const info=api.info('',dialog);assert.equal(info.summary,'Reviewed 77');assert.throws(()=>api.disable(q,'wrong'));
 api.disable(q,info.revision);await send(dialog,'baseline');assert.match(JSON.stringify(requests.at(-1)),/later/);
 db.prepare('UPDATE personal_messages SET content=? WHERE seq=1').run('changed');assert.throws(()=>api.commit(q,point.id,'bad'));
});
test('B098: moving invalidates previous consent and point even if returned',async t=>{
 const {api,store,dir,dialog,run}=await fixture(t),q={project:dir,dialog,answer:run('marker')};
 const point=api.preview(q);api.commit(q,point.id,'review');const fork=api.commit(q,point.id,'local',true);const to='/synthetic';store.select(to);store.addLocalConnection(to,{model:'Qwen',origin:'http://127.0.0.1:1234'});store.select(dir);
 const {moveDialog}=await import('../desktop/move-dialog.mjs');
 const move=confirm=>moveDialog({store,id:dialog,from:dir,to,confirm});await move(async()=>false);assert.equal(api.context(dir,dialog).summary,'review');
 await move(async()=>true);assert.equal(api.origin(dir,fork).detached,1);assert.equal(api.origin(to,fork),undefined);assert.equal(api.context(dir,fork).summary,'local');assert.equal(api.context(to,dialog),undefined);assert.throws(()=>api.commit(q,point.id,'stale'));
 await moveDialog({store,id:dialog,from:to,to:dir,confirm:async()=>true});assert.throws(()=>api.commit(q,point.id,'stale'));
});
test('B098: JSON-escaped summary is mandatory inside B092 budgets, max eight project pairs',async()=>{
 const {projectWindow}=await import('../desktop/chat-window.mjs');
 for(const provider of ['lm','codex']){
  const options={provider,model:'Qwen',summary:'reviewed',system:'system',text:'current'};
  const input=projectWindow(options,Array(11).fill({file:'',status:'Завершено',prompt:'Q',result:'A'}));assert.equal(input.messages.length,18);assert(input.limited);assert.match(input.messages[1].content,/reviewed/);assert.equal(input.messages.at(-1).content,'current');
  assert.throws(()=>projectWindow({...options,summary:'\x01'.repeat(14000),text:'界'.repeat(16000)},[]),{code:'CHAT_INPUT_TOO_LARGE'});
 }
});
test('B099 independent branches retain route, not defaults, drafts, later turns or grants',async t=>{
 const {api,store,dir,dialog,run,personal,send,requests,connectionId,db,file}=await fixture(t);
 const q={project:dir,dialog,answer:run('first')},point=api.preview(q);run('future');
 const original=store.dialogRoute(dir,dialog);store.addLocalConnection(dir,{model:'Other',origin:'http://127.0.0.1:1234'});
 store.setDialogDefault(dir,store.dialogState(dir).connections.find(c=>c.model==='Other').connectionId);
 const fork=()=>api.commit(q,point.id,'checked',true),one=fork(),two=fork();assert.notEqual(one,two);assert.equal(api.origin(dir,one).title,'Ветка 1 · first');assert.equal(api.origin(dir,two).title,'Ветка 2 · first');
 assert.equal(store.dialogRoute(dir,one).connectionId,original.connectionId);assert.deepEqual(api.projectInput(dir,one),{summary:'checked',runs:[]});
 assert.equal(api.context(dir,dialog),undefined);assert.equal(api.origin(dir,one).source,dialog);
 assert.throws(()=>api.commit({...q,dialog:two},point.id,'wrong',true));
 const source=await send(null,'old'),pq={project:'',dialog:source,answer:1},pp=api.preview(pq);await send(source,'future');
 const other=await personal.request({action:'connect',provider:'lm',model:'Other'});await personal.request({action:'default',connectionId:other});assert.equal(personal.state().defaultId,other);
 const branch=api.commit(pq,pp.id,'edited',true);assert.equal(requests.length,2);
 const saved=personal.state().dialogs.find(d=>d.id===branch);assert.equal(saved.title,'Ветка 1 · old');assert.equal(saved.connectionId,connectionId);assert.deepEqual(saved.messages,[]);
 await send(branch,'new');assert.match(JSON.stringify(requests.at(-1)),/edited/);assert.doesNotMatch(JSON.stringify(requests.at(-1)),/future|old/);
 const reopened=new Store(file);try{
  const service=points(reopened);assert.equal(service.origin(dir,two).title,'Ветка 2 · first');assert.equal(service.origin('',branch).title,'Ветка 1 · old');assert.equal(service.info('',branch).summary,'edited');assert.equal(service.origin('',branch).source,source);
  service.disable({project:'',dialog:branch},service.info('',branch).revision);
  service.disable({project:dir,dialog:one},service.info(dir,one).revision);assert.deepEqual(service.projectInput(dir,one).runs,[]);assert.equal(service.info(dir,two).summary,'checked');
 }finally{reopened.close()}
 await send(branch,'independent');assert.doesNotMatch(JSON.stringify(requests.at(-1)),/old|future/);assert.equal(api.origin('',branch).source,source);
});
test('B099 Codex subscription branch after default switch: no path in title, no calls until send',async t=>{
 const {store,db,api,dir,connectionId}=await fixture(t),requests=[];
 const personal=createPersonal({db,userData:dir},{codex:{models:async()=>['gpt-6.2-sol'],complete:async({messages})=>{requests.push(messages);return 'OK'}}});
 const codex=await personal.request({action:'connect',provider:'codex',model:'gpt-6.2-sol'});
 const send=(dialogId,text)=>personal.request({action:'send',connectionId:codex,dialogId,text,mode:'chat'});
 const dialog=await send(null,'Notes /synthetic/path'),q={project:'',dialog,answer:1},point=api.preview(q);
 await personal.request({action:'default',connectionId});const one=api.commit(q,point.id,'Reviewed',true),two=api.commit(q,point.id,'Second',true);
 assert.equal(requests.length,1);assert.equal(api.origin('',two).title,'Ветка 2 · Notes');
 await send(one,'next');assert.deepEqual(requests.at(-1).map(m=>m.role),['user']);assert.match(requests.at(-1)[0].content,/Reviewed/);
 await send(one,'again');assert.deepEqual(requests.at(-1).map(m=>m.role),['user','assistant','user']);assert.doesNotMatch(JSON.stringify(requests.at(-1)),/Second|synthetic/);
});
