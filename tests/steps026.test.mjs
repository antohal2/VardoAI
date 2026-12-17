import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Store} from '../desktop/store.cjs';
import {createSteps} from '../desktop/steps026.cjs';
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'steps026-')),store=new Store(join(dir,'db'));
 t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true})});
 store.createProject(dir);store.setConnection(dir,'Qwen');
 const dialogId=store.dialogState(dir).activeDialogId;
 const run=prompt=>store.beginDialogRun(dir,{dialogId,model:'Qwen',file:'',prompt});
 const id=run('Цель'),service=createSteps(store);
 store.update(id,'Завершено','1. Начать | А\n2. Закончить | Б');service.tag(id,dir);
 const view=()=>service.command(dir,{id,op:'view'});
 const cmd=(op,body,rev=view().rev)=>service.command(dir,{op,id,body,rev});
 const ready=()=>{cmd('save',view().body);cmd('approve')};
 const answer=(text)=>{
  const ticket=cmd('start'),r=run(ticket.prompt);
  service.link(ticket,r);store.update(r,'Завершено',text);service.finish(ticket,true);
  return {r,ticket};
 };
 return {view,cmd,ready,answer,run,service,store,dir,id};
}
test('approval is pinned to a saved version, invalid edits never dispatch',t=>{
 const {cmd,view,ready,store,dir}=fixture(t);
 assert.throws(()=>cmd('approve'));
 assert.throws(()=>cmd('start'));
 assert.throws(()=>cmd('save',{goal:'test',steps:[]}));
 ready();const p=view();
 assert.equal(p.version,1);assert.equal(p.body.steps.length,2);
 cmd('save',p.body);
 assert.equal(view().version,2);
 assert.throws(()=>cmd('start'));
 assert.throws(()=>cmd('approve',null,p.rev));
 assert.equal(store.state().runs.length,1);
 store.createDialog(dir);assert.throws(view);
});
test('only accepted results pass to next step, duplicate launch blocked',t=>{
 const {cmd,view,ready,answer,service}=fixture(t);
 ready();answer('REJECTED');assert.throws(()=>cmd('start'));cmd('reject');
 const {ticket,r}=answer('ACCEPTED');
 assert(!ticket.text.includes('REJECTED'));assert.equal(service.badge(r).state,'review');
 cmd('accept');const second=cmd('start');
 assert(second.text.includes('ACCEPTED'));assert(!second.text.includes('REJECTED'));
 assert.throws(()=>cmd('start'));assert.throws(()=>cmd('save',view().body));
 service.finish(second,false);assert.equal(view().state,'interrupted');
 answer('FINISHED');cmd('accept');assert.equal(view().state,'done');
 assert.throws(()=>cmd('start'));
});
test('restart records interrupted intent without replaying it',t=>{
 const {cmd,view,ready,store,service}=fixture(t);
 ready();const old=cmd('start');
 createSteps(store);
 assert.equal(view().state,'interrupted');
 assert.throws(()=>service.check(old));
 assert.equal(store.state().runs.length,1);
});
test('restart returns the saved answer to review without accepting or sending again',t=>{
 const {cmd,view,ready,store,service,run}=fixture(t);
 ready();const ticket=cmd('start'),r=run(ticket.prompt);
 service.link(ticket,r);store.update(r,'Завершено','saved answer');
 createSteps(store);
 assert.equal(view().state,'review');assert.equal(view().pos,0);
 assert.deepEqual(view().outputs,['saved answer']);assert.equal(store.state().runs.length,2);
 cmd('reject');cmd('start');
 createSteps(store);
 assert.equal(view().state,'interrupted');assert.deepEqual(view().outputs,[]);
});
test('legacy 0.2.6 save resets approvals and hides the old controls',t=>{
 const {cmd,answer,view,service,store,id}=fixture(t);
 const body=view().body;body.steps.forEach((s,i)=>s.id='legacy'+i);
 store.db.prepare("UPDATE plans026 SET body=?,version=1,state='ready' WHERE id=?").run(JSON.stringify(body),id);
 const {r}=answer('OLD');cmd('accept');
 cmd('save',view().body);
 assert.equal(service.badge(r),null);assert.equal(view().pos,0);
 assert.equal(view().state,'draft');assert.throws(()=>cmd('start'));
 cmd('approve');assert(!cmd('start').text.includes('OLD'));
});

