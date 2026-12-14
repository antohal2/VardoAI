// S06/S07 trusted host service. No renderer path writes: Core Files owns every
// source read and immutable version publication; SQLite owns metadata/drafts.
import path from 'node:path';
import fs from 'node:fs';
import {randomUUID,createHash} from 'node:crypto';
import {fail,MAX_BYTES} from '../core/files.mjs';
import bindings from '../core/bindings.cjs';
import {effectivePermission} from '../core/broker.mjs';
import {verifyArtifactReceipt} from '../core/artifacts.mjs';
import {createManagedDocuments} from './managed-documents.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const check=(x,code='INVALID_INPUT')=>{if(!x)throw fail(code,code)};
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const text=x=>typeof x==='string'&&!x.includes('\0')&&Buffer.byteLength(x)<=MAX_BYTES&&Buffer.from(x).toString('utf8')===x;
const relative=x=>typeof x==='string'&&x.length>0&&x.length<=1024&&!x.startsWith('/')&&!x.includes('\\')&&!x.includes('\0')&&!x.split('/').some(p=>!p||p==='.'||p==='..');
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join()===keys.sort().join();
const json=x=>JSON.stringify(x),decode=row=>row?JSON.parse(row.payload):null;
const schemas={list:[],metadata:['documentId'],drafts:['documentId'],import:['rootId','path'],importManaged:['rootId','path','expectedRevision','requestId'],createManaged:['title','text','requestId'],open:['documentId','versionId'],draft:['documentId','draftId','revision','baseVersionId','text'],save:['documentId','draftId','revision'],compare:['documentId','draftId'],discard:['documentId','draftId','revision']};
export const STAGE4_DOC_EFFECTS=Object.freeze(['import','importManaged','createManaged','open','save','compare']);
export function validateStage4DocRequest(r){
 check(r&&Object.hasOwn(schemas,r.operation)&&exact(r,['operation',...schemas[r.operation]]));
 if(Object.hasOwn(r,'documentId'))check(uuid(r.documentId));
 if(Object.hasOwn(r,'versionId'))check(uuid(r.versionId));
 if(Object.hasOwn(r,'baseVersionId'))check(uuid(r.baseVersionId));
 if(Object.hasOwn(r,'draftId'))check(r.draftId===null&&r.operation==='draft'||uuid(r.draftId));
 if(Object.hasOwn(r,'revision'))check(Number.isSafeInteger(r.revision)&&r.revision>=0&&(r.draftId!==null||r.revision===0));
 if(['draft','createManaged'].includes(r.operation))check(text(r.text));
 if(Object.hasOwn(r,'requestId'))check(uuid(r.requestId));
 if(r.operation==='createManaged')check(typeof r.title==='string'&&r.title.trim().length>0&&r.title.length<=160&&!/[\x00-\x1f]/.test(r.title));
 if(r.operation==='importManaged')check(hash(r.expectedRevision));
 if(['import','importManaged'].includes(r.operation))check(typeof r.rootId==='string'&&path.isAbsolute(r.rootId)&&relative(r.path)&&['.md','.markdown'].includes(path.extname(r.path).toLowerCase()));
 return structuredClone(r);
}
export function migrateStage4Documents(db){
 db.exec(`CREATE TABLE IF NOT EXISTS stage4_documents(id TEXT PRIMARY KEY, project TEXT NOT NULL, payload TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS stage4_document_versions(id TEXT PRIMARY KEY, document TEXT NOT NULL, project TEXT NOT NULL, ordinal INTEGER NOT NULL, payload TEXT NOT NULL, UNIQUE(document,ordinal));
 CREATE TABLE IF NOT EXISTS stage4_document_drafts(id TEXT PRIMARY KEY, document TEXT NOT NULL, project TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS stage4_document_publications(id TEXT PRIMARY KEY, project TEXT NOT NULL, document TEXT NOT NULL, sourceRoot TEXT NOT NULL, sourcePath TEXT NOT NULL, state TEXT NOT NULL, payload TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS stage4_documents_project ON stage4_documents(project);
 CREATE INDEX IF NOT EXISTS stage4_document_drafts_document ON stage4_document_drafts(project,document);`);
}
export function createStage4Documents({store,clock=()=>Date.now(),onManagedCommitted}){
 const db=store.db;migrateStage4Documents(db);
 // A process death between native publication and metadata commit is not a
 // clean failure. Recover its durable intent before permitting another write.
 if(!locks.has(db))store.transaction(()=>{
  db.prepare("update stage4_document_publications set state='unknown' where state='pending'").run();
  for(const row of db.prepare("select payload from stage4_document_drafts where json_extract(payload,'$.state')='saving'").all()){
   const d=decode(row);db.prepare('update stage4_document_drafts set payload=? where id=?').run(json({...d,state:'unknown'}),d.id);
  }
 });
 // Shared per database handle, including separate service instances/windows.
 const active=locks.get(db)??new Set();locks.set(db,active);
 const context=p=>{store.requireProject(p);const c=store.project(p);check(c.projectId===p,'DOCUMENT_SCOPE');return c};
 const receiptFor=a=>verifyArtifactReceipt(a,db.prepare('select detail from events where run=? order by seq').all(a.creatorRunId).map(row=>{try{return JSON.parse(row.detail)}catch{return {}}}));
 function permitted(p,s){
  const c=context(p),root=c.roots.find(r=>r.folder===s.rootId&&r.enabled);check(root,'SOURCE_REVOKED');
  check(!c.sources.some(x=>x.root===s.rootId&&x.file===s.path&&!x.enabled),'SOURCE_REVOKED');if(s.sourceId)check(c.sources.some(x=>x.id===s.sourceId&&x.root===s.rootId&&x.file===s.path&&x.enabled),'SOURCE_REVOKED');
  let resource;try{resource=bindings.sourcePath(root,s.path);check(fs.realpathSync.native(resource)===resource,'SOURCE_REVOKED')}catch{throw fail('SOURCE_REVOKED','Source identity/path no longer available')}
  check(effectivePermission({projectId:p,tool:s.document?'files_extract_document':s.readTool==='files_read'?'files_read':'files_read_text',resource,policy:store.policy(p)})!=='deny','SOURCE_REVOKED');
 }
 const rawDoc=(p,id)=>decode(db.prepare('select payload from stage4_documents where project=? and id=?').get(p,id));
 function document(p,id){
  const d=rawDoc(p,id);check(d,'DOCUMENT_SCOPE');if(d.kind==='managed'){managed.access(p,d);return d}permitted(p,d.source);for(const s of d.lineage??[])permitted(p,s);
  // Durable drafts can contain text from any historical base. A deny/revocation
  // of a version or its inherited sources must also hide those cached drafts.
  for(const row of db.prepare('select payload from stage4_document_versions where project=? and document=?').all(p,id)){
   const v=decode(row);permitted(p,{rootId:v.rootId,path:v.relativePath});for(const s of v.lineage??[])permitted(p,s);
  }
  return d;
 }
 function version(p,d,id){const v=decode(db.prepare('select payload from stage4_document_versions where project=? and document=? and id=?').get(p,d.id,id));check(v,'VERSION_SCOPE');return v}
 function draft(p,d,id){const v=decode(db.prepare('select payload from stage4_document_drafts where project=? and document=? and id=?').get(p,d.id,id));check(v&&v.state!=='discarded','DRAFT_SCOPE');return v}
 function drafts(p,d){return db.prepare('select payload from stage4_document_drafts where project=? and document=? order by rowid desc').all(p,d.id).map(decode).filter(x=>x.state==='editing'||x.state==='conflict'||x.state==='unknown')}
 const unknown=(p,id)=>db.prepare("select payload from stage4_document_publications where project=? and document=? and state='unknown'").all(p,id).map(decode);
 function metadata(p,id){const d=document(p,id);return {...d,unknownPublications:unknown(p,id),versions:db.prepare('select payload from stage4_document_versions where project=? and document=? order by ordinal').all(p,id).map(decode),drafts:drafts(p,d).map(row=>{if(d.kind!=='managed')return row;const {text,...summary}=row;return summary})};}
 function list(p){context(p);return db.prepare('select id from stage4_documents where project=? order by rowid desc').all(p).map(({id})=>{try{const d=document(p,id);return {...d,available:true}}catch(e){if(!['SOURCE_REVOKED','POLICY_DENIED'].includes(e.code))throw e;return {id,projectId:p,available:false,reason:e.code}}})}
 function writeDraft(d){db.prepare('insert into stage4_document_drafts values(?,?,?,?,?) on conflict(id) do update set revision=excluded.revision,payload=excluded.payload').run(d.id,d.documentId,d.projectId,d.revision,json(d));return d}
 function preserve(p,d,r){
  version(p,d,r.baseVersionId);
  return store.transaction(()=>{
   let old=r.draftId===null?null:draft(p,d,r.draftId);
   // A concurrent edit never destroys either text. Preserve this attempted text
   // in its own durable branch and return it, rather than silently accepting it.
   const collision=old&&(old.revision!==r.revision||d.kind==='managed'&&old.state==='saved');
   if(old)check(old.state!=='unknown','WRITE_UNKNOWN');
   const row={id:collision||!old?randomUUID():old.id,documentId:d.id,projectId:p,revision:collision||!old?1:old.revision+1,baseVersionId:r.baseVersionId,text:r.text,state:collision||d.headVersionId!==r.baseVersionId?'conflict':'editing',updated:clock(),committedVersionId:null};
   writeDraft(row);return {ok:!collision,code:collision?'DRAFT_CONFLICT':null,draft:row,sharedDraft:collision?(d.kind==='managed'?{id:old.id,revision:old.revision}:old):null};
  });
 }
 const proof=(p,draftVersion)=>{permitted(p,draftVersion.source);for(const s of draftVersion.lineage??[])permitted(p,s)};
 const managed=createManagedDocuments({store,clock,context,rawDoc,version,draft,drafts,writeDraft,metadata,onCommitted:onManagedCommitted});
 async function execute(p,input,io={}){
  const r=validateStage4DocRequest(input);context(p);
  if(r.operation==='list')return {ok:true,documents:list(p)};
  if(r.operation==='metadata')return {ok:true,document:metadata(p,r.documentId)};
  const d=['import','importManaged','createManaged'].includes(r.operation)?null:document(p,r.documentId);
  if(d?.kind==='managed'&&['draft','discard'].includes(r.operation))managed.access(p,d,true);
  if(r.operation==='drafts')return d.kind==='managed'?managed.execute(p,r,io,d):{ok:true,drafts:drafts(p,d)};
  if(r.operation==='draft')return preserve(p,d,r);
  if(r.operation==='discard')return store.transaction(()=>{const row=draft(p,d,r.draftId);check(row.revision===r.revision,'DRAFT_CONFLICT');check(row.state!=='unknown','WRITE_UNKNOWN');check(!active.has(d.id),'DOCUMENT_BUSY');writeDraft({...row,revision:row.revision+1,state:'discarded',text:'',updated:clock()});return {ok:true}});
  const {files,artifacts,runId,fresh=()=>{}}=io;
  check(files&&artifacts&&uuid(runId),'DOCUMENT_HOST_REQUIRED');fresh();
  if(d?.kind==='managed'||['importManaged','createManaged'].includes(r.operation))return managed.execute(p,r,io,d);
  if(r.operation==='open'){
   const v=version(p,d,r.versionId);proof(p,d);
   const result=await artifacts.open(v.creatorRunId,v.artifactId,files);fresh();document(p,d.id);
   check(result.artifact.sha256===v.sha256&&typeof result.text==='string','ARTIFACT_CHANGED');
   return {ok:true,document:metadata(p,d.id),version:v,text:result.text,artifact:result.artifact,receipt:receiptFor(result.artifact),epochs:store.epochs(p)};
  }
  if(r.operation==='compare'){
   const row=draft(p,d,r.draftId),head=version(p,d,d.headVersionId);
   const current=await artifacts.open(head.creatorRunId,head.artifactId,files);fresh();document(p,d.id);check(rawDoc(p,d.id).headVersionId===head.id,'VERSION_CONFLICT');
   return {ok:true,draft:row,currentVersion:head,currentText:current.text,baseVersion:version(p,d,row.baseVersionId),different:sha(row.text)!==head.sha256,epochs:store.epochs(p)};
  }
  const lock=d?.id??'import:'+p+':'+r.rootId+':'+r.path;check(!active.has(lock),'DOCUMENT_BUSY');active.add(lock);
  let published=false,saveDraft=null,intent=null;
  try{
   let source,lineage,parent,body,id=d?.id??randomUUID(),base;
   if(r.operation==='import'){
    check(!db.prepare("select 1 from stage4_document_publications where project=? and sourceRoot=? and sourcePath=? and state='unknown'").get(p,r.rootId,r.path),'WRITE_UNKNOWN');
    const existing=list(p).find(x=>x.available&&x.kind!=='managed'&&x.source.rootId===r.rootId&&x.source.path===r.path);
    if(existing)return {ok:true,document:metadata(p,existing.id),reused:true};
    const found=context(p).sources.find(s=>s.root===r.rootId&&s.file===r.path&&s.enabled);
    source={rootId:r.rootId,path:r.path,...(found?{sourceId:found.id}:{})};permitted(p,source);
    const read=await files.execute({operation:'read_text',rootId:r.rootId,path:r.path});fresh();permitted(p,source);check(hash(read.sha256),'ARTIFACT_UNVERIFIED');
    source.revision=read.sha256;body=read.text;lineage=[source];parent=null;
    // A report's filename/text is not its provenance. Resolve any registered
    // artifact in this project, verify its Core receipt and inherit its sources
    // and extraction bounds. Memory-derived reports fail closed for editing;
    // their memory lease cannot be copied to a new creator implicitly.
    let inherited={lineage:[],completeness:'not_applicable',warnings:[],truncated:false};
    const registered=db.prepare("select e.run,e.detail from events e join runs r on r.id=e.run where r.folder=? and e.type='artifact:Artifact' and json_extract(e.detail,'$.path')=? order by e.seq desc limit 1").get(p,path.join(r.rootId,r.path));
    if(registered){
     const a=JSON.parse(registered.detail),verified=artifacts.get(registered.run,a.id);
     check(verified.sha256===read.sha256,'ARTIFACT_CHANGED');
     const memory=db.prepare("select 1 from events where run=? and type='memory:LiveMemoryReceipt' limit 1").get(registered.run);
     check(!verified.memoryLineage?.length&&!memory,'MEMORY_UNVERIFIED');
     await artifacts.open(registered.run,a.id,files);fresh();permitted(p,source);inherited=verified;
    }
    lineage=[source,...inherited.lineage];
    base={id,projectId:p,title:path.basename(r.path),source,lineage,completeness:inherited.completeness,warnings:inherited.warnings,truncated:inherited.truncated,headVersionId:null,created:clock()};
   }else{
    saveDraft=draft(p,d,r.draftId);
    if(saveDraft.state==='saved'){check(saveDraft.revision===r.revision+1,'DRAFT_CONFLICT');return {ok:true,document:metadata(p,d.id),version:version(p,d,saveDraft.committedVersionId),reused:true};}
    check(saveDraft.revision===r.revision,'DRAFT_CONFLICT');check(!unknown(p,d.id).length,'WRITE_UNKNOWN');
    check(saveDraft.state!=='unknown','WRITE_UNKNOWN');
    if(d.headVersionId!==saveDraft.baseVersionId){writeDraft({...saveDraft,state:'conflict'});return {ok:false,code:'VERSION_CONFLICT',draft:saveDraft,document:metadata(p,d.id)}}
    parent=version(p,d,d.headVersionId);source=d.source;lineage=d.lineage;body=saveDraft.text;base=d;
    // Validate the immutable parent too. A write is bound to the exact known
    // head and source revisions, not a renderer-provided "approved" flag.
    lineage=[...lineage,{rootId:parent.rootId,path:parent.relativePath,revision:parent.sha256}];
   }
   proof(p,base);check(text(body),'INVALID_INPUT');
   const versionId=randomUUID(),name=`vardo-doc-${id}-${versionId}.md`;
   intent={id:versionId,documentId:id,projectId:p,creatorRunId:runId,draftId:saveDraft?.id??null,path:path.join(p,name),sha256:sha(body),created:clock()};
   store.transaction(()=>{
    db.prepare('insert into stage4_document_publications values(?,?,?,?,?,?,?)').run(intent.id,p,id,source.rootId,source.path,'pending',json(intent));
    if(saveDraft)writeDraft({...saveDraft,state:'saving',updated:clock()});
   });
   const guard=()=>{fresh();proof(p,base);if(d){check(rawDoc(p,d.id)?.headVersionId===parent.id,'VERSION_CONFLICT');check(draft(p,d,saveDraft.id).revision===saveDraft.revision,'DRAFT_CONFLICT')}};
   guard();
   // prepareSources' synchronous continuation is adjacent to Core's actual
   // publish check; draft edits during native approval cannot publish stale text.
   const saved=await files.createDerived({operation:'write_text',rootId:p,path:name,text:body,expectedRevision:null},lineage,guard);
   published=true;guard();
   const artifact=artifacts.register(runId,{...saved,rootId:p,relativePath:name},{lineage,basis:'immutable Markdown document version; source and parent revisions verified',completeness:base.completeness??'not_applicable',warnings:base.warnings??[],truncated:base.truncated??false});
   check(artifact&&artifact.sha256===sha(body),'ARTIFACT_UNVERIFIED');
   const v={id:versionId,documentId:id,projectId:p,ordinal:(parent?.ordinal??0)+1,parentVersionId:parent?.id??null,creatorRunId:runId,artifactId:artifact.id,rootId:p,relativePath:name,path:saved.path,sha256:artifact.sha256,lineage,created:clock()};
   store.transaction(()=>{guard();db.prepare('insert into stage4_document_versions values(?,?,?,?,?)').run(v.id,id,p,v.ordinal,json(v));const next={...base,headVersionId:v.id};if(d)db.prepare('update stage4_documents set payload=? where id=? and project=?').run(json(next),id,p);else db.prepare('insert into stage4_documents values(?,?,?)').run(id,p,json(next));if(saveDraft)writeDraft({...saveDraft,revision:saveDraft.revision+1,state:'saved',committedVersionId:v.id,updated:clock()});db.prepare("update stage4_document_publications set state='completed' where id=?").run(intent.id)});
   const verified=metadata(p,id);check(verified.headVersionId===v.id&&verified.versions.some(x=>x.id===v.id),'WRITE_UNKNOWN');
   return {ok:true,document:verified,version:v,artifact,receipt:receiptFor(artifact),epochs:store.epochs(p)};
  }catch(error){
   if(published||error.code==='WRITE_UNKNOWN'){
    if(intent)db.prepare("update stage4_document_publications set state='unknown' where id=?").run(intent.id);
    if(saveDraft)writeDraft({...saveDraft,state:'unknown',updated:clock()});
    throw Object.assign(fail('WRITE_UNKNOWN','Version publication may have happened; draft retained; inspect Core receipts before retry'),{path:error.path??intent?.path,cause:error});
   }
   if(intent)db.prepare("update stage4_document_publications set state='failed' where id=?").run(intent.id);
   if(saveDraft&&intent){const latest=draft(p,d,saveDraft.id);if(latest.revision===saveDraft.revision)writeDraft({...latest,state:['REVISION_CONFLICT','STALE_SOURCE','VERSION_CONFLICT'].includes(error.code)?'conflict':'editing',updated:clock()});}
   throw error;
  }finally{active.delete(lock)}
 }
 return Object.freeze({execute,list,metadata,isManaged:(p,id)=>rawDoc(p,id)?.kind==='managed'});
}
const locks=new WeakMap();

// Parent supplies the existing bound Files lifecycle, not another executor.
// run(e,project,request,work) MUST pass {files,artifacts,runId,fresh}
// to work, with journal/policy/cancel/queue tied to this exact selected project.
export function registerStage4Documents({bind,selected,currentProject,service,run,refresh=()=>{}}){
 bind('stage4Docs',async(e,...args)=>{
  try{
   check(args.length===2);const [project,input]=args,r=validateStage4DocRequest(input);selected(project);check(currentProject()===project,'STALE_PROJECT');
   const result=STAGE4_DOC_EFFECTS.includes(r.operation)||r.operation==='drafts'&&service.isManaged(project,r.documentId)?await run(e,project,r,io=>service.execute(project,r,io)):await service.execute(project,r);
   refresh();return result;
  }catch(error){return {ok:false,code:error.code??'DOCUMENT_FAILED',...(error.path?{path:error.path}:{}),...(error.currentRevision?{currentRevision:error.currentRevision}:{})}}
 });
}
