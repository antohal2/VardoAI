import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {Store} from '../desktop/store.cjs';
import {createOccurrenceScheduler} from '../core/occurrences.mjs';
import {RunQueue} from '../core/queue.mjs';
import {makeRun} from '../core/contracts.mjs';
import {createToolBroker} from '../core/broker.mjs';
for(const mode of ['queued','ask','preparing','dispatched','lost-reply','succeeded'])test('real process SIGKILL/restart schedule occurrence: '+mode,async t=>{
 const root=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/b030-crash-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const child=spawnSync(process.execPath,[new URL('./occurrences-process.mjs',import.meta.url).pathname,root,mode],{encoding:'utf8',timeout:10000});
 assert.equal(child.signal,'SIGKILL',child.stderr+child.stdout);
 const count=()=>fs.existsSync(path.join(root,'counter.txt'))?fs.readFileSync(path.join(root,'counter.txt'),'utf8').trim().split('\n').length:0;
 const before=count(),file=path.join(root,'store.sqlite');let store=new Store(file),clock=Date.parse('2026-12-01T10:00Z'),calls=0;
 const build=()=>createOccurrenceScheduler({store,queue:new RunQueue({limit:1}),clock:()=>clock,authorize:()=> 'allow',execute:async({beforeDispatch})=>{
  beforeDispatch();calls++;fs.appendFileSync(path.join(root,'counter.txt'),'effect\n');return {outcome:'succeeded'};
 }});
 let scheduler=build();t.after(async()=>{await scheduler.stop();store.db.close()});
 const [r]=scheduler.occurrences(root);
 if(['dispatched','lost-reply'].includes(mode)){
  assert.equal(r.state,'needs_reconciliation');
  const receipts=store.db.prepare("select detail from events where run=? and type='v1:Receipt'").all(r.runId).map(e=>JSON.parse(e.detail));
  assert.equal(receipts.at(-1).outcome,'unknown');assert.equal(before,mode==='lost-reply'?1:0);
 }else assert.equal(r.state,mode==='ask'?'waiting_approval':mode==='succeeded'?'succeeded':'pending');
 scheduler.tick();await scheduler.settled();scheduler.tick();await scheduler.settled();
 assert.equal(count(),before+(['queued','preparing'].includes(mode)?1:0));
 assert.equal(calls,['queued','preparing'].includes(mode)?1:0);
 const oldRun=r.runId;
 assert.equal(scheduler.occurrences(root)[0].runId,oldRun);
 // Repeated startup is idempotent and a future due slot cannot bypass an unknown.
 await scheduler.stop();store.db.close();store=new Store(file);scheduler=build();
 scheduler.tick();await scheduler.settled();assert.equal(count(),before+(['queued','preparing'].includes(mode)?1:0));
 if(['dispatched','lost-reply'].includes(mode)){
  clock=Date.parse('2026-12-02T10:00Z');scheduler.tick();await scheduler.settled();
  assert.equal(count(),before);assert.equal(scheduler.occurrences(root)[1].state,'pending');
 }
 assert.equal(store.db.prepare('pragma integrity_check').get().integrity_check,'ok');
});
test('schedule start eligibility never replaces exact-action Core policy, real SQLite journal and local fixture',async t=>{
 const root=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/b030-policy-')),store=new Store(path.join(root,'store.sqlite'));
 let scheduler;t.after(async()=>{await scheduler?.stop();store.db.close();fs.rmSync(root,{recursive:true,force:true})});
 store.createProject(root);store.setPolicy(root,{project:root,tool:'files_create_markdown',scope:'project',resource:'',decision:'deny'});
 const definition={recurrence:'once',date:'2026-12-01',time:'08:00',timezone:'UTC',weekdays:[],enabled:true,prompt:'SYNTHETIC denied effect',connection:'lmstudio',model:'synthetic-model',tools:[],missedPolicy:'coalesce_latest',maxLateness:14400000};
 store.saveSchedule(root,{id:null,definitionRevision:null,definition},Date.parse('2026-12-01T07:00Z'));
 const target=path.join(root,'must-not-exist.txt');
 scheduler=createOccurrenceScheduler({store,queue:new RunQueue({limit:1}),clock:()=>Date.parse('2026-12-01T09:00Z'),authorize:()=> 'allow',execute:async({occurrence,epochs,beforeDispatch,signal})=>{
  beforeDispatch();const snapshot=makeRun({runId:occurrence.runId,projectId:root,model:'synthetic-model',...epochs});
  const journal=m=>store.record(occurrence.runId,'v1:'+m.kind,JSON.stringify(m));journal(snapshot);
  const broker=createToolBroker({snapshot,signal,currentEpochs:()=>store.epochs(root),journal,policy:()=>store.policy(root),approve:()=>{throw Error('DENY_MUST_NOT_ASK')}});
  try{const action=broker.prepare('files_create_markdown',{name:'must-not-exist.txt',sha256:'a'.repeat(64)},target);broker.dispatch(await broker.authorize(action),()=>{fs.writeFileSync(target,'bad');return {path:target}})}
  catch(e){assert.equal(e.code,'POLICY_DENIED');return {outcome:'failed'}}
  throw Error('DENIAL_DID_NOT_HOLD');
 }});
 scheduler.tick();await scheduler.settled();
 assert.equal(fs.existsSync(target),false);assert.equal(scheduler.occurrences(root)[0].state,'failed');
 const receipts=store.db.prepare("select detail from events where type='v1:Receipt'").all().map(e=>JSON.parse(e.detail));assert.equal(receipts.at(-1).outcome,'cancelled_before_dispatch');
});
