import {randomUUID,createHash} from 'node:crypto';
import path from 'node:path';
import policy from './policy.cjs';
import {memoryTombstoned} from './memory-tombstones.mjs';
import {assertNoEvidenceLineage,evidenceSnapshot} from './evidence-memory.mjs';
const fail=code=>{throw Object.assign(Error(code),{code})};
const uuid=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
const text=s=>typeof s==='string'&&!!s.trim()&&s.length<=16000;
export const modeOperations=['settings','rule','candidate','candidates','resolve'];
// Only invoked by the same Core-owned local memory run as the manual editor.
// Candidate bytes are explicitly submitted data, never instructions or a grant.
export async function memoryModes({store,current,approve,readSource,agent,files},project,request){
 const db=store.db,req=structuredClone(request),op=req?.operation;
 const fields={settings:'operation',rule:'level,mode,operation,sourceId',candidate:'assertion,operation,sourceId,targetId,targetRevision,text',candidates:'operation',resolve:'decision,id,operation,text'};
 if(!req||Array.isArray(req)||!fields[op]||Object.keys(req).sort().join()!==fields[op])fail('INVALID_INPUT');
 if(op==='rule'&&(!['default','project','source'].includes(req.level)||!['inherit','manual','suggestions','auto'].includes(req.mode)||(req.level==='source'?!uuid(req.sourceId):req.sourceId!==null)))fail('INVALID_INPUT');
 if(op==='candidate'&&(!text(req.text)||!['inference','statement'].includes(req.assertion)||req.sourceId!==null&&!uuid(req.sourceId)||!(req.targetId===null&&req.targetRevision===null||uuid(req.targetId)&&Number.isSafeInteger(req.targetRevision)&&req.targetRevision>0)))fail('INVALID_INPUT');
 if(op==='resolve'&&(!uuid(req.id)||!['accept','reject'].includes(req.decision)||(req.decision==='accept'?!text(req.text):req.text!==null)))fail('INVALID_INPUT');
 store.requireProject(project);
 const epoch=JSON.stringify(store.epochs(project));
 const guard=()=>{if(!current(project)||store.state().folder!==project||JSON.stringify(store.epochs(project))!==epoch)fail('STALE_SCOPE')};
 const allowed=tool=>{guard();let decision='allow';const projects=op==='rule'&&req.level==='default'?db.prepare('select folder from projects').all().map(r=>r.folder):[project];for(const p of projects){const d=policy.effectivePermission({projectId:p,resource:p,tool,policy:store.policy(p)});if(d==='deny')fail('POLICY_DENIED');if(d==='ask')decision='ask'}return decision};
 const read=['settings','candidates'].includes(op),tool=read?'memory_read':'memory_write';allowed(tool);
 const source=id=>{const s=store.project(project).sources.find(s=>s.id===id&&s.enabled);if(!s||!store.project(project).roots.some(r=>r.folder===s.root&&r.enabled))fail('SOURCE_REVOKED');return s};
 const rules=()=>db.prepare("select * from memory_rules where level='default' or owner=? order by level,source").all(project);
 const effective=id=>{const r=rules();return (r.find(r=>r.level==='source'&&r.source===id)??r.find(r=>r.level==='project')??r.find(r=>r.level==='default'))?.mode??'suggestions'};
 const target=id=>{const r=db.prepare("select * from memory_records where id=? and project=? and scope='project' and status='active'").get(id,project);if(!r)fail('MEMORY_SCOPE');return r};
 const candidate=id=>{const r=db.prepare("select * from memory_candidates where id=? and project=? and status in ('pending','conflict')").get(id,project);if(!r)fail('MEMORY_SCOPE');return {...r,evidence:JSON.parse(r.evidence)}};
 if(op==='rule'&&req.level==='source')source(req.sourceId);
 if(op==='candidate'&&req.sourceId!==null)source(req.sourceId);
 if(op==='candidate'&&req.targetId!==null&&target(req.targetId).revision!==req.targetRevision)fail('REVISION_CONFLICT');
 if(op==='candidate'&&req.targetId!==null)assertNoEvidenceLineage(store,project,[{id:req.targetId,revision:req.targetRevision}]);
 if(op==='candidate'&&agent){if(evidenceSnapshot(agent.evidence))fail('EVIDENCE_REPORT_REQUIRED');if(agent.evidence?.parents?.length)assertNoEvidenceLineage(store,project,agent.evidence.parents)}
 const original=op==='resolve'?candidate(req.id):null,sourceChecks=[];
 // Auto is opt-in via a separately consented persistent rule. Processing is
 // explicit (no watchers/scanners); Files permissions still apply to snapshots.
 if(op==='resolve'||op==='candidate'&&req.targetId!==null)allowed('memory_read');
 const needsAsk=allowed(tool)==='ask'||(op==='resolve'||op==='candidate'&&req.targetId!==null)&&allowed('memory_read')==='ask';
 if(needsAsk&&(typeof approve!=='function'||(await approve(structuredClone({kind:'MemoryConsent',project,request:req,candidate:original,tool,localOnly:true})))!==true))fail('APPROVAL_DENIED');
 allowed(tool);
 async function snapshot(id,expected){
  const s=source(id),resource=path.join(s.root,s.file);
  for(const tool of ['files_read','files_read_text'])if(policy.effectivePermission({projectId:project,resource,tool,policy:store.policy(project)})==='deny')fail('POLICY_DENIED');
  const r=await readSource(project,s);allowed(tool);source(id);
  sourceChecks.push({sourceId:id,rootId:s.root,path:s.file,revision:expected??r.revision,readTool:'files_read_text'});
  if(expected!==undefined&&r.revision!==expected)fail('REVISION_CONFLICT');
  return {kind:'source',sourceId:id,root:s.root,path:s.file,sourceRevision:r.revision};
 }
 async function fresh(r,seen=new Set(),done=new Set()){
  if(seen.has(r.id))fail('MEMORY_LINEAGE');seen.add(r.id);const key=r.id+':'+r.revision;if(done.has(key))return;
  if(evidenceSnapshot(r.evidence))fail('EVIDENCE_REPORT_REQUIRED');if(r.evidence.kind==='source')await snapshot(r.evidence.sourceId,r.evidence.sourceRevision);
  const parents=[...(r.evidence.parents??[]),...(r.evidence.kind==='derived'?[{id:r.evidence.parent,revision:r.evidence.parentRevision}]:[]),...db.prepare('select parent as id,revision from memory_edges where child=?').all(r.id)];
  for(const p of parents){const row=target(p.id);if(row.revision!==p.revision)fail('REVISION_CONFLICT');await fresh({...row,evidence:JSON.parse(row.evidence)},new Set(seen),done)}
  allowed(tool);done.add(key);
 }
 const bump=()=>store.bump(project,'contextEpoch');
 function publish(content,evidence,mode){
  const id=randomUUID(),now=Date.now();
  db.prepare("insert into memory_records(id,project,scope,text,evidence,revision,mode,status,created,updated,acquisition) values(?,?,'project',?,?,1,'manual','active',?,?,?)").run(id,project,content,JSON.stringify(evidence),now,now,mode);
  for(const p of evidence.parents??[])db.prepare('insert into memory_edges values(?,?,?)').run(p.id,id,p.revision);
  db.prepare('insert into memory_index(id,text) values(?,?)').run(id,content);
  db.prepare('insert into memory_changes(id,revision,operation,at) values(?,1,?,?)').run(id,mode,now);bump();
  const r=db.prepare('select * from memory_records where id=?').get(id);return {...r,mode:r.acquisition,evidence:JSON.parse(r.evidence)};
 }
 if(op==='settings')return {effective:effective(null),rules:rules()};
 if(op==='rule')return store.transaction(()=>{
  allowed(tool);if(req.level==='source')source(req.sourceId);
  const owner=req.level==='default'?'':project,s=req.sourceId??'';
  db.prepare('delete from memory_rules where level=? and owner=? and source=?').run(req.level,owner,s);
  if(req.mode!=='inherit')db.prepare('insert into memory_rules values(?,?,?,?,?)').run(req.level,owner,s,req.mode,Date.now());
  const projects=req.level==='default'?db.prepare('select folder from projects').all().map(r=>r.folder):[project];for(const p of projects){store.bump(p,'contextEpoch');store.bump(p,'capabilityEpoch')}
  return {effective:effective(req.sourceId),rules:rules()};
 });
 if(op==='candidates'){
  const out=[];for(const row of db.prepare("select id from memory_candidates where project=? and status in ('pending','conflict') order by created desc,id limit 50").all(project)){const r=candidate(row.id);try{await fresh(r);out.push(r)}catch(e){if(!['SOURCE_REVOKED','REVISION_CONFLICT','POLICY_DENIED','MEMORY_SCOPE'].includes(e.code))throw e}}allowed(tool);return out;
 }
 if(op==='resolve'){
  await fresh(original);
  const finalSources=files?await files.prepareSources(sourceChecks):use=>use();
  return finalSources(()=>store.transaction(()=>{allowed(tool);const r=candidate(original.id);let result={id:r.id,status:'rejected'};
   if(req.decision==='accept')result=publish(req.text,{...r.evidence,assertion:r.assertion,candidateId:r.id,editedBy:'user',label:'User-reviewed candidate; saved as separate version, never overwrites target'},'suggestion');
   db.prepare('update memory_candidates set status=?,resolved=?,record=? where id=?').run(req.decision==='accept'?'accepted':'rejected',Date.now(),result.status==='active'?result.id:null,r.id);if(req.decision==='reject')bump();return result;
  }));
 }
 const modes=agent?.sourceIds?.length?agent.sourceIds.map(id=>effective(id)):[effective(req.sourceId)],mode=modes.includes('manual')?'manual':modes.includes('suggestions')?'suggestions':'auto';if(mode==='manual')return {status:'skipped',reason:'MANUAL_MODE'};
 let evidence=req.sourceId===null?{kind:'manual',label:'Explicitly submitted candidate bytes; no ambient collection',sha256:createHash('sha256').update(req.text).digest('hex')}:await snapshot(req.sourceId);
 evidence.assertion=req.assertion;evidence.entailment='not independently verified';if(agent)evidence={...evidence,...agent.evidence};
 const commit=()=>store.transaction(()=>{
  allowed(tool);if(req.sourceId!==null)source(req.sourceId);
  if(memoryTombstoned(db,project,evidence))return {status:'skipped',reason:'MEMORY_TOMBSTONED'};
  if(req.targetId!==null&&target(req.targetId).revision!==req.targetRevision)fail('REVISION_CONFLICT');
  if(mode==='auto'&&req.targetId===null)return publish(req.text,evidence,'auto');
  const id=randomUUID(),now=Date.now(),status=req.targetId===null?'pending':'conflict';
  db.prepare('insert into memory_candidates values(?,?,?,?,?,?,?,?,?,?,?)').run(id,project,req.text,JSON.stringify(evidence),req.targetId,req.targetRevision,req.assertion,status,now,null,null);bump();const result=candidate(id);if(agent?.record)agent.record(result);return result;
 });
 return agent?agent.beforeWrite(commit):commit();
}
