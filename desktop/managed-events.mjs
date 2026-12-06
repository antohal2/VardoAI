// B058: durable, receipt-backed local events. No watcher or renderer emission API.
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import validation from './tasks-store.cjs';
import codex from './codex-route.cjs';
import {effectivePermission} from '../core/broker.mjs';
const {exact,uuid,fail}=validation;
const types=['managed_created','managed_version'];
const decode=r=>r?{...r,pin:JSON.parse(r.pin)}:null;
export function installManagedEvents(store){
 store.db.exec(`CREATE TABLE IF NOT EXISTS managed_event_log(
 seq INTEGER PRIMARY KEY AUTOINCREMENT,receiptId TEXT NOT NULL UNIQUE,projectId TEXT NOT NULL,
 type TEXT NOT NULL,documentId TEXT NOT NULL,versionId TEXT NOT NULL,creatorRunId TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS managed_event_rules(
 id TEXT PRIMARY KEY,projectId TEXT NOT NULL,revision INTEGER NOT NULL,enabled INTEGER NOT NULL,
 type TEXT NOT NULL,taskId TEXT NOT NULL,taskRevision INTEGER NOT NULL,afterSeq INTEGER NOT NULL,pin TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS managed_event_deliveries(
 id TEXT PRIMARY KEY,receiptId TEXT NOT NULL,ruleId TEXT NOT NULL,ruleRevision INTEGER NOT NULL,
 projectId TEXT NOT NULL,state TEXT NOT NULL,reason TEXT NOT NULL,runId TEXT UNIQUE,
 UNIQUE(receiptId,ruleId));
 CREATE TRIGGER IF NOT EXISTS managed_event_receipt AFTER INSERT ON events
 WHEN NEW.type='managed:Receipt' AND json_valid(NEW.detail)
 AND json_extract(NEW.detail,'$.kind')='ManagedDocumentReceipt'
 AND json_extract(NEW.detail,'$.version')=1 AND json_extract(NEW.detail,'$.outcome')='succeeded'
 AND EXISTS(SELECT 1 FROM stage4_managed_text m JOIN stage4_document_versions v ON v.id=m.version
 JOIN runs r ON r.id=NEW.run WHERE m.receipt=NEW.detail AND m.project=r.folder
 AND m.project=json_extract(NEW.detail,'$.projectId') AND m.document=json_extract(NEW.detail,'$.documentId')
 AND m.version=json_extract(NEW.detail,'$.versionId') AND r.id=json_extract(NEW.detail,'$.runId')
 AND v.project=m.project AND v.document=m.document
 AND json_extract(v.payload,'$.creatorRunId')=r.id
 AND ((v.ordinal=1 AND json_extract(NEW.detail,'$.parentVersionId') IS NULL)
 OR (v.ordinal>1 AND json_extract(NEW.detail,'$.parentVersionId')=json_extract(v.payload,'$.parentVersionId'))))
 AND NOT EXISTS(SELECT 1 FROM task_attempts a WHERE a.runId=NEW.run AND json_extract(a.snapshot,'$.event') IS NOT NULL)
 BEGIN
 INSERT OR IGNORE INTO managed_event_log(receiptId,projectId,type,documentId,versionId,creatorRunId,created)
 VALUES(json_extract(NEW.detail,'$.receiptId'),json_extract(NEW.detail,'$.projectId'),
 CASE WHEN json_extract(NEW.detail,'$.parentVersionId') IS NULL THEN 'managed_created' ELSE 'managed_version' END,
 json_extract(NEW.detail,'$.documentId'),json_extract(NEW.detail,'$.versionId'),NEW.run,json_extract(NEW.detail,'$.created'));
 INSERT OR IGNORE INTO managed_event_deliveries
 SELECT e.receiptId||':'||r.id,e.receiptId,r.id,r.revision,r.projectId,
 CASE WHEN r.enabled=1 THEN 'pending' ELSE 'skipped' END,CASE WHEN r.enabled=1 THEN '' ELSE 'RULE_DISABLED' END,NULL
 FROM managed_event_log e JOIN managed_event_rules r ON r.projectId=e.projectId AND r.type=e.type
 WHERE e.receiptId=json_extract(NEW.detail,'$.receiptId') AND e.seq>r.afterSeq;
 END;`);
}
// Runs and recovered exact checkpoints call this guard through the B040 facade,
// including immediately before reads, provider dispatch and external writes.
export function assertManagedEventAttempt(store,attempt,clock=Date.now){
 const e=attempt.snapshot.event;if(!e)return;
 const d=store.db.prepare('select * from managed_event_deliveries where id=? and projectId=?').get(e.deliveryId,attempt.projectId);
 const r=decode(store.db.prepare('select * from managed_event_rules where id=? and projectId=?').get(e.ruleId,attempt.projectId));
 if(!d||d.runId!==attempt.runId||d.ruleRevision!==e.ruleRevision||d.ruleId!==e.ruleId)throw fail('EVENT_BINDING_INVALID');
 if(!r?.enabled)throw fail('RULE_DISABLED');
 if(r.revision!==e.ruleRevision||store.task(attempt.projectId,r.taskId).revision!==r.taskRevision)throw fail('STALE_EVENT_CONFIGURATION');
 if(clock()>e.deadline)throw fail('DEADLINE_EXPIRED');
}
export function createManagedEvents({store,tasks,changed=()=>{},clock=Date.now,getCodexService,guardRoute=()=>{}}){
 installManagedEvents(store);const db=store.db;let stopped=false,scheduled=false,draining=false;
 const rule=(p,id)=>decode(db.prepare('select * from managed_event_rules where projectId=? and id=?').get(p,id));
 // A process cut is not authorization for later automatic replay. Retain the
 // exact original receipt and reason; checkpointed Runs recover through B040.
 db.prepare("update managed_event_deliveries set state='skipped',reason='CORE_RESTART_NO_REPLAY' where state='pending'").run();
 function pin(project,taskId,taskRevision,sourceId,connectionId){
  const task=store.task(project,taskId),p=store.project(project);
  if(task.revision!==taskRevision)throw fail('STALE_TASK_REVISION');
  if(task.sourceIds.length!==1||task.sourceIds[0]!==sourceId||task.connectionId!==connectionId)throw fail('EVENT_SCENARIO_MISMATCH');
  const source=p.sources.find(s=>s.id===sourceId&&s.root===project&&s.enabled&&p.roots.some(r=>r.folder===s.root&&r.enabled));
  if(!source||['.pdf','.docx','.xlsx'].includes(path.extname(source.file).toLowerCase()))throw fail('TASK_SOURCE_REQUIRED');
  const route=store.dialogState(project).connections.find(c=>c.connectionId===connectionId);if(!route)throw fail('TASK_CONNECTION_REQUIRED');
  const isCodex=codex.isCodex(route);
  if(!isCodex&&!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(route.origin))throw fail('EVENT_ROUTE_UNSUPPORTED');
  guardRoute(project,isCodex?{kind:'codex-subscription'}:{kind:'lmstudio',origin:route.origin});
  if(isCodex&&getCodexService?.()?.isAuthenticated?.()!==true)throw fail('CODEX_AUTH_REQUIRED');
  if(effectivePermission({projectId:project,tool:'files_read',resource:path.join(source.root,source.file),policy:store.policy(project)})==='deny')throw fail('POLICY_DENIED');
  return {taskRevision,source:{...source},route:{...route},prompt:task.prompt,epochs:{...store.epochs(project)},roots:p.roots.filter(r=>r.folder===source.root&&r.enabled).map(r=>({...r}))};
 }
 function check(project,r){
  store.requireProject(project);
  if(!exact(r,'connectionId,enabled,id,revision,sourceId,taskId,taskRevision,type')||!uuid(r.id)||!Number.isSafeInteger(r.revision)||r.revision<0||typeof r.enabled!=='boolean'||!types.includes(r.type)||!uuid(r.taskId)||!uuid(r.sourceId)||typeof r.connectionId!=='string'||!Number.isSafeInteger(r.taskRevision)||r.taskRevision<1)throw fail('INVALID_EVENT_RULE');
  const old=rule(project,r.id);if((old?.revision??0)!==r.revision||db.prepare('select 1 from managed_event_rules where id=? and projectId<>?').get(r.id,project))throw fail('STALE_EVENT_CONFIGURATION');
  if(!r.enabled){if(!old)throw fail('EVENT_RULE_NOT_FOUND');return old.pin}
  return pin(project,r.taskId,r.taskRevision,r.sourceId,r.connectionId);
 }
 function configure(project,r,expected){
  const value=check(project,r);if(expected!==undefined&&!isDeepStrictEqual(value,expected))throw fail('STALE_EVENT_CONFIGURATION');
  store.transaction(()=>{
   check(project,r);
   db.prepare('insert into managed_event_rules values(?,?,?,?,?,?,?,?,?) on conflict(id) do update set revision=excluded.revision,enabled=excluded.enabled,type=excluded.type,taskId=excluded.taskId,taskRevision=excluded.taskRevision,afterSeq=excluded.afterSeq,pin=excluded.pin').run(r.id,project,r.revision+1,+r.enabled,r.type,r.taskId,r.taskRevision,db.prepare('select coalesce(max(seq),0) n from managed_event_log').get().n,JSON.stringify(value));
   db.prepare("update managed_event_deliveries set state='skipped',reason=? where ruleId=? and state='pending'").run(r.enabled?'STALE_EVENT_CONFIGURATION':'RULE_DISABLED',r.id);
  });
  for(const d of db.prepare('select runId from managed_event_deliveries where ruleId=? and runId is not null').all(r.id))tasks.cancelRun(project,d.runId);
  changed();return rule(project,r.id);
 }
 function drain(){
  if(stopped||draining)return;draining=true;
  try{for(const d of db.prepare("select d.*,e.created,e.type from managed_event_deliveries d join managed_event_log e using(receiptId) where d.state='pending' order by e.seq,d.ruleId").all()){
   try{
    const r=rule(d.projectId,d.ruleId);if(!r?.enabled)throw fail('RULE_DISABLED');
    if(r.revision!==d.ruleRevision)throw fail('STALE_EVENT_CONFIGURATION');
    if(clock()>d.created+14400000)throw fail('DEADLINE_EXPIRED');
    const current=pin(d.projectId,r.taskId,r.taskRevision,r.pin.source.id,r.pin.route.connectionId);
    if(!isDeepStrictEqual(current,r.pin))throw fail('STALE_EVENT_CONFIGURATION');
    tasks.startEvent(d.projectId,{id:r.taskId,revision:r.taskRevision},
     {deliveryId:d.id,ruleId:r.id,ruleRevision:r.revision,deadline:d.created+14400000});
   }catch(error){db.prepare("update managed_event_deliveries set state='skipped',reason=? where id=? and state='pending'").run(error.code??'EVENT_DISPATCH_FAILED',d.id)}
  }}finally{draining=false;changed()}
 }
 function notify(){if(stopped||scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;drain()})}
 function status(project){
  store.requireProject(project);
  const rules=db.prepare('select * from managed_event_rules where projectId=? order by rowid').all(project).map(decode).map(r=>{let reason=r.enabled?'':'RULE_DISABLED';if(r.enabled)try{if(!isDeepStrictEqual(pin(project,r.taskId,r.taskRevision,r.pin.source.id,r.pin.route.connectionId),r.pin))reason='STALE_EVENT_CONFIGURATION'}catch(e){reason=e.code??'EVENT_UNAVAILABLE'}return {...r,reason}});
  return {projectId:project,rules,types,deadlineMs:14400000,connections:store.dialogState(project).connections.map(r=>({...r,available:!codex.isCodex(r)||getCodexService?.()?.isAuthenticated?.()===true})),tasks:store.taskDefinitions(project)};
 }
 function history(project){
  store.requireProject(project);
  tasks.approvals(project); // Revalidate existing asks only; never dispatch on view.
  return db.prepare(`select d.*,e.type,e.documentId,e.versionId,e.creatorRunId,e.created,e.seq,
  t.state as executionState,t.reason as executionReason,r.status as runStatus,r.result
  from managed_event_deliveries d join managed_event_log e using(receiptId)
  left join task_dispatches t on t.runId=d.runId left join runs r on r.id=d.runId
  where d.projectId=? order by e.seq desc,d.ruleId`).all(project).map(r=>({...r,state:r.executionState??r.state,reason:r.executionReason||r.reason}));
 }
 return {check,configure,status,history,notify,drain,stop(){stopped=true}};
}
export function registerManagedEvents({bind,service,selected,review,isQuitting=()=>false}){
 let reviewing=false;
 for(const [name,method] of [['eventStatus','status'],['eventHistory','history']])bind(name,(_,...args)=>{if(args.length!==1)throw fail('INVALID_EVENT_REQUEST');selected(args[0]);return service[method](args[0])});
 bind('eventConfigure',async(e,...args)=>{
  if(args.length!==2)throw fail('INVALID_EVENT_REQUEST');const [project,input]=args,r=structuredClone(input);selected(project);const pin=service.check(project,r);
  if(!r.enabled)return service.configure(project,r,pin);
  if(reviewing)throw fail('EVENT_REVIEW_BUSY');reviewing=true;
  try{
   const accepted=await review(e,{projectId:project,type:r.type,scenario:r.taskId,revision:r.taskRevision,source:pin.source,recipient:pin.route,prompt:pin.prompt,deadline:'4 часа от события; согласие не продлевает срок',consequences:'Только новые успешные managed:Receipt. Один Run или причина пропуска. Выбранный источник → AI → отдельный Markdown. Тело, заголовок и метаданные документа-события не отправляются. Права чтения и записи отдельны. Приложение должно работать. При перезапуске не начатые доставки пропускаются; согласия требуют нового решения. Без fallback.'});
   if(isQuitting())throw fail('CANCELLED');selected(project);if(accepted!==true)return {cancelled:true};return service.configure(project,r,pin);
  }finally{reviewing=false}
 });
}
