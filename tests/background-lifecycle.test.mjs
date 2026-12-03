import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {EventEmitter} from 'node:events';
import {RunQueue} from '../core/queue.mjs';
const require=createRequire(import.meta.url),{Store}=require('../desktop/store.cjs');
async function fixture(t){
 const url=new URL('../desktop/background-lifecycle.mjs',import.meta.url);assert.ok(fs.existsSync(url),'bounded lifecycle adapter exists');const {createBackgroundLifecycle}=await import(url);
 const root=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/b032-unit-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));fs.writeFileSync(path.join(root,'source.txt'),'SYNTHETIC');
 const store=new Store(path.join(root,'store.sqlite'));store.createProject(root);const source=store.addSource(root,root,'source.txt');store.setConnection(root,'fixture');
 let time=Date.parse('2026-12-01T09:00Z');const d={recurrence:'daily',date:null,time:'09:01',timezone:'UTC',weekdays:[],enabled:true,prompt:'Synthetic',connection:'lmstudio',model:'fixture',tools:['files_read','files_create_markdown'],missedPolicy:'coalesce_latest',maxLateness:14400000};const row=store.saveSchedule(root,{id:null,definitionRevision:null,definition:d},time);
 const powerMonitor=new EventEmitter(),calls=[],queue=new RunQueue({limit:1});let timer,cleared=false;
 const service=createBackgroundLifecycle({store,queue,background:{},powerMonitor,clock:()=>time,setInterval:fn=>{timer=fn;return {unref(){}}},clearInterval:()=>{cleared=true},execute:async c=>{c.beforeDispatch();calls.push(c.occurrence.projectId);return {outcome:'succeeded',result:'synthetic adapter; no effect'}}});
 t.after(async()=>{await service.stop();store.db.close()});
 return {root,store,source,row,service,powerMonitor,calls,queue,tick:()=>timer(),advance:n=>time+=n,cleared:()=>cleared};
}
test('off by default; exact opt-in persists but creates no policy grant; runtime tick and shared queue',async t=>{
 const f=await fixture(t);f.advance(60000);f.tick();await f.service.settled();assert.deepEqual(f.calls,[]);assert.equal(f.store.db.prepare('select count(*) n from schedule_occurrences').get().n,0);
 const before=f.store.policy(f.root);f.service.enable(f.root,{id:f.row.id,definitionRevision:f.row.definitionRevision,sourceId:f.source.id});assert.deepEqual(f.store.policy(f.root),before);f.tick();await f.service.settled();assert.deepEqual(f.calls,[f.root],JSON.stringify({status:f.service.status(f.root),occ:f.store.db.prepare('select * from schedule_occurrences').all()}));assert.equal(f.queue.state().jobs.length,0);assert.equal(f.service.status(f.root).bindings.length,1);
 f.tick();await f.service.settled();assert.equal(f.calls.length,1);
});
test('source revocation and disable invalidate trusted eligibility',async t=>{
 const f=await fixture(t);f.service.enable(f.root,{id:f.row.id,definitionRevision:f.row.definitionRevision,sourceId:f.source.id});f.store.revokeSource(f.root,f.source.id);f.advance(60000);f.powerMonitor.emit('resume');await f.service.settled();assert.deepEqual(f.calls,[]);assert.equal(f.service.status(f.root).bindings[0].eligible,false);
 assert.throws(()=>f.service.enable(f.root,{id:f.row.id,definitionRevision:f.row.definitionRevision,sourceId:f.source.id}),/SOURCE/);f.service.disable(f.root,f.row.id);assert.equal(f.service.status(f.root).bindings.length,0);
});
test('resume uses same idempotent scheduler; suspend/stop prevents dispatch and removes listeners',async t=>{
 const f=await fixture(t);f.service.enable(f.root,{id:f.row.id,definitionRevision:f.row.definitionRevision,sourceId:f.source.id});f.advance(60000);f.powerMonitor.emit('suspend');f.tick();await f.service.settled();assert.equal(f.calls.length,0);f.powerMonitor.emit('resume');await f.service.settled();assert.equal(f.calls.length,1);f.powerMonitor.emit('resume');await f.service.settled();assert.equal(f.calls.length,1);await f.service.stop();assert.equal(f.cleared(),true);assert.equal(f.powerMonitor.listenerCount('resume'),0);f.tick();assert.equal(f.calls.length,1);
});
test('closed request schema and stale revisions cannot create bindings',async t=>{
 const f=await fixture(t);assert.throws(()=>f.service.enable(f.root,{id:f.row.id,definitionRevision:999,sourceId:f.source.id}),/REVISION/);assert.throws(()=>f.service.enable(f.root,{id:f.row.id,definitionRevision:1,sourceId:f.source.id,approved:true}),/INVALID/);assert.equal(f.service.status(f.root).bindings.length,0);
});
for(const change of ['model','definition','policy'])test('durable binding rejects changed '+change,async t=>{
 const f=await fixture(t);f.service.enable(f.root,{id:f.row.id,definitionRevision:1,sourceId:f.source.id});
 if(change==='model')f.store.setConnection(f.root,'other-model');
 if(change==='definition')f.store.saveSchedule(f.root,{id:f.row.id,definitionRevision:1,definition:{...f.row.definition,prompt:'changed'}},Date.parse('2026-12-01T09:00Z'));
 if(change==='policy')f.store.setPolicy(f.root,{project:f.root,scope:'project',resource:'',tool:'files_read',decision:'deny'});
 f.advance(60000);f.tick();await f.service.settled();assert.equal(f.calls.length,0);assert.equal(f.service.status(f.root).bindings[0].eligible,false);
});
test('unknown effect blocks equivalent future occurrences through the lifecycle adapter',async t=>{
 const f=await fixture(t);f.service.enable(f.root,{id:f.row.id,definitionRevision:1,sourceId:f.source.id});f.advance(60000);f.tick();await f.service.settled();assert.equal(f.calls.length,1);
 f.store.db.prepare("update schedule_occurrences set state='needs_reconciliation',reason='SYNTHETIC_UNKNOWN'").run();f.advance(86400000);f.tick();await f.service.settled();assert.equal(f.calls.length,1);assert.equal(f.store.db.prepare("select count(*) n from schedule_occurrences where state='pending'").get().n,1);
});
async function registered(t){
 const f=await fixture(t);await f.service.stop();const {registerBackgroundLifecycle}=await import('../desktop/background-lifecycle.mjs'),handlers={};let answer={response:0},hold=null,writes=[];
 const app={isPackaged:true,getPath:()=>'/synthetic/VardoAI.app',getLoginItemSettings:()=>({openAtLogin:true,status:'requires-approval'}),setLoginItemSettings:r=>writes.push(r)};
 const service=registerBackgroundLifecycle({bind:(k,fn)=>handlers[k]=fn,store:f.store,queue:f.queue,background:{},powerMonitor:new EventEmitter(),refresh:()=>{},selected:p=>assert.equal(p,f.root),dialog:{showMessageBox:async()=>hold?await hold:answer},windowFor:()=>null,app,isQuitting:()=>false});t.after(()=>service.stop());
 return {...f,service,handlers,writes,answer:r=>answer=r,hold:p=>hold=p};
}
test('Login Item native consent is separate; readback requires actual enabled OS status (synthetic OS adapter only)',async t=>{
 const f=await registered(t);const h=f.handlers.loginItemConfigure;
 assert.equal((await h(null,{openAtLogin:true})).changed,false);assert.equal(f.writes.length,0);
 await assert.rejects(h(null,{openAtLogin:true,approved:true}),/INVALID/);f.answer({response:'1'});assert.equal((await h(null,{openAtLogin:true})).changed,false);
 f.answer({response:1});const result=await h(null,{openAtLogin:true});assert.deepEqual(f.writes,[{openAtLogin:true}]);assert.equal(result.actual.status,'requires-approval');assert.equal(result.verified,false);assert.equal(result.attempted,true);assert.equal(result.changed,undefined);
});
test('disable while native opt-in is pending wins over a late answer',async t=>{
 const f=await registered(t);let release;f.hold(new Promise(r=>release=r));const r={id:f.row.id,definitionRevision:1,sourceId:f.source.id,enabled:true};const pending=f.handlers.lifecycleConfigure(null,f.root,r);await f.handlers.lifecycleConfigure(null,f.root,{...r,enabled:false});release({response:1});await assert.rejects(pending,/STALE_LIFECYCLE_REVIEW/);assert.equal(f.service.status(f.root).bindings.length,0);
});
