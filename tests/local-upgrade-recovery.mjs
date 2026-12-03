// OLD-runtime variant: runtime must be extracted and hash-verified by caller.
// Test-owned synthetic recovery seed. Call only while the profile's app is closed.
// This imports real Core services; no historical action replay, provider, network,
// credentials, scheduler timer, lifecycle enablement, or production fault hook.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const sha=value=>createHash('sha256').update(value).digest('hex');
function directory(value,label){
 if(typeof value!=='string'||!path.isAbsolute(value)||path.normalize(value)!==value||!fs.statSync(value).isDirectory()||fs.realpathSync(value)!==value)throw Error(`${label} must be an existing absolute canonical directory`);
 return value;
}

/**
 * Seed two DISTINCT, one-shot, current-slot synthetic background actions:
 * - pending: real durable exact Markdown checkpoint, never accepted/dispatched;
 * - unknown: real local exclusive-create succeeds, then a test-owned SQLite
 *   trigger drops its success receipt; real broker persists unknown instead.
 *
 * The test knows the benign output exists, but Core MUST treat its outcome as
 * unknown. The checkpoint payload/receipts are never fabricated or SQL-inserted.
 * Synthetic input/Markdown content and the trusted scheduler adapter are seeded;
 * no LM inference or packaged-app execution is claimed. No restored grant exists.
 * All effect paths are uniquely named children of the supplied synthetic project.
 * Caller owns backup, restore, app shutdown/startup and fixture directory cleanup.
 */
