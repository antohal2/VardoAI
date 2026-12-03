import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
import {RunQueue} from '../core/queue.mjs';
const require=createRequire(import.meta.url),{Store}=require('../desktop/store.cjs');
const modulePath=new URL('../core/occurrences.mjs',import.meta.url);
const at=s=>Date.parse('2026-12-'+s+'Z');
const definition=(extra={})=>({recurrence:'daily',date:null,time:'08:00',timezone:'UTC',weekdays:[],enabled:true,prompt:'SYNTHETIC local effect',connection:'lmstudio',model:'synthetic-model',tools:[],missedPolicy:'coalesce_latest',maxLateness:14400000,...extra});
async function fixture(t,{now=at('01T07:00'),d={},authorize=()=> 'allow',execute,validate}={}){
 assert.ok(fs.existsSync(modulePath),'B030 Core occurrence scheduler must exist');
 const {createOccurrenceScheduler}=await import(modulePath);
 const root=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/b030-')),file=path.join(root,'store.sqlite');
 let store=new Store(file),clock=now;
 store.createProject(root);
 const schedule=store.saveSchedule(root,{id:null,definitionRevision:null,definition:definition(d)},clock);
 const effects=path.join(root,'effects.txt');
 const queue=new RunQueue({limit:1,waitMs:1000});
 const build=()=>createOccurrenceScheduler({store,queue,clock:()=>clock,authorize,validate,execute:execute??(async({beforeDispatch,occurrence})=>{beforeDispatch();fs.appendFileSync(effects,occurrence.scheduledForUTC+'\n');return {outcome:'succeeded',result:'synthetic effect verified'};})});
 let scheduler=build();
 t.after(async()=>{await scheduler.stop();store.db.close();fs.rmSync(root,{recursive:true,force:true})});
 return {root,file,schedule,queue,effects,get store(){return store},get scheduler(){return scheduler},time:n=>clock=n,
 async restart(){await scheduler.stop();store.db.close();store=new Store(file);scheduler=build()},
 rows:()=>scheduler.occurrences(root,schedule.id),
 async tick(n){clock=n;scheduler.tick();await scheduler.settled()}};
}
test('durable unique occurrences: latest of several missed days runs once, clock rollback and restart never duplicate',async t=>{
 const f=await fixture(t);await f.tick(at('04T10:00'));
 assert.deepEqual(f.rows().map(r=>r.state),['coalesced','coalesced','coalesced','succeeded']);
 assert.equal(f.rows()[3].missedCount,3);assert.equal(fs.readFileSync(f.effects,'utf8'),'2026-12-04T08:00:00.000Z\n');
 assert.equal(f.store.db.prepare('select count(*) n from runs').get().n,1);
 f.scheduler.tick();await f.scheduler.settled();await f.restart();await f.tick(at('02T09:00'));await f.tick(at('04T10:00'));
 assert.equal(f.rows().length,4);assert.equal(fs.readFileSync(f.effects,'utf8').trim().split('\n').length,1);
 assert.equal(f.store.db.prepare('pragma quick_check').get().quick_check,'ok');
 assert.throws(()=>f.store.db.prepare('insert into schedule_occurrences select * from schedule_occurrences limit 1').run(),/UNIQUE/);
});
test('four-hour boundary inclusive; one millisecond late expired; null lateness remains runnable',async t=>{
 for(const [delta,state] of [[0,'succeeded'],[1,'skipped_expired']]){
  const f=await fixture(t);await f.tick(at('01T12:00')+delta);assert.equal(f.rows()[0].state,state);
  assert.equal(fs.existsSync(f.effects),state==='succeeded');
 }
 const f=await fixture(t,{d:{recurrence:'once',date:'2026-12-01',maxLateness:null}});await f.tick(at('20T20:00'));assert.equal(f.rows()[0].state,'succeeded');
});
test('deadline is checked after real queue wait, not just tick',async t=>{
 const f=await fixture(t);const blocker=f.queue.create({id:'synthetic-blocker'});await blocker.enter();
 f.time(at('01T11:50'));f.scheduler.tick();assert.equal(f.rows()[0].state,'queued');
 f.time(at('01T12:05'));blocker.close();await f.scheduler.settled();
 assert.equal(f.rows()[0].state,'skipped_expired');assert.equal(fs.existsSync(f.effects),false);
});
test('skip allows routine grace and rejects expired queue or missed ticks',async t=>{
 for(const [offset,state] of [[60000,'succeeded'],[60001,'skipped_expired']]){
  const f=await fixture(t,{d:{missedPolicy:'skip'}});await f.tick(at('01T08:00')+offset);assert.equal(f.rows()[0].state,state);
 }
 const f=await fixture(t,{d:{missedPolicy:'skip'}}),blocker=f.queue.create({id:'grace-blocker'});await blocker.enter();
 f.time(at('01T08:00'));f.scheduler.tick();f.time(at('01T08:01')+1);blocker.close();await f.scheduler.settled();assert.equal(f.rows()[0].state,'skipped_expired');
});
test('ask is durable without a queue slot or stored approval; restart and recheck reauthorize and recheck deadline',async t=>{
 let decision='ask',calls=0;
 const f=await fixture(t,{authorize:()=>{calls++;return decision}});await f.tick(at('01T09:00'));
 assert.equal(f.rows()[0].state,'waiting_approval');assert.equal(f.queue.state().jobs.length,0);
 const runId=f.rows()[0].runId;await f.restart();assert.equal(f.rows()[0].state,'waiting_approval');
 await f.tick(at('01T10:00'));assert.equal(fs.existsSync(f.effects),false);
 decision='allow';f.time(at('01T12:00')+1);f.scheduler.recheck(f.root,f.rows()[0].id);await f.scheduler.settled();
 assert.equal(f.rows()[0].state,'skipped_expired');assert.equal(f.rows()[0].runId,runId);assert.ok(calls>=1);assert.equal(fs.existsSync(f.effects),false);
});
test('current policy checked again after queue, disabled revision and cancellation cannot dispatch',async t=>{
 for(const change of ['deny','revision','cancel','epoch']){
  let decision='allow';const f=await fixture(t,{authorize:()=>decision}),blocker=f.queue.create({id:'hold-'+change});await blocker.enter();
  f.time(at('01T09:00'));f.scheduler.tick();
  if(change==='deny')decision='deny';
  if(change==='revision')f.store.saveSchedule(f.root,{id:f.schedule.id,definitionRevision:1,definition:definition({enabled:false})},at('01T09:01'));
  if(change==='cancel')f.scheduler.cancel(f.root,f.rows()[0].id);
  if(change==='epoch')f.store.revokeRoot(f.root,f.root);
  blocker.close();await f.scheduler.settled();assert.equal(fs.existsSync(f.effects),false,change);
  assert.ok(['denied','skipped_obsolete','cancelled','blocked_stale'].includes(f.rows()[0].state),change+': '+f.rows()[0].state);
 }
});
test('one active run per schedule; future due slots coalesce to latest pending without interrupting started work',async t=>{
 let release;const gate=new Promise(r=>release=r);let calls=0;
 const f=await fixture(t,{d:{maxLateness:null},execute:async({beforeDispatch})=>{beforeDispatch();calls++;if(calls===1)await gate;return {outcome:'succeeded'}}});
 f.time(at('01T09:00'));f.scheduler.tick();await new Promise(r=>setImmediate(r));assert.equal(calls,1);
 f.time(at('03T10:00'));f.scheduler.tick();assert.deepEqual(f.rows().map(r=>r.state),['running','coalesced','pending']);
 release();await f.scheduler.settled();assert.equal(calls,2);assert.deepEqual(f.rows().map(r=>r.state),['succeeded','coalesced','succeeded']);
});
test('latest due replaces an older queued occurrence; no stale effect after releasing queue',async t=>{
 const f=await fixture(t,{d:{maxLateness:null}}),blocker=f.queue.create({id:'hold'});await blocker.enter();
 f.time(at('01T09:00'));f.scheduler.tick();f.time(at('03T09:00'));f.scheduler.tick();blocker.close();await f.scheduler.settled();
 assert.deepEqual(f.rows().map(r=>r.state),['coalesced','coalesced','succeeded']);assert.equal(fs.readFileSync(f.effects,'utf8'),'2026-12-03T08:00:00.000Z\n');
});
test('atomic SQLite materialization failure leaves cursor and all occurrences unchanged',async t=>{
 const f=await fixture(t);f.store.db.exec("CREATE TRIGGER reject_occurrence BEFORE INSERT ON schedule_occurrences BEGIN SELECT RAISE(ABORT,'synthetic occurrence failure'); END");
 f.time(at('03T09:00'));assert.throws(()=>f.scheduler.tick(),/synthetic occurrence failure/);assert.equal(f.rows().length,0);
 f.store.db.exec('DROP TRIGGER reject_occurrence');await f.tick(at('03T09:00'));assert.deepEqual(f.rows().map(r=>r.state),['coalesced','coalesced','succeeded']);
});
test('scope isolation, edits do not replay history and malformed authorization never dispatches',async t=>{
 const f=await fixture(t,{authorize:()=>({approved:true})});await f.tick(at('01T09:00'));assert.equal(f.rows()[0].state,'denied');assert.equal(fs.existsSync(f.effects),false);
 const other=path.join(f.root,'B');fs.mkdirSync(other);f.store.createProject(other);
 assert.deepEqual(f.scheduler.occurrences(other,f.schedule.id),[]);assert.throws(()=>f.scheduler.cancel(other,f.rows()[0].id),/UNKNOWN_OCCURRENCE/);
 f.store.saveSchedule(f.root,{id:f.schedule.id,definitionRevision:1,definition:definition({time:'10:00'})},at('05T11:00'));
 await f.tick(at('05T12:00'));assert.equal(f.rows().length,1);
});
test('async preparation cannot start late; deadline does not cut off an already started run',async t=>{
 let release;let gate=new Promise(r=>release=r),f;
 f=await fixture(t,{execute:async({beforeDispatch})=>{await gate;beforeDispatch();fs.appendFileSync(f.effects,'effect\n');return {outcome:'succeeded'}}});
 f.time(at('01T11:50'));f.scheduler.tick();await new Promise(r=>setImmediate(r));assert.equal(f.rows()[0].startedAt,null);
 f.time(at('01T12:05'));release();await f.scheduler.settled();assert.equal(f.rows()[0].state,'skipped_expired');assert.equal(fs.existsSync(f.effects),false);
 gate=new Promise(r=>release=r);
 const g=await fixture(t,{execute:async({beforeDispatch})=>{beforeDispatch();await gate;beforeDispatch();return {outcome:'succeeded'}}});
 g.time(at('01T12:00'));g.scheduler.tick();await new Promise(r=>setImmediate(r));g.time(at('01T19:00'));release();await g.scheduler.settled();assert.equal(g.rows()[0].state,'succeeded');
});
test('ask response is merely a recheck: denial, cancellation, revocation and expiry win races',async t=>{
 for(const change of ['allow','deny','expired','cancel','epoch','revision']){
  let choice='ask';const f=await fixture(t,{authorize:()=>choice});await f.tick(at('01T09:00'));const id=f.rows()[0].id;
  choice=change==='deny'?'deny':'allow';
  if(change==='expired')f.time(at('01T12:00')+1);
  if(change==='cancel')f.scheduler.cancel(f.root,id);
  if(change==='epoch')f.store.revokeRoot(f.root,f.root);
  if(change==='revision')f.store.saveSchedule(f.root,{id:f.schedule.id,definitionRevision:1,definition:definition({enabled:false})},at('01T10:00'));
  if(change==='cancel')assert.throws(()=>f.scheduler.recheck(f.root,id),/NOT_WAITING_APPROVAL/);else f.scheduler.recheck(f.root,id);
  await f.scheduler.settled();assert.equal(fs.existsSync(f.effects),change==='allow',change);
 }
});
test('source/package prerequisites revalidate immediately before dispatch; async validators fail closed',async t=>{
 for(const mode of ['revoked','async']){
  let valid=true;const f=await fixture(t,{validate:()=>mode==='async'?Promise.resolve():valid?undefined:(()=>{throw Error('SYNTHETIC_SOURCE_REVOKED')})()});
  const blocker=f.queue.create({id:mode});await blocker.enter();f.time(at('01T09:00'));f.scheduler.tick();valid=false;blocker.close();await f.scheduler.settled();
  assert.equal(fs.existsSync(f.effects),false,mode);assert.equal(f.rows()[0].state,'denied');
 }
});
test('queue capacity/timeouts retain durable unstarted work for a future tick, never busy-loop',async t=>{
 const f=await fixture(t);f.queue.waitMs=5;const blocker=f.queue.create({id:'timeout'});await blocker.enter();
 f.time(at('01T09:00'));f.scheduler.tick();await f.scheduler.settled();assert.equal(f.rows()[0].state,'pending');
 assert.equal(f.store.db.prepare('select count(*) n from runs').get().n,1);blocker.close();await f.tick(at('01T09:01'));assert.equal(f.rows()[0].state,'succeeded');
});
test('waiting approval restart keeps a known never-dispatched Run waiting, then rechecks without retaining a grant',async t=>{
 let choice='ask';const f=await fixture(t,{authorize:()=>choice});await f.tick(at('01T09:00'));const id=f.rows()[0].id;
 await f.restart();assert.equal(f.store.db.prepare('select status from runs where id=?').get(f.rows()[0].runId).status,'Ожидает подтверждения');
 choice='allow';f.time(at('01T10:00'));f.scheduler.recheck(f.root,id);await f.scheduler.settled();assert.equal(f.rows()[0].state,'succeeded');
});
test('custom lateness and real occurrence calendar preserve selected zone and first DST fold only',async t=>{
 const custom=await fixture(t,{d:{maxLateness:3600000}});await custom.tick(at('01T09:00')+1);assert.equal(custom.rows()[0].state,'skipped_expired');
 const f=await fixture(t,{now:Date.parse('2026-10-31T23:00Z'),d:{timezone:'America/New_York',time:'01:30'}});
 await f.tick(Date.parse('2026-11-01T05:30Z'));assert.equal(f.rows()[0].state,'succeeded');assert.equal(f.rows()[0].slot.offsetMinutes,-240);
 await f.tick(Date.parse('2026-11-01T06:30Z'));assert.equal(f.rows().length,1);assert.equal(fs.readFileSync(f.effects,'utf8').trim().split('\n').length,1);
});
test('last synchronous prerequisite callback cannot revoke after freshness check and slip into effect',async t=>{
 let armed=0,f;f=await fixture(t,{validate:()=>{if(armed&&++armed===3){armed=0;f.store.revokeRoot(f.root,f.root)}},execute:async({beforeDispatch})=>{
  armed=1;beforeDispatch();fs.appendFileSync(f.effects,'bad\n');return {outcome:'succeeded'};
 }});await f.tick(at('01T09:00'));assert.equal(fs.existsSync(f.effects),false);assert.equal(f.rows()[0].state,'blocked_stale');
});
test('recovery reconciliation status dominates a stale terminal occurrence and blocks future equivalent work',async t=>{
 const f=await fixture(t);await f.tick(at('01T09:00'));f.store.update(f.rows()[0].runId,'Нужна проверка результата','SYNTHETIC_LATE_VERIFICATION_UNKNOWN');
 await f.restart();assert.equal(f.rows()[0].state,'needs_reconciliation');await f.tick(at('02T09:00'));
 assert.equal(f.rows()[1].state,'pending');assert.equal(fs.readFileSync(f.effects,'utf8').trim().split('\n').length,1);
});
