import scheduleRoutes from '../core/schedule-rules.cjs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {makeRun} from './contracts.mjs';
import {createToolBroker,effectivePermission} from './broker.mjs';
import {scopedFiles,MAX_BYTES} from './files.mjs';
import bindings from './bindings.cjs';
import {createArtifacts} from './artifacts.mjs';
const fail=code=>Object.assign(Error(code),{code});
const sha=x=>createHash('sha256').update(x).digest('hex');
const unpack=r=>r?{...r,payload:JSON.parse(r.payload)}:null;
const actionDeadline=r=>{if(!Number.isSafeInteger(r.startedAt)||r.startedAt<0)throw fail('OCCURRENCE_NOT_STARTED');return r.startedAt+4*60*60*1000};
// Register only at creation, with the writer's descriptor identity. Old path/hash
// receipts cannot establish that identity and must not be backfilled by stat().
export function registerScheduledArtifact(store,occurrence,result,sources){
 const {projectId,runId}=occurrence;
 if(!sources?.length||!sources.every(s=>s.sourceId&&s.rootId&&s.path&&/^[a-f0-9]{64}$/.test(s.revision)))throw Object.assign(fail('WRITE_UNKNOWN'),{path:result.path});
 const artifacts=createArtifacts({projectId,getRun:id=>store.db.prepare('select folder from runs where id=?').get(id),
  getEvents:id=>store.db.prepare("select detail from events where run=? and type in ('v1:Receipt','v1:ToolInvocation','background-v1:Receipt','background-v1:ToolInvocation') order by seq").all(id).map(r=>JSON.parse(r.detail)),
  record:(id,a)=>store.record(id,'artifact:Artifact',JSON.stringify(a))});
 const lineage=sources.map(({sourceId,rootId,path,revision})=>({sourceId,rootId,path,revision,document:false,readTool:'files_read',completeness:'complete'}));
 return artifacts.register(runId,result,{lineage,basis:'Scheduled model result from verified UTF-8 sources',completeness:'complete'});
}
// Trusted Core API: prepare is deliberately absent from IPC. This bounded
// checkpoint supports one exact, new Markdown action, not arbitrary workers.
// A single owner per Store is required; dispatch is sync, after async queue entry.
export function createBackgroundApproval({store,queue,clock=Date.now,notify=()=>{},changed=()=>{}}){
 const db=store.db,inflight=new Map();let stopped=false,readExecutor,codexBinding;
 const purpose=codex=>codex?'Read the selected UTF-8 source and transmit to subscription Codex; then separately authorize Markdown output':'Read pinned UTF-8 project inputs and transmit to the scheduled LM Studio model; then separately authorize Markdown output';
 function routePin(schedule,metadataOnly=false){
  if(['lmstudio','lmstudio:project'].includes(schedule?.definition.connection))return null;
  if(schedule?.definition.connection!=='codex:subscription')throw fail('SCHEDULE_CONNECTION_REQUIRED');
  const b=metadataOnly?JSON.parse(db.prepare('select payload from background_lifecycle_bindings where scheduleId=? and projectId=?').get(schedule.id,schedule.projectId)?.payload??'null'):codexBinding?.(schedule);
  if(!b?.activationId||b.recipient?.origin!==schedule.definition.connection||b.recipient.model!==schedule.definition.model)throw fail('STALE_LIFECYCLE_BINDING');
  return {recipient:b.recipient,activationId:b.activationId,sourceId:b.sourceId};
 }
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
 function check(row,{sources=true,metadataOnly=false}={}){
  if(stopped||inflight.get(row.id)?.signal.aborted)throw fail('CANCELLED');
  if(sha(JSON.stringify(row.payload))!==row.digest)throw fail('PREVIEW_CORRUPT');
  const p=row.payload;
  const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join()===keys;
  const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
  const codex=p.version===4,input=p.version>=3&&p.preview?.tool==='files_read';
  const keys=codex?'deadline,definitionRevision,epochs,model,preview,readConsent,route,runId,scheduledForUTC,sources,version':p.version===3?'deadline,definitionRevision,epochs,model,preview,readConsent,runId,scheduledForUTC,sources,version':'deadline,definitionRevision,epochs,model,preview,runId,scheduledForUTC,sources,version';
  if(!exact(p,keys)||![1,2,3,4].includes(p.version)||!exact(p.epochs,'capabilityEpoch,contextEpoch')||!Object.values(p.epochs).every(n=>Number.isSafeInteger(n)&&n>0)||!Array.isArray(p.sources)||!p.sources.length||p.sources.length>100)throw fail('INVALID_BACKGROUND_CHECKPOINT');
  if(input){
   if(p.readConsent!==null||!exact(p.preview,'purpose,resource,sourcePath,sources,tool')||p.preview.resource!==path.join(row.projectId,p.preview.sourcePath)||p.preview.purpose!==purpose(codex)||JSON.stringify(p.preview.sources)!==JSON.stringify(p.sources)||!p.sources.some(s=>s.rootId===row.projectId&&s.path===p.preview.sourcePath)||p.sources.some(s=>!exact(s,'metadata,path,rootId,sourceId')))throw fail('INVALID_BACKGROUND_CHECKPOINT');
  }else if(!exact(p.preview,'markdown,name,resource,sha256,tool')||p.preview.tool!=='files_create_markdown'||typeof p.preview.name!=='string'||path.basename(p.preview.name)!==p.preview.name||p.preview.name.includes('\\')||p.preview.name.includes('\0')||!p.preview.name.endsWith('.md')||p.preview.resource!==path.join(row.projectId,p.preview.name)||typeof p.preview.markdown!=='string'||p.preview.markdown.includes('\0')||Buffer.byteLength(p.preview.markdown)>MAX_BYTES||sha(p.preview.markdown)!==p.preview.sha256||p.sources.some(s=>!exact(s,'dev,ino,path,rootId,sha256,sourceId')||!hash(s.sha256)||typeof s.dev!=='string'||typeof s.ino!=='string'))throw fail('INVALID_BACKGROUND_CHECKPOINT');
  if((p.version===3||codex&&p.readConsent!==null)&&!input){
   const consent=p.readConsent;
   if(!exact(consent,'digest,sources')||!hash(consent.digest)||!Array.isArray(consent.sources)||consent.sources.length!==p.sources.length||!db.prepare("select 1 from events where run=? and type='background:input-consent' and detail=?").get(p.runId,JSON.stringify(consent)))throw fail('INVALID_INPUT_CONSENT');
  }
  const r=occurrence(row.occurrenceId),s=r&&store.schedules(row.projectId).find(s=>s.id===r.scheduleId);
  if(!r||r.projectId!==row.projectId||r.runId!==p.runId||!['queued','running','waiting_approval'].includes(r.state))throw fail('OCCURRENCE_CANCELLED_OR_SUPERSEDED');
  if(!s?.definition.enabled||s.definitionRevision!==p.definitionRevision||r.definitionRevision!==p.definitionRevision||s.definition.model!==p.model)throw fail('DEFINITION_CHANGED');
  // Never extend a v1 preview; v2 is bounded even for unlimited start lateness.
  if((p.version===1?r.deadline:actionDeadline(r))!==p.deadline||r.scheduledForUTC!==p.scheduledForUTC)throw fail('OCCURRENCE_CHANGED');
  if(p.deadline!==null&&time()>p.deadline)throw fail('DEADLINE_EXPIRED');
  const epochs=store.epochs(row.projectId);if(epochs.contextEpoch!==p.epochs.contextEpoch||epochs.capabilityEpoch!==p.epochs.capabilityEpoch)throw fail('STALE_SCOPE');
  const project=store.project(row.projectId),pin=routePin(s,metadataOnly);
  if(codex?(!pin||JSON.stringify(pin)!==JSON.stringify(p.route)||p.sources.length!==1||p.sources[0].sourceId!==pin.sourceId):(pin||s.definition.model!==p.model||!scheduleRoutes.localTarget(store,row.projectId,s.definition)))throw fail('MODEL_CHANGED');
  if(unknown(r)||db.prepare("select 1 from schedule_occurrences where scheduleId=? and state='needs_reconciliation' and id<>?").get(r.scheduleId,r.id))throw fail('EFFECT_UNKNOWN');
  if(!input&&permission(row.projectId,'files_create_markdown',p.preview.resource)==='deny')throw fail('POLICY_DENIED');
  for(const src of p.sources){
   const root=project.roots.find(x=>x.folder===src.rootId&&x.enabled),source=project.sources.find(x=>x.id===src.sourceId&&x.root===src.rootId&&x.file===src.path&&x.enabled);
   if(!root||!source)throw fail('SOURCE_REVOKED');bindings.verifyRoot(root);
   const decision=permission(row.projectId,'files_read',path.join(src.rootId,src.path));
   if(decision==='deny')throw fail('POLICY_DENIED');
   const consent=p.readConsent?.sources.find(x=>x.sourceId===src.sourceId&&x.rootId===src.rootId&&x.path===src.path);
   if(!input&&decision!=='allow'&&!consent)throw fail('BACKGROUND_READ_APPROVAL_REQUIRED');
   const files=scopedFiles(src.rootId,src.path),pin=input?src.metadata:consent?.metadata;
   if(pin&&JSON.stringify(files.metadata())!==JSON.stringify(pin))throw fail('STALE_SOURCE');
   if(!input&&sources){const current=files.read(undefined,true,pin);if(current.sha256!==src.sha256||String(current.identity.dev)!==src.dev||String(current.identity.ino)!==src.ino)throw fail('STALE_SOURCE')}
  }
  return r;
 }
 function announce(row){try{notify({id:row.id,projectId:row.projectId,occurrenceId:row.occurrenceId,runId:row.payload.runId,title:'VardoAI · требуется подтверждение',body:'Фоновое действие ожидает точного решения. Откройте приложение.'})}catch{}changed()}
 // Recovery never restores an accepted response. Unfinished response before a
 // dispatch marker returns to ask; dispatch/unknown cannot be replayed.
 store.transaction(()=>{for(const raw of db.prepare('select * from background_approvals').all()){
  const row=unpack(raw),r=occurrence(row.occurrenceId);
  if(['dispatched','unknown'].includes(row.state)){state(row,'unknown','RESTART_NO_REPLAY');continue}
  if(!['waiting_approval','responding'].includes(row.state))continue;
  try{check(row,row.payload.version===4?{sources:false,metadataOnly:true}:{});state(row,'waiting_approval','RESTART_REVALIDATED_NO_GRANT')}catch(e){state(row,e.code==='EFFECT_UNKNOWN'?'unknown':'invalidated',e.code??'REVALIDATION_FAILED')}
 }});
 function prepareRead({occurrenceId,sourcePath}){
  const r=occurrence(occurrenceId);if(!r?.runId)throw fail('INVALID_BACKGROUND_ACTION');
  const project=store.project(r.projectId),s=store.schedules(r.projectId).find(s=>s.id===r.scheduleId);
  const pin=routePin(s);
  const sources=project.sources.filter(x=>(!pin||x.id===pin.sourceId)&&x.enabled&&project.roots.some(root=>root.folder===x.root&&root.enabled)).map(x=>({sourceId:x.id,rootId:x.root,path:x.file,metadata:scopedFiles(x.root,x.file).metadata()}));
  const preview={tool:'files_read',resource:path.join(r.projectId,sourcePath),sourcePath,purpose:purpose(!!pin),sources};
  const payload={version:pin?4:3,...(pin?{route:pin}:{}),readConsent:null,runId:r.runId,model:s.definition.model,definitionRevision:r.definitionRevision,scheduledForUTC:r.scheduledForUTC,deadline:actionDeadline(r),epochs:JSON.parse(r.epochs),sources,preview};
  const row={id:randomUUID(),occurrenceId,projectId:r.projectId,payload,digest:sha(JSON.stringify(payload)),state:'waiting_approval'};check(row);
  store.transaction(()=>{db.prepare('insert into background_approvals(id,occurrenceId,projectId,digest,payload,state) values(?,?,?,?,?,?)').run(row.id,occurrenceId,r.projectId,row.digest,JSON.stringify(payload),'waiting_approval');state(row,'waiting_approval')});
  announce(row);return view(row);
 }
 function prepare({occurrenceId,name,markdown,sources,readConsent}){
  const r=occurrence(occurrenceId);if(!r?.runId||!Array.isArray(sources)||!sources.length||sources.length>100||typeof name!=='string'||path.basename(name)!==name||name.includes('\\')||name.includes('\0')||!name.endsWith('.md')||typeof markdown!=='string'||markdown.includes('\0')||Buffer.byteLength(markdown)>MAX_BYTES)throw fail('INVALID_BACKGROUND_ACTION');
  const s=store.schedules(r.projectId).find(s=>s.id===r.scheduleId),project=store.project(r.projectId);
  const pin=routePin(s);if(pin&&(sources.length!==1||!project.sources.some(x=>x.id===pin.sourceId&&x.root===sources[0].rootId&&x.file===sources[0].path)))throw fail('INPUT_CONSENT_SCOPE_MISMATCH');
  // Validate durable consent authority BEFORE the first source open, including
  // callers of this trusted API. A digest-shaped object is not a read grant.
  if(readConsent){
   const input=unpack(db.prepare('select * from background_approvals where occurrenceId=?').get(occurrenceId));
   if(!input||input.state!=='dispatched'||input.payload.preview.tool!=='files_read'||input.digest!==readConsent.digest||JSON.stringify(input.payload.sources)!==JSON.stringify(readConsent.sources)||!db.prepare("select 1 from events where run=? and type='background:input-consent' and detail=?").get(r.runId,JSON.stringify(readConsent)))throw fail('INVALID_INPUT_CONSENT');
   check(input);
  }
  const pinned=sources.map(src=>{const source=project.sources.find(x=>x.root===src.rootId&&x.file===src.path&&x.enabled);const consent=readConsent?.sources.find(x=>x.sourceId===source?.id&&x.rootId===src.rootId&&x.path===src.path),decision=permission(r.projectId,'files_read',path.join(src.rootId,src.path));if(!source||decision==='deny'||decision!=='allow'&&!consent)throw fail('BACKGROUND_READ_APPROVAL_REQUIRED');const v=scopedFiles(src.rootId,src.path).read(undefined,true,consent?.metadata);if(src.sha256!==undefined&&src.sha256!==v.sha256)throw fail('STALE_SOURCE');return {sourceId:source.id,rootId:src.rootId,path:src.path,sha256:v.sha256,dev:String(v.identity.dev),ino:String(v.identity.ino)}});
  const payload={version:pin?4:readConsent?3:2,...(pin?{route:pin,readConsent:readConsent??null}:readConsent?{readConsent}:{}),runId:r.runId,model:s.definition.model,definitionRevision:r.definitionRevision,scheduledForUTC:r.scheduledForUTC,deadline:actionDeadline(r),epochs:JSON.parse(r.epochs),sources:pinned,preview:{tool:'files_create_markdown',resource:path.join(r.projectId,name),name,markdown,sha256:sha(markdown)}};
  const row={id:randomUUID(),occurrenceId,projectId:r.projectId,payload,digest:sha(JSON.stringify(payload)),state:'waiting_approval'};check(row);
  store.transaction(()=>{
   const previous=db.prepare('select * from background_approvals where occurrenceId=?').get(occurrenceId);
   if(previous){if(!readConsent||previous.state!=='dispatched'||unpack(previous).payload.preview.tool!=='files_read'||previous.digest!==readConsent.digest)throw fail('BACKGROUND_CHECKPOINT_EXISTS');row.id=previous.id;db.prepare("update background_approvals set digest=?,payload=?,state='waiting_approval',reason='' where id=?").run(row.digest,JSON.stringify(payload),row.id)}
   else db.prepare('insert into background_approvals(id,occurrenceId,projectId,digest,payload,state) values(?,?,?,?,?,?)').run(row.id,occurrenceId,r.projectId,row.digest,JSON.stringify(payload),'waiting_approval');
   state(row,'waiting_approval');
  });
  announce(row);return view(row);
 }
 function view(row){return {id:row.id,occurrenceId:row.occurrenceId,projectId:row.projectId,runId:row.payload.runId,model:row.payload.model,...(row.payload.version===4?{recipient:structuredClone(row.payload.route.recipient)}:{}),epochs:structuredClone(row.payload.epochs),digest:row.digest,state:row.state,reason:row.reason??'',preview:structuredClone(row.payload.preview),deadline:row.payload.deadline,scheduledForUTC:row.payload.scheduledForUTC,definitionRevision:row.payload.definitionRevision}}
 async function respond(projectId,request){
  store.requireProject(projectId);
  if(!request||Object.keys(request).sort().join()!=='accept,digest,id'||typeof request.id!=='string'||typeof request.digest!=='string'||typeof request.accept!=='boolean')throw fail('INVALID_BACKGROUND_RESPONSE');
  const row=get(request.id);if(!row||row.projectId!==projectId)throw fail('UNKNOWN_BACKGROUND_ACTION');
  if(row.state!=='waiting_approval'||inflight.has(row.id))throw fail('NOT_WAITING_APPROVAL');
  if(row.digest!==request.digest)throw fail('PREVIEW_MISMATCH');
  if(!request.accept){store.transaction(()=>state(row,'denied','APPROVAL_DENIED'));changed();return view(get(row.id))}
  let lease,dispatched=false,watch,interruption;const ac=new AbortController();
  try{
   check(row);db.prepare("update background_approvals set state='responding' where id=? and state='waiting_approval'").run(row.id);inflight.set(row.id,ac);
   const p=row.payload;lease=queue.create({id:row.payload.runId,signal:ac.signal,resources:[{key:'schedule:'+occurrence(row.occurrenceId).scheduleId,mode:'exclusive'},{key:'file:'+p.preview.resource.normalize('NFC').toLowerCase(),mode:'exclusive'}],check:()=>check(row)});await lease.enter();check(row);
   if(p.preview.tool==='files_read'){
    if(typeof readExecutor!=='function')throw fail('BACKGROUND_INPUT_EXECUTOR_REQUIRED');
    const consent={digest:row.digest,sources:p.sources};
    check(row);store.record(p.runId,'background:input-consent',JSON.stringify(consent));
    // Durable marker precedes any open/provider request. Restart cannot replay
    // an accepted input continuation, even though input itself is read-only.
    db.prepare("update background_approvals set state='dispatched' where id=?").run(row.id);dispatched=true;
    db.prepare("update schedule_occurrences set state='running' where id=?").run(row.occurrenceId);
    store.update(p.runId,'Выполняется');
    const guard=()=>{if(ac.signal.aborted)throw interruption??fail('CANCELLED');check(row)};
    watch=setInterval(()=>{try{guard()}catch(e){interruption=e;ac.abort()}},50);watch.unref?.();
    const r=occurrence(row.occurrenceId),schedule=store.schedules(projectId).find(s=>s.id===r.scheduleId);
    const result=await readExecutor({schedule,occurrence:r,epochs:p.epochs,signal:ac.signal,beforeDispatch:guard,readConsent:consent,sourcePath:p.preview.sourcePath});
    if(result?.outcome==='waiting_approval'){
     const next=get(row.id);if(next.state!=='waiting_approval'||next.digest===row.digest||next.payload.preview.tool!=='files_create_markdown')throw fail('EXACT_BACKGROUND_CHECKPOINT_REQUIRED');
     changed();return view(next);
    }
    if(result?.outcome!=='succeeded')throw fail(result?.result??'BACKGROUND_INPUT_FAILED');
    // The closed executor already guarded its modifying dispatch and verified
    // the receipt. A revocation AFTER a successful effect cannot undo reality.
    if(unknown(r))throw fail('EFFECT_UNKNOWN');
    store.transaction(()=>state(row,'succeeded','',result.result));changed();return view(get(row.id));
   }
   const snapshot=makeRun({runId:p.runId,projectId,model:p.model,connectionId:p.version===4?'codex-subscription':'lmstudio',...p.epochs});
   // Separate session is re-bound from the checkpoint, never an old grant.
   const broker=createToolBroker({snapshot,signal:ac.signal,currentEpochs:()=>{check(row,{sources:false});return store.epochs(projectId)},policy:()=>store.policy(projectId),journal:m=>store.record(p.runId,'background-v1:'+m.kind,JSON.stringify(m)),approve:()=>true});
   store.record(p.runId,'background-v1:Run',JSON.stringify(snapshot));
   const action=broker.prepare(p.preview.tool,{name:p.preview.name,sha256:p.preview.sha256},p.preview.resource),grant=await broker.authorize(action,p.preview);check(row);
   const primary=p.sources.find(s=>s.rootId===projectId);if(!primary)throw fail('BACKGROUND_PRIMARY_SOURCE_REQUIRED');
   const files=scopedFiles(projectId,primary.path),pin=p.readConsent?.sources.find(s=>s.sourceId===primary.sourceId)?.metadata,source=files.read(undefined,true,pin);
   // The WAL-equivalent durable marker precedes any modifying effect. A crash
   // after this point is unknown, even if the operation had not reached open().
   db.prepare("update background_approvals set state='dispatched' where id=?").run(row.id);dispatched=true;
   const result=broker.dispatch(grant,guard=>{check(row);return files.create(p.preview.name,p.preview.markdown,source,undefined,()=>{check(row);return files.read(undefined,true,pin)},()=>{check(row);guard()})});
   store.transaction(()=>{registerScheduledArtifact(store,occurrence(row.occurrenceId),result,p.sources.map(s=>({...s,revision:s.sha256})));state(row,'succeeded','',result.path)});changed();return view(get(row.id));
  }catch(e){
   if(interruption&&e.code!=='WRITE_UNKNOWN')e=interruption;
   if(dispatched&&row.payload.preview.tool==='files_read'&&e.code!=='WRITE_UNKNOWN')store.transaction(()=>state(row,e.code==='EFFECT_UNKNOWN'?'unknown':'invalidated',e.code??'INPUT_CONTINUATION_FAILED'));
   else if(dispatched)store.transaction(()=>state(row,'unknown',e.code??'DISPATCH_UNKNOWN'));
   else if(['QUEUE_TIMEOUT','QUEUE_FULL','CODEX_AUTH_REQUIRED'].includes(e.code))store.transaction(()=>state(row,'waiting_approval',e.code==='CODEX_AUTH_REQUIRED'?'CODEX_AUTH_REQUIRED':'QUEUE_RETRY_REQUIRES_NEW_RESPONSE'));
   else store.transaction(()=>state(row,e.code==='EFFECT_UNKNOWN'?'unknown':'invalidated',e.code??'REVALIDATION_FAILED'));
   changed();throw e;
  }finally{clearInterval(watch);lease?.close();inflight.delete(row.id)}
 }
 function cancelWaiting(projectId,runId){
  if(!runId)return false;
  const active=db.prepare('select a.id from background_approvals a join schedule_occurrences o on o.id=a.occurrenceId where a.projectId=? and o.projectId=a.projectId and o.runId=?').get(projectId,runId);
  if(active&&inflight.has(active.id)){inflight.get(active.id).abort();return true}
  const row=db.prepare("select a.* from background_approvals a join schedule_occurrences o on o.id=a.occurrenceId where a.projectId=? and o.projectId=a.projectId and o.runId=? and o.state='waiting_approval' and a.state='waiting_approval'").get(projectId,runId);
  if(!row)return false;
  store.transaction(()=>state(unpack(row),'cancelled','USER_CANCELLED'));changed();return true;
 }
 // Presentation reconciliation is metadata-only. In particular it must never
 // validate output provenance by reopening protected source bytes (sources:true).
 function inspect(projectId,id){
  let row=get(id);if(!row||row.projectId!==projectId)return null;
  if(row.state==='waiting_approval'){
   try{check(row,{sources:false,metadataOnly:true})}catch(e){store.transaction(()=>state(row,e.code==='EFFECT_UNKNOWN'?'unknown':'invalidated',e.code??'REVALIDATION_FAILED'));row=get(id)}
  }
  return view(row);
 }
 function setCodexBinding(fn){if(typeof fn!=='function'||codexBinding)throw fail('BACKGROUND_CODEX_ALREADY_BOUND');codexBinding=fn}
 return Object.freeze({prepare,prepareRead,cancelWaiting,inspect,setCodexBinding,setReadExecutor(fn){if(typeof fn!=='function'||readExecutor)throw fail('BACKGROUND_INPUT_EXECUTOR_BOUND');readExecutor=fn},respond,list(projectId){store.requireProject(projectId);return db.prepare("select id from background_approvals where projectId=? and state='waiting_approval'").all(projectId).map(row=>inspect(projectId,row.id)).filter(row=>row?.state==='waiting_approval')},notifyWaiting(){for(const r of db.prepare("select * from background_approvals where state='waiting_approval'").all())announce(unpack(r))},stop(){stopped=true;for(const ac of inflight.values())ac.abort()},busy:()=>inflight.size>0});
}