test('file plan binds the draft revision, rejects forged inputs and checks again during execution',t=>{
 const {store,id,dir}=fixture(t);
 const source={version:1,projectId:dir,rootId:dir,path:'notes.md',revision:'a'.repeat(64),sourceId:'a'.repeat(36),identity:null};
 let attached=source;
 const svc=createSteps(store,()=>({source:attached,file:'notes.md'}));
 const cmd=(op,rev,step)=>svc.command(dir,{op,id,rev,body:{goal:'goal',steps:[{action:'read',expected:'answer',source,...step}]}});
 assert.throws(()=>cmd('save',0,{kind:'terminal'}));
 assert.throws(()=>cmd('save',0,{kind:'search',query:' '}));
 assert.throws(()=>cmd('save',0,{kind:'read',source:{...source,path:'other.md'}}));
 cmd('save',0,{kind:'search',query:'term'});cmd('approve',1);
 attached={...source,revision:'b'.repeat(64)};
 assert.throws(()=>cmd('start',2));
 attached=source;
 const ticket=cmd('start',2);
 assert.equal(ticket.input.query,'term');assert.equal(ticket.input.source.path,'notes.md');
 attached=null;
 assert.throws(()=>svc.check(ticket));
});

import {createReports,filename} from '../desktop/report026.cjs';
import {effectivePermission} from '../core/policy.cjs';
function finished(t){
 const f=fixture(t),reports=createReports(f.store,f.service);
 f.ready();f.answer('excluded');f.cmd('reject');
 f.answer('first **accepted**');f.cmd('accept');
 f.answer('second accepted');f.cmd('accept');
 const q={id:f.id,rev:f.view().rev};
 const doc=reports.preview(f.dir,q);
 return {...f,reports,doc,q:{...q,name:'Итог.md',digest:doc.digest}};
}
test('report preview needs all steps and includes only accepted answers',t=>{
 const f=fixture(t),reports=createReports(f.store,f.service);
 f.ready();f.answer('still pending');
 assert.throws(()=>reports.preview(f.dir,{id:f.id,rev:f.view().rev}),/примите/);
 const {doc}=finished(t);
 assert.equal(doc.text,'# Цель\n\nВерсия плана · 1\n\n## 1. Начать\n\nfirst **accepted**\n\n## 2. Закончить\n\nsecond accepted\n');
});
test('report excludes paths, hidden files, control characters and unsafe names',()=>{
 assert.equal(filename('Итоговый отчёт.md'),'Итоговый отчёт.md');
 for(const name of ['../test.md','test/one.md','/x.md','a\\b.md','.hidden.md','a\n.md','b\0.md','а'.repeat(120)+'.md','x.html','x\u202e.md','..md',null])
  assert.throws(()=>filename(name));
});
test('report requires current preview and checks it again immediately before publication',async t=>{
 const {q,store,view,reports,dir}=finished(t);
 await assert.rejects(reports.save(dir,{...q,digest:'fake'},assert.fail),/Содержимое/);
 await assert.rejects(reports.save(dir,q,async(_,ops)=>{
  store.db.prepare('UPDATE plans026 SET rev=rev+1 WHERE id=?').run(q.id);
  ops.before('stale');
 }),/Версия/);
 assert.equal(reports.history(view()),undefined);
});
test('report content and project are chosen by host, writes require permission and block concurrent attempts',async t=>{
 const {q,doc,reports,dir,view,store,service}=finished(t);
 const result=await reports.save(dir,{...q,text:'forged',rootId:'/'},async(req,ops)=>{
  assert.deepEqual(req,{operation:'write_text',rootId:dir,path:q.name,expectedRevision:null,text:doc.text});
  await assert.rejects(reports.save(dir,q,assert.fail),/уже выполняется/);
  store.setMode(dir,'autonomous');
  assert.equal(effectivePermission({projectId:dir,resource:join(dir,q.name),tool:'files_write_text',policy:ops.policy()}),'ask');
  const {createFilesService}=await import('../core/files.mjs');
  const {createToolBroker}=await import('../core/broker.mjs');
  const {makeRun}=await import('../core/contracts.mjs');
  const runId=store.begin('export','Files v1',req.path,dir),signal=new AbortController().signal;
  const currentEpochs=()=>store.epochs(dir);
  const snapshot=makeRun({runId,projectId:dir,model:'Files v1',connectionId:'files',...currentEpochs()});
  const broker=createToolBroker({snapshot,signal,currentEpochs,policy:ops.policy,approve:async()=>true,
   journal:m=>store.record(runId,'v1:'+m.kind,JSON.stringify(m))});
  const files=createFilesService({broker,signal,currentEpochs,projectId:dir,projectContext:()=>store.project(dir)});
  const saved=await files.execute(req,false,()=>ops.before(runId));
  await assert.rejects(files.execute(req),{code:'DESTINATION_EXISTS'});
  return {ok:true,runId,...saved};
 });
 assert.equal(result.name,q.name);
 assert.equal(createReports(store,service).history(view()).state,'saved');
 assert.equal(view().goalState,'accepted');
 assert.ok(view().evidence.every(e=>e.dataCheck==='unchecked'));
});
test('report never replays uncertain writes on reopen',async t=>{
 const {q,reports,dir,view,store,service}=finished(t);
 await assert.rejects(reports.save(dir,q,async(_,ops)=>{ops.before('unknown');return {ok:false,code:'WRITE_UNKNOWN'}}),/не подтверждена/);
 assert.equal(createReports(store,service).history(view()).state,'unknown');
 assert.equal(store.db.prepare('select count(*) n from plan_exports026').get().n,1);
});
for(const tool of ['files_create_markdown','files_write_text'])test('report honours deny for '+tool,async t=>{
 const {q,reports,dir,store}=finished(t);
 store.policy=()=>({mode:'rules',rules:[{scope:'project',project:dir,tool,resource:'',decision:'deny'}]});
 await assert.rejects(reports.save(dir,q,async(_,ops)=>{
  assert.equal(effectivePermission({projectId:dir,resource:join(dir,q.name),tool:'files_write_text',policy:ops.policy()}),'deny');
  return {ok:false,code:'POLICY_DENIED'};
 }),/запрещают/);
});

