const fail=code=>Object.assign(Error(code),{code});
// Read-only B030 projection + explicit manual runs. No scheduler construction,
// tick, timer, replay or occurrence-state mutation is performed by this module.
export function createScheduleActions({store}){
 function history(project){
  store.requireProject(project);
  const occurrences=store.db.prepare('select * from schedule_occurrences where projectId=? order by scheduledForUTC desc,id').all(project).map(r=>{
   const run=r.runId?store.db.prepare('select status,result from runs where id=? and folder=?').get(r.runId,project):null;
   // Match B030's narrow known-never-dispatched wait without constructing it
   // or repairing rows. Keep the generic recovered Run label visible separately.
   const knownWait=r.state==='waiting_approval'&&r.startedAt===null&&!store.db.prepare("select 1 from events where run=? and (type='schedule:started' or type like '%:ToolInvocation' or type like '%:Receipt') limit 1").get(r.runId);
   return {...r,storedState:r.state,state:run?.status==='Нужна проверка результата'&&!knownWait?'needs_reconciliation':r.state,slot:JSON.parse(r.slot),epochs:undefined,origin:'scheduled',result:run?.result??'',runStatus:run?.status??null};
  });
  const manual=store.db.prepare("select e.detail,r.id as runId,r.status,r.result,r.created from events e join runs r on r.id=e.run where r.folder=? and e.type='schedule:manual_origin' order by r.created desc,r.id").all(project).map(r=>({...JSON.parse(r.detail),id:r.runId,runId:r.runId,state:r.status,result:r.result,created:r.created,origin:'manual'}));
  return [...manual,...occurrences];
 }
 function prepare(project,request){
  store.requireProject(project);
  if(!request||typeof request!=='object'||Array.isArray(request)||Object.keys(request).sort().join()!=='definitionRevision,id,sourceId'||typeof request.id!=='string'||typeof request.sourceId!=='string'||!Number.isSafeInteger(request.definitionRevision)||request.definitionRevision<1)throw fail('INVALID_SCHEDULE_RUN_REQUEST');
  const row=store.schedules(project).find(r=>r.id===request.id);
  if(!row||row.definitionRevision!==request.definitionRevision)throw fail('STALE_SCHEDULE_REVISION');
  const d=row.definition,p=store.project(project);
  if(!d.enabled)throw fail('SCHEDULE_DISABLED');
  if(d.connection!=='lmstudio'||p.connection?.id!==d.model)throw fail('SCHEDULE_CONNECTION_REQUIRED');
  // This bounded host runner is the existing selected-source Markdown workflow.
  // Definitions are inert preferences, never an ambient arbitrary-tool catalogue.
  if(d.tools.length&&(['files_read','files_create_markdown'].some(t=>!d.tools.includes(t))||d.tools.some(t=>!['files_read','files_create_markdown'].includes(t))))throw fail('SCHEDULE_TOOLS_UNSUPPORTED');
  const source=p.sources.find(s=>s.id===request.sourceId&&s.project===project&&s.root===project&&s.enabled&&p.roots.some(r=>r.folder===s.root&&r.enabled));
  if(!source)throw fail('SCHEDULE_SOURCE_REQUIRED');
  if(history(project).some(r=>r.scheduleId===row.id&&['needs_reconciliation','Нужна проверка результата'].includes(r.state)))throw fail('SCHEDULE_RECONCILIATION_REQUIRED');
  const epochs={...store.epochs(project)};
  const fresh=()=>{
   if(store.state().folder!==project)throw fail('SCHEDULE_PROJECT_CHANGED');
   const current=store.schedules(project).find(s=>s.id===row.id);
   if(!current||current.definitionRevision!==row.definitionRevision||!current.definition.enabled)throw fail('STALE_SCHEDULE_REVISION');
   if(history(project).some(r=>r.scheduleId===row.id&&['needs_reconciliation','Нужна проверка результата'].includes(r.state)))throw fail('SCHEDULE_RECONCILIATION_REQUIRED');
   const e=store.epochs(project);if(e.contextEpoch!==epochs.contextEpoch||e.capabilityEpoch!==epochs.capabilityEpoch)throw fail('STALE_SCOPE');
   const p=store.project(project);if(p.connection?.id!==d.model||!p.sources.some(s=>s.id===source.id&&s.enabled)||!p.roots.some(r=>r.folder===source.root&&r.enabled))throw fail('SCHEDULE_PREREQUISITE_CHANGED');
   return {...e};
  };
  fresh();return {project,row,source,epochs,fresh};
 }
 function recordOrigin(runId,binding){
  const r=store.db.prepare('select folder from runs where id=?').get(runId);if(r?.folder!==binding.project)throw fail('SCHEDULE_RUN_PROJECT_MISMATCH');
  store.record(runId,'schedule:manual_origin',JSON.stringify({scheduleId:binding.row.id,projectId:binding.project,definitionRevision:binding.row.definitionRevision,sourceId:binding.source.id,sourcePath:binding.source.file,origin:'manual',scheduledForUTC:null,missedCount:0}));
 }
 function definitions(project){return store.schedules(project).map(row=>{const cursor=store.db.prepare('select nextDue from schedule_cursors where schedule=? and revision=?').get(row.id,row.definitionRevision);return cursor?{...row,nextDue:cursor.nextDue?JSON.parse(cursor.nextDue):null}:row})}
 return {definitions,history,prepare,recordOrigin};
}

// Sender validation and AsyncLocalStorage ownership are supplied by main.bind.
export function registerScheduleActions({bind,store,scheduler,selected,refresh,approval,windowFor,artifactsFor}){
 const actions=createScheduleActions({store});
 bind('scheduleHistory',(_,...args)=>{if(args.length!==1)throw fail('INVALID_SCHEDULE_HISTORY_REQUEST');selected(args[0]);return actions.history(args[0])});
 bind('scheduleRunNow',async(e,...args)=>{
  if(args.length!==2)throw fail('INVALID_SCHEDULE_RUN_REQUEST');
  const [project,request]=args;selected(project);if(store.newWorkPaused?.())throw fail('NEW_WORK_PAUSED');const b=actions.prepare(project,request);
  const id=store.begin(b.row.definition.prompt,b.row.definition.model,'manual schedule:'+b.row.id,project),ac=new AbortController();
  actions.recordOrigin(id,b);scheduler.activate({id,ac});refresh();
  try{
   const {fileResource}=await import('./run-queue.mjs');await scheduler.start([{key:'schedule:'+b.row.id,mode:'exclusive'},fileResource(project,b.source.file)]);b.fresh();
   const {run}=await import('../core/run.mjs');
   const out=await run({folder:project,file:b.source.file,prompt:b.row.definition.prompt,model:b.row.definition.model,runId:id,signal:ac.signal,initialEpochs:b.epochs,currentEpochs:b.fresh,projectContext:()=>{b.fresh();return store.project(project)},policy:()=>store.policy(project),onContract:m=>store.record(id,'v1:'+m.kind,JSON.stringify(m)),onEvent:ev=>{store.record(id,'schedule-manual:'+ev.type,JSON.stringify(ev));refresh()},approve:async preview=>{
    b.fresh();store.update(id,'Ожидает подтверждения',preview.resource);refresh();const a=await approval(windowFor(e),{type:'question',title:'Расписание · ручной запуск · точное действие',message:preview.tool+' · '+preview.resource,detail:'Ручной запуск; не scheduled occurrence. Текущие права; выбранный источник и другие включённые источники проекта.\n'+JSON.stringify(preview,null,2),buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});b.fresh();return a.response===1&&!ac.signal.aborted;
   }});
   const context=store.db.prepare("select detail from events where run=? and type='schedule-manual:context_assembled'").get(id);
   const lineage=(context?JSON.parse(context.detail).lineage:[]).map(s=>({sourceId:s.sourceId,rootId:s.root,path:s.path,revision:s.sha256,document:false,readTool:'files_read',completeness:'complete',scope:'bounded UTF-8 snapshot; not a claim of model comprehension'}));
   artifactsFor(project).register(id,out,{lineage,basis:'manual schedule selected-source result',completeness:'complete'});store.update(id,'Завершено',out.path);return {ok:true,runId:id,path:out.path,origin:'manual'};
  }catch(error){store.update(id,error.code==='WRITE_UNKNOWN'?'Нужна проверка результата':['CANCELLED','STALE_SCOPE','SCHEDULE_PROJECT_CHANGED','STALE_SCHEDULE_REVISION'].includes(error.code)?'Остановлено':['POLICY_DENIED','APPROVAL_DENIED'].includes(error.code)?'Отклонено':'Ошибка',[error.code,error.path].filter(Boolean).join(' · '));return {ok:false,runId:id,code:error.code??'SCHEDULE_RUN_FAILED',origin:'manual'}}
  finally{scheduler.finish();refresh()}
 });
 return actions;
}
