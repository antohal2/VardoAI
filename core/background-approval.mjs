import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {makeRun} from './contracts.mjs';
import {createToolBroker,effectivePermission} from './broker.mjs';
import {scopedFiles,MAX_BYTES} from './files.mjs';
import bindings from './bindings.cjs';
const fail=code=>Object.assign(Error(code),{code});
const sha=x=>createHash('sha256').update(x).digest('hex');
const unpack=r=>r?{...r,payload:JSON.parse(r.payload)}:null;
const actionDeadline=r=>{if(!Number.isSafeInteger(r.startedAt)||r.startedAt<0)throw fail('OCCURRENCE_NOT_STARTED');return r.startedAt+4*60*60*1000};
// Trusted Core API: prepare is deliberately absent from IPC. This bounded
// checkpoint supports one exact, new Markdown action, not arbitrary workers.
// A single owner per Store is required; dispatch is sync, after async queue entry.
export function createBackgroundApproval({store,queue,clock=Date.now,notify=()=>{},changed=()=>{}}){
 const db=store.db,inflight=new Map();let stopped=false;
 const get=id=>unpack(db.prepare('select * from background_approvals where id=?').get(id));
 const occurrence=id=>db.prepare('select * from schedule_occurrences where id=?').get(id);
 const time=()=>{const n=clock();if(!Number.isSafeInteger(n)||n<0)throw fail('INVALID_SCHEDULE_CLOCK');return n};
 const permission=(projectId,tool,resource)=>effectivePermission({projectId,tool,resource,policy:store.policy(projectId)});
 const unknown=r=>db.prepare("select detail from events where run=? and type like '%Receipt'").all(r.runId).some(e=>{try{return JSON.parse(e.detail).outcome==='unknown'}catch{return true}});
 function state(row,value,reason='',result=''){
  const r=occurrence(row.occurrenceId),oc={waiting_approval:'waiting_approval',succeeded:'succeeded',denied:'denied',cancelled:'cancelled',invalidated:'blocked_stale',unknown:'needs_reconciliation'}[value];
  db.prepare('update background_approvals set state=?,reason=? where id=?').run(value,reason,row.id);
  let target=oc;
  if(value==='invalidated'&&['cancelled','coalesced','skipped','skipped_expired','skipped_obsolete'].includes(r.state))target=null;
  if(value==='invalidated'&&reason==='DEADLINE_EXPIRED')target='skipped_expired';
  if(value==='invalidated'&&reason==='DEFINITION_CHANGED')target='skipped_obsolete';
  // Reconciliation is monotonic: never erase another trusted unknown journal.
  if(r.state==='needs_reconciliation'&&value!=='unknown')target=null;
  if(target){db.prepare('update schedule_occurrences set state=?,reason=? where id=?').run(target,reason,r.id);store.update(r.runId,{waiting_approval:'Ожидает подтверждения',succeeded:'Завершено',denied:'Отклонено',cancelled:'Остановлено',invalidated:'Остановлено',unknown:'Нужна проверка результата'}[value],result||reason)}
  store.record(r.runId,'background:'+value,JSON.stringify({id:row.id,occurrenceId:r.id,digest:row.digest,reason}));
 }
 function check(row,{sources=true}={}){
  if(stopped)throw fail('CANCELLED');
  if(sha(JSON.stringify(row.payload))!==row.digest)throw fail('PREVIEW_CORRUPT');
  const p=row.payload;
  const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join()===keys;
  const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
  if(!exact(p,'deadline,definitionRevision,epochs,model,preview,runId,scheduledForUTC,sources,version')||![1,2].includes(p.version)||!exact(p.epochs,'capabilityEpoch,contextEpoch')||!Object.values(p.epochs).every(n=>Number.isSafeInteger(n)&&n>0)||!exact(p.preview,'markdown,name,resource,sha256,tool')||p.preview.tool!=='files_create_markdown'||typeof p.preview.name!=='string'||path.basename(p.preview.name)!==p.preview.name||p.preview.name.includes('\\')||p.preview.name.includes('\u0000')||!p.preview.name.endsWith('.md')||p.preview.resource!==path.join(row.projectId,p.preview.name)||typeof p.preview.markdown!=='string'||p.preview.markdown.includes('\u0000')||Buffer.byteLength(p.preview.markdown)>MAX_BYTES||sha(p.preview.markdown)!==p.preview.sha256||!Array.isArray(p.sources)||!p.sources.length||p.sources.length>100||p.sources.some(s=>!exact(s,'dev,ino,path,rootId,sha256,sourceId')||!hash(s.sha256)||typeof s.dev!=='string'||typeof s.ino!=='string'))throw fail('INVALID_BACKGROUND_CHECKPOINT');
  const r=occurrence(row.occurrenceId),s=r&&store.schedules(row.projectId).find(s=>s.id===r.scheduleId);
  if(!r||r.projectId!==row.projectId||r.runId!==p.runId||!['queued','running','waiting_approval'].includes(r.state))throw fail('OCCURRENCE_CANCELLED_OR_SUPERSEDED');
  if(!s?.definition.enabled||s.definitionRevision!==p.definitionRevision||r.definitionRevision!==p.definitionRevision||s.definition.model!==p.model)throw fail('DEFINITION_CHANGED');
  // Never extend a v1 preview; v2 is bounded even for unlimited start lateness.
  if((p.version===1?r.deadline:actionDeadline(r))!==p.deadline||r.scheduledForUTC!==p.scheduledForUTC)throw fail('OCCURRENCE_CHANGED');
  if(p.deadline!==null&&time()>p.deadline)throw fail('DEADLINE_EXPIRED');
  const epochs=store.epochs(row.projectId);if(epochs.contextEpoch!==p.epochs.contextEpoch||epochs.capabilityEpoch!==p.epochs.capabilityEpoch)throw fail('STALE_SCOPE');
  const project=store.project(row.projectId);if(project.connection?.id!==p.model)throw fail('MODEL_CHANGED');
  if(unknown(r)||db.prepare("select 1 from schedule_occurrences where scheduleId=? and state='needs_reconciliation' and id<>?").get(r.scheduleId,r.id))throw fail('EFFECT_UNKNOWN');
  if(permission(row.projectId,'files_create_markdown',p.preview.resource)==='deny')throw fail('POLICY_DENIED');
  for(const src of p.sources){
   const root=project.roots.find(x=>x.folder===src.rootId&&x.enabled),source=project.sources.find(x=>x.id===src.sourceId&&x.root===src.rootId&&x.file===src.path&&x.enabled);
   if(!root||!source)throw fail('SOURCE_REVOKED');bindings.verifyRoot(root);
   if(permission(row.projectId,'files_read',path.join(src.rootId,src.path))!=='allow')throw fail('BACKGROUND_READ_APPROVAL_REQUIRED');
   if(sources){const current=scopedFiles(src.rootId,src.path).read(undefined,true);if(current.sha256!==src.sha256||String(current.identity.dev)!==src.dev||String(current.identity.ino)!==src.ino)throw fail('STALE_SOURCE')}
  }
  return r;
 }
 function announce(row){try{notify({id:row.id,projectId:row.projectId,occurrenceId:row.occurrenceId,title:'VardoAI · требуется подтверждение',body:'Фоновое действие ожидает точного решения. Откройте приложение.'})}catch{}changed()}
 // Recovery never restores an accepted response. Unfinished response before a
 // dispatch marker returns to ask; dispatch/unknown cannot be replayed.
 store.transaction(()=>{for(const raw of db.prepare('select * from background_approvals').all()){
  const row=unpack(raw),r=occurrence(row.occurrenceId);
  if(['dispatched','unknown'].includes(row.state)){state(row,'unknown','RESTART_NO_REPLAY');continue}
  if(!['waiting_approval','responding'].includes(row.state))continue;
  try{check(row);state(row,'waiting_approval','RESTART_REVALIDATED_NO_GRANT')}catch(e){state(row,e.code==='EFFECT_UNKNOWN'?'unknown':'invalidated',e.code??'REVALIDATION_FAILED')}
 }});
 function prepare({occurrenceId,name,markdown,sources}){
  const r=occurrence(occurrenceId);if(!r?.runId||!Array.isArray(sources)||!sources.length||sources.length>100||typeof name!=='string'||path.basename(name)!==name||name.includes('\\')||name.includes('\0')||!name.endsWith('.md')||typeof markdown!=='string'||markdown.includes('\0')||Buffer.byteLength(markdown)>MAX_BYTES)throw fail('INVALID_BACKGROUND_ACTION');
  const s=store.schedules(r.projectId).find(s=>s.id===r.scheduleId),project=store.project(r.projectId);
  const pinned=sources.map(src=>{const source=project.sources.find(x=>x.root===src.rootId&&x.file===src.path&&x.enabled);if(!source||permission(r.projectId,'files_read',path.join(src.rootId,src.path))!=='allow')throw fail('BACKGROUND_READ_APPROVAL_REQUIRED');const v=scopedFiles(src.rootId,src.path).read(undefined,true);if(src.sha256!==undefined&&src.sha256!==v.sha256)throw fail('STALE_SOURCE');return {sourceId:source.id,rootId:src.rootId,path:src.path,sha256:v.sha256,dev:String(v.identity.dev),ino:String(v.identity.ino)}});
  const payload={version:2,runId:r.runId,model:s.definition.model,definitionRevision:r.definitionRevision,scheduledForUTC:r.scheduledForUTC,deadline:actionDeadline(r),epochs:JSON.parse(r.epochs),sources:pinned,preview:{tool:'files_create_markdown',resource:path.join(r.projectId,name),name,markdown,sha256:sha(markdown)}};
  const row={id:randomUUID(),occurrenceId,projectId:r.projectId,payload,digest:sha(JSON.stringify(payload)),state:'waiting_approval'};check(row);
  store.transaction(()=>{db.prepare('insert into background_approvals(id,occurrenceId,projectId,digest,payload,state) values(?,?,?,?,?,?)').run(row.id,occurrenceId,r.projectId,row.digest,JSON.stringify(payload),'waiting_approval');state(row,'waiting_approval')});
  announce(row);return view(row);
 }
 function view(row){return {id:row.id,occurrenceId:row.occurrenceId,projectId:row.projectId,digest:row.digest,state:row.state,reason:row.reason??'',preview:structuredClone(row.payload.preview),deadline:row.payload.deadline,scheduledForUTC:row.payload.scheduledForUTC,definitionRevision:row.payload.definitionRevision}}
 async function respond(projectId,request){
  store.requireProject(projectId);
  if(!request||Object.keys(request).sort().join()!=='accept,digest,id'||typeof request.id!=='string'||typeof request.digest!=='string'||typeof request.accept!=='boolean')throw fail('INVALID_BACKGROUND_RESPONSE');
  const row=get(request.id);if(!row||row.projectId!==projectId)throw fail('UNKNOWN_BACKGROUND_ACTION');
  if(row.state!=='waiting_approval'||inflight.has(row.id))throw fail('NOT_WAITING_APPROVAL');
  if(row.digest!==request.digest)throw fail('PREVIEW_MISMATCH');
  if(!request.accept){store.transaction(()=>state(row,'denied','APPROVAL_DENIED'));changed();return view(get(row.id))}
  let lease,dispatched=false;
  try{
   check(row);db.prepare("update background_approvals set state='responding' where id=? and state='waiting_approval'").run(row.id);inflight.set(row.id,true);
   const p=row.payload;lease=queue.create({id:row.payload.runId,resources:[{key:'schedule:'+occurrence(row.occurrenceId).scheduleId,mode:'exclusive'},{key:'file:'+p.preview.resource.normalize('NFC').toLowerCase(),mode:'exclusive'}],check:()=>check(row)});await lease.enter();check(row);
   const snapshot=makeRun({runId:p.runId,projectId,model:p.model,...p.epochs});
   // Separate session is re-bound from the checkpoint, never an old grant.
   const broker=createToolBroker({snapshot,currentEpochs:()=>{check(row,{sources:false});return store.epochs(projectId)},policy:()=>store.policy(projectId),journal:m=>store.record(p.runId,'background-v1:'+m.kind,JSON.stringify(m)),approve:()=>true});
   store.record(p.runId,'background-v1:Run',JSON.stringify(snapshot));
   const action=broker.prepare(p.preview.tool,{name:p.preview.name,sha256:p.preview.sha256},p.preview.resource),grant=await broker.authorize(action,p.preview);check(row);
   const primary=p.sources.find(s=>s.rootId===projectId);if(!primary)throw fail('BACKGROUND_PRIMARY_SOURCE_REQUIRED');
   const files=scopedFiles(projectId,primary.path),source=files.read(undefined,true);
   // The WAL-equivalent durable marker precedes any modifying effect. A crash
   // after this point is unknown, even if the operation had not reached open().
   db.prepare("update background_approvals set state='dispatched' where id=?").run(row.id);dispatched=true;
   const result=broker.dispatch(grant,guard=>{check(row);return files.create(p.preview.name,p.preview.markdown,source,undefined,()=>{check(row);return files.read(undefined,true)},()=>{check(row);guard()})});
   store.transaction(()=>state(row,'succeeded','',result.path));changed();return view(get(row.id));
  }catch(e){
   if(dispatched)store.transaction(()=>state(row,'unknown',e.code??'DISPATCH_UNKNOWN'));
   else if(['QUEUE_TIMEOUT','QUEUE_FULL'].includes(e.code))store.transaction(()=>state(row,'waiting_approval','QUEUE_RETRY_REQUIRES_NEW_RESPONSE'));
   else store.transaction(()=>state(row,e.code==='EFFECT_UNKNOWN'?'unknown':'invalidated',e.code??'REVALIDATION_FAILED'));
   changed();throw e;
  }finally{lease?.close();inflight.delete(row.id)}
 }
 return Object.freeze({prepare,respond,list(projectId){store.requireProject(projectId);return db.prepare("select * from background_approvals where projectId=? and state='waiting_approval'").all(projectId).map(unpack).filter(row=>{const r=occurrence(row.occurrenceId);return r?.state==='waiting_approval'}).map(view)},notifyWaiting(){for(const r of db.prepare("select * from background_approvals where state='waiting_approval'").all())announce(unpack(r))},stop(){stopped=true},busy:()=>inflight.size>0});
}
