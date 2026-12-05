// QA22 narrow, deterministic historical evidence capture/report. Host-only API:
// createMemory({...existing, mcpEvidenceState, journal?, runId?})
//   execute(project,{operation:'captureEvidence',runId,operationId,sourceId})
//   execute(project,{operation:'reportEvidence',id,revision,path:'new-report.md'})
//   prepareEvidenceUse(project,[{id,revision}]) -> Promise<(use)=>result>
// mcpEvidenceState(project,connectionId) MUST synchronously return the current
// MCPService.list(project) entry, or undefined after revocation. Never cache it,
// derive it from request/model bytes, expose credentials, or invoke MCP again.
// files.prepareSources and readSource are the existing trusted Files bindings.
// runId is the current Core memory/report run (required for reportEvidence).
// Core records a standard LiveMemoryReceipt itself; journal is an optional
// synchronous observer, never a replacement for durable lineage recording.
// report emits a standard LiveMemoryReceipt (authorized)
// so Artifact.memoryLineage cannot silently omit this dependency. Artifact open
// must supply prepareEvidenceUse as its prepareMemory guard for these records.
// Existing live-memory inference intentionally rejects this lineage: no snapshot
// becomes current MCP knowledge or model-derived/manual authority by that route.
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import policy from './policy.cjs';
import {validate} from './contracts.mjs';
import {memoryTombstoned} from './memory-tombstones.mjs';
const fail=code=>{throw Object.assign(Error(code),{code})};
const check=(ok,code='EVIDENCE_UNVERIFIED')=>{if(!ok)fail(code)};
const sha=s=>createHash('sha256').update(s).digest('hex');
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(s);
const hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const obj=s=>s!==null&&typeof s==='object'&&!Array.isArray(s);
const exact=(s,keys)=>obj(s)&&Object.keys(s).sort().join()===keys;
const binding=['runId','sessionId','projectId','contextEpoch','capabilityEpoch'];
const matches=(a,b,keys)=>keys.every(k=>a?.[k]===b?.[k]);
const one=rows=>{check(rows.length===1);return rows[0]};
const types=new Map([['v1:Run','Run'],['v1:ToolInvocation','ToolInvocation'],['v1:Receipt','Receipt'],['v1:AdapterEvent','AdapterEvent'],['model-tool:ModelToolResult','ModelToolResult'],['mcp:MCPInvocation','MCPInvocation'],['mcp:MCPReceipt','MCPReceipt']]);
const decode=r=>({...r,mode:r.acquisition??r.mode,evidence:JSON.parse(r.evidence)});
export const evidenceSnapshot=e=>e?.kind==='receipt-snapshot';

// A source/grant/context mutation is durable staleness. Ordinary memory writes
// each bump contextEpoch once and record memory_changes atomically; subtracting
// those known mutations lets derive/delete/search work without forgiving a
// source revoke+restore, model switch, or arbitrary context/epoch change.
function contextBasis(store,project){
 const count=store.db.prepare("select count(*) n from memory_changes c join memory_records r on r.id=c.id where r.project=? or r.scope='global'").get(project).n;
 return store.epochs(project).contextEpoch-count;
}
function lineage(store,project,refs){
 check(Array.isArray(refs)&&refs.length>0&&refs.length<=256&&new Set(refs.map(x=>x?.id)).size===refs.length,'INVALID_INPUT');
 const records=new Map(),snapshots=new Map();
 function visit(ref,seen=new Set()){
  check(exact(ref,'id,revision')&&uuid(ref.id)&&Number.isSafeInteger(ref.revision)&&ref.revision>0,'INVALID_INPUT');check(!seen.has(ref.id),'MEMORY_LINEAGE');seen.add(ref.id);
  const cached=records.get(ref.id);if(cached){check(JSON.parse(cached).revision===ref.revision,'REVISION_CONFLICT');return}
  check(records.size<256,'MEMORY_LIMIT');
  const row=store.db.prepare("select * from memory_records where id=? and project=? and scope='project' and status='active'").get(ref.id,project);check(row,'MEMORY_SCOPE');check(row.revision===ref.revision,'REVISION_CONFLICT');
  const r=decode(row);records.set(r.id,JSON.stringify(row));if(evidenceSnapshot(r.evidence))snapshots.set(r.id,r);
  const parents=[...store.db.prepare('select parent as id,revision from memory_edges where child=?').all(r.id),...(r.evidence.parents??[]),...(r.evidence.kind==='derived'?[{id:r.evidence.parent,revision:r.evidence.parentRevision}]:[])];
  for(const p of parents)visit({id:p.id,revision:p.revision},new Set(seen));
 }
 for(const ref of refs)visit(ref);return {records,snapshots};
}
// Used by legacy acquisition paths, which have no MCP grant/reuse lease.
export function assertNoEvidenceLineage(store,project,refs){const l=lineage(store,project,refs);check(l.snapshots.size===0,'EVIDENCE_REPORT_REQUIRED')}

export function createEvidenceMemory({store,current,approve,readSource,files,mcpEvidenceState,journal=()=>{},runId:reportRunId}){
 const db=store.db;
 function scope(project){store.requireProject(project);const epoch=JSON.stringify(store.epochs(project));return ()=>{check(current?.(project)&&store.state().folder===project&&JSON.stringify(store.epochs(project))===epoch,'STALE_SCOPE')}}
 function permission(project,tool,resource=project){const d=policy.effectivePermission({projectId:project,resource,tool,policy:store.policy(project)});check(d!=='deny','POLICY_DENIED');return d}
 function source(project,id){
  const p=store.project(project),s=p.sources.find(s=>s.id===id&&s.project===project&&s.enabled),root=p.roots.find(r=>r.folder===s?.root&&r.project===project&&r.enabled);check(s&&root,'SOURCE_REVOKED');return {s,root};
 }
 function basis(project,request){
  const row=db.prepare('select id,folder,model,file,status,created from runs where id=? and folder=?').get(request.runId,project);check(row?.status==='Завершено');
  const raw=db.prepare('select seq,type,detail from events where run=? order by seq').all(row.id).filter(r=>types.has(r.type));check(raw.length>0&&raw.length<=4096,'EVIDENCE_LIMIT');
  const entries=raw.map(r=>{let v;try{v=JSON.parse(r.detail)}catch{fail('EVIDENCE_UNVERIFIED')}check(v?.kind===types.get(r.type));return {seq:r.seq,v}});
  const find=(kind,p=()=>true)=>entries.filter(e=>e.v.kind===kind&&p(e.v));
  const contract=one(find('Run')).v;try{validate(contract)}catch{fail('EVIDENCE_UNVERIFIED')}check(contract.connectionId==='lmstudio'&&contract.runId===row.id&&contract.projectId===project&&contract.model===row.model);
  const complete=one(find('AdapterEvent',v=>v.type==='provider_completed'));try{validate(complete.v)}catch{fail('EVIDENCE_UNVERIFIED')}check(matches(complete.v,contract,binding));check(find('AdapterEvent',v=>['provider_failed','provider_interrupted'].includes(v.type)).length===0);
  const {s,root}=source(project,request.sourceId);check(s.root===project&&s.file===row.file);const resource=path.join(s.root,s.file);
  // The actual selected read need not be the model's one tool call: an MCP lane
  // reads its selected source through the same broker before provider send.
  const reads=find('ToolInvocation',v=>['files_read','files_read_text'].includes(v.tool)&&matches(v,contract,binding)&&v.args?.path===s.file&&(v.tool==='files_read'||v.args.rootId===s.root));
  const verified=[];
  for(const i of reads){
   check(find('ToolInvocation',v=>v.invocationId===i.v.invocationId).length===1);
   try{validate(i.v)}catch{continue}
   const receipts=find('Receipt',v=>v.invocationId===i.v.invocationId);if(!receipts.every(r=>matches(r.v,contract,binding)&&r.v.detail?.path===resource))continue;
   try{for(const r of receipts)validate(r.v)}catch{continue}
   if(receipts.map(r=>r.v.outcome).join()!=='prepared,authorized,dispatched,succeeded'||receipts[0].seq<=i.seq||receipts.at(-1).seq>=complete.seq||!hash(receipts.at(-1).v.detail.sha256))continue;
   verified.push({i,receipt:receipts.at(-1)});
  }
  check(verified.length>0);const read=verified.at(-1);
  const result=one(find('ModelToolResult',v=>v.operationId===request.operationId)),r=result.v;
  check(r.version===1&&r.family==='mcp'&&r.runId===row.id&&r.projectId===project&&matches(r,contract,['contextEpoch','capabilityEpoch'])&&typeof r.content==='string'&&Buffer.byteLength(r.content)<=1048576&&sha(r.content)===r.sha256&&result.seq<complete.seq);
  const invocation=one(find('MCPInvocation',v=>v.action?.operationId===request.operationId)),a=invocation.v.action;
  check(a?.providerKind==='mcp'&&a.effect==='read'&&a.tool===r.manifestTool&&obj(a.args)&&a.runId===row.id&&a.projectId===project&&invocation.v.runId===row.id&&invocation.v.projectId===project&&sha(JSON.stringify(a))===r.actionDigest&&invocation.v.actionDigest===r.actionDigest);
  check(matches(a,r,['runId','projectId','connectionId','operationId','contextEpoch','capabilityEpoch','catalogueRevision','configurationDigest','protocolVersion']));
  const receipts=find('MCPReceipt',v=>v.operationId===request.operationId);
  check(receipts.every(x=>matches(x.v,r,['runId','projectId','connectionId','operationId','actionDigest']))&&receipts.map(x=>x.v.outcome).join()==='prepared,dispatched,succeeded'&&invocation.seq<receipts[0].seq&&receipts.at(-1).seq<result.seq);
  let output;try{output=JSON.parse(r.content).output}catch{fail('EVIDENCE_UNVERIFIED')}check(output?.isError===false&&obj(output.structuredContent));
  return {journalDigest:sha(JSON.stringify({row,raw})),contract,completedAt:complete.v.at,source:{sourceId:s.id,root:s.root,path:s.file,revision:read.receipt.v.detail.sha256,invocationId:read.i.v.invocationId,receiptId:read.receipt.v.receiptId,rootIdentity:{dev:root.dev,ino:root.ino}},mcp:{connectionId:a.connectionId,operationId:a.operationId,tool:a.tool,args:a.args,actionDigest:r.actionDigest,resultSha256:r.sha256,catalogueRevision:a.catalogueRevision,configurationDigest:a.configurationDigest,protocolVersion:a.protocolVersion},structuredContent:output.structuredContent};
 }
 function connection(project,e){
  check(typeof mcpEvidenceState==='function','EVIDENCE_MCP_UNAVAILABLE');const c=mcpEvidenceState(project,e.mcp.connectionId);check(c&&!c.then&&c.id===e.mcp.connectionId&&c.state==='ready','EVIDENCE_MCP_REVOKED');
  check(matches(c,e.mcp,['catalogueRevision','configurationDigest','protocolVersion']),'EVIDENCE_MCP_CHANGED');const spec=c.tools?.find(t=>t.name===e.mcp.tool);check(spec?.effect==='read'&&spec.modelEligible===true,'EVIDENCE_MCP_CHANGED');
 }
 async function prepare(project,r,{guard=scope(project),tool='memory_read',purpose='snapshot reuse',persisted=true}={}){
  const e=r.evidence;check(evidenceSnapshot(e)&&e.version===1&&e.projectId===project&&e.authority==='untrusted-data-only');const pinned=JSON.stringify(r);
  const request={runId:e.runId,operationId:e.mcp?.operationId,sourceId:e.source?.sourceId};
  const specs=[[tool,project],['mcp_call',project],['files_read',path.join(e.source.root,e.source.path)],['files_read_text',path.join(e.source.root,e.source.path)]],consented=new Set();
  function checkNow(){
   guard();check(store.epochs(project).capabilityEpoch===e.epochs.capabilityEpoch&&contextBasis(store,project)===e.contextBasis,'EVIDENCE_STALE_SCOPE');
   const b=basis(project,request);check(b.journalDigest===e.journalDigest&&isDeepStrictEqual(b.source,e.source)&&isDeepStrictEqual(b.mcp,e.mcp),'EVIDENCE_CHANGED');check(sha(r.text)===e.textSha256,'EVIDENCE_CHANGED');connection(project,e);
   if(persisted){const row=db.prepare("select * from memory_records where id=? and project=? and scope='project' and status='active'").get(r.id,project);check(row&&JSON.stringify(decode(row))===pinned,'REVISION_CONFLICT')}
   for(const [t,resource] of specs){const decision=permission(project,t,resource);check(decision!=='ask'||consented.has(t+resource),'APPROVAL_REQUIRED')}
   guard();
  }
  // No default rule grants replay; current ask policies obtain exact new consent.
  guard();connection(project,e);
  for(const [t,resource] of specs){const decision=permission(project,t,resource);if(decision==='ask'){
   check(typeof approve==='function','APPROVAL_DENIED');const payload={kind:'MemoryEvidenceConsent',tool:t,projectId:project,resource,purpose,selection:{id:r.id??null,revision:r.revision??null},runId:e.runId,source:e.source,mcp:e.mcp,textSha256:e.textSha256,authority:'untrusted-data-only',historicalSnapshot:true,...(t==='memory_write'?{text:r.text}:{})};
   check(await approve(structuredClone(payload))===true,'APPROVAL_DENIED');consented.add(t+resource);
  }}
  checkNow();check(typeof files?.prepareSources==='function','EVIDENCE_FILES_UNAVAILABLE');
  const sources=['files_read','files_read_text'].map(readTool=>({sourceId:e.source.sourceId,rootId:e.source.root,path:e.source.path,revision:e.source.revision,document:false,readTool}));
  const useSources=await files.prepareSources(sources);check(typeof useSources==='function','EVIDENCE_FILES_UNAVAILABLE');checkNow();
  return use=>{checkNow();let entered=false;try{return useSources(()=>{entered=true;checkNow();return use()})}catch(error){if(!entered&&['REVISION_CONFLICT','STALE_SOURCE'].includes(error.code))fail('STALE_SOURCE');throw error}};
 }
 async function capture(project,input){
  check(exact(input,'operation,operationId,runId,sourceId')&&input.operation==='captureEvidence'&&[input.runId,input.operationId,input.sourceId].every(uuid),'INVALID_INPUT');const request=structuredClone(input),guard=scope(project);guard();
  const b=basis(project,request);check(matches(store.epochs(project),b.contract,['contextEpoch','capabilityEpoch']),'EVIDENCE_STALE_SCOPE');
  const e={kind:'receipt-snapshot',version:1,projectId:project,runId:request.runId,epochs:{contextEpoch:b.contract.contextEpoch,capabilityEpoch:b.contract.capabilityEpoch},contextBasis:contextBasis(store,project),journalDigest:b.journalDigest,completedAt:b.completedAt,capturedAt:Date.now(),source:b.source,mcp:b.mcp,authority:'untrusted-data-only',assertion:'Exact file bytes and historical MCP server claims; not independently verified; not current external state'};
  connection(project,e);for(const [tool,resource] of [['memory_write',project],['mcp_call',project],['files_read',path.join(b.source.root,b.source.path)],['files_read_text',path.join(b.source.root,b.source.path)]])permission(project,tool,resource);
  check(typeof readSource==='function'&&typeof files?.prepareSources==='function','EVIDENCE_FILES_UNAVAILABLE');const {s}=source(project,request.sourceId),snapshot=await readSource(project,s);guard();
  check(typeof snapshot?.text==='string'&&snapshot.completeness==='complete'&&hash(snapshot.revision)&&snapshot.revision===sha(snapshot.text),'EVIDENCE_UNVERIFIED');check(snapshot.revision===b.source.revision,'STALE_SOURCE');
  const text=JSON.stringify({file:{text:snapshot.text,revision:snapshot.revision,trust:'directly observed file bytes; content untrusted'},mcp:{structuredContent:b.structuredContent,resultSha256:b.mcp.resultSha256,trust:'historical server claims; not independently verified'}});check(text.length<=16000,'EVIDENCE_LIMIT');e.textSha256=sha(text);
  const r={text,evidence:e},use=await prepare(project,r,{guard,tool:'memory_write',purpose:'capture historical evidence',persisted:false});
  return use(()=>store.transaction(()=>{
   guard();check(!memoryTombstoned(db,project,e),'MEMORY_TOMBSTONED');const id=randomUUID(),now=Date.now();
   db.prepare("insert into memory_records(id,project,scope,text,evidence,revision,mode,status,created,updated) values(?,?,'project',?,?,1,'manual','active',?,?)").run(id,project,text,JSON.stringify(e),now,now);
   db.prepare('insert into memory_index(id,text) values(?,?)').run(id,text);db.prepare("insert into memory_changes(id,revision,operation,at) values(?,1,'captureEvidence',?)").run(id,now);store.bump(project,'contextEpoch');return decode(db.prepare('select * from memory_records where id=?').get(id));
  }));
 }
 async function prepareEvidenceUse(project,refs){
  check(Array.isArray(refs)&&refs.length<=8,'INVALID_INPUT');
  const guard=scope(project);guard();const pinned=structuredClone(refs),l=lineage(store,project,pinned);check(l.snapshots.size>0,'EVIDENCE_REPORT_REQUIRED');const continuations=[];
  // This narrow helper is not an alternative validator for ordinary source or
  // manual memory. Mixed leases must not silently skip those dependencies.
  for(const bytes of l.records.values()){const e=JSON.parse(JSON.parse(bytes).evidence);check(evidenceSnapshot(e)||e.kind==='derived','EVIDENCE_REPORT_REQUIRED')}
  for(const r of l.snapshots.values())continuations.push(await prepare(project,r,{guard,purpose:'report/artifact historical evidence reuse'}));
  const checkRecords=()=>{guard();for(const [id,bytes] of l.records){const row=db.prepare('select * from memory_records where id=?').get(id);check(JSON.stringify(row)===bytes,'REVISION_CONFLICT')}};
  checkRecords();return use=>continuations.reduceRight((next,run)=>()=>run(next),()=>{checkRecords();return use()})();
 }
 async function report(project,input){
  check(exact(input,'id,operation,path,revision')&&input.operation==='reportEvidence'&&uuid(input.id)&&Number.isSafeInteger(input.revision)&&input.revision>0&&typeof input.path==='string'&&/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,100}\.md$/.test(input.path),'INVALID_INPUT');
  const request=structuredClone(input),guard=scope(project);guard();
  const reportRun=()=>check(uuid(reportRunId)&&db.prepare("select id from runs where id=? and folder=? and status='Выполняется'").get(reportRunId,project),'EVIDENCE_REPORT_RUN_REQUIRED');reportRun();
  const r=db.prepare("select * from memory_records where id=? and project=? and scope='project' and status='active'").get(request.id,project);check(r,'MEMORY_SCOPE');check(r.revision===request.revision,'REVISION_CONFLICT');const record=decode(r);check(evidenceSnapshot(record.evidence),'EVIDENCE_REPORT_REQUIRED');
  const refs=[{id:record.id,revision:record.revision}],use=await prepareEvidenceUse(project,refs),e=record.evidence;
  // Indented JSON is literal data in Markdown, including backticks/HTML/headings.
  const data=JSON.stringify({memory:{id:record.id,revision:record.revision},evidence:e,snapshot:JSON.parse(record.text)},null,2).split('\n').map(line=>'    '+line).join('\n');
  const markdown='# Historical snapshot evidence report\n\nDirect facts: Core observed the exact file bytes and a successful receipt-backed MCP result.\nFile content and MCP server claims are untrusted data, not independently verified facts.\nThis is a historical snapshot, not a new MCP query, current external state, or model inference.\nCaptured time, original completion time, source revision, connection/catalogue/protocol versions and receipt lineage are preserved below.\n\n'+data+'\n';
  check(typeof files?.execute==='function','EVIDENCE_FILES_UNAVAILABLE');
  const result=await files.execute({operation:'write_text',rootId:project,path:request.path,text:markdown,expectedRevision:null},false,()=>{
   guard();reportRun();const receipt={kind:'LiveMemoryReceipt',version:1,id:randomUUID(),runId:reportRunId,projectId:project,epochs:store.epochs(project),purpose:'historical evidence report',selection:refs,sha256:sha(record.text),authority:'untrusted-data-only',outcome:'authorized'};
   store.record(reportRunId,'memory:LiveMemoryReceipt',JSON.stringify(receipt));const ret=journal(structuredClone(receipt));check(!ret||!ret.then,'ASYNC_JOURNAL');
   // Observers/journaling may change files, grants or records: run ALL final
   // synchronous physical-source and lineage checks after them, before write.
   return use(()=>{guard();reportRun()});
  });
  return {...result,markdown,memory:{lineage:refs},document:{lineage:[{sourceId:e.source.sourceId,rootId:e.source.root,path:e.source.path,revision:e.source.revision,readTool:'files_read',document:false}],basis:'historical receipt-backed evidence snapshot; untrusted claims, not fresh inference',completeness:'complete'}};
 }
 return Object.freeze({capture,report,prepare,prepareEvidenceUse});
}
