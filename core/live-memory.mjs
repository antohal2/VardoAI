// Core-only explicit memory lease. No FTS/ambient collection, global disclosure,
// tool registration or provider authority is inferred from memory/model bytes.
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import policy from './policy.cjs';
import {memoryModes} from './memory-modes.mjs';
import {evidenceSnapshot} from './evidence-memory.mjs';
const fail=code=>{throw Object.assign(Error(code),{code})};
const sha=s=>createHash('sha256').update(s).digest('hex');
export function createLiveMemory({store,project,runId,current,approve,files,journal=()=>{}}){
 const db=store.db;
 async function authorize(input){
  const request=structuredClone(input);
  if(!request||Object.keys(request).sort().join()!=='candidate,ids'||typeof request.candidate!=='boolean'||!Array.isArray(request.ids)||!request.ids.length||request.ids.length>8||new Set(request.ids.map(x=>x?.id)).size!==request.ids.length||request.ids.some(x=>!x||Object.keys(x).sort().join()!=='id,revision'||typeof x.id!=='string'||!Number.isSafeInteger(x.revision)||x.revision<1))fail('INVALID_INPUT');
  const epoch=JSON.stringify(store.epochs(project)),records=new Map(),sources=[];
  const guard=()=>{if(!current(project)||store.state().folder!==project||JSON.stringify(store.epochs(project))!==epoch)fail('STALE_SCOPE')};
  const permission=tool=>{guard();const d=policy.effectivePermission({projectId:project,resource:project,tool,policy:store.policy(project)});if(d==='deny')fail('POLICY_DENIED');return d};
  function collect(id,revision,seen=new Set()){
   guard();if(seen.has(id))fail('MEMORY_LINEAGE');seen.add(id);
   const cached=records.get(id);if(cached){const row=JSON.parse(cached);if(row.revision!==revision)fail('REVISION_CONFLICT');return {id:row.id,revision:row.revision,text:row.text,evidence:JSON.parse(row.evidence),scope:'project'}}
   if(records.size>=256)fail('MEMORY_LIMIT');
   const row=db.prepare("select * from memory_records where id=? and project=? and scope='project' and status='active'").get(id,project);if(!row)fail('MEMORY_SCOPE');if(row.revision!==revision)fail('REVISION_CONFLICT');
   const r={...row,evidence:JSON.parse(row.evidence)};records.set(id,JSON.stringify(row));
   if(evidenceSnapshot(r.evidence))fail('EVIDENCE_REPORT_REQUIRED');
   if(r.evidence.kind==='source'){
    const s=store.project(project).sources.find(s=>s.id===r.evidence.sourceId&&s.project===project&&s.enabled&&s.root===r.evidence.root&&s.file===r.evidence.path);if(!s||!store.project(project).roots.some(x=>x.folder===s.root&&x.enabled))fail('SOURCE_REVOKED');
    const resource=path.join(s.root,s.file);for(const tool of ['files_read','files_read_text'])if(policy.effectivePermission({projectId:project,resource,tool,policy:store.policy(project)})==='deny')fail('POLICY_DENIED');
    sources.push({sourceId:s.id,rootId:s.root,path:s.file,revision:r.evidence.sourceRevision,readTool:'files_read'});sources.push({sourceId:s.id,rootId:s.root,path:s.file,revision:r.evidence.sourceRevision,readTool:'files_read_text'});
   }
   for(const p of [...db.prepare('select parent as id,revision from memory_edges where child=?').all(id),...(r.evidence.parents??[]),...(r.evidence.kind==='derived'?[{id:r.evidence.parent,revision:r.evidence.parentRevision}]:[])])collect(p.id,p.revision,new Set(seen));
   return {id:r.id,revision:r.revision,text:r.text,evidence:r.evidence,scope:'project'};
  }
  permission('memory_read');const value=request.ids.map(r=>collect(r.id,r.revision));if(Buffer.byteLength(JSON.stringify(value))>64000)fail('MEMORY_LIMIT');
  const pinned=JSON.stringify(value),lineage=[...records].map(([id,row])=>({id,revision:JSON.parse(row).revision}));
  function check(){permission('memory_read');for(const [id,bytes] of records){const row=db.prepare('select * from memory_records where id=?').get(id);if(JSON.stringify(row)!==bytes)fail('REVISION_CONFLICT')}for(const s of sources){const bound=store.project(project).sources.find(x=>x.id===s.sourceId&&x.enabled&&x.root===s.rootId&&x.file===s.path);if(!bound)fail('SOURCE_REVOKED');for(const tool of ['files_read','files_read_text'])if(policy.effectivePermission({projectId:project,resource:path.join(s.rootId,s.path),tool,policy:store.policy(project)})==='deny')fail('POLICY_DENIED')}}
  async function prepare(purpose){
   check();const decision=permission('memory_read'),receipt={kind:'LiveMemoryReceipt',version:1,id:randomUUID(),runId,projectId:project,epochs:JSON.parse(epoch),purpose,selection:request.ids,sha256:sha(pinned),authority:'untrusted-data-only'};
   if(decision==='ask'&&(await approve(structuredClone({...receipt,tool:'memory_read',memory:JSON.parse(pinned)})))!==true)fail('APPROVAL_DENIED');
   check();const useSources=files.prepareSources?await files.prepareSources(sources):use=>files.verifySources(sources,use);check();
   return use=>{check();journal({...receipt,outcome:'authorized'});check();return useSources(()=>{check();return use()})};
  }
  // Initial validation also checks physical source revisions without disclosing
  // selected text to the provider. Every later use obtains fresh exact consent.
  const initial=await prepare('explicit memory selection');await initial(()=>{});
  return Object.freeze({value:JSON.parse(pinned),lineage,sources,check,prepare,use:async use=>{const effect=await prepare('provider send');return effect(use)},candidate:async text=>{
   if(!request.candidate)fail('MEMORY_CANDIDATE_DISABLED');
   check();const target=request.ids[0];
   return memoryModes({store,current,approve,readSource:(_p,s)=>files.execute({operation:'read_text',rootId:s.root,path:s.file}),agent:{sourceIds:[...new Set(sources.map(s=>s.sourceId))],record:r=>journal({kind:'CandidateReceipt',runId,projectId:project,id:r.id,status:r.status,sha256:sha(r.text),authority:'untrusted-data-only'}),evidence:{origin:'agent',runId,parents:lineage,provider:'lmstudio',assertion:'inference',authority:'untrusted-data-only'},beforeWrite:async use=>{const effect=await prepare('agent candidate write');return effect(use)}}},project,{operation:'candidate',sourceId:value[0].evidence.kind==='source'?value[0].evidence.sourceId:null,targetId:target.id,targetRevision:target.revision,text,assertion:'inference'});
  }});
 }
 return {authorize};
}
