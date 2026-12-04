import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {RunQueue} from '../core/queue.mjs';
import {createOccurrenceScheduler} from '../core/occurrences.mjs';
const require=createRequire(import.meta.url),{Store}=require('../desktop/store.cjs');
const moduleURL=new URL('../core/background-approval.mjs',import.meta.url);
const at=s=>Date.parse('2026-12-01T'+s+'Z');
const definition={recurrence:'daily',date:null,time:'08:00',timezone:'UTC',weekdays:[],enabled:true,prompt:'Synthetic durable approval',connection:'lmstudio',model:'fixture',tools:[],missedPolicy:'coalesce_latest',maxLateness:14400000};
async function fixture(t){
 assert.ok(fs.existsSync(moduleURL),'durable exact background approval implementation exists');
 const {createBackgroundApproval}=await import(moduleURL);
 const root=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/b044-test-')),file=path.join(root,'store.sqlite');
 fs.writeFileSync(path.join(root,'source.txt'),'HARMLESS SOURCE');
 let store=new Store(file),clock=at('07:00'),notifications=[];
 store.createProject(root);store.addSource(root,root,'source.txt');store.setConnection(root,'fixture');
 const schedule=store.saveSchedule(root,{id:null,definitionRevision:null,definition},clock);
 const queue=new RunQueue({limit:1,approvalMs:5,waitMs:1000});let background,scheduler;
 function build(){background=createBackgroundApproval({store,queue,clock:()=>clock,notify:p=>notifications.push(p)});scheduler=createOccurrenceScheduler({store,queue,clock:()=>clock,authorize:()=> 'allow',execute:async({occurrence,beforeDispatch})=>{
  beforeDispatch();background.prepare({occurrenceId:occurrence.id,name:'result.md',markdown:'# Exact durable bytes\n',sources:[{rootId:root,path:'source.txt'}]});return {outcome:'waiting_approval'};
 }});}
 build();t.after(async()=>{await scheduler.stop();store.db.close();fs.rmSync(root,{recursive:true,force:true})});
 return {root,queue,schedule,notifications,get store(){return store},get background(){return background},get scheduler(){return scheduler},time:n=>clock=n,
 async tick(n=at('09:00')){clock=n;scheduler.tick();await scheduler.settled()},
 async restart(){await scheduler.stop();store.db.close();store=new Store(file);build()},
 async crash(cut,p){await scheduler.stop();store.db.close();const child=spawnSync(process.execPath,[fileURLToPath(new URL('./background-approval-process.mjs',import.meta.url)),root,p.id,p.digest,cut],{encoding:'utf8',timeout:15000});assert.equal(child.signal,'SIGKILL',child.stderr);store=new Store(file);build()},
 rows:()=>scheduler.occurrences(root),pending:()=>background.list(root),out:()=>path.join(root,'result.md')};
}
test('exact persisted action waits beyond interactive timeout with no queue slot, restart and one-shot acceptance',async t=>{
 const f=await fixture(t);await f.tick();const [p]=f.pending();
 assert.equal(f.rows()[0].state,'waiting_approval');assert.equal(p.preview.markdown,'# Exact durable bytes\n');assert.equal(p.preview.tool,'files_create_markdown');
 await new Promise(r=>setTimeout(r,25));assert.equal(f.pending()[0].state,'waiting_approval');assert.equal(f.queue.state().jobs.length,0);assert.equal(fs.existsSync(f.out()),false);
 assert.equal(f.notifications.length,1);await f.restart();assert.deepEqual(f.pending()[0].preview,p.preview);assert.equal(f.rows()[0].state,'waiting_approval');
 const result=await f.background.respond(f.root,{id:p.id,digest:p.digest,accept:true});assert.equal(result.state,'succeeded');assert.equal(fs.readFileSync(f.out(),'utf8'),p.preview.markdown);
 assert.equal(f.rows()[0].state,'succeeded');await assert.rejects(f.background.respond(f.root,{id:p.id,digest:p.digest,accept:true}),/NOT_WAITING_APPROVAL/);
 await f.restart();await f.tick(at('10:00'));assert.equal(fs.readFileSync(f.out(),'utf8'),p.preview.markdown);assert.equal(f.pending().length,0);
});
test('inspecting an output checkpoint never reopens its protected provenance source',async t=>{
 const f=await fixture(t);await f.tick();const [row]=f.pending(),open=fs.openSync;let protectedOpens=0;
 fs.openSync=function(p,...args){if(String(p)===path.join(f.root,'source.txt'))protectedOpens++;return open.call(this,p,...args)};
 try{assert.equal(f.background.inspect(f.root,row.id).state,'waiting_approval');assert.equal(f.pending()[0].id,row.id);assert.equal(protectedOpens,0);assert.equal(fs.existsSync(f.out()),false)}finally{fs.openSync=open}
});
test('a timely first dispatch has a separate bounded approval window across restart',async t=>{
 const f=await fixture(t);await f.tick(at('11:59'));const [p]=f.pending();
 assert.equal(p.deadline,at('15:59'));f.time(at('12:01'));await f.restart();
 assert.equal((await f.background.respond(f.root,{id:p.id,digest:p.digest,accept:true})).state,'succeeded');
});
test('restart revalidation: deadline, epochs, revision, cancellation, source bytes and current deny win late responses',async t=>{
 for(const change of ['expired','epoch','revision','cancel','source','deny','digest','extra','foreign']){
  const f=await fixture(t);await f.tick();const [p]=f.pending();await f.restart();
  if(change==='expired')f.time(p.deadline+1);
  if(change==='epoch')f.store.revokeSource(f.root,f.store.project(f.root).sources[0].id);
  if(change==='revision')f.store.saveSchedule(f.root,{id:f.schedule.id,definitionRevision:1,definition:{...definition,enabled:false}},at('10:00'));
  if(change==='cancel')f.scheduler.cancel(f.root,f.rows()[0].id);
  if(change==='source')fs.writeFileSync(path.join(f.root,'source.txt'),'changed bytes');
  if(change==='deny')f.store.setPolicy(f.root,{project:f.root,tool:'files_create_markdown',scope:'project',resource:'',decision:'deny'});
  const request={id:p.id,digest:change==='digest'?'0'.repeat(64):p.digest,accept:true,...(change==='extra'?{approved:true}:{})};
  await assert.rejects(f.background.respond(change==='foreign'?f.root+'/foreign':f.root,request),undefined,change);assert.equal(fs.existsSync(f.out()),false,change);
 }
});
test('queue reacquisition rechecks deadline and cancellation; duplicate responses cannot dispatch twice',async t=>{
 for(const change of ['deadline','cancel','duplicate']){
  const f=await fixture(t);await f.tick();const [p]=f.pending(),hold=f.queue.create({id:'hold'});await hold.enter();
  const response=f.background.respond(f.root,{id:p.id,digest:p.digest,accept:true});await new Promise(r=>setImmediate(r));
  if(change==='deadline')f.time(p.deadline+1);
  if(change==='cancel')f.scheduler.cancel(f.root,f.rows()[0].id);
  if(change==='duplicate')await assert.rejects(f.background.respond(f.root,{id:p.id,digest:p.digest,accept:true}),/NOT_WAITING_APPROVAL/);
  hold.close();if(change==='duplicate'){await response;assert.equal(fs.readFileSync(f.out(),'utf8'),p.preview.markdown)}else {await assert.rejects(response);assert.equal(fs.existsSync(f.out()),false)}
 }
});
test('decline is durable; dispatched/unknown effect on restart never replayed',async t=>{
 for(const change of ['decline','dispatched','unknown']){
  const f=await fixture(t);await f.tick();const [p]=f.pending();
  if(change==='decline')await f.background.respond(f.root,{id:p.id,digest:p.digest,accept:false});
  else f.store.db.prepare('update background_approvals set state=? where id=?').run(change,p.id);
  await f.restart();await f.tick(at('10:00'));assert.equal(f.pending().length,0);assert.equal(fs.existsSync(f.out()),false);
  if(change!=='decline')assert.equal(f.rows()[0].state,'needs_reconciliation');
 }
});
test('real process SIGKILL before and after the harmless effect never restores a response or repeats unknown work',async t=>{
 for(const cut of ['dispatched','succeeded']){
  const f=await fixture(t);await f.tick();const [p]=f.pending();await f.crash(cut,p);
  assert.equal(f.rows()[0].state,'needs_reconciliation');assert.equal(f.pending().length,0);
  assert.equal(fs.existsSync(f.out()),cut==='succeeded');const bytes=fs.existsSync(f.out())?fs.readFileSync(f.out(),'utf8'):null;
  await f.restart();await f.tick(at('10:00'));assert.equal(f.rows()[0].state,'needs_reconciliation');
  assert.equal(fs.existsSync(f.out())?fs.readFileSync(f.out(),'utf8'):null,bytes);
  await assert.rejects(f.background.respond(f.root,{id:p.id,digest:p.digest,accept:true}),/NOT_WAITING_APPROVAL/);
 }
});
test('lost success receipt after a real write is durable unknown and does not replay',async t=>{
 const f=await fixture(t);await f.tick();const [p]=f.pending();
 f.store.db.exec("create trigger lose_background_success before insert on events when NEW.type='background-v1:Receipt' and json_extract(NEW.detail,'$.outcome')='succeeded' begin select raise(ABORT,'synthetic lost receipt');end");
 await assert.rejects(f.background.respond(f.root,{id:p.id,digest:p.digest,accept:true}),/Write returned but durable receipt failed/);
 assert.equal(fs.readFileSync(f.out(),'utf8'),p.preview.markdown);assert.equal(f.rows()[0].state,'needs_reconciliation');
 f.store.db.exec('drop trigger lose_background_success');await f.restart();await f.tick(at('10:00'));assert.equal(f.pending().length,0);assert.equal(f.rows()[0].state,'needs_reconciliation');
});
test('lost response before dispatch is re-asked, legacy recheck cannot rerun the provider, corrupt preview is invalidated',async t=>{
 for(const change of ['responding','corrupt']){
  const f=await fixture(t);await f.tick();const [p]=f.pending();
  assert.throws(()=>f.scheduler.recheck(f.root,f.rows()[0].id),/EXACT_BACKGROUND_RESPONSE_REQUIRED/);
  if(change==='responding')f.store.db.prepare("update background_approvals set state='responding' where id=?").run(p.id);
  else f.store.db.prepare("update background_approvals set payload=json_set(payload,'$.preview.markdown','changed') where id=?").run(p.id);
  await f.restart();assert.equal(fs.existsSync(f.out()),false);
  if(change==='corrupt'){assert.equal(f.pending().length,0);assert.equal(f.rows()[0].state,'blocked_stale')}
  else {assert.equal(f.pending().length,1);assert.equal(f.pending()[0].digest,p.digest);await f.background.respond(f.root,{id:p.id,digest:p.digest,accept:true});assert.equal(fs.readFileSync(f.out(),'utf8'),p.preview.markdown)}
 }
});
