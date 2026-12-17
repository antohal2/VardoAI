import {settleFixtures} from './fixture-stability028.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {createRequire} from 'node:module';
import {RunQueue} from '../core/queue.mjs';
import {createOccurrenceScheduler} from '../core/occurrences.mjs';
import {createBackgroundApproval} from '../core/background-approval.mjs';
import {createBackgroundLMExecutor} from '../core/background-lm.mjs';
const {Store}=createRequire(import.meta.url)('../desktop/store.cjs');
async function fixture(t,{output='ask',tools=['files_read','files_create_markdown']}={}){
 const root=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/b044-input-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));fs.writeFileSync(path.join(root,'source.txt'),'PRIVATE INPUT MARKER');
 await settleFixtures([path.join(root,'source.txt')]);
 let onRequest;const requests=[];const server=http.createServer(async(req,res)=>{let text='';for await(const b of req)text+=b;const body=JSON.parse(text);requests.push(body);await onRequest?.(body);const first=body.tools.length>0;res.setHeader('content-type','application/json');res.end(JSON.stringify({choices:[{finish_reason:first?'tool_calls':'stop',message:{role:'assistant',content:first?null:'# Continued input',...(first?{tool_calls:[{id:'read',type:'function',function:{name:'files_read',arguments:'{"path":"source.txt"}'}}]}:{})}}]}))});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 let store=new Store(path.join(root,'store.sqlite'));store.createProject(root);store.addSource(root,root,'source.txt');store.setConnection(root,'fixture');store.setPolicy(root,{project:root,scope:'project',resource:'',tool:'files_read',decision:'ask'});
 if(output!=='ask')store.setPolicy(root,{project:root,scope:'project',resource:'',tool:'files_create_markdown',decision:output});
 let now=Date.parse('2026-12-01T09:00Z');const clock=()=>now,queue=new RunQueue({limit:1});
 const d={recurrence:'daily',date:null,time:'08:00',timezone:'UTC',weekdays:[],enabled:true,prompt:'Generate harmless Markdown',connection:'lmstudio',model:'fixture',tools,missedPolicy:'coalesce_latest',maxLateness:14400000};store.saveSchedule(root,{id:null,definitionRevision:null,definition:d},Date.parse('2026-12-01T07:00Z'));
 let background,scheduler;function start(){background=createBackgroundApproval({store,queue,clock});const execute=createBackgroundLMExecutor({store,background,sourceFor:()=> 'source.txt',modelFor:()=>({id:'fixture',baseURL:`http://127.0.0.1:${server.address().port}/v1`})});scheduler=createOccurrenceScheduler({store,queue,clock,authorize:()=> 'allow',execute});}start();t.after(async()=>{background.stop();await scheduler.stop();store.db.close()});
 scheduler.tick();await scheduler.settled();
 return {root,requests,onRequest:fn=>onRequest=fn,get store(){return store},get background(){return background},get scheduler(){return scheduler},setNow:n=>now=n,restart:async()=>{background.stop();await scheduler.stop();store.db.close();store=new Store(path.join(root,'store.sqlite'));start()}};
}
test('input ask parks without content open; restart exact consent continues provider and independent output ask',async t=>{
 let sourceOpens=0;const open=fs.openSync;fs.openSync=function(p,...args){if(String(p).endsWith('/source.txt'))sourceOpens++;return open.call(this,p,...args)};t.after(()=>fs.openSync=open);
 const f=await fixture(t);assert.equal(sourceOpens,0);assert.equal(f.requests.length,0);const [row]=f.background.list(f.root);assert.ok(row,'durable input checkpoint required');assert.equal(row.preview.tool,'files_read');assert.equal(JSON.stringify(row).includes('PRIVATE INPUT MARKER'),false);assert.equal(row.preview.sources.length,1);
 await f.restart();assert.equal(sourceOpens,0);assert.equal(f.background.list(f.root)[0].digest,row.digest);
 const out=await f.background.respond(f.root,{id:row.id,digest:row.digest,accept:true});assert.equal(out.state,'waiting_approval');assert.equal(out.preview.tool,'files_create_markdown');assert.equal(f.requests.length,2);assert.ok(sourceOpens>0);assert.equal(fs.existsSync(out.preview.resource),false);
 await assert.rejects(f.background.respond(f.root,{id:row.id,digest:row.digest,accept:true}),/PREVIEW_MISMATCH/);
 await f.restart();const done=await f.background.respond(f.root,{id:out.id,digest:out.digest,accept:true});assert.equal(done.state,'succeeded');assert.match(fs.readFileSync(out.preview.resource,'utf8'),/Continued input/);assert.equal(f.requests.length,2);
 await assert.rejects(f.background.respond(f.root,{id:out.id,digest:out.digest,accept:true}),/NOT_WAITING_APPROVAL/);
});
test('presentation inspection reconciles deadlines without protected reads, grant or dispatch',async t=>{
 const f=await fixture(t),[row]=f.background.list(f.root),count=f.store.db.prepare('select count(*) n from runs').get().n;
 const open=fs.openSync;let protectedOpens=0;fs.openSync=function(p,...args){if(String(p)===path.join(f.root,'source.txt'))protectedOpens++;return open.call(this,p,...args)};
 try{
  assert.equal(f.background.inspect(f.root,row.id).state,'waiting_approval');
  f.setNow(row.deadline+1);assert.deepEqual(f.background.list(f.root),[]);
  const current=f.background.inspect(f.root,row.id);assert.equal(current.state,'invalidated');assert.equal(current.reason,'DEADLINE_EXPIRED');assert.equal(current.runId,row.runId);
  assert.equal(f.background.inspect('/not-the-project',row.id),null);
  assert.equal(protectedOpens,0);assert.equal(f.requests.length,0);assert.equal(f.store.db.prepare('select count(*) n from runs').get().n,count);
  assert.equal(f.store.db.prepare("select count(*) n from events where type='background:input-consent'").get().n,0);
 }finally{fs.openSync=open}
});
test('declining input is durable and never invokes the provider',async t=>{
 const f=await fixture(t),[row]=f.background.list(f.root);const out=await f.background.respond(f.root,{id:row.id,digest:row.digest,accept:false});assert.equal(out.state,'denied');await f.restart();f.scheduler.tick();await f.scheduler.settled();assert.equal(f.requests.length,0);assert.deepEqual(f.background.list(f.root),[]);
});
test('input consent preserves explicit output allow without a second approval or replay',async t=>{
 const f=await fixture(t,{output:'allow'}),[row]=f.background.list(f.root);const out=await f.background.respond(f.root,{id:row.id,digest:row.digest,accept:true});assert.equal(out.state,'succeeded');const files=fs.readdirSync(f.root).filter(p=>p.endsWith('.md'));assert.equal(files.length,1);assert.match(fs.readFileSync(path.join(f.root,files[0]),'utf8'),/Continued input/);assert.equal(f.requests.length,2);await f.restart();assert.deepEqual(f.background.list(f.root),[]);assert.equal(f.requests.length,2);
});
test('revocation after verified output cannot erase a known successful effect',async t=>{
 const f=await fixture(t,{output:'allow'}),[row]=f.background.list(f.root),record=f.store.record.bind(f.store);f.store.record=(run,type,detail)=>{record(run,type,detail);if(type==='background-lm:completed')f.store.revokeSource(f.root,row.preview.sources[0].sourceId)};
 const result=await f.background.respond(f.root,{id:row.id,digest:row.digest,accept:true});assert.equal(result.state,'succeeded');assert.equal(fs.readdirSync(f.root).filter(p=>p.endsWith('.md')).length,1);
});
test('lost success receipt on input continuation output stays unknown and cannot replay',async t=>{
 const f=await fixture(t,{output:'allow'}),[row]=f.background.list(f.root),record=f.store.record.bind(f.store);f.store.record=(run,type,detail)=>{const entry=JSON.parse(detail||'{}');if(type==='v1:Receipt'&&entry.outcome==='succeeded'&&entry.detail?.path?.endsWith('.md'))throw Error('Synthetic receipt loss');return record(run,type,detail)};
 await assert.rejects(f.background.respond(f.root,{id:row.id,digest:row.digest,accept:true}));assert.equal(fs.readdirSync(f.root).filter(p=>p.endsWith('.md')).length,1);assert.equal(f.store.db.prepare('select state from background_approvals where id=?').get(row.id).state,'unknown');await f.restart();f.scheduler.tick();await f.scheduler.settled();assert.equal(f.requests.length,2);
});
test('dispatched input recovery is unknown and cannot replay consent/provider',async t=>{
 const f=await fixture(t),[row]=f.background.list(f.root);f.store.db.prepare("update background_approvals set state='dispatched' where id=?").run(row.id);await f.restart();assert.equal(f.scheduler.occurrences(f.root)[0].state,'needs_reconciliation');assert.equal(f.store.db.prepare('select state from background_approvals where id=?').get(row.id).state,'unknown');await assert.rejects(f.background.respond(f.root,{id:row.id,digest:row.digest,accept:true}),/NOT_WAITING_APPROVAL/);f.scheduler.tick();await f.scheduler.settled();assert.equal(f.requests.length,0);
});
test('input approval deadline is separate from original start lateness and never extended for output',async t=>{
 const f=await fixture(t),[row]=f.background.list(f.root),occ=f.scheduler.occurrences(f.root)[0];assert.ok(row.deadline>occ.deadline);f.setNow(occ.deadline+1);const output=await f.background.respond(f.root,{id:row.id,digest:row.digest,accept:true});assert.equal(output.deadline,row.deadline);assert.equal(output.preview.tool,'files_create_markdown');f.setNow(row.deadline+1);await assert.rejects(f.background.respond(f.root,{id:output.id,digest:output.digest,accept:true}),/DEADLINE_EXPIRED/);assert.equal(fs.existsSync(output.preview.resource),false);
});
for(const change of ['revocation','deadline','cancel'])test('in-flight input '+change+' aborts provider and cannot reach output',async t=>{
 const f=await fixture(t),[row]=f.background.list(f.root);f.onRequest(async()=>{if(change==='revocation')f.store.revokeSource(f.root,row.preview.sources[0].sourceId);if(change==='deadline')f.setNow(row.deadline+1);if(change==='cancel')f.scheduler.cancel(f.root,row.occurrenceId);await new Promise(r=>setTimeout(r,150))});
 await assert.rejects(f.background.respond(f.root,{id:row.id,digest:row.digest,accept:true}));assert.equal(f.requests.length,1);assert.deepEqual(f.background.list(f.root),[]);assert.equal(fs.readdirSync(f.root).filter(p=>p.endsWith('.md')).length,0);
});
for(const tools of [[],['files_read'],['files_create_markdown']])test('input adapter never widens declared schedule tools '+JSON.stringify(tools),async t=>{
 const f=await fixture(t,{tools});assert.deepEqual(f.background.list(f.root),[]);assert.equal(f.requests.length,0);assert.equal(f.scheduler.occurrences(f.root)[0].state,'denied');
});
test('metadata-to-open replacement fails before any source bytes are read',async t=>{
 const f=await fixture(t),[row]=f.background.list(f.root),open=fs.openSync,read=fs.readSync;let swapped=false,reads=0;fs.openSync=function(p,...args){if(String(p)===path.join(f.root,'source.txt')&&!swapped){swapped=true;fs.renameSync(p,p+'.old');fs.writeFileSync(p,'REPLACEMENT')}return open.call(this,p,...args)};fs.readSync=function(...args){reads++;return read.apply(this,args)};
 try{await assert.rejects(f.background.respond(f.root,{id:row.id,digest:row.digest,accept:true}));assert.equal(swapped,true);assert.equal(reads,0);assert.equal(f.requests.length,0)}finally{fs.openSync=open;fs.readSync=read}
});
test('forged input-consent proof cannot open content while preparing output',async t=>{
 const f=await fixture(t),[row]=f.background.list(f.root),open=fs.openSync;let opens=0;fs.openSync=function(p,...args){if(String(p)===path.join(f.root,'source.txt'))opens++;return open.call(this,p,...args)};
 try{assert.throws(()=>f.background.prepare({occurrenceId:row.occurrenceId,name:'forged.md',markdown:'not approved',sources:row.preview.sources.map(s=>({rootId:s.rootId,path:s.path})),readConsent:{digest:row.digest,sources:row.preview.sources}}));assert.equal(opens,0);assert.equal(f.requests.length,0)}finally{fs.openSync=open}
});
test('notification click routes the exact persisted project and Run, never an approval',async t=>{
 const f=await fixture(t);const [row]=f.background.list(f.root);f.background.stop();const {registerBackgroundApproval}=await import('../desktop/background-approval.mjs');
 const notifications=[],opened=[];class Notification{static isSupported(){return true}constructor(){this.handlers={};notifications.push(this)}on(k,fn){this.handlers[k]=fn}show(){}}
 const service=registerBackgroundApproval({store:f.store,queue:new RunQueue(),clock:()=>Date.parse('2026-12-01T09:00Z'),bind:()=>{},selected:()=>{},refresh:()=>{},dialog:{showMessageBox:()=>{throw Error('Click cannot review')}},windowFor:()=>null,Notification,showMain:target=>opened.push(target)});t.after(()=>service.stop());
 assert.ok(notifications[0],JSON.stringify(f.store.db.prepare('select state,reason from background_approvals').all()));notifications[0].handlers.click();assert.deepEqual(opened,[{projectId:f.root,runId:row.runId,id:row.id,occurrenceId:row.occurrenceId}]);assert.equal(service.list(f.root)[0].state,'waiting_approval');assert.equal(f.requests.length,0);
});
for(const change of ['deny','revision','identity','scope','source-revocation','root-revocation','cancel','deadline','definition'])test('input consent rejects '+change+' before opening content/provider',async t=>{
 const f=await fixture(t),[row]=f.background.list(f.root);assert.ok(row,'input ask is durable');
 if(change==='deny')f.store.setPolicy(f.root,{project:f.root,scope:'resource',resource:path.join(f.root,'source.txt'),tool:'files_read',decision:'deny'});
 if(change==='revision')fs.writeFileSync(path.join(f.root,'source.txt'),'CHANGED INPUT');
 if(change==='identity'){fs.unlinkSync(path.join(f.root,'source.txt'));fs.writeFileSync(path.join(f.root,'source.txt'),'PRIVATE INPUT MARKER')}
 if(change==='scope'){fs.writeFileSync(path.join(f.root,'another.txt'),'another');f.store.addSource(f.root,f.root,'another.txt')}
 if(change==='source-revocation')f.store.revokeSource(f.root,row.preview.sources[0].sourceId);
 if(change==='root-revocation')f.store.revokeRoot(f.root,f.root);
 if(change==='cancel')f.scheduler.cancel(f.root,row.occurrenceId);
 if(change==='deadline')f.setNow(row.deadline+1);
 if(change==='definition'){const s=f.store.schedules(f.root)[0];f.store.saveSchedule(f.root,{id:s.id,definitionRevision:s.definitionRevision,definition:{...s.definition,prompt:'Changed'}},Date.parse('2026-12-01T09:01Z'))}
 let opens=0;const open=fs.openSync;fs.openSync=function(p,...args){if(String(p).endsWith('/source.txt'))opens++;return open.call(this,p,...args)};try{await assert.rejects(f.background.respond(f.root,{id:row.id,digest:row.digest,accept:true}));assert.equal(opens,0);assert.equal(f.requests.length,0)}finally{fs.openSync=open}
});
