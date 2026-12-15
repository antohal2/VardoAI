import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {Store} from '../desktop/store.cjs';

import {moveDialog} from '../desktop/move-dialog.mjs';
function fixture(t) {
 const dir=mkdtempSync(join(process.env.TMPDIR,'move-dialog-')),file=join(dir,'db');
 const store=new Store(file);t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
 for(const p of ['/A','/B']) {store.select(p);store.addLocalConnection(p,{model:'local',origin:p==='/A'?'http://127.0.0.1:1234':'http://127.0.0.1:1235'});}
 store.select('/A');const d=store.createDialog('/A');
 return {store,file,id:d.id,from:'/A',to:'/B'};
}
function history(f) {const id=f.store.beginDialogRun('/A',{dialogId:f.id,prompt:'Synthetic safe question',model:'local',file:''});f.store.update(id,'Завершено','Synthetic safe answer');return id;}
const state=s=>JSON.stringify(s.db.prepare('select name,sql from sqlite_schema order by name').all())+JSON.stringify(['dialogs','runs','events','run_dialog_bindings','dialog_selection','epochs'].map(n=>s.db.prepare(`select * from ${n} order by rowid`).all()));
const code=c=>e=>e.code===c;
test('move backend export exists',()=>assert.equal(typeof moveDialog,'function'));
test('move retains stable identity, full text history and exact journal; routes use target only',async t=>{
 const f=fixture(t),r=history(f),before=f.store.db.prepare('select * from events where run=?').all(r);
 f.store.setPreference('historyLimit',1);history(f);
 const result=await moveDialog({...f,confirm:async detail=>{for(const text of ['/A','/B','local','История','память','секреты','файлы'])assert.ok(detail.includes(text));return true;}});
 assert.equal(result.ok,true);assert.equal(result.historyCount,2);assert.equal(result.id,f.id);
 assert.equal(f.store.dialogState('/A').dialogs.length,0);assert.equal(f.store.dialogState('/A').activeDialogId,null);
 assert.equal(f.store.dialogState('/B').dialogs.length,1);assert.equal(f.store.dialogState('/B').activeDialogId,f.id);
 assert.equal(f.store.db.prepare('select count(*) n from runs where folder=?').get('/B').n,2);
 assert.equal(f.store.runRoute(r).connectionId,f.store.dialogRoute('/B',f.id).connectionId);
 assert.notEqual(f.store.runRoute(r).origin,'http://127.0.0.1:1234');
 assert.deepEqual(f.store.db.prepare('select * from events where run=? and type<>?').all(r,'move:Receipt'),before);
 const other=new Store(f.file);try {assert.equal(other.dialogState('/B').dialogs[0].id,f.id);assert.equal(other.dialogRuns('/B',f.id)[0].result,'Synthetic safe answer');}finally{other.close();}
 assert.throws(()=>f.store.db.prepare('update dialogs set project=? where id=?').run('/A',f.id),/IMMUTABLE/);
 assert.throws(()=>f.store.db.prepare('update run_dialog_bindings set model=? where run=?').run('bad',r),/IMMUTABLE/);
});
test('cancel and non-boolean confirmation leave byte-equivalent logical state',async t=>{
 const f=fixture(t);history(f);const before=state(f.store);
 for(const answer of [false,undefined,1,'true'])assert.deepEqual(await moveDialog({...f,confirm:async()=>answer}),{ok:false,code:'MOVE_CANCELLED'});
 assert.equal(state(f.store),before);
});
test('confirmation exceptions leave state untouched',async t=>{const f=fixture(t),before=state(f.store);await assert.rejects(moveDialog({...f,confirm:async()=>{throw Error('native closed');}}),/native closed/);assert.equal(state(f.store),before);});
for(const mutation of ['epochs','history','default','privacy','selection'])test(`rejects stale confirmation after ${mutation} change`,async t=>{
 const f=fixture(t);const r=history(f);
 await assert.rejects(moveDialog({...f,confirm:async()=>{
  if(mutation==='epochs')f.store.bump('/A','capabilityEpoch');
  if(mutation==='history')f.store.update(r,'Завершено','Changed while confirming');
  if(mutation==='default')f.store.addLocalConnection('/B',{model:'new',origin:'http://127.0.0.1:1236'});
  if(mutation==='privacy')f.store.db.prepare('insert into privacy_policy values(?,?,?,?)').run('/A',1,7,1);
  if(mutation==='selection')f.store.createDialog('/A');
  return true;
 }}),code('MOVE_STALE'));
 assert.equal(f.store.dialogState('/A').dialogs.some(d=>d.id===f.id),true);
});
for(const status of ['Выполняется','В очереди','Ожидает подтверждения','Останавливается'])test(`active ${status} blocks without prompting`,async t=>{
 const f=fixture(t);const r=history(f);f.store.update(r,status,'');let prompts=0;
 await assert.rejects(moveDialog({...f,confirm:async()=>{prompts++;return true;}}),code('MOVE_ACTIVE'));assert.equal(prompts,0);
});
for(const kind of ['file','receipt','unknown-event','unknown-status'])test(`restricted ${kind} blocks whole history without leaking or deleting receipt`,async t=>{
 const f=fixture(t),r=history(f);
 if(kind==='file')f.store.db.prepare('update runs set file=? where id=?').run('private.md',r);
 if(kind==='receipt')f.store.record(r,'v1:Receipt','{"secret":"fixture"}');
 if(kind==='unknown-event')f.store.record(r,'future:context','fixture');
 if(kind==='unknown-status')f.store.update(r,'Нужна проверка результата','fixture');
 const before=state(f.store);await assert.rejects(moveDialog({...f,confirm:async()=>assert.fail('must not prompt')}),code('MOVE_RESTRICTED'));assert.equal(state(f.store),before);
});
test('local-only source cannot be moved to a cloud default',async t=>{
 const f=fixture(t);history(f);f.store.addCodexConnection('/B','gpt-6.2-sol');f.store.db.prepare('insert into privacy_policy values(?,?,?,?)').run('/A',1,0,1);
 await assert.rejects(moveDialog({...f,confirm:async()=>assert.fail('must not prompt')}),code('MOVE_RESTRICTED'));
});
test('failed write rolls back dialog, history, epochs, selection and immutable guards',async t=>{
 const f=fixture(t);history(f);f.store.db.exec("create trigger move_fault before update on runs begin select raise(abort,'synthetic move failure'); end");
 const before=state(f.store);await assert.rejects(moveDialog({...f,confirm:async()=>true}),/synthetic move failure/);assert.equal(state(f.store),before);
});
test('competing confirmations produce exactly one move, and moving back preserves a single dialog',async t=>{
 const f=fixture(t);history(f);let release;const gate=new Promise(r=>release=r);
 const first=moveDialog({...f,confirm:async()=>{await gate;return true;}});
 await moveDialog({...f,confirm:async()=>true});release();await assert.rejects(first,code('MOVE_STALE'));
 await moveDialog({...f,from:'/B',to:'/A',confirm:async()=>true});assert.equal(f.store.dialogState('/A').dialogs.length,1);assert.equal(f.store.dialogState('/B').dialogs.length,0);
 assert.equal(f.store.db.prepare('select count(*) n from runs').get().n,1);
});
test('extra binding context is not silently allowed to travel with text',async t=>{
 const f=fixture(t),r=history(f);const e=f.store.db.prepare('select detail from events where run=?').get(r);
 f.store.db.prepare('update events set detail=? where run=?').run(JSON.stringify({...JSON.parse(e.detail),context:'private synthetic context'}),r);
 await assert.rejects(moveDialog({...f,confirm:async()=>true}),code('MOVE_RESTRICTED'));
});
test('fabricated move audit is not interpreted as portable history',async t=>{
 const f=fixture(t),r=history(f);f.store.record(r,'move:Receipt','{"secret":"fixture"}');
 await assert.rejects(moveDialog({...f,confirm:async()=>true}),code('MOVE_RESTRICTED'));
});
test('empty dialog receipt persists and source context resources are unchanged',async t=>{
 const f=fixture(t),before=[f.store.project('/A'),f.store.project('/B'),f.store.policy('/A'),f.store.policy('/B')];
 const result=await moveDialog({...f,confirm:async()=>true});assert.equal(result.historyCount,0);
 const row=f.store.db.prepare('select * from move_receipts_v1 where id=?').get(result.receiptId);assert.equal(JSON.parse(row.payload).outcome,'succeeded');
 assert.deepEqual([f.store.project('/A'),f.store.project('/B'),f.store.policy('/A'),f.store.policy('/B')],before);
 assert.throws(()=>f.store.db.prepare('delete from move_receipts_v1 where id=?').run(result.receiptId),/IMMUTABLE/);
});
test('validates input and requires an existing target connection',async t=>{
 const f=fixture(t);
 for(const args of [{...f,to:'/A'},{...f,id:''},{...f,to:null},{...f,confirm:null}])await assert.rejects(moveDialog({...args,...(args.confirm===null?{}:{confirm:async()=>true})}),code('MOVE_INVALID_INPUT'));
 f.store.select('/C');await assert.rejects(moveDialog({...f,to:'/C',confirm:async()=>true}),code('MOVE_CONNECTION_REQUIRED'));
});