import {advance} from '../desktop/auto026.cjs';
function autoFixture(t){
 const f=fixture(t);
 f.ready();
 const calls=[];
 const options={folder:f.dir,id:f.id,rev:f.view().rev,steps:f.service,current(){},refresh(){},
  execute:async ticket=>{
   calls.push(ticket);
   const id=f.run(ticket.prompt);f.service.link(ticket,id);
   assert(ticket.verify);
   f.service.recordReview(ticket,id,{pass:options.pass!==false,reason:'test',suggestion:''});
   f.store.update(id,'Завершено','result '+calls.length);
   f.service.finish(ticket,true);
   return true;
  }};
 return {...f,options,calls};
}
test('auto is explicit, sequential, revision-bound and stops at completion',async t=>{
 const {options,calls}=autoFixture(t);
 assert.equal(calls.length,0);
 assert.equal((await advance(options)).state,'done');
 assert.equal(calls.length,2);assert.match(calls[1].text,/result 1/);
 await assert.rejects(advance(options));assert.equal(calls.length,2);
});
function legacyPlan(store,id,body){
 delete body.schema;
 for(const step of body.steps)delete step.dependsOn;
 store.db.prepare('DELETE FROM plan_seals027 WHERE id=?').run(id);
 store.db.prepare('UPDATE plans026 SET body=? WHERE id=?').run(JSON.stringify(body),id);
}
test('auto does not repeat interrupted steps or cross a consent boundary',async t=>{
 for(const kind of ['read','search','tool']){
  const {options,calls,store,id,view}=autoFixture(t);
  const body=view().body;body.steps[1].kind=kind;legacyPlan(store,id,body);
  const p=await advance(options);assert.equal(p.pos,1);assert.equal(p.state,'ready');assert.equal(calls.length,1);
 }
 const {options,service}=autoFixture(t);
 options.execute=async ticket=>{service.finish(ticket,false);return false};
 assert.equal((await advance(options)).state,'interrupted');
});
test('revocation after execution leaves the verified answer pending and blocks replay',async t=>{
 const {options,calls,view}=autoFixture(t);
 options.current=()=>{if(calls.length)throw Error('revoked')};
 await assert.rejects(advance(options),/revoked/);
 const p=view();
 assert.equal(p.state,'review');assert.equal(p.pos,0);assert.equal(p.reviews[0].pass,true);
 await assert.rejects(advance({...options,rev:p.rev,current(){}}),/утверждённый/);
 assert.equal(calls.length,1);
});
test('auto stops before the first non-text step without starting an attempt',async t=>{
 const {options,calls,store,id,view}=autoFixture(t);
 const body=view().body;
 for(const kind of ['tool','read','search','unknown',null]){
  body.steps[0].kind=kind;
  store.db.prepare('UPDATE plans026 SET body=? WHERE id=?').run(JSON.stringify(body),id);
  assert.equal((await advance(options)).rev,options.rev);
  assert.equal(calls.length,0);
 }
});
test('legacy steps without kind run at most eight times even for an oversized stored plan',async t=>{
 const {options,calls,store,id,view,cmd}=autoFixture(t);
 const body=view().body;
 body.steps=Array.from({length:9},(_,i)=>({id:String(i),action:'step '+i,expected:'ok'}));
 assert.throws(()=>cmd('save',body),/1 до 8/);
 legacyPlan(store,id,body);
 const p=await advance(options);
 assert.equal(p.state,'ready');assert.equal(p.pos,8);assert.equal(calls.length,8);
 assert.deepEqual(calls.map(x=>x.step),body.steps.slice(0,8).map(x=>x.id));
});
test('a replaced review cannot be accepted by an old auto launch or stale commands',async t=>{
 const {options,cmd,view,calls}=autoFixture(t);
 const execute=options.execute;
 options.execute=async ticket=>{
  await execute(ticket);
  cmd('reject');
  const replacement=cmd('start');replacement.verify=true;
  await execute(replacement);
  return true;
 };
 const p=await advance(options);
 assert.equal(p.state,'review');assert.deepEqual(p.outputs,['result 2']);
 assert.equal(p.reviews[0].pass,true);
 for(const op of ['accept','reject','save','start'])assert.throws(()=>cmd(op,p.body,calls[0].rev+1),/изменился/);
 assert.deepEqual(view(),p);
});
test('a failed plan update rolls back acceptance of the attempt',t=>{
 const {ready,answer,cmd,store,view}=fixture(t);
 ready();const {r}=answer('pending'),before=view();
 store.db.exec(`CREATE TEMP TRIGGER fail_change BEFORE UPDATE ON plans026
  BEGIN SELECT RAISE(ABORT,'write failed'); END;`);
 assert.throws(()=>cmd('accept'),/write failed/);
 assert.equal(store.db.prepare('SELECT accepted FROM attempts026 WHERE run=?').get(r).accepted,0);
 assert.deepEqual(view(),before);
});
import review026 from '../desktop/review026.cjs';
test('unverified answer stays in review, no next model action',async t=>{
 const {options,calls}=autoFixture(t);
 options.pass=false;
 const p=await advance(options);
 assert.equal(p.state,'review');assert.equal(p.pos,0);assert.equal(calls.length,1);
 assert.equal(p.reviews[0].pass,false);
});
test('review accepts only a complete explicit verdict, never malformed or conflicting advice',async()=>{
 const good={pass:true,reason:'Верно',suggestion:''};
 assert.deepEqual(review026.parse(JSON.stringify(good)),good);
 for(const r of [{...good,pass:'yes'},{...good,extra:true},{...good,suggestion:'change'},{pass:true},null])assert(!review026.parse(JSON.stringify(r)).pass);
 assert(!(await review026.assess({},'text',async()=>{throw Error()})).pass);
});
test('versioned proposals preserve dependencies; invalid authority stays editable, never approved',t=>{
 const {store,id,cmd,view}=fixture(t);
 const step={id:'a',dependsOn:[],action:'read',expected:'ok',tool:null,arguments:{},sources:[]};
 const proposal={schema:1,goal:'structured',steps:[step,{...step,id:'b',dependsOn:['a']}]};
 const answer=x=>store.update(id,'Завершено',JSON.stringify(x));
 for(const extra of [{approved:true},{arguments:{path:'/tmp/x'}},{tool:'shell'},{sources:['secret']}]){
  answer({...proposal,steps:[{...step,...extra}]});
  const p=view();assert.equal(p.state,'draft');assert.ok(p.body.invalid);assert.equal(p.body.steps[0].action,'');
  assert.throws(()=>cmd('approve'));
 }
 answer(proposal);const draft=view().body;assert.equal(draft.goal,'structured');
 const saved=cmd('save',draft).body;assert.equal(saved.schema,1);
 assert.notEqual(saved.steps[0].id,'a');assert.deepEqual(saved.steps[1].dependsOn,[saved.steps[0].id]);
 createSteps(store);assert.deepEqual(view().body,saved);assert.equal(view().state,'draft');
});
test('closed plan rejects graph and field smuggling and binds the approved body',t=>{
 const {cmd,store,view,id}=fixture(t);
 const a={id:'a',action:'a',expected:'ok',dependsOn:[]},b={...a,id:'b',dependsOn:['a']};
 for(const bad of [{dependsOn:['b']},{dependsOn:['missing']},{id:'a'},{argument:'forged'},{approved:true},{kind:'tool',tool:{id:'unknown'},argument:'x'}])
  assert.throws(()=>cmd('save',{goal:'g',steps:[a,{...b,...bad}]}));
 cmd('save',{goal:'g',steps:[a,b]});cmd('approve');
 const body=view().body;body.steps[0].action='changed';
 store.db.prepare('UPDATE plans026 SET body=? WHERE id=?').run(JSON.stringify(body),id);
 assert.throws(()=>cmd('start'));assert.equal(view().state,'ready');
});
test('changing a live tool argument or withdrawing the binding prevents dispatch',t=>{
 const {store,id,dir}=fixture(t);
 const tool={kind:'module',id:'text',name:'test',digest:'v1'};let available=[tool];
 const s=createSteps(store,()=>null,()=>available);
 const command=(op,rev,body)=>s.command(dir,{op,id,rev,body});
 command('save',0,{goal:'g',steps:[{action:'x',expected:'y',kind:'tool',tool,argument:'approved'}]});
 command('approve',1);const ticket=command('start',2);s.check(ticket);
 ticket.input.argument='other';assert.throws(()=>s.check(ticket));
 ticket.input.argument='approved';available=[];assert.throws(()=>s.check(ticket));
});
test('a matching hash without a durable Files receipt is not a successful export',async t=>{
 const {q,reports,dir,view}=finished(t);
 await assert.rejects(reports.save(dir,q,async(_,ops)=>{
  ops.before('missing');return {ok:true,runId:'missing',sha256:q.digest};
 }),/не подтверждена/);
 assert.equal(reports.history(view()).state,'unknown');
});

