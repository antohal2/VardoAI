import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {EventEmitter} from 'node:events';
import {RunQueue} from '../core/queue.mjs';
import {createBackgroundApproval} from '../core/background-approval.mjs';
const require=createRequire(import.meta.url),{Store}=require('../desktop/store.cjs');
const moduleURL=new URL('../desktop/stage4-automation-host.mjs',import.meta.url);
const at=s=>Date.parse('2026-12-'+s+'Z');
const definition={recurrence:'daily',date:null,time:'08:00',timezone:'Asia/Novosibirsk',weekdays:[],enabled:true,prompt:'Synthetic bounded Markdown scenario',connection:'lmstudio',model:'fixture',tools:['files_read','files_create_markdown'],missedPolicy:'coalesce_latest',maxLateness:14400000};
async function fixture(t,{execute,ask=false,production=false}={}){
 assert.ok(fs.existsSync(moduleURL),'S09 host exists');const {createStage4Automation}=await import(moduleURL);
 const root=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/stage4-automation-'));let store=new Store(path.join(root,'store.sqlite')),service,background;
 const A=path.join(root,'A'),B=path.join(root,'B');for(const p of [A,B]){fs.mkdirSync(p);fs.writeFileSync(path.join(p,'source.txt'),'SYNTHETIC source');store.createProject(p);store.addSource(p,p,'source.txt');store.setConnection(p,'fixture');store.setMode(p,ask?'confirm':'autonomous')}
 store.select(A);let time=at('01T00:00');const schedule=store.saveSchedule(A,{id:null,definitionRevision:null,definition},time),powerMonitor=new EventEmitter(),queue=new RunQueue({limit:1});const calls=[];let timer;
 const build=()=>{background=createBackgroundApproval({store,queue,clock:()=>time});service=createStage4Automation({store,queue,background,powerMonitor,clock:()=>time,setInterval:fn=>{timer=fn;return {unref(){}}},clearInterval:()=>{},execute:production?undefined:execute?c=>execute(c,{store,background,calls,A}):async c=>{c.beforeDispatch();calls.push(c.occurrence.id);fs.appendFileSync(path.join(root,'effects.txt'),c.occurrence.scheduledForUTC+'\n');return {outcome:'succeeded',result:'verified synthetic adapter effect'}}});};build();
 t.after(async()=>{await service.stop();background.stop();store.db.close();fs.rmSync(root,{recursive:true,force:true})});
 const request=(extra={})=>({id:schedule.id,definitionRevision:1,scenarioRevision:null,sourceId:store.project(A).sources[0].id,trigger:'resume',enabled:true,...extra});
 return {root,A,B,schedule,queue,powerMonitor,calls,request,get store(){return store},get service(){return service},get background(){return background},time:n=>time=n,async fire(kind,n){if(n!==undefined)time=n;if(kind==='timer')timer();else powerMonitor.emit(kind);await service.settled()},async restart(){await service.stop();background.stop();store.db.close();store=new Store(path.join(root,'store.sqlite'));build()}};
}
test('scenario controls actual trusted trigger; save/navigation does not dispatch; exact journal and project isolation',async t=>{
 const f=await fixture(t);const policy=f.store.policy(f.A);const row=f.service.configure(f.A,f.request());assert.equal(row.trigger,'resume');assert.deepEqual(f.store.policy(f.A),policy);
 assert.equal(f.service.status(f.A).scenarios.length,1);assert.deepEqual(f.service.history(f.A),[]);assert.equal(f.calls.length,0);
 await f.fire('timer',at('01T02:30'));assert.equal(f.calls.length,0);assert.deepEqual(f.service.history(f.A),[]);
 await f.fire('resume');assert.equal(f.calls.length,1);const h=f.service.history(f.A);assert.equal(h.length,1);assert.equal(h[0].state,'succeeded');assert.equal(h[0].slot.localTime,'08:00');assert.equal(h[0].slot.timezone,'Asia/Novosibirsk');assert.equal(h[0].event.origin,'resume');assert.equal(h[0].event.scenarioRevision,1);assert.ok(h[0].runId);assert.equal(f.store.db.prepare('select folder from runs where id=?').get(h[0].runId).folder,f.A);assert.deepEqual(f.service.history(f.B),[]);
 assert.throws(()=>f.service.configure(f.B,f.request()),/SCHEDULE/);assert.equal(f.service.status(f.B).scenarios.length,0);
 await f.fire('resume');assert.equal(f.calls.length,1);await f.restart();await f.fire('resume');assert.equal(f.calls.length,1);assert.equal(f.service.status(f.A).scenarios[0].trigger,'resume');assert.equal(f.store.db.prepare('pragma quick_check').get().quick_check,'ok');
});
test('AC09 18:00 with four hour tolerance records expired skip and creates zero Runs',async t=>{
 const f=await fixture(t);f.service.configure(f.A,f.request());await f.fire('resume',at('01T11:00'));const h=f.service.history(f.A);assert.equal(h.length,1);assert.equal(h[0].state,'skipped_expired');assert.equal(h[0].reason,'DEADLINE_EXPIRED');assert.equal(h[0].runId,null);assert.equal(f.calls.length,0);assert.equal(f.store.db.prepare('select count(*) n from runs').get().n,0);
});
test('missed days coalesce, edited trigger enables timer, revisions CAS and forged authority fail closed',async t=>{
 const f=await fixture(t);f.service.configure(f.A,f.request());for(const r of [f.request(),f.request({scenarioRevision:1,approved:true}),f.request({scenarioRevision:1,trigger:'file_changed'}),f.request({scenarioRevision:1,definitionRevision:2})])assert.throws(()=>f.service.configure(f.A,r));
 f.service.configure(f.A,f.request({scenarioRevision:1,trigger:'timer_resume'}));await f.fire('timer',at('04T02:30'));assert.equal(f.calls.length,1);assert.deepEqual(f.service.history(f.A).map(r=>r.state).sort(),['coalesced','coalesced','coalesced','succeeded']);assert.equal(f.service.history(f.A).find(r=>r.state==='succeeded').missedCount,3);
});
test('queue freshness: revocation, scenario disable, definition edit, expiry prevent all dispatch',async t=>{
 for(const change of ['source','disable','definition','expiry']){const f=await fixture(t);f.service.configure(f.A,f.request());const blocker=f.queue.create({id:'hold-'+change});await blocker.enter();try{f.time(at('01T02:30'));f.powerMonitor.emit('resume');
 if(change==='source')f.store.revokeSource(f.A,f.request().sourceId);if(change==='disable')f.service.configure(f.A,f.request({scenarioRevision:1,enabled:false}));if(change==='definition')f.store.saveSchedule(f.A,{id:f.schedule.id,definitionRevision:1,definition:{...definition,prompt:'Changed'}},at('01T02:31'));if(change==='expiry')f.time(at('01T05:00')+1);
 }finally{blocker.close();await f.service.settled()}assert.equal(f.calls.length,0,change);assert.ok(['denied','blocked_stale','skipped_obsolete','skipped_expired','cancelled'].includes(f.service.history(f.A)[0].state),change);
 }
});
test('real Core exact input approval: expiry during wait rejects late consent and writes nothing',async t=>{
 const f=await fixture(t,{ask:true,execute:async(c,{background,calls,A})=>{c.beforeDispatch();calls.push(c.occurrence.id);background.prepareRead({occurrenceId:c.occurrence.id,sourcePath:'source.txt'});return {outcome:'waiting_approval'}}});
 f.service.configure(f.A,f.request());await f.fire('resume',at('01T02:30'));const a=f.background.list(f.A)[0];assert.equal(a.preview.tool,'files_read');assert.equal(f.queue.state().jobs.length,0);assert.equal(f.service.history(f.A)[0].runId,a.runId);
 f.time(a.deadline+1);await assert.rejects(f.background.respond(f.A,{id:a.id,digest:a.digest,accept:true}),/DEADLINE_EXPIRED/);assert.equal(f.calls.length,1);assert.equal(f.service.history(f.A)[0].state,'skipped_expired');assert.deepEqual(fs.readdirSync(f.A),['source.txt']);assert.equal(f.background.list(f.A).length,0);
});
test('scenario edit cancels a real pending approval; stale second-window consent cannot continue',async t=>{
 const f=await fixture(t,{ask:true,execute:async(c,{background})=>{c.beforeDispatch();background.prepareRead({occurrenceId:c.occurrence.id,sourcePath:'source.txt'});return {outcome:'waiting_approval'}}});f.service.configure(f.A,f.request());await f.fire('resume',at('01T02:30'));const a=f.background.list(f.A)[0];f.service.configure(f.A,f.request({scenarioRevision:1,trigger:'timer_resume'}));await assert.rejects(f.background.respond(f.A,{id:a.id,digest:a.digest,accept:true}),/NOT_WAITING_APPROVAL/);assert.equal(f.service.history(f.A)[0].state,'cancelled');
});
test('legacy occurrence never receives invented Stage4 trigger provenance',async t=>{
 const f=await fixture(t);f.store.db.prepare('insert into schedule_occurrences(id,scheduleId,projectId,definitionRevision,scheduledForUTC,slot,state) values(?,?,?,?,?,?,?)').run('legacy',f.schedule.id,f.A,1,'2026-11-30T01:00:00.000Z',JSON.stringify({...f.schedule.nextDue,scheduledForUTC:'2026-11-30T01:00:00.000Z'}),'succeeded');
 f.service.configure(f.A,f.request());await f.fire('resume',at('01T02:30'));assert.equal(f.service.history(f.A).find(r=>r.id==='legacy').event,null);
});
test('cancelRun only cancels exact selected occurrence, not a newer pending occurrence',async t=>{
 let release;const gate=new Promise(r=>release=r);const f=await fixture(t,{execute:async(c,{calls})=>{c.beforeDispatch();calls.push(c.occurrence.id);await gate;return {outcome:'succeeded'}}});try{f.service.configure(f.A,f.request());f.time(at('01T02:30'));f.powerMonitor.emit('resume');await new Promise(r=>setImmediate(r));const old=f.service.history(f.A)[0];f.time(at('02T02:30'));f.powerMonitor.emit('resume');assert.equal(f.service.history(f.A).find(r=>r.id!==old.id).state,'pending');
 assert.equal(f.service.cancelRun(f.A,old.runId),true);assert.equal(f.service.history(f.A).find(r=>r.id!==old.id).state,'pending')}finally{release();await f.service.settled()}
});
for(const expired of [false,true])test('real exact Markdown checkpoint '+(expired?'expires with zero write/receipt':'writes once with a durable receipt and exact Run'),async t=>{
 const {scopedFiles}=await import('../core/files.mjs');
 const f=await fixture(t,{ask:true,execute:async(c,{background,A,calls})=>{c.beforeDispatch();calls.push(c.occurrence.id);const source=scopedFiles(A,'source.txt').read();background.prepare({occurrenceId:c.occurrence.id,name:'result.md',markdown:'# SYNTHETIC bounded output',sources:[{rootId:A,path:'source.txt',sha256:source.sha256}]});return {outcome:'waiting_approval'}}});
 f.store.setPolicy(f.A,{project:f.A,scope:'project',resource:'',tool:'files_read',decision:'allow'});f.service.configure(f.A,f.request());await f.fire('resume',at('01T02:30'));const a=f.background.list(f.A)[0];assert.equal(a.preview.tool,'files_create_markdown');
 if(expired){f.time(a.deadline+1);await assert.rejects(f.background.respond(f.A,{id:a.id,digest:a.digest,accept:true}),/DEADLINE_EXPIRED/)}else{const r=await f.background.respond(f.A,{id:a.id,digest:a.digest,accept:true});assert.equal(r.state,'succeeded');assert.equal(fs.readFileSync(path.join(f.A,'result.md'),'utf8'),'# SYNTHETIC bounded output')}
 const receipts=f.store.db.prepare("select detail from events where run=? and type='background-v1:Receipt'").all(a.runId).map(r=>JSON.parse(r.detail));assert.equal(receipts.filter(r=>r.outcome==='succeeded').length,expired?0:1);assert.equal(fs.existsSync(path.join(f.A,'result.md')),!expired);assert.equal(f.service.history(f.A)[0].runId,a.runId);await assert.rejects(f.background.respond(f.A,{id:a.id,digest:a.digest,accept:true}),/NOT_WAITING_APPROVAL/);assert.equal(f.calls.length,1);
});
test('native IPC wrapper: strict schemas, cancellation, project/revision races, literal answer; no renderer trigger IPC',async t=>{
 const f=await fixture(t);await f.service.stop();f.background.stop();const background=createBackgroundApproval({store:f.store,queue:f.queue,clock:()=>at('01T00:00')});t.after(()=>background.stop());const {registerStage4Automation}=await import(moduleURL),handlers={};let answer={response:0},hold=null,selected=f.A;
 const service=registerStage4Automation({store:f.store,queue:f.queue,background,powerMonitor:new EventEmitter(),bind:(k,fn)=>handlers[k]=fn,selected:p=>{assert.equal(p,selected,'SELECTED_PROJECT_CHANGED')},refresh:()=>{},dialog:{showMessageBox:async()=>hold?await hold:answer},windowFor:()=>null,app:{getLoginItemSettings:()=>({openAtLogin:false}),isPackaged:false},setInterval:()=>({unref(){}}),clearInterval:()=>{},clock:()=>at('01T00:00'),execute:async c=>{c.beforeDispatch();return {outcome:'succeeded'}}});t.after(()=>service.stop());
 assert.equal(handlers.automationTrigger,undefined);assert.equal(handlers.automationTick,undefined);assert.equal(handlers.automationStatus(null,f.A).scenarios[0].enabled,false);assert.throws(()=>handlers.automationHistory(null,f.B),/SELECTED_PROJECT/);
 const run=()=>handlers.automationConfigure(null,f.A,f.request());assert.equal((await run()).cancelled,true);assert.equal(service.status(f.A).scenarios[0].enabled,false);answer={response:'1'};assert.equal((await run()).cancelled,true);
 await assert.rejects(handlers.automationConfigure(null,f.A,{...f.request(),approved:true}),/INVALID/);let release;hold=new Promise(r=>release=r);const pending=run();await handlers.automationConfigure(null,f.A,f.request({enabled:false}));release({response:1});await assert.rejects(pending,/STALE_LIFECYCLE_REVIEW/);assert.equal(service.status(f.A).scenarios[0].enabled,false);
 hold=null;answer={response:1};await assert.rejects(run(),/STALE_SCENARIO_REVISION/);await handlers.automationConfigure(null,f.A,f.request({scenarioRevision:1}));assert.equal(service.status(f.A).scenarios[0].enabled,true);
 let release2;hold=new Promise(r=>release2=r);const pending2=handlers.automationConfigure(null,f.A,f.request({scenarioRevision:2}));selected=f.B;release2({response:1});await assert.rejects(pending2,/SELECTED_PROJECT/);assert.equal(service.status(f.A).scenarios[0].scenarioRevision,2);
});
test('module schema and scenario survive real SQLite snapshot/restore; legacy schedules stay inert',async t=>{
 const f=await fixture(t);const originalVersion=f.store.db.prepare('pragma user_version').get().user_version;assert.equal(f.service.status(f.A).scenarios[0].enabled,false);f.service.configure(f.A,f.request());const backup=f.store.snapshot(path.join(f.root,'backup')),destination=path.join(f.root,'restored.sqlite');Store.restore(backup,destination);const restored=new Store(destination);try{assert.equal(restored.db.prepare('pragma user_version').get().user_version,originalVersion);const sc=JSON.parse(restored.db.prepare('select payload from stage4_automation_scenarios').get().payload);assert.equal(sc.trigger,'resume');assert.equal(sc.scenarioRevision,1);assert.equal(restored.db.prepare('pragma foreign_key_check').all().length,0)}finally{restored.db.close()}
});
test('production LM adapter parks a real input checkpoint before any provider request',async t=>{
 let network=0;const previous=globalThis.fetch;globalThis.fetch=async()=>{network++;throw Error('NETWORK_FORBIDDEN_IN_OFFLINE_TEST')};
 try{const f=await fixture(t,{production:true,ask:true});f.service.configure(f.A,f.request());await f.fire('resume',at('01T02:30'));const a=f.background.list(f.A)[0];assert.ok(a,JSON.stringify({history:f.service.history(f.A),events:f.store.db.prepare('select type,detail from events').all()}));assert.equal(a.preview.tool,'files_read');assert.equal(a.preview.sourcePath,'source.txt');assert.equal(a.runId,f.service.history(f.A)[0].runId);assert.equal(network,0);assert.equal(f.queue.state().jobs.length,0);f.time(a.deadline+1);await assert.rejects(f.background.respond(f.A,{id:a.id,digest:a.digest,accept:true}),/DEADLINE_EXPIRED/);assert.equal(network,0);assert.deepEqual(fs.readdirSync(f.A),['source.txt'])}finally{globalThis.fetch=previous}
});
