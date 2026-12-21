import path from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {createTaskExecution} from './task-b040-adapter.mjs';
import codex from './codex-route.cjs';
import validation from './tasks-store.cjs';
const {exact,uuid,fail,validateDefinition}=validation;
const active=new Set(['queued','running','waiting_approval']);
const runActive=new Set(['В очереди','Ожидает ресурс','Выполняется','Ожидает подтверждения','Останавливается']);
export function createProjectTasks({store,queue,changed=()=>{},clock=Date.now,getCodexService}){
 const engines=new Map(),jobs=new Map(),responses=new Set();let stopped=false;
 const time=()=>{const n=clock();if(!Number.isSafeInteger(n)||n<0)throw fail('INVALID_TASK_CLOCK');return n};
 function selection(project,definition,{starting=false}={}){
  store.requireProject(project);const p=store.project(project),connections=store.dialogState(project).connections;
  const route=definition.connectionId===null?null:connections.find(r=>r.connectionId===definition.connectionId);
  if(definition.connectionId!==null&&!route||starting&&!route)throw fail('TASK_CONNECTION_REQUIRED');
  const sources=definition.sourceIds.map(id=>{const source=p.sources.find(s=>s.id===id&&s.enabled&&p.roots.some(r=>r.enabled&&r.folder===s.root));if(!source)throw fail('TASK_SOURCE_REQUIRED');return {...source}});
  if(starting&&(!sources.length||sources[0].root!==project))throw fail('TASK_SOURCE_REQUIRED');
  if(sources.some(s=>['.pdf','.docx','.xlsx'].includes(path.extname(s.file).toLowerCase())))throw fail('TASK_SOURCE_UNSUPPORTED');
  if(starting)store.checkCatalogModel?.(project,route);
  if(route&&codex.isCodex(route)&&sources.length>1)throw fail('TASK_CODEX_SELECTED_SOURCE_ONLY');
  if(starting&&route&&codex.isCodex(route)&&getCodexService?.()?.isAuthenticated?.()!==true)throw fail('CODEX_AUTH_REQUIRED');
  return {route:route?{...route}:null,sources,roots:p.roots.filter(r=>r.enabled&&sources.some(s=>s.root===r.folder)).map(r=>({...r}))};
 }
 function attempt(runId){const row=store.db.prepare('select * from task_attempts where runId=?').get(runId);if(!row)throw fail('TASK_ATTEMPT_NOT_FOUND');return {...row,snapshot:JSON.parse(row.snapshot)}}
 function engine(runId){if(!engines.has(runId))engines.set(runId,createTaskExecution({store,attempt:attempt(runId),queue,clock:time,changed,getCodexService}));return engines.get(runId)}
 // Build recovery readers on startup only. Never dispatch or replay a Task.
 // B040 restores pending asks without restoring an accepted grant, and marks
 // a dispatched checkpoint unknown. Runs without a checkpoint stay interrupted.
 for(const row of store.db.prepare('select runId from task_attempts order by created,rowid').all()){
  engine(row.runId);
  const d=store.db.prepare('select state from task_dispatches where id=?').get(row.runId),r=store.db.prepare('select status from runs where id=?').get(row.runId);
  if(active.has(d.state)&&!runActive.has(r.status))store.db.prepare('update task_dispatches set state=?,reason=? where id=?').run(r.status==='Нужна проверка результата'?'needs_reconciliation':'blocked_stale','CORE_RESTART_NO_REPLAY',row.runId);
 }
 function inspect(project,id){
  const c=store.db.prepare('select occurrenceId from task_checkpoints where id=? and projectId=?').get(id,project);if(!c)return null;
  const row=engine(c.occurrenceId).background.inspect(project,id),a=attempt(c.occurrenceId);if(!row)return null;
  const identity={taskId:a.taskId,origin:'task'};
  return row.state==='waiting_approval'?{...row,...identity,recipient:{...a.snapshot.route}}:{id:row.id,runId:row.runId,projectId:row.projectId,digest:row.digest,state:row.state,reason:row.reason,deadline:row.deadline,...identity};
 }
 function approvals(project){store.requireProject(project);return store.db.prepare("select id from task_checkpoints where projectId=? and state='waiting_approval' order by rowid").all(project).map(c=>inspect(project,c.id)).filter(c=>c?.state==='waiting_approval')}
 function view(task){
  const attempts=store.taskAttempts(task.projectId,task.id).map(a=>{
   const cp=store.db.prepare('select id from task_checkpoints where occurrenceId=?').get(a.runId),checkpoint=cp?inspect(task.projectId,cp.id):null;
   const r=store.db.prepare('select * from runs where id=? and folder=?').get(a.runId,task.projectId);
   const events=store.db.prepare('select seq,type,detail from events where run=? order by seq').all(a.runId);
   const artifacts=events.filter(e=>e.type==='artifact:Artifact').map(e=>JSON.parse(e.detail));
   return {runId:a.runId,taskId:a.taskId,projectId:a.projectId,previousRunId:a.previousRunId,taskRevision:a.taskRevision,created:a.created,snapshot:a.snapshot,status:r.status,result:r.result,checkpoint,artifacts,events:events.map(({seq,type})=>({seq,type}))};
  });
  const latest=attempts.at(-1);return {...task,attempts,latestRunId:latest?.runId??null,executionStatus:latest?.status??null};
 }
 function create(project,request){
  if(!exact(request,'connectionId,dueDate,priority,prompt,sourceIds,title'))throw fail('INVALID_TASK_CREATE');
  const definition=validateDefinition({...request,boardStatus:'todo'});selection(project,definition);const row=store.createTask(project,definition,time());changed();return view(row);
 }
 function update(project,request){
  // Validate patch structure before touching it; identity/revision validation is
  // repeated inside Store's atomic revision compare-and-swap.
  if(!exact(request,'id,patch,revision')||!request.patch||typeof request.patch!=='object'||Array.isArray(request.patch))throw fail('INVALID_TASK_UPDATE');
  const row=store.task(project,request.id);
  if(Object.keys(request.patch).some(k=>['connectionId','sourceIds'].includes(k)))selection(project,{...row,...request.patch});
  const updated=store.updateTask(project,request,time());changed();return view(updated);
 }
 function setOutcome(runId,result){
  if(result?.outcome==='waiting_approval')return;
  const outcome=result?.outcome==='succeeded'?'succeeded':['POLICY_DENIED','APPROVAL_DENIED'].includes(result?.result)?'denied':'failed';
  store.db.prepare('update task_dispatches set state=?,reason=? where id=?').run(outcome,result?.result??'',runId);store.update(runId,outcome==='succeeded'?'Завершено':outcome==='denied'?'Отклонено':'Ошибка',result?.result??'TASK_EXECUTION_FAILED');
 }
 async function execute(runId){
  const a=attempt(runId),e=engine(runId),ac=new AbortController();let lease,watch,interruption;
  const guard=()=>{
   if(stopped||ac.signal.aborted)throw interruption??fail('CANCELLED');
   const d=store.db.prepare('select state from task_dispatches where id=?').get(runId);if(!active.has(d.state))throw fail('CANCELLED');
   store.checkCatalogModel?.(a.projectId,a.snapshot.route);
   const epochs=e.facade.epochs(a.projectId);if(!isDeepStrictEqual({...epochs},a.snapshot.epochs))throw fail('STALE_SCOPE');
   const p=e.facade.project(a.projectId);if(a.snapshot.sourceIds.some(id=>!p.sources.some(s=>s.id===id&&s.enabled&&p.roots.some(r=>r.folder===s.root&&r.enabled))))throw fail('SOURCE_REVOKED');
   if(time()>a.created+14400000)throw fail('DEADLINE_EXPIRED');
  };
  const live=jobs.get(runId);if(live)live.ac=ac;
  try{
   guard();lease=queue.create({id:runId,signal:ac.signal,resources:[{key:'task:'+a.taskId,mode:'exclusive'},...(codex.isCodex(a.snapshot.route)?[{key:'codex:subscription',mode:'exclusive'}]:[])],check:guard});await lease.enter();guard();
   store.db.prepare("update task_dispatches set state='running',startedAt=? where id=?").run(a.snapshot.event?a.snapshot.event.deadline-14400000:a.created,runId);store.update(runId,'Выполняется');changed();
   watch=setInterval(()=>{try{guard()}catch(error){interruption=error;ac.abort()}},50);watch.unref?.();
   const occurrence=store.db.prepare('select * from task_dispatches where id=?').get(runId);
   const result=await e.execute({schedule:e.schedule,occurrence,epochs:a.snapshot.epochs,signal:ac.signal,beforeDispatch:guard});setOutcome(runId,result);
  }catch(error){
   const unknown=error.code==='WRITE_UNKNOWN'||store.db.prepare("select 1 from events where run=? and type like '%Receipt' and json_valid(detail) and json_extract(detail,'$.outcome')='unknown'").get(runId);
   const code=interruption?.code??error.code??'TASK_EXECUTION_FAILED';
   store.db.prepare('update task_dispatches set state=?,reason=? where id=?').run(unknown?'needs_reconciliation':'failed',code,runId);
   store.update(runId,unknown?'Нужна проверка результата':['CANCELLED','STALE_SCOPE','SOURCE_REVOKED','DEADLINE_EXPIRED'].includes(code)?'Остановлено':['POLICY_DENIED','APPROVAL_DENIED'].includes(code)?'Отклонено':'Ошибка',code);store.record(runId,'task:failed',JSON.stringify({code}));
  }finally{clearInterval(watch);lease?.close();jobs.delete(runId);changed()}
 }
 function start(project,request,event){
  if(stopped)throw fail('CANCELLED');
  if(!exact(request,'id,previousRunId,revision')||!uuid(request.id)||!Number.isSafeInteger(request.revision)||request.revision<1||request.previousRunId!==null&&!uuid(request.previousRunId))throw fail('INVALID_TASK_START');
  const task=store.task(project,request.id),previous=store.taskAttempts(project,task.id).find(a=>a.previousRunId===request.previousRunId);
  // An old Start packet is a lookup only. Revocation/changed prerequisites must
  // not turn a duplicate packet into another attempt (or provider request).
  if(previous){if(event)throw fail('EVENT_CONCURRENT_TASK_SKIP');return {taskId:task.id,runId:previous.runId,reused:true}}
  if(task.revision!==request.revision)throw fail('STALE_TASK_REVISION');
  if(store.newWorkPaused?.())throw fail('NEW_WORK_PAUSED');
  const resolved=selection(project,task,{starting:true});
  const snapshot={version:1,projectId:project,taskId:task.id,taskRevision:task.revision,prompt:task.prompt,sourceIds:[...task.sourceIds],...resolved,epochs:{...store.epochs(project)},...(event?{event:{...event}}:{})};
  const claimed=store.claimTaskRun(project,request,snapshot,time(),(runId,reused)=>{
   if(!event)return;
   if(reused)throw fail('EVENT_CONCURRENT_TASK_SKIP');
   const changed=store.db.prepare("update managed_event_deliveries set state='claimed',runId=? where id=? and projectId=? and ruleId=? and ruleRevision=? and state='pending' and runId is null").run(runId,event.deliveryId,project,event.ruleId,event.ruleRevision);
   if(changed.changes!==1)throw fail('EVENT_ALREADY_CLAIMED');
   store.record(runId,'event:binding',JSON.stringify(event));
  });
  if(!claimed.reused){engine(claimed.runId);const live={ac:null,promise:null};jobs.set(claimed.runId,live);live.promise=Promise.resolve().then(()=>execute(claimed.runId));changed()}
  return claimed;
 }
 function cancel(project,request){
  if(!exact(request,'id,runId')||!uuid(request.runId))throw fail('INVALID_TASK_CANCEL');store.task(project,request.id);const a=attempt(request.runId);if(a.projectId!==project||a.taskId!==request.id)throw fail('TASK_ATTEMPT_NOT_FOUND');
  if(engine(a.runId).background.cancelWaiting(project,a.runId)){changed();return {runId:a.runId,cancelled:true}}
  const live=jobs.get(a.runId);if(live){store.db.prepare("update task_dispatches set state='cancelled',reason='USER_CANCELLED' where id=?").run(a.runId);live.ac?.abort();store.update(a.runId,'Останавливается');changed();return {runId:a.runId,cancelled:true}}
  return {runId:a.runId,cancelled:false};
 }
 function respond(project,request){
  if(stopped)return Promise.reject(fail('CANCELLED'));const row=store.db.prepare('select occurrenceId from task_checkpoints where id=? and projectId=?').get(request?.id,project);
  if(!row)return Promise.reject(fail('UNKNOWN_BACKGROUND_ACTION'));
  const promise=engine(row.occurrenceId).background.respond(project,request);responses.add(promise);promise.then(()=>responses.delete(promise),()=>responses.delete(promise));return promise;
 }
 const settled=async()=>{while(jobs.size||responses.size)await Promise.allSettled([...jobs.values()].map(j=>j.promise).concat([...responses]))};
 return Object.freeze({create,update,start,cancel,respond,inspect,approvals,
  // Host-only: no event identity is accepted by taskStart IPC.
  startEvent(project,request,event){
   const d=store.db.prepare('select * from managed_event_deliveries where id=? and projectId=?').get(event.deliveryId,project);
   if(!d)throw fail('EVENT_BINDING_INVALID');if(d.runId)return {runId:d.runId,reused:true};
   if(d.state!=='pending')throw fail('EVENT_ALREADY_CLAIMED');
   const previousRunId=store.taskAttempts(project,request.id).at(-1)?.runId??null;
   return start(project,{...request,previousRunId},event);
  },
  list:project=>store.taskDefinitions(project).map(view),ownsCheckpoint:id=>!!store.db.prepare('select 1 from task_checkpoints where id=?').get(id),ownsRun:(project,id)=>!!store.db.prepare('select 1 from task_attempts where projectId=? and runId=?').get(project,id),
  cancelRun(project,runId){const row=store.db.prepare('select taskId from task_attempts where projectId=? and runId=?').get(project,runId);return row?cancel(project,{id:row.taskId,runId}).cancelled:false},
  settled,async stop(){stopped=true;for(const e of engines.values())e.background.stop();for(const live of jobs.values())live.ac?.abort();await settled()}
 });
}

// Sender, main-frame and canonical URL validation are supplied by main.bind.
// A renderer supplies identities/revision only: native review, not accept=true.
export function registerProjectTasks({service,bind,selected,currentProject,refresh,dialog,windowFor,isQuitting=()=>false}){
 const two=(fn)=>(e,...args)=>{if(args.length!==2)throw fail('INVALID_TASK_REQUEST');selected(args[0]);return fn(e,...args)};
 bind('taskList',(_,...args)=>{if(args.length!==1)throw fail('INVALID_TASK_REQUEST');selected(args[0]);return service.list(args[0])});
 for(const [name,method] of [['taskCreate','create'],['taskUpdate','update'],['taskStart','start'],['taskCancel','cancel']])bind(name,two((_,project,request)=>{const result=service[method](project,request);refresh();return result}));
 const review=two(async(e,project,request)=>{
  if(!exact(request,'digest,id')||!uuid(request.id)||typeof request.digest!=='string'||!/^[a-f0-9]{64}$/.test(request.digest))throw fail('INVALID_TASK_REVIEW');
  const row=service.inspect(project,request.id);if(!row||row.digest!==request.digest||row.state!=='waiting_approval')throw fail('PREVIEW_MISMATCH');
  const answer=await dialog.showMessageBox(windowFor(e),{type:'warning',title:'Задача · точное действие',message:(row.preview.tool==='files_create_markdown'?'Создать Markdown-файл':row.preview.tool==='files_read'?'Прочитать файл':row.preview.tool)+' · '+row.preview.resource,detail:JSON.stringify(row,null,2)+'\nТолько точные данные и действие этого запуска. Закрытие окна не даёт разрешения. Создание задачи и изменение даты/приоритета не запускают агента.',buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0});
  if(isQuitting())throw fail('CANCELLED');selected(project);if(currentProject&&currentProject()!==project)throw fail('TASK_PROJECT_CHANGED');const result=await service.respond(project,{id:request.id,digest:request.digest,accept:answer.response===1});refresh();return result.state==='waiting_approval'?result:{id:result.id,runId:result.runId,projectId:result.projectId,digest:result.digest,state:result.state,reason:result.reason};
 });
 bind('taskReview',review);return {review};
}
