import {settleFixtures} from './fixture-stability028.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {EventEmitter} from 'node:events';
import {Store} from '../desktop/store.cjs';
import {RunQueue} from '../core/queue.mjs';
import {createBackgroundApproval} from '../core/background-approval.mjs';
import {createBackgroundLifecycle} from '../desktop/background-lifecycle.mjs';
import review from '../desktop/native-review.cjs';
import route from '../desktop/codex-route.cjs';

// Only the provider transport and clock are fixtures. Store, timer callback,
// policy, source descriptor, queue, checkpoint continuation and write are real.
async function fixture(t,{read='ask',write='ask'}={}){
 const project=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/b033-')),db=path.join(project,'state.sqlite');
 fs.writeFileSync(path.join(project,'selected.txt'),'synthetic selected');fs.writeFileSync(path.join(project,'other.txt'),'never disclosed');
 await settleFixtures(['selected.txt','other.txt'].map(n=>path.join(project,n)));
 let store=new Store(db),time=Date.parse('2026-12-01T10:00Z'),timer,background,service;
 store.createProject(project);const source=store.addSource(project,project,'selected.txt');store.addSource(project,project,'other.txt');
 store.setConnection(project,'unrelated-local');store.addCodexConnection(project,'gpt-6.2-sol');
 for(const [tool,decision] of [['files_read',read],['files_create_markdown',write]])store.setPolicy(project,{project,scope:'project',resource:'',tool,decision});
 const definition={recurrence:'daily',date:null,time:'10:01',timezone:'UTC',weekdays:[],enabled:true,prompt:'Synthetic schedule',connection:route.origin,model:'gpt-6.2-sol',tools:['files_read','files_create_markdown'],missedPolicy:'coalesce_latest',maxLateness:14400000};
 const row=store.saveSchedule(project,{id:null,definitionRevision:null,definition},time),request={id:row.id,definitionRevision:1,sourceId:source.id};
 const f={calls:0,deliveries:0,auth:true,project,request,afterDelivery:()=>{}};
 const host={isAuthenticated:()=>f.auth,async run({lease,prompt,signal}){f.calls++;assert.equal(prompt,definition.prompt);if(f.hold)await f.hold(signal);await lease.reply({kind:'callback',callId:'fixture-call',tool:'files_read',arguments:{path:'source.txt'}},r=>{assert.equal(r.result.text,'synthetic selected');f.deliveries++});f.afterDelivery();return 'synthetic answer';}};
 function build(){const queue=new RunQueue({limit:1});background=createBackgroundApproval({store,queue,clock:()=>time});service=createBackgroundLifecycle({store,queue,background,getCodexService:()=>host,powerMonitor:new EventEmitter(),clock:()=>time,setInterval:fn=>{timer=fn;return {unref(){}}},clearInterval(){}});}
 build();t.after(async()=>{background.stop();await service.stop();store.db.close();fs.rmSync(project,{recursive:true,force:true})});
 f.artifacts=()=>store.db.prepare("select detail from events where type='artifact:Artifact'").all().map(row=>JSON.parse(row.detail));
 f.onPreparedWrite=fn=>{const record=store.record.bind(store);store.record=(id,type,detail)=>{record(id,type,detail);if(type==='background-v1:Receipt'&&JSON.parse(detail).outcome==='prepared')fn(id)}};
 f.cancelActive=()=>{const {runId}=store.db.prepare('select runId from schedule_occurrences').get();return service.cancelRun(project,runId)};
 return Object.assign(f,{enable:()=>service.enable(project,request),disable:()=>service.disable(project,row.id),async due(){time+=60000;timer();await service.settled()},pending:()=>background.list(project),respond:(r,accept)=>background.respond(project,{id:r.id,digest:r.digest,accept}),cancel:r=>background.cancelWaiting(project,r.runId),async restart(){background.stop();await service.stop();store.db.close();store=new Store(db);f.auth=false;build()},outputs:()=>fs.readdirSync(project).filter(n=>n.endsWith('.md')),revoke:()=>store.revokeSource(project,source.id)});
}
test('no authenticated live host: an installed or connected route does not authorize an occurrence',async t=>{const f=await fixture(t);for(const v of [false,'true',undefined]){f.auth=v;assert.throws(f.enable,/CODEX_AUTH_REQUIRED/)}f.auth=true;f.enable();f.auth=false;await f.due();assert.equal(f.calls,0);assert.deepEqual(f.pending(),[])});
test('Codex read ask shows only selected source and actual recipient; write ask is a separate exact decision',async t=>{const f=await fixture(t);f.enable();await f.due();const [input]=f.pending();assert.equal(f.calls,0);assert.deepEqual(input.preview.sources.map(s=>s.path),['selected.txt']);const text=review.backgroundOptions(input,'details','test','http://127.0.0.1:1234').detail;assert.match(text,/Codex/);assert.doesNotMatch(text,/LM Studio|127\.0\.0\.1/);const output=await f.respond(input,true);assert.equal(output.preview.tool,'files_create_markdown');assert.notEqual(output.digest,input.digest);assert.equal(f.calls,1);assert.deepEqual(f.outputs(),[]);await assert.rejects(f.respond(input,true),/MISMATCH/);await f.respond(output,true);assert.match(fs.readFileSync(path.join(f.project,output.preview.name),'utf8'),/synthetic answer/);assert.equal(f.calls,1)});
for(const write of ['allow','ask'])test('scheduled Codex registers only the selected source for explicit viewer open: '+write,async t=>{const f=await fixture(t,{read:'allow',write});f.enable();await f.due();if(write==='ask')await f.respond(f.pending()[0],true);assert.equal(f.artifacts().length,1);const [a]=f.artifacts();assert.equal(a.path,path.join(f.project,f.outputs()[0]));assert.deepEqual(a.lineage.map(s=>[s.path,s.readTool]),[['selected.txt','files_read']]);assert.match(a.identity,/^\d+:\d+$/);assert.equal(f.calls,1)});
test('explicit allow on both tools writes without asking',async t=>{const f=await fixture(t,{read:'allow',write:'allow'});f.enable();await f.due();assert.equal(f.deliveries,1);assert.deepEqual(f.pending(),[]);assert.equal(f.outputs().length,1)});
test('cancellation while reacquiring a parked write wins before actual mutation',async t=>{const f=await fixture(t,{read:'allow'});f.enable();await f.due();const [write]=f.pending();f.onPreparedWrite(id=>assert.equal(f.cancel({runId:id}),true));await assert.rejects(f.respond(write,true));assert.deepEqual(f.outputs(),[])});
test('active occurrence cancellation aborts the provider before callback disclosure',async t=>{const f=await fixture(t,{read:'allow',write:'allow'});let started;const ready=new Promise(r=>started=r);f.hold=signal=>new Promise(resolve=>{signal.addEventListener('abort',resolve,{once:true});started()});f.enable();const due=f.due();await ready;assert.equal(f.cancelActive(),true);await due;assert.equal(f.deliveries,0);assert.deepEqual(f.outputs(),[])});
test('restart retains write preview, not auth or grant: no replay, explicit fresh decision only',async t=>{const f=await fixture(t,{read:'allow'});f.enable();await f.due();const [write]=f.pending();assert.equal(write.preview.tool,'files_create_markdown');await f.restart();assert.deepEqual(f.pending().map(r=>r.digest),[write.digest]);await assert.rejects(f.respond(write,true),/CODEX_AUTH_REQUIRED/);assert.deepEqual(f.outputs(),[]);f.auth=true;await f.respond(write,true);assert.equal(f.outputs().length,1);assert.equal(f.calls,1)});
for(const change of ['deny','cancel','epoch','signout','disable','restart'])test('parked read: '+change+' cannot deliver',async t=>{const f=await fixture(t);f.enable();await f.due();const [input]=f.pending();if(change==='deny')await f.respond(input,false);if(change==='cancel')assert.equal(f.cancel(input),true);if(change==='epoch')f.revoke();if(change==='signout')f.auth=false;if(change==='disable'){f.disable();f.enable()}if(change==='restart')await f.restart();await assert.rejects(f.respond(input,true));assert.equal(f.calls,0);assert.deepEqual(f.outputs(),[])});
test('signout after callback cannot write; explicit write deny cannot park or create',async t=>{for(const drop of [true,false]){const f=await fixture(t,{read:'allow',write:drop?'allow':'deny'});if(drop)f.afterDelivery=()=>{f.auth=false};f.enable();await f.due();assert.equal(f.deliveries,1);assert.deepEqual(f.pending(),[]);assert.deepEqual(f.outputs(),[])}});
