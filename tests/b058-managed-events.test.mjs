import {settleFixtures} from './fixture-stability028.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import http from 'node:http';import {randomUUID} from 'node:crypto';
import {fixture} from './b041-managed-fixture.mjs';import {createManagedEvents,registerManagedEvents} from '../desktop/managed-events.mjs';import {createProjectTasks} from '../desktop/project-tasks.mjs';import {RunQueue} from '../core/queue.mjs';
async function setup(t){
 const f=fixture(t),requests=[];let now=Date.now(),auth=true,codexCalls=0;
 const server=http.createServer(async(req,res)=>{let text='';for await(const b of req)text+=b;if(req.method==='GET')return res.end(JSON.stringify({data:[{id:'fixture'}]}));const b=JSON.parse(text);requests.push(b);const first=b.tools.length>0;res.setHeader('content-type','application/json');res.end(JSON.stringify({model:'fixture',choices:[{finish_reason:first?'tool_calls':'stop',message:{role:'assistant',content:first?null:'# RESULT_SOURCE_ONLY',...(first?{tool_calls:[{id:'read',type:'function',function:{name:'files_read',arguments:'{"path":"original.md"}'}}]}:{})}}]}))});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>server.close());fs.writeFileSync(f.project+'/original.md','SOURCE_ALLOWED_058');
 await settleFixtures([f.project+'/original.md']);
 const source=f.store.project(f.project).sources[0],route=f.store.addLocalConnection(f.project,{model:'fixture',origin:'http://127.0.0.1:'+server.address().port});
 f.store.setPolicy(f.project,{project:f.project,scope:'project',resource:'',tool:'files_read',decision:'ask'});f.store.setPolicy(f.project,{project:f.project,scope:'project',resource:'',tool:'files_create_markdown',decision:'ask'});
 const queue=new RunQueue({limit:2}),clock=()=>now,host={isAuthenticated:()=>auth,async run({lease}){codexCalls++;await lease.reply({kind:'callback',callId:'event-test',tool:'files_read',arguments:{path:'source.txt'}},r=>assert.equal(r.result.text,'SOURCE_ALLOWED_058'));return '# CODEX_FIXTURE';}};
 let tasks,events;const init=()=>{tasks=createProjectTasks({store:f.store,queue,clock,getCodexService:()=>host});events=createManagedEvents({store:f.store,tasks,clock,getCodexService:()=>host})};init();
 t.after(async()=>{events.stop();await tasks.stop()});
 const task=tasks.create(f.project,{title:'Event task',prompt:'Summarize only source',sourceIds:[source.id],connectionId:route.connectionId,priority:'normal',dueDate:null});
 const request=(type='managed_created')=>({id:randomUUID(),revision:0,enabled:true,type,taskId:task.id,taskRevision:task.revision,sourceId:source.id,connectionId:route.connectionId});
 return {...f,get store(){return f.store},get tasks(){return tasks},get events(){return events},requests,source,route,task,request,now:n=>now=n,auth:v=>auth=v,codexCalls:()=>codexCalls,restart:async()=>{events.stop();await tasks.stop();f.reopen();init()},flush:async()=>{events.drain();await tasks.settled()},accept:c=>tasks.respond(f.project,{id:c.id,digest:c.digest,accept:true})};
}
const count=(f,table)=>f.store.db.prepare('select count(*) n from '+table).get().n;
test('B058 real B041 receipt → one Task, independent consent → real Markdown; no document context',async t=>{
 const f=await setup(t);f.events.configure(f.project,f.request());const d=await f.create('DOCUMENT_PRIVATE_058');await f.flush();
 const history=f.events.history(f.project);assert.equal(history.length,1);assert.equal(history[0].receiptId,d.receipt.receiptId);assert.equal(history[0].type,'managed_created');assert.ok(history[0].runId);assert.equal(f.requests.length,0);
 const cp=f.tasks.approvals(f.project)[0],write=await f.accept(cp);assert.equal(write.preview.tool,'files_create_markdown');assert.equal(f.requests.length,2);assert.match(JSON.stringify(f.requests),/SOURCE_ALLOWED_058/);assert.doesNotMatch(JSON.stringify(f.requests),/DOCUMENT_PRIVATE_058|Managed QA|ManagedDocumentReceipt|managed_created/);
 await f.accept(write);assert.match(fs.readFileSync(write.preview.resource,'utf8'),/RESULT_SOURCE_ONLY/);assert.equal(f.events.history(f.project)[0].state,'succeeded');assert.equal(count(f,'managed_event_log'),1);assert.equal(count(f,'schedule_occurrences'),0);assert.equal(count(f,'schedules'),0);
 f.events.notify();f.events.notify();await f.flush();assert.equal(count(f,'task_attempts'),1);assert.equal(f.requests.length,2);
});
test('B058 two types are distinct; draft/view/denial do not emit, duplicate Receipt cannot replay',async t=>{
 const f=await setup(t);f.events.configure(f.project,f.request('managed_version'));const d=await f.create('PRIVATE_BASE');assert.equal(f.events.history(f.project).length,0);
 const dr=await f.draft(d.document,'PRIVATE_DRAFT');await f.flush();assert.equal(count(f,'task_attempts'),0);f.setAnswer(async()=>false);await assert.rejects(f.exec({operation:'save',documentId:d.document.id,draftId:dr.draft.id,revision:dr.draft.revision}),{code:'APPROVAL_DENIED'});assert.equal(count(f,'managed_event_log'),1);
 f.setAnswer(async()=>true);const r=await f.exec({operation:'save',documentId:d.document.id,draftId:dr.draft.id,revision:dr.draft.revision});await f.flush();assert.equal(f.events.history(f.project)[0].type,'managed_version');assert.equal(count(f,'task_attempts'),1);
 for(let i=0;i<3;i++){f.store.record(r.receipt.runId,'managed:Receipt',JSON.stringify(r.receipt));f.events.drain()}
 await f.flush();assert.equal(count(f,'task_attempts'),1);assert.equal(count(f,'managed_event_log'),2);assert.equal(f.requests.length,0);
});
test('B058 old receipts, setup, view, editing and wrong project do not run; disabled records reason',async t=>{
 const f=await setup(t),old=await f.create('OLD_PRIVATE');const req=f.request();let rule=f.events.configure(f.project,req);f.store.record(old.receipt.runId,'managed:Receipt',JSON.stringify(old.receipt));await f.flush();assert.equal(count(f,'task_attempts'),0);
 assert.equal(f.events.status(f.other).rules.length,0);assert.equal(f.events.history(f.other).length,0);assert.throws(()=>f.events.configure(f.other,req));
 f.events.configure(f.project,{...req,revision:rule.revision,enabled:false});await f.create('DISABLED_PRIVATE');await f.flush();assert.equal(count(f,'task_attempts'),0);assert.equal(f.events.history(f.project)[0].reason,'RULE_DISABLED');assert.equal(f.requests.length,0);
});
for(const cause of ['disable','task','permission','source','expiry','epoch'])test('B058 exact checkpoint rejects '+cause+' without source opens/model requests',async t=>{
 const f=await setup(t),req=f.request(),rule=f.events.configure(f.project,req);await f.create('PRIVATE');await f.flush();const cp=f.tasks.approvals(f.project)[0];assert.ok(cp);
 if(cause==='disable')f.events.configure(f.project,{...req,revision:rule.revision,enabled:false});
 if(cause==='task')f.tasks.update(f.project,{id:f.task.id,revision:f.task.revision,patch:{prompt:'CHANGED'}});
 if(cause==='permission')f.store.setPolicy(f.project,{project:f.project,scope:'project',resource:'',tool:'files_read',decision:'deny'});
 if(cause==='source')f.store.revokeSource(f.project,f.source.id);
 if(cause==='expiry')f.now(cp.deadline+1);
 if(cause==='epoch')f.store.bump(f.project,'contextEpoch');
 const open=fs.openSync;let opens=0;fs.openSync=function(p,...a){if(String(p)===f.project+'/original.md')opens++;return open.call(this,p,...a)};
 try{await assert.rejects(f.accept(cp));assert.equal(opens,0);assert.equal(f.requests.length,0)}finally{fs.openSync=open}
});
test('B058 crash boundary before claim has explicit skip; parked Run recovers without replay',async t=>{
 const f=await setup(t);f.events.configure(f.project,f.request());await f.create('PENDING');assert.equal(count(f,'task_attempts'),0);await f.restart();assert.equal(f.events.history(f.project)[0].reason,'CORE_RESTART_NO_REPLAY');await f.flush();assert.equal(count(f,'task_attempts'),0);
 await f.create('NEXT');await f.flush();const cp=f.tasks.approvals(f.project)[0],run=cp.runId;await f.restart();assert.equal(f.tasks.approvals(f.project)[0].runId,run);assert.equal(count(f,'task_attempts'),1);assert.equal(f.requests.length,0);const write=await f.accept(f.tasks.approvals(f.project)[0]);await f.accept(write);await f.restart();await f.flush();assert.equal(count(f,'task_attempts'),1);assert.equal(f.requests.length,2);
});
test('B058 receipt failure and claim failure are atomic; unrelated signal and recursion cannot emit',async t=>{
 const f=await setup(t);f.events.configure(f.project,f.request());f.store.db.exec("create trigger fail_receipt after insert on managed_event_log begin select raise(ABORT,'receipt fault'); end");await assert.rejects(f.create('ROLLBACK'),/receipt fault/);assert.equal(count(f,'managed_event_log'),0);assert.equal(count(f,'stage4_managed_text'),0);f.store.db.exec('drop trigger fail_receipt');
 const id=f.store.begin('forged','Core local','',f.other);f.store.record(id,'managed:Receipt',JSON.stringify({kind:'ManagedDocumentReceipt',version:1,outcome:'succeeded',projectId:f.project}));assert.equal(count(f,'managed_event_log'),0);
 await f.create('CLAIM');f.store.db.exec("create trigger fail_claim before update on managed_event_deliveries when NEW.runId is not null begin select raise(ABORT,'claim fault'); end");await f.flush();assert.equal(count(f,'task_attempts'),0);assert.equal(f.events.history(f.project)[0].reason,'ERR_SQLITE_ERROR');f.store.db.exec('drop trigger fail_claim');
});
test('B058 native preview is truthful without rules; rules changing during B041 review reject late consent',async t=>{
 const f=await setup(t);await f.create('NO_RULE');assert.match(f.reviews.at(-1).boundary,/Подходящих включённых событийных правил нет/);assert.equal(f.requests.length,0);
 const req=f.request();f.events.configure(f.project,req);f.setAnswer(async preview=>{assert.match(preview.boundary,/После успешного сохранения событие/);f.events.configure(f.project,{...req,revision:1,enabled:false});return true});await assert.rejects(f.create('RACE'),/EVENT_RULES_CHANGED/);assert.equal(count(f,'stage4_managed_text'),1);assert.equal(count(f,'task_attempts'),0);
});
test('B058 native activation binds exact revision/project; no renderer grant or event emitter',async t=>{
 const f=await setup(t),handlers=new Map();let selected=f.project;registerManagedEvents({service:f.events,bind:(k,fn)=>handlers.set(k,fn),selected:p=>{if(p!==selected)throw Error('STALE_PROJECT')},review:async()=>{selected=f.other;return true}});
 assert.deepEqual([...handlers.keys()].sort(),['eventConfigure','eventHistory','eventStatus']);const req=f.request();await assert.rejects(handlers.get('eventConfigure')({},f.project,{...req,approved:true}),/INVALID_EVENT_RULE/);await assert.rejects(handlers.get('eventConfigure')({},f.project,req),/STALE_PROJECT/);assert.equal(count(f,'managed_event_rules'),0);assert.equal(count(f,'task_attempts'),0);
});
test('B058 two competing receipts for same busy scenario get one Run and explicit busy skip; separate rules correlate separately',async t=>{
 const f=await setup(t);f.events.configure(f.project,f.request());await Promise.all([f.create('ONE'),f.create('TWO')]);await f.flush();assert.equal(count(f,'task_attempts'),1);assert.deepEqual(f.events.history(f.project).map(x=>x.reason).sort(),['','TASK_ALREADY_ACTIVE']);
});
test('B058 subscription route uses B040 separately, no fallback on lost auth',async t=>{
 const f=await setup(t),route=f.store.addCodexConnection(f.project,'gpt-6.2-sol'),task=f.tasks.update(f.project,{id:f.task.id,revision:1,patch:{connectionId:route.connectionId}}),req={...f.request(),taskRevision:task.revision,connectionId:route.connectionId};f.events.configure(f.project,req);await f.create('CODEX_DOC_PRIVATE');await f.flush();let cp=f.tasks.approvals(f.project)[0];const write=await f.accept(cp);await f.accept(write);assert.equal(f.codexCalls(),1);assert.equal(f.requests.length,0);f.auth(false);await f.create('NO_AUTH');await f.flush();assert.equal(f.events.history(f.project)[0].reason,'CODEX_AUTH_REQUIRED');assert.equal(count(f,'task_attempts'),1);
});
test('B058 delayed claim keeps event deadline, including preview and late consent',async t=>{
 const f=await setup(t);f.events.configure(f.project,f.request());await f.create('DELAYED');const created=f.store.db.prepare('select created from managed_event_log').get().created;f.now(created+3600000);await f.flush();const cp=f.tasks.approvals(f.project)[0];assert.equal(cp.deadline,created+14400000);assert.equal(f.store.db.prepare('select deadline from task_dispatches').get().deadline,cp.deadline);f.now(cp.deadline+1);await assert.rejects(f.accept(cp));assert.equal(f.requests.length,0);
});
test('B058 global admission pause blocks new events but preserves existing exact asks',async t=>{
 const f=await setup(t);f.events.configure(f.project,f.request());await f.create('STARTED');await f.flush();const cp=f.tasks.approvals(f.project)[0];f.store.newWorkPaused=()=>true;const write=await f.accept(cp);await f.accept(write);assert.equal(f.events.history(f.project)[0].state,'succeeded');await f.create('NEW_WHILE_PAUSED');await f.flush();assert.equal(f.events.history(f.project)[0].reason,'NEW_WORK_PAUSED');assert.equal(count(f,'task_attempts'),1);assert.equal(f.requests.length,2);
});
test('B058 one receipt fans out once per distinct configured Task/rule, competing drains cannot replay',async t=>{
 const f=await setup(t);const second=f.tasks.create(f.project,{title:'Second exact event Task',prompt:'Summarize only source',sourceIds:[f.source.id],connectionId:f.route.connectionId,priority:'normal',dueDate:null});f.events.configure(f.project,f.request());f.events.configure(f.project,{...f.request(),taskId:second.id,taskRevision:second.revision});const contender=createManagedEvents({store:f.store,tasks:f.tasks});t.after(()=>contender.stop());const d=await f.create('FANOUT');f.events.drain();contender.drain();await f.flush();assert.equal(count(f,'task_attempts'),2);const h=f.events.history(f.project);assert.equal(h.length,2);assert.equal(new Set(h.map(x=>x.runId)).size,2);assert.ok(h.every(x=>x.receiptId===d.receipt.receiptId));f.store.record(d.receipt.runId,'managed:Receipt',JSON.stringify(d.receipt));contender.drain();await f.flush();assert.equal(count(f,'task_attempts'),2);assert.equal(f.requests.length,0);
});
test('B058 event-origin Run cannot recursively publish another event even with a valid managed receipt',async t=>{
 const f=await setup(t);f.events.configure(f.project,f.request());const io=f.io();
 // Synthetic provenance fault: mark an otherwise real B041 Run as event-origin.
 f.store.db.prepare('insert into task_attempts values(?,?,?,?,?,?,?)').run(io.runId,f.task.id,f.project,null,1,JSON.stringify({event:{deliveryId:'synthetic-recursion-provenance'}}),Date.now());
 const d=await f.service.execute(f.project,{operation:'createManaged',title:'Recursion control',text:'PRIVATE',requestId:randomUUID()},io);assert.equal(d.receipt.outcome,'succeeded');assert.equal(count(f,'stage4_managed_text'),1);assert.equal(count(f,'managed_event_log'),0);assert.equal(count(f,'managed_event_deliveries'),0);assert.equal(f.requests.length,0);
});