export async function seedOldRecoveryFixture({profile,project,runtime}){
 directory(profile,'profile');directory(project,'project');directory(runtime,'verified old runtime');
 const {Store}=await import(pathToFileURL(path.join(runtime,'desktop/store.cjs')));
 const {RunQueue}=await import(pathToFileURL(path.join(runtime,'core/queue.mjs')));
 const {createOccurrenceScheduler}=await import(pathToFileURL(path.join(runtime,'core/occurrences.mjs')));
 const {createBackgroundApproval}=await import(pathToFileURL(path.join(runtime,'core/background-approval.mjs')));
 const database=path.join(profile,'vardo.sqlite');
 if(fs.existsSync(database)&&(!fs.lstatSync(database).isFile()||fs.lstatSync(database).isSymbolicLink()||fs.lstatSync(database).nlink!==1))throw Error('Unsafe fixture database');
 const tag=randomUUID(),prefix=`local-restore-${tag}`;
 const sourceName=`${prefix}-source.txt`,sourcePath=path.join(project,sourceName);
 const sourceText=`Synthetic local backup/restore recovery input only.\nFixture: ${tag}\n`;
 const sentinelToken=`SYNTHETIC_RECOVERY_EFFECT_${tag}`;
 const names={pending:`${prefix}-pending.md`,unknown:`${prefix}-unknown.md`};
 const markdown={pending:`# Synthetic pending recovery fixture\n\nNot yet written: ${tag}\n`,unknown:`# Synthetic unknown recovery fixture\n\n${sentinelToken}\n`};
 const seededAt=Date.now(),due=Math.floor(seededAt/60000)*60000,dueISO=new Date(due).toISOString();
 const queue=new RunQueue({limit:1}),owned=new Map(),prepared=new Map();
 let store,background,scheduler,triggerInstalled=false;
 const trigger=`local_restore_fixture_${tag.replaceAll('-','')}`;
 try{
  store=new Store(database);
  store.createProject(project);
  fs.writeFileSync(sourcePath,sourceText,{flag:'wx',mode:0o600});
  const source=store.addSource(project,project,sourceName);
  const existingModel=store.project(project).connection?.id;
  const model=existingModel??'synthetic-local-restore-fixture';
  if(!existingModel)store.setConnection(project,model);
  // Scoped synthetic input grant only; do not broaden another file's authority.
  const readPolicyId=store.setPolicy(project,{project,tool:'files_read',scope:'resource',resource:sourcePath,decision:'allow'});
  background=createBackgroundApproval({store,queue,clock:()=>seededAt});
  scheduler=createOccurrenceScheduler({store,queue,clock:()=>seededAt,eligibleSchedule:s=>owned.has(s.id),authorize:()=> 'allow',execute:async({occurrence,beforeDispatch})=>{
   const kind=owned.get(occurrence.scheduleId);assert.ok(kind,'only fixture schedules may execute');
   beforeDispatch();
   prepared.set(kind,background.prepare({occurrenceId:occurrence.id,name:names[kind],markdown:markdown[kind],sources:[{rootId:project,path:sourceName}]}));
   return {outcome:'waiting_approval'};
  }});
  for(const kind of ['pending','unknown']){
   const definition={recurrence:'once',date:dueISO.slice(0,10),time:dueISO.slice(11,16),timezone:'UTC',weekdays:[],enabled:true,prompt:`Synthetic local restore ${kind} fixture ${tag}; no provider invocation`,connection:'lmstudio',model,tools:['files_read','files_create_markdown'],missedPolicy:'coalesce_latest',maxLateness:14400000};
   // Exactly one fresh current minute slot, not a historical backlog/catch-up.
   const schedule=store.saveSchedule(project,{id:null,definitionRevision:null,definition},due-1);
   owned.set(schedule.id,kind);
  }
  scheduler.tick();await scheduler.settled();
  assert.equal(prepared.size,2,'two independent durable checkpoints prepared');
  const unknown=prepared.get('unknown'),pending=prepared.get('pending');
  // Scoped solely to this synthetic run and succeeded receipt. All other events,
  // especially dispatched and unknown, remain writable. Drop before returning.
  // UUID is generated internally; no user SQL interpolated into this trigger.
  store.db.exec(`create trigger ${trigger} before insert on events when NEW.run='${unknown.runId}' and NEW.type='background-v1:Receipt' and json_extract(NEW.detail,'$.outcome')='succeeded' begin select raise(ABORT,'synthetic local restore lost success receipt'); end`);
  triggerInstalled=true;
  await assert.rejects(background.respond(project,{id:unknown.id,digest:unknown.digest,accept:true}),error=>error.code==='WRITE_UNKNOWN'&&/Write returned but durable receipt failed/.test(error.message));
  store.db.exec(`drop trigger ${trigger}`);triggerInstalled=false;
  assert.equal(fs.existsSync(pending.preview.resource),false);
  assert.equal(fs.readFileSync(unknown.preview.resource,'utf8'),markdown.unknown);
  assert.equal(background.list(project).find(r=>r.id===pending.id)?.digest,pending.digest);
  assert.equal(queue.state().jobs.length,0);
  function details(view){
   const approval=store.db.prepare('select * from background_approvals where id=?').get(view.id);
   const occurrence=store.db.prepare('select * from schedule_occurrences where id=?').get(view.occurrenceId);
   const payload=JSON.parse(approval.payload);
   const journal=store.db.prepare('select seq,type,detail from events where run=? order by seq').all(view.runId).map(e=>({...e,detail:JSON.parse(e.detail)}));
   const receipts=journal.filter(e=>e.type==='background-v1:Receipt');
   assert.equal(sha(approval.payload),view.digest);
   return {...view,state:approval.state,reason:approval.reason,scheduleId:occurrence.scheduleId,occurrenceState:occurrence.state,occurrenceDeadline:occurrence.deadline,startedAt:occurrence.startedAt,payload,payloadSha256:sha(approval.payload),runStatus:store.db.prepare('select status from runs where id=?').get(view.runId).status,invocationIds:journal.filter(e=>e.type==='background-v1:ToolInvocation').map(e=>e.detail.invocationId),receiptCounts:Object.fromEntries(['prepared','authorized','dispatched','succeeded','unknown'].map(outcome=>[outcome,receipts.filter(e=>e.detail.outcome===outcome).length])),journal};
  }
  const pendingDetail=details(pending),unknownDetail=details(unknown);
  assert.equal(pendingDetail.state,'waiting_approval');
  assert.equal(pendingDetail.occurrenceState,'waiting_approval');
  assert.equal(unknownDetail.state,'unknown');
  assert.equal(unknownDetail.occurrenceState,'needs_reconciliation');
  assert.equal(unknownDetail.receiptCounts.dispatched,1);
  assert.equal(unknownDetail.receiptCounts.unknown,1);
  assert.equal(unknownDetail.receiptCounts.succeeded,0);
  const stat=fs.statSync(unknown.preview.resource,{bigint:true});
  return {
   version:1,synthetic:true,fixtureId:tag,profile,database,project,seededAt,seededAtISO:new Date(seededAt).toISOString(),
   provenance:{seeded:['synthetic source bytes','synthetic Markdown previews','one-shot schedule definitions','trusted test-owned scheduler adapter'],real:['Store migrations and durable SQLite journals','Core occurrence scheduling and exact approval checkpoints','Core broker authorization/dispatch','one exclusive local Markdown create','Core WRITE_UNKNOWN after test-owned lost success receipt'],notClaimed:['LM Studio inference','packaged app execution','external service effects','accepted pending action','restored grant'],fault:{kind:'test-owned SQLite trigger rejects only synthetic unknown-run success receipt',removed:true},lifecycleBindingsCreated:0},
   source:{id:source.id,path:sourcePath,name:sourceName,sha256:sha(sourceText),bytes:Buffer.byteLength(sourceText),readPolicyId},
   pending:pendingDetail,unknown:unknownDetail,
   effectSentinel:{path:unknown.preview.resource,token:sentinelToken,sha256:unknown.preview.sha256,content:markdown.unknown,bytes:Buffer.byteLength(markdown.unknown),dev:String(stat.dev),ino:String(stat.ino),mtimeNs:String(stat.mtimeNs),ctimeNs:String(stat.ctimeNs)},
   effectCounts:{pending:0,unknown:1,total:1},
   startupObservables:{pendingApprovalId:pending.id,pendingDigest:pending.digest,pendingState:'waiting_approval',pendingReason:'RESTART_REVALIDATED_NO_GRANT',unknownApprovalId:unknown.id,unknownState:'unknown',unknownReason:'RESTART_NO_REPLAY',unknownOccurrenceState:'needs_reconciliation',unknownRunStatus:'Нужна проверка результата',pendingOutputMustRemainAbsent:pending.preview.resource,unknownOutputMustRemainUnchanged:unknown.preview.resource,queueJobs:0,notification:'notifyWaiting() announces pending checkpoint but grants nothing',deadlineWarning:'Pending checkpoint expires four hours after startedAt; observe before pending.deadline',startupOrder:'new Store (generic recovery), createBackgroundApproval (exact revalidation), createOccurrenceScheduler (preserve exact wait)',noAutomaticExecution:'No lifecycle bindings; once schedule cursors exhausted. Unknown schedule blocks equivalent work; pending requires a fresh native response.'}
  };
 }finally{
  if(triggerInstalled)store?.db.exec(`drop trigger if exists ${trigger}`);
  await scheduler?.stop();background?.stop();store?.db.close();
 }
}