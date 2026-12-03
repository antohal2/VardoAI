// Synthetic B030 process fault. Isolated profile/project passed by the test;
// no providers, user schedules, native helpers, packaging or shared dist.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {Store} from '../desktop/store.cjs';
import {createOccurrenceScheduler} from '../core/occurrences.mjs';
import {RunQueue} from '../core/queue.mjs';
import {makeRun} from '../core/contracts.mjs';
import {createToolBroker} from '../core/broker.mjs';
const [root,mode]=process.argv.slice(2),store=new Store(path.join(root,'store.sqlite'));
store.createProject(root);
store.saveSchedule(root,{id:null,definitionRevision:null,definition:{recurrence:'daily',date:null,time:'08:00',timezone:'UTC',weekdays:[],enabled:true,prompt:'SYNTHETIC effect only',connection:'lmstudio',model:'synthetic-model',tools:[],missedPolicy:'coalesce_latest',maxLateness:14400000}},Date.parse('2026-12-01T07:00Z'));
const kill=()=>process.kill(process.pid,'SIGKILL'),queue=new RunQueue({limit:1});
if(mode==='queued'){const hold=queue.create({id:'local-blocker'});await hold.enter()}
const scheduler=createOccurrenceScheduler({store,queue,clock:()=>Date.parse('2026-12-01T09:00Z'),authorize:()=>mode==='ask'?'ask':'allow',execute:async({occurrence,epochs,beforeDispatch,signal})=>{
 if(mode==='preparing')kill();
 beforeDispatch();
 const snapshot=makeRun({runId:occurrence.runId,projectId:root,model:'synthetic-model',...epochs});
 const journal=m=>{
  store.record(occurrence.runId,'v1:'+m.kind,JSON.stringify(m));
  if(mode==='dispatched'&&m.kind==='Receipt'&&m.outcome==='dispatched')kill();
 };
 journal(snapshot);
 const broker=createToolBroker({snapshot,signal,currentEpochs:()=>store.epochs(root),journal,policy:()=>({mode:'autonomous',rules:[]}),approve:()=>{throw Error('UNEXPECTED_APPROVAL')}});
 const target=path.join(root,'counter.txt'),sha256=createHash('sha256').update('effect\n').digest('hex');
 const grant=await broker.authorize(broker.prepare('files_create_markdown',{name:'counter.txt',sha256},target));
 beforeDispatch();
 broker.dispatch(grant,()=>{
  const fd=fs.openSync(target,'a',0o600);fs.writeSync(fd,'effect\n');fs.fsyncSync(fd);fs.closeSync(fd);
  if(mode==='lost-reply')kill();
  return {path:target,sha256};
 });
 return {outcome:'succeeded'};
}});
scheduler.tick();
if(['queued','ask'].includes(mode))setImmediate(kill);
await scheduler.settled();
if(mode==='succeeded')kill();