test('single fenced JSON imports as a reviewable draft without granting authority',t=>{
 const {store,id,cmd,view}=fixture(t);
 const a={id:'a',dependsOn:[],action:'14 + 19',expected:'33',tool:null,arguments:{},sources:[]};
 const b={...a,id:'b',dependsOn:['a'],action:'Удвоить',expected:'66'};
 const plan=(step=b)=>JSON.stringify({schema:1,goal:'Расчёт',steps:[a,step]},null,2);
 const fence=(s,tag='json')=>'```'+tag+'\n'+s+'\n```';
 for(const text of [plan(),fence(plan()),fence(plan(),''),'  '+fence(plan(),'JSON').replaceAll('\n','\r\n')+'\n']){
  store.update(id,'Завершено',text);
  const {body,state}=view();
  assert.equal(state,'draft');assert.equal(body.original,text);
  assert.deepEqual(body.steps.map(s=>s.action),[a.action,b.action]);
  assert.deepEqual(body.steps[1].dependsOn,['a']);assert.throws(()=>cmd('start'));
 }
 for(const text of [fence(plan())+' пояснение',fence(plan())+'\n'+fence(plan()),fence(plan(),'js'),fence('{'),fence(plan({...b,dependsOn:['x']})),fence(plan({...b,approved:true})),fence(plan({...b,tool:'shell'}))]){
  store.update(id,'Завершено',text);
  const {body,state}=view();assert.equal(state,'draft');assert.ok(body.invalid);
  assert.equal(body.original,text);assert.equal(body.steps[0].action,'');assert.throws(()=>cmd('approve'));
 }
});
