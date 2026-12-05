import {randomUUID,createHash} from 'node:crypto';
import path from 'node:path';
import policy from './policy.cjs';
import {memoryModes} from './memory-modes.mjs';
import {tombstoneMemory} from './memory-tombstones.mjs';
import {createEvidenceMemory,evidenceSnapshot} from './evidence-memory.mjs';
const fail=code=>{throw Object.assign(Error(code),{code})};
const digest=text=>createHash('sha256').update(text).digest('hex');
const uuid=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
export function createMemory(options){
 const {store,current,approve,readSource,files}=options,evidenceMemory=createEvidenceMemory(options);
 const db=store.db;
 const decode=r=>r?{...r,mode:r.acquisition??r.mode,evidence:JSON.parse(r.evidence)}:null;
 function get(project,id){const r=decode(db.prepare("select * from memory_records where id=? and status='active' and (project=? or scope='global')").get(id,project));if(!r)fail('MEMORY_SCOPE');return r}
 function allowed(project,r,tool){const decision=policy.effectivePermission({projectId:project,resource:r.scope==='global'?'/':project,tool,policy:store.policy(project)});if(decision==='deny')fail('POLICY_DENIED');return decision}
 function invalidate(id){const rows=db.prepare('with recursive descendants(id) as (select child from memory_edges where parent=? union select e.child from memory_edges e join descendants d on e.parent=d.id) select id from descendants').all(id);for(const r of rows){db.prepare("update memory_records set status='invalidated' where id=?").run(r.id);db.prepare('delete from memory_index where id=?').run(r.id)}}
 function bump(r){const projects=r.scope==='global'?db.prepare('select folder from projects').all().map(p=>p.folder):[r.project];for(const p of projects)store.bump(p,'contextEpoch')}
 async function execute(project,request){
  store.requireProject(project);
  if(request?.operation==='captureEvidence')return evidenceMemory.capture(project,request);
  if(request?.operation==='reportEvidence')return evidenceMemory.report(project,request);
  if(['settings','rule','candidate','candidates','resolve'].includes(request?.operation))return memoryModes({store,current,approve,readSource,files},project,request);
  const req=structuredClone(request),fields={create:'operation,scope,sourceId,text',search:'operation,query',edit:'id,operation,revision,text',delete:'id,operation,revision',derive:'id,operation,revision'};
  if(!req||Array.isArray(req)||!fields[req.operation]||Object.keys(req).sort().join()!==fields[req.operation])fail('INVALID_INPUT');
  const op=req.operation;
  if(['create','edit'].includes(op)&&(typeof req.text!=='string'||!req.text.trim()||req.text.length>16000))fail('INVALID_INPUT');
  if(op==='search'&&(typeof req.query!=='string'||req.query.length>200))fail('INVALID_INPUT');
  if(op==='create'&&(!['project','global'].includes(req.scope)||req.sourceId!==null&&!uuid(req.sourceId)||req.scope==='global'&&req.sourceId!==null))fail('INVALID_INPUT');
  if(['edit','delete','derive'].includes(op)&&(!uuid(req.id)||!Number.isSafeInteger(req.revision)||req.revision<1))fail('INVALID_INPUT');
  const epoch=JSON.stringify(store.epochs(project));
  const guard=()=>{if(!current(project)||store.state().folder!==project||JSON.stringify(store.epochs(project))!==epoch)fail('STALE_SCOPE')};guard();
  let original=['edit','delete','derive'].includes(op)?get(project,req.id):null;
  if(original&&original.revision!==req.revision)fail('REVISION_CONFLICT');
  // A shared preference may be viewed anywhere, but only its owning project edits it.
  if(original&&original.project!==project)fail('MEMORY_SCOPE');
  if(op==='edit'&&evidenceSnapshot(original?.evidence))fail('EVIDENCE_IMMUTABLE');
  const decisions=[];if(original)decisions.push(allowed(project,original,'memory_read'));
  const target=original??{scope:req.scope??'project'},tool=op==='search'?'memory_read':'memory_write';decisions.push(allowed(project,target,tool));
  if(op==='search')decisions.push(allowed(project,{scope:'global'},tool));
  if(decisions.includes('ask')&&(typeof approve!=='function'||(await approve(structuredClone({kind:'MemoryConsent',project,request:req,evidence:original?.evidence??null,revision:original?.revision??null,scope:target.scope,tool})))!==true))fail('APPROVAL_DENIED');
  guard();allowed(project,target,tool);
  const proofs=[];
  const withEvidence=use=>proofs.reduceRight((next,run)=>()=>run(next),use)();
  async function fresh(r,seen=new Set()){
   guard();allowed(project,r,'memory_read');if(seen.has(r.id))return;seen.add(r.id);
   if(evidenceSnapshot(r.evidence))proofs.push(await evidenceMemory.prepare(project,r,{guard}));
   if(r.evidence.kind==='source'){
    const source=store.project(project).sources.find(s=>s.id===r.evidence.sourceId&&s.enabled),root=store.project(project).roots.find(x=>x.folder===source?.root&&x.enabled);
    if(!source||!root)fail('SOURCE_REVOKED');
    const resource=path.join(source.root,source.file);
    for(const t of ['files_read','files_read_text'])if(policy.effectivePermission({projectId:project,resource,tool:t,policy:store.policy(project)})==='deny')fail('POLICY_DENIED');
    const snapshot=await readSource(project,source);guard();
    if(snapshot.revision!==r.evidence.sourceRevision)fail('REVISION_CONFLICT');
   }
   for(const e of [...db.prepare('select parent,revision from memory_edges where child=?').all(r.id),...(r.evidence.parents??[]).map(p=>({parent:p.id,revision:p.revision})),...(r.evidence.kind==='derived'?[{parent:r.evidence.parent,revision:r.evidence.parentRevision}]:[])]){const p=get(project,e.parent);if(p.revision!==e.revision)fail('REVISION_CONFLICT');await fresh(p,seen)}
  }
  if(op==='search'){
   // Scope is a SQL constraint before FTS ranking, never a renderer-side filter.
   const tokens=req.query.match(/[\p{L}\p{N}_]+/gu)??[],query=tokens.map(t=>'"'+t+'"').join(' AND ');
   const rows=query?db.prepare("select r.* from memory_records r join memory_index i on i.id=r.id where memory_index match ? and r.status='active' and (r.project=? or r.scope='global') order by r.updated desc,r.id limit 50").all(query,project):db.prepare("select * from memory_records where status='active' and (project=? or scope='global') order by updated desc,id limit 50").all(project);
   const out=[];for(const row of rows){const r=decode(row),count=proofs.length;try{await fresh(r);out.push(r.scope==='global'&&r.project!==project?{...r,project:null}:r)}catch(e){proofs.length=count;if(!['POLICY_DENIED','SOURCE_REVOKED','REVISION_CONFLICT','MEMORY_SCOPE','APPROVAL_DENIED','STALE_SOURCE'].includes(e.code)&&!e.code?.startsWith('EVIDENCE_'))throw e}}guard();return withEvidence(()=>out);
  }
  // Deletion reduces disclosure and must remain possible after source revocation.
  // It still requires exact revision, current scope and memory policy/consent.
  if(original){if(op!=='delete')await fresh(original);guard();original=get(project,original.id);if(original.revision!==req.revision)fail('REVISION_CONFLICT')}
  let evidence=original?.evidence??{kind:'manual',label:'Explicit user-authored memory',assertion:'user statement; not independently verified',sha256:digest(req.text??'')};
  if(op==='create'&&req.sourceId!==null){
   const source=store.project(project).sources.find(s=>s.id===req.sourceId&&s.enabled);if(!source)fail('SOURCE_REVOKED');
   evidence={kind:'source',sourceId:source.id,root:source.root,path:source.file,sourceRevision:null,assertion:'user-authored fact linked to source; not machine-verified entailment'};
   // Same source checks without a recorded revision yet.
   const resource=path.join(source.root,source.file);for(const tool of ['files_read','files_read_text'])if(policy.effectivePermission({projectId:project,tool,resource,policy:store.policy(project)})==='deny')fail('POLICY_DENIED');
   const snapshot=await readSource(project,source);evidence.sourceRevision=snapshot.revision;
  }
  guard();allowed(project,target,tool);
  return withEvidence(()=>store.transaction(()=>{
   guard();const now=Date.now();
   if(op==='delete'){
    tombstoneMemory(db,original,now);invalidate(original.id);db.prepare("update memory_records set text='',status='deleted',revision=revision+1,updated=? where id=?").run(now,original.id);db.prepare('delete from memory_index where id=?').run(original.id);db.prepare('insert into memory_changes(id,revision,operation,at) values(?,?,?,?)').run(original.id,original.revision+1,op,now);bump(original);return {id:original.id,revision:original.revision+1,status:'deleted'};
   }
   const id=op==='edit'?original.id:randomUUID(),text=op==='derive'?original.text:req.text,revision=op==='edit'?original.revision+1:1,scope=op==='derive'?'project':target.scope,mode=op==='derive'?'derived':'manual';
   if(op==='derive')evidence={kind:'derived',parent:original.id,parentRevision:original.revision,label:'Core exact-text derived view; no model inference'};
   if(op==='edit'){evidence={...evidence,editedBy:'user',editedTextSha256:digest(text)};invalidate(id);db.prepare('delete from memory_index where id=?').run(id);db.prepare('update memory_records set text=?,evidence=?,revision=?,mode=?,acquisition=NULL,updated=? where id=?').run(text,JSON.stringify(evidence),revision,mode,now,id)}
   else db.prepare('insert into memory_records(id,project,scope,text,evidence,revision,mode,status,created,updated) values(?,?,?,?,?,?,?,?,?,?)').run(id,project,scope,text,JSON.stringify(evidence),revision,mode,'active',now,now);
   if(op==='derive')db.prepare('insert into memory_edges values(?,?,?)').run(original.id,id,original.revision);
   db.prepare('insert into memory_index(id,text) values(?,?)').run(id,text);db.prepare('insert into memory_changes(id,revision,operation,at) values(?,?,?,?)').run(id,revision,op,now);bump({project,scope});return get(project,id);
  }));
 }
 return {execute,prepareEvidenceUse:evidenceMemory.prepareEvidenceUse};
}
