import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createQuickAccess,CHOICES,KEY} from '../desktop/quick-access.cjs';
function fixture(saved){
 const db=new DatabaseSync(':memory:');db.exec('create table preferences(key text primary key,value integer)');if(saved!==undefined)db.prepare('insert into preferences values(?,?)').run(KEY,saved);
 const calls=[],registrations=new Map(),busy=new Set();let callbacks=0,stopping=false,registrationError=false;
 const store={db,transaction(fn){db.exec('begin');try{fn();db.exec('commit')}catch(e){db.exec('rollback');throw e}}};
 const shortcuts={isRegistered:k=>registrations.has(k),register(k,f){calls.push(['register',k]);if(registrationError)throw Error('OS fault');if(busy.has(k)||registrations.has(k))return false;registrations.set(k,f);return true},unregister(k){calls.push(['unregister',k]);registrations.delete(k)}};
 let now=100;const scheduled=new Map();let sequence=0;
 const timers={setTimeout(fn,ms){const id=++sequence;scheduled.set(id,{fn,at:now+ms});return id},clearTimeout:id=>scheduled.delete(id)};
 const manager=createQuickAccess({store,shortcuts,activate:()=>callbacks++,isQuitting:()=>stopping,clock:()=>now,timers,timeoutMs:1000});
 return {db,manager,store,calls,registrations,busy,shortcuts,get callbacks(){return callbacks},set stopping(v){stopping=v},set registrationError(v){registrationError=v},saved:()=>db.prepare('select value from preferences where key=?').get(KEY)?.value,advance(ms){now+=ms;for(const [id,t]of scheduled)if(t.at<=now){scheduled.delete(id);t.fn()}}};
}
const key=id=>CHOICES[id].accelerator;
function verified(f,id){const t=f.manager.set(id).verification;assert.ok(t);f.registrations.get(key(id))();return f.manager.confirm(t.token)}
test('legacy default read is non-mutating; repeat/idempotence has exactly one callback',()=>{
 const f=fixture();assert.equal(f.manager.start().activeId,0);assert.equal(f.saved(),undefined);f.manager.start();assert.equal(f.calls.length,1);f.registrations.get(key(0))();assert.equal(f.callbacks,1);f.manager.stop();assert.equal(f.registrations.size,0);
});
test('backend callback then explicit confirmation before durable commit (synthetic fixture)',()=>{
 const f=fixture();f.manager.start();const stale=f.registrations.get(key(0));const transaction=f.store.transaction;
 f.store.transaction=fn=>{assert.ok(f.registrations.has(key(0)));assert.ok(f.registrations.has(key(2)));transaction(fn)};
 const t=f.manager.set(2).verification;assert.equal(f.saved(),undefined);assert.equal(f.manager.snapshot().activeId,0);assert.throws(()=>f.manager.confirm(t.token),/NOT_RECEIVED/);
 f.registrations.get(key(2))();assert.equal(f.callbacks,0);assert.equal(f.saved(),undefined);assert.equal(f.manager.snapshot().verification.phase,'received');
 const s=f.manager.confirm(t.token);assert.equal(s.savedId,2);assert.equal(s.activeId,2);assert.equal(f.saved(),2);assert.ok(!f.registrations.has(key(0)));stale();assert.equal(f.callbacks,0);f.registrations.get(key(2))();assert.equal(f.callbacks,1);
 f.manager.stop();const restarted=createQuickAccess({store:f.store,shortcuts:f.shortcuts,activate:()=>{}});assert.equal(restarted.start().activeId,2);assert.equal(restarted.snapshot().verification,null);restarted.stop();
});
test('new conflict and registration exception leave old registration and disk unchanged',()=>{
 const f=fixture(1);f.manager.start();f.busy.add(key(2));assert.equal(f.manager.set(2).issue,'conflict');assert.equal(f.saved(),1);assert.equal(f.manager.snapshot().activeId,1);assert.equal(f.calls.filter(c=>c[0]==='unregister').length,0);
 f.registrationError=true;assert.equal(f.manager.set(3).issue,'registration_failed');assert.equal(f.saved(),1);f.registrations.get(key(1))();assert.equal(f.callbacks,1);
});
test('startup conflict preserves disk and can recover by explicit retry or alternate',()=>{
 const f=fixture(2);f.busy.add(key(2));const s=f.manager.start();assert.equal(s.activeId,null);assert.equal(s.savedId,2);assert.equal(s.issue,'conflict');assert.equal(f.saved(),2);f.busy.clear();assert.equal(verified(f,2).activeId,2);assert.equal(f.saved(),2);f.manager.stop();
});
test('SQLite write failure releases candidate only and rolls back disk',()=>{
 const f=fixture(1);f.manager.start();f.db.exec("create trigger fail before insert on preferences begin select raise(abort,'Synthetic disk fault'); end");
 const s=verified(f,3);assert.equal(s.issue,'save_failed');assert.equal(s.activeId,1);assert.equal(f.saved(),1);assert.deepEqual([...f.registrations.keys()],[key(1)]);f.db.exec('drop trigger fail');assert.equal(verified(f,3).activeId,3);f.manager.stop();
});
test('commit failure after SQL insert rolls back and never releases old',()=>{
 const f=fixture(1);f.manager.start();f.store.transaction=fn=>{f.db.exec('begin');try{fn();throw Error('commit fault')}finally{f.db.exec('rollback')}};
 assert.equal(verified(f,2).issue,'save_failed');assert.equal(f.saved(),1);assert.deepEqual([...f.registrations.keys()],[key(1)]);f.manager.stop();
});
test('only owned registrations released; foreign callbacks never adopted',()=>{
 const f=fixture();f.registrations.set(key(0),()=>{});assert.equal(f.manager.start().issue,'conflict');assert.equal(verified(f,3).activeId,3);f.manager.stop();assert.deepEqual([...f.registrations.keys()],[key(0)]);
});
test('full argument validation; stopped/quit deny registration and late activation',()=>{
 const f=fixture();f.manager.start();const cb=f.registrations.get(key(0));for(const args of [[],[1,2],['1'],[{}],[-1],[4],[NaN],[null]])assert.throws(()=>f.manager.set(...args),/INVALID_QUICK_ACCESS/);
 assert.equal(f.calls.length,1);f.stopping=true;cb();assert.equal(f.callbacks,0);assert.throws(()=>f.manager.set(2),/STOPPED/);f.manager.stop();f.stopping=false;cb();assert.equal(f.callbacks,0);assert.throws(()=>f.manager.set(1),/STOPPED/);assert.equal(f.saved(),undefined);
});
test('malformed stored value does not seize default or overwrite evidence',()=>{
 const f=fixture(400);assert.equal(f.manager.start().issue,'invalid_saved');assert.equal(f.manager.snapshot().savedId,null);assert.equal(f.calls.length,0);assert.equal(f.saved(),400);assert.equal(verified(f,0).activeId,0);assert.equal(f.saved(),0);f.manager.stop();
});
test('late callback from an older registration stays inert after returning to the same ID',()=>{
 const f=fixture();f.manager.start();const stale=f.registrations.get(key(0));verified(f,2);verified(f,0);stale();assert.equal(f.callbacks,0);f.registrations.get(key(0))();assert.equal(f.callbacks,1);f.manager.stop();
});
test('readback mismatch rolls back preference and preserves the old callback',()=>{
 const f=fixture(1);f.manager.start();f.db.exec("create trigger corrupt after insert on preferences begin update preferences set value=3 where key=NEW.key; end");
 const s=verified(f,2);assert.equal(s.issue,'save_failed');assert.equal(s.activeId,1);assert.equal(f.saved(),1);assert.deepEqual([...f.registrations.keys()],[key(1)]);f.manager.stop();
});
test('silent registration under a competing owner expires without replacing the old shortcut',()=>{
 const f=fixture(1);f.manager.start();const t=f.manager.set(2).verification;assert.equal(f.saved(),1);f.registrations.get(key(1))();assert.equal(f.callbacks,1);f.advance(1000);
 assert.equal(f.manager.snapshot().issue,'verification_timeout');assert.equal(f.manager.snapshot().activeId,1);assert.equal(f.saved(),1);assert.deepEqual([...f.registrations.keys()],[key(1)]);assert.throws(()=>f.manager.confirm(t.token),/VERIFICATION/);f.manager.stop();
});
test('shared delivery does not auto-save; user can reject and keep old registration',()=>{
 const f=fixture(1);f.manager.start();const t=f.manager.set(2).verification;f.registrations.get(key(2))();f.registrations.get(key(2))();assert.equal(f.callbacks,0);assert.equal(f.saved(),1);f.manager.cancel(t.token);assert.equal(f.manager.snapshot().activeId,1);assert.deepEqual([...f.registrations.keys()],[key(1)]);assert.throws(()=>f.manager.confirm(t.token),/VERIFICATION/);f.manager.stop();
});
test('confirmation binds exact current attempt and validates full args; received trial also expires',()=>{
 const f=fixture(1);f.manager.start();const old=f.manager.set(2).verification.token;f.registrations.get(key(2))();const t=f.manager.set(3).verification;
 for(const args of [[],[old],[t.token,'extra'],[{}]])assert.throws(()=>f.manager.confirm(...args),/VERIFICATION/);
 f.registrations.get(key(3))();f.advance(1000);assert.equal(f.saved(),1);assert.equal(f.manager.snapshot().verification,null);assert.throws(()=>f.manager.confirm(t.token),/VERIFICATION/);f.manager.stop();
});
test('shutdown cancels pending trial and disables all queued callbacks without persisting',()=>{
 const f=fixture(1);f.manager.start();const t=f.manager.set(2).verification,cb=f.registrations.get(key(2));f.manager.stop();cb();f.advance(1000);assert.equal(f.callbacks,0);assert.equal(f.saved(),1);assert.equal(f.registrations.size,0);assert.throws(()=>f.manager.confirm(t.token),/STOPPED/);
});
test('testing the installed ID consumes only test input and does not duplicate registration',()=>{
 const f=fixture(1);f.manager.start();const t=f.manager.set(1).verification;assert.equal(f.calls.length,1);f.registrations.get(key(1))();assert.equal(f.callbacks,0);f.manager.cancel(t.token);f.registrations.get(key(1))();assert.equal(f.callbacks,1);assert.equal(f.saved(),1);f.manager.stop();
});
