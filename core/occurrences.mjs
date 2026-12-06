import {randomUUID} from 'node:crypto';
import rules from './schedule-rules.cjs';
const pending=new Set(['pending','queued','waiting_approval']);
const fail=code=>Object.assign(Error(code),{code});
const unpack=r=>r?{...r,slot:JSON.parse(r.slot),epochs:r.epochs?JSON.parse(r.epochs):null}:null;
const statuses={pending:'В очереди',queued:'В очереди',waiting_approval:'Ожидает подтверждения',running:'Выполняется',succeeded:'Завершено',failed:'Ошибка',needs_reconciliation:'Нужна проверка результата',interrupted:'Прервано',cancelled:'Остановлено'};

// One trusted Core owner per Store, as with recovery and the host queue. This is
// NOT an IPC authority API. Tick/clock/adapter are host dependencies, never model
// or renderer payloads. No timers, login items, OS clock changes or implicit AI.
export function createOccurrenceScheduler({store,queue,clock=Date.now,authorize=()=> 'ask',validate=()=>{},execute,eligibleSchedule=()=>true,dispatchGrace=60000}){
 if(!store?.db||!queue||typeof execute!=='function'||typeof authorize!=='function'||typeof validate!=='function'||typeof clock!=='function'||!Number.isSafeInteger(dispatchGrace)||dispatchGrace<0)throw fail('INVALID_OCCURRENCE_ADAPTER');
 const db=store.db,live=new Map();let stopped=false;
 const now=()=>{const n=clock();if(!Number.isSafeInteger(n)||n<0||n>Date.parse('9998-12-30T00:00Z'))throw fail('INVALID_SCHEDULE_CLOCK');return n};
 const get=id=>unpack(db.prepare('select * from schedule_occurrences where id=?').get(id));
 const rows=()=>db.prepare('select * from schedule_occurrences order by scheduledForUTC,id').all().map(unpack);
 const schedule=id=>{const r=db.prepare('select payload from schedules where id=?').get(id);return r?JSON.parse(r.payload):null};
 const log=(r,type,detail)=>{if(r.runId)store.record(r.runId,'schedule:'+type,JSON.stringify({occurrenceId:r.id,scheduleId:r.scheduleId,scheduledForUTC:r.scheduledForUTC,...detail}))};
 function state(id,value,reason=''){
  const r=get(id);db.prepare('update schedule_occurrences set state=?,reason=? where id=?').run(value,reason,id);
  if(r.runId){store.update(r.runId,statuses[value]??'Пропущено',reason);log(r,value,{reason,at:now()})}
 }
 function owned(project,id){store.requireProject(project);const r=get(id);if(!r||r.projectId!==project)throw fail('UNKNOWN_OCCURRENCE');return r}
 // Only queued work for which no execution began can survive restart. Any
 // ambiguity is parked; recovery's unknown receipts/status are never replayed.
 store.transaction(()=>{
  for(const r of rows()){
   const run=r.runId?db.prepare('select status from runs where id=?').get(r.runId):null;
   if(['succeeded','failed','interrupted'].includes(r.state)&&run?.status==='Нужна проверка результата'){
    state(r.id,'needs_reconciliation','RECOVERY_REQUIRES_RECONCILIATION');continue;
   }
   if(!['queued','running','waiting_approval'].includes(r.state))continue;
   // B044 owns exact durable checkpoints, including a completed provider phase.
   // It revalidates pending rows before this scheduler is constructed. No grant
   // or provider continuation is restored by preserving this waiting label.
   const checkpoint=db.prepare("select state from background_approvals where occurrenceId=?").get(r.id);
   if(r.state==='waiting_approval'&&checkpoint?.state==='waiting_approval')continue;
   const hasDispatch=r.runId&&db.prepare("select 1 from events where run=? and (type='schedule:started' or type like '%:ToolInvocation' or type like '%:Receipt') limit 1").get(r.runId);
   if(r.startedAt!==null||r.state==='running'||hasDispatch)state(r.id,run?.status==='Прервано'?'interrupted':'needs_reconciliation','RESTART_NO_REPLAY');
   // B043's generic legacy fallback cannot distinguish this never-dispatched
   // durable ask from an interrupted adapter. The occurrence journal can; restore
   // only the waiting label, never a grant or an executing slot.
   else if(r.state==='waiting_approval')state(r.id,'waiting_approval','RESTART_REAUTHORIZE_REQUIRED');
   else if(run?.status==='Нужна проверка результата')state(r.id,'needs_reconciliation','RESTART_NO_REPLAY');
   else state(r.id,'pending','RESTART_BEFORE_DISPATCH');
  }
 });
 function materialize(time){
  store.transaction(()=>{
   for(const stored of db.prepare('select payload from schedules order by id').all()){
    const s=JSON.parse(stored.payload),d=s.definition;
    if(eligibleSchedule(structuredClone(s))!==true)continue;
    for(const r of rows().filter(r=>r.scheduleId===s.id&&pending.has(r.state)&&(!d.enabled||r.definitionRevision!==s.definitionRevision)))state(r.id,'skipped_obsolete','DEFINITION_CHANGED');
    if(!d.enabled)continue;
    const cursor=db.prepare('select nextDue from schedule_cursors where schedule=? and revision=?').get(s.id,s.definitionRevision);
    let next=cursor?(cursor.nextDue?JSON.parse(cursor.nextDue):null):s.nextDue;
    const due=[];
    // Bound a single transaction while preserving the original cursor on error.
    // A very old schedule can be reconciled in explicit bounded batches later;
    // never silently truncate history or run an older-than-latest slot.
    while(next&&Date.parse(next.scheduledForUTC)<=time){
     if(due.length>=10000)throw fail('SCHEDULE_CATCHUP_LIMIT');
     due.push(next);next=rules.nextDue(d,Date.parse(next.scheduledForUTC));
    }
    db.prepare('insert into schedule_cursors values(?,?,?) on conflict(schedule,revision) do update set nextDue=excluded.nextDue').run(s.id,s.definitionRevision,next?JSON.stringify(next):null);
    if(!due.length)continue;
    const latest=due.at(-1),latestUTC=latest.scheduledForUTC;
    const older=rows().filter(r=>r.scheduleId===s.id&&pending.has(r.state)&&r.scheduledForUTC<latestUTC);
    const missed=older.reduce((n,r)=>n+1+r.missedCount,0)+due.length-1;
    for(const r of older)state(r.id,d.missedPolicy==='skip'?'skipped':'coalesced','NEWER_DUE');
    due.forEach((slot,i)=>{
     const deadline=d.missedPolicy==='skip'?Date.parse(slot.scheduledForUTC)+dispatchGrace:d.maxLateness===null?null:Date.parse(slot.scheduledForUTC)+d.maxLateness;
     if(deadline!==null&&!Number.isSafeInteger(deadline))throw fail('INVALID_SCHEDULE_DEADLINE');
     const last=i===due.length-1,value=!last?(d.missedPolicy==='skip'?'skipped':'coalesced'):deadline!==null&&time>deadline?'skipped_expired':'pending';
     db.prepare('insert into schedule_occurrences(id,scheduleId,projectId,definitionRevision,scheduledForUTC,slot,deadline,missedCount,state) values(?,?,?,?,?,?,?,?,?) on conflict(scheduleId,scheduledForUTC) do nothing').run(randomUUID(),s.id,s.projectId,s.definitionRevision,slot.scheduledForUTC,JSON.stringify(slot),deadline,last?missed:0,value);
    });
   }
  });
 }
 function checkBinding(r,signal){
  if(stopped||signal?.aborted)throw fail('CANCELLED');
  const current=get(r.id),s=schedule(r.scheduleId);
  if(!current||!['queued','running'].includes(current.state))throw fail('OCCURRENCE_SUPERSEDED');
  if(!s?.definition.enabled||s.projectId!==r.projectId||s.definitionRevision!==r.definitionRevision)throw fail('DEFINITION_CHANGED');
  store.requireProject(r.projectId);
  const epochs=store.epochs(r.projectId);
  if(!current.epochs||epochs.contextEpoch!==current.epochs.contextEpoch||epochs.capabilityEpoch!==current.epochs.capabilityEpoch)throw fail('STALE_SCOPE');
  if(current.startedAt===null&&current.deadline!==null&&now()>current.deadline)throw fail('DEADLINE_EXPIRED');
  return {schedule:s,occurrence:current,epochs,policy:store.policy(r.projectId),signal};
 }
 function binding(r,signal){
  const context=checkBinding(r,signal);
  const validation=validate({...structuredClone({...context,signal:undefined}),signal});
  if(validation&&typeof validation.then==='function'){Promise.resolve(validation).catch(()=>{});throw fail('ASYNC_SCHEDULE_VALIDATION')}
  if(validation!==undefined)throw fail('INVALID_SCHEDULE_VALIDATION');
  // Prerequisite callbacks are trusted code but can synchronously revoke or
  // cancel while inspecting the source/package. No callback after this recheck.
  return checkBinding(r,signal);
 }
 function decision(context){
  const value=authorize(structuredClone({...context,signal:undefined}));
  // No booleans, thenables, forged approved fields or inherited UI approval.
  if(value&&typeof value.then==='function'){Promise.resolve(value).catch(()=>{});throw fail('AUTHORIZATION_INVALID')}
  if(!['allow','ask','deny'].includes(value))throw fail('AUTHORIZATION_INVALID');
  return value;
 }
 function handleBeforeStart(r,e){
  if(!pending.has(get(r.id)?.state))return;
  const code=e.code??'PREREQUISITE_FAILED';
  state(r.id,code==='DEADLINE_EXPIRED'?'skipped_expired':code==='DEFINITION_CHANGED'?'skipped_obsolete':code==='STALE_SCOPE'?'blocked_stale':code==='CANCELLED'?'pending':code==='AUTHORIZATION_ASK'?'waiting_approval':code==='QUEUE_TIMEOUT'||code==='QUEUE_FULL'?'pending':'denied',code);
 }
 function flush(skipId=null){
  if(stopped)return;
  for(const r of rows()){
   if(r.id===skipId||r.state!=='pending'||live.has(r.id))continue;
   if(eligibleSchedule(schedule(r.scheduleId))!==true)continue;
   // Unknown effects block equivalent future tasks, not just replay of the same
   // occurrence. An explicit reconciliation workflow must resolve them first.
   if(rows().some(x=>x.scheduleId===r.scheduleId&&x.state==='needs_reconciliation'))continue;
   if([...live.values()].some(x=>x.scheduleId===r.scheduleId))continue;
   const entry={scheduleId:r.scheduleId,ac:new AbortController()};live.set(r.id,entry);
   entry.promise=run(r,entry).finally(()=>{live.delete(r.id);flush(r.id)});
  }
 }
 async function run(original,entry){
  let lease;const {ac}=entry;
  try{
   store.transaction(()=>{
    let r=get(original.id);
    if(!r.runId&&store.newWorkPaused?.()){state(r.id,'skipped','NEW_WORK_PAUSED');return}
    if(!r.runId){const s=schedule(r.scheduleId),runId=store.begin(s.definition.prompt,s.definition.model,'schedule:'+s.id,r.projectId);
     db.prepare('update schedule_occurrences set runId=?,epochs=? where id=?').run(runId,JSON.stringify(store.epochs(r.projectId)),r.id);r=get(r.id);log(r,'origin',{definitionRevision:r.definitionRevision,deadline:r.deadline,missedCount:r.missedCount,timezone:r.slot.timezone,localDate:r.slot.localDate,localTime:r.slot.localTime,offsetMinutes:r.slot.offsetMinutes});}
    state(r.id,'queued');
   });
   if(get(original.id).state==='skipped')return;
   let r=get(original.id),context=binding(r,ac.signal),choice=decision(context);
   if(choice!=='allow')throw fail(choice==='ask'?'AUTHORIZATION_ASK':'AUTHORIZATION_DENIED');
   lease=queue.create({id:r.runId,resources:[{key:'schedule:'+r.scheduleId,mode:'exclusive'}],signal:ac.signal,check:()=>binding(r,ac.signal)});
   await lease.enter();
   // Actual start belongs to the first dispatch, not enqueue, slot acquisition
   // or async preparation. All adapters must call this guard immediately before
   // every AI/tool dispatch and retain their normal exact-action Core brokers.
   const beforeDispatch=()=>{
    context=binding(r,ac.signal);choice=decision(context);
    if(choice!=='allow')throw fail(choice==='ask'?'AUTHORIZATION_ASK':'AUTHORIZATION_DENIED');
    // The authorizer/validator can synchronously revoke/cancel. Rebind afterward.
    context=binding(r,ac.signal);
    if(context.occurrence.startedAt===null)store.transaction(()=>{
     const at=now();
     if(r.deadline!==null&&at>r.deadline)throw fail('DEADLINE_EXPIRED');
     db.prepare("update schedule_occurrences set startedAt=?,state='running' where id=? and startedAt is null").run(at,r.id);
     store.update(r.runId,statuses.running);log(r,'started',{at,deadline:r.deadline});
    });
    context=checkBinding(r,ac.signal);
    return structuredClone({...context,signal:undefined});
   };
   // Reevaluate at acquisition as well: don't call a preparation adapter under
   // obsolete eligibility even if it correctly delays its first dispatch.
   context=binding(r,ac.signal);choice=decision(context);
   if(choice!=='allow')throw fail(choice==='ask'?'AUTHORIZATION_ASK':'AUTHORIZATION_DENIED');
   const result=await execute({...context,signal:ac.signal,beforeDispatch});
   r=get(r.id);
   if(result?.outcome==='waiting_approval'){
    const checkpoint=db.prepare("select state from background_approvals where occurrenceId=?").get(r.id);
    if(r.state!=='waiting_approval'||checkpoint?.state!=='waiting_approval')throw fail('EXACT_BACKGROUND_CHECKPOINT_REQUIRED');
    return; // releases queue/resources; no retained continuation or grant
   }
   if(r.startedAt===null)throw fail('DISPATCH_GUARD_REQUIRED');
   if(!result||!['succeeded','failed','unknown'].includes(result.outcome))throw fail('EXECUTION_OUTCOME_UNKNOWN');
   // A trustworthy adapter's structured outcome must not hide a durable unknown
   // receipt (e.g. effect applied, response lost).
   const unknown=db.prepare("select detail from events where run=? and type like '%Receipt'").all(r.runId).some(e=>{try{return JSON.parse(e.detail).outcome==='unknown'}catch{return true}});
   const outcome=unknown||result.outcome==='unknown'?'needs_reconciliation':result.outcome;
   state(r.id,outcome,outcome==='needs_reconciliation'?'EFFECT_UNKNOWN':'');
   if(typeof result.result==='string'&&outcome==='succeeded')store.update(r.runId,statuses.succeeded,result.result);
  }catch(e){
   const r=get(original.id);
   if(r.startedAt!==null)state(r.id,'needs_reconciliation','EXECUTION_INTERRUPTED_OR_UNKNOWN');
   else handleBeforeStart(r,e);
  }finally{lease?.close()}
 }
 function tick(){if(stopped)throw fail('SCHEDULER_STOPPED');materialize(now());for(const [id,e] of live)if(!['queued','running'].includes(get(id)?.state))e.ac.abort();flush();}
 return Object.freeze({tick,
  occurrences(project,scheduleId){store.requireProject(project);return rows().filter(r=>r.projectId===project&&(scheduleId===undefined||r.scheduleId===scheduleId))},
  recheck(project,id){const r=owned(project,id);if(r.state!=='waiting_approval')throw fail('NOT_WAITING_APPROVAL');if(db.prepare('select 1 from background_approvals where occurrenceId=?').get(id))throw fail('EXACT_BACKGROUND_RESPONSE_REQUIRED');state(id,'pending','RECHECK_NOT_APPROVAL');flush()},
  cancel(project,id){const r=owned(project,id);if(!pending.has(r.state)&&r.state!=='running')throw fail('OCCURRENCE_TERMINAL');const checkpoint=db.prepare("select state from background_approvals where occurrenceId=?").get(id);const beforeEffect=r.startedAt===null||r.state==='waiting_approval'&&checkpoint?.state==='waiting_approval';state(id,beforeEffect?'cancelled':'needs_reconciliation',beforeEffect?'CANCELLED_BEFORE_DISPATCH':'CANCEL_REQUESTED_AFTER_START');live.get(id)?.ac.abort()},
  async settled(){while(live.size)await Promise.all([...live.values()].map(e=>e.promise))},
  async stop(){stopped=true;for(const e of live.values())e.ac.abort();await this.settled()}
 });
}
