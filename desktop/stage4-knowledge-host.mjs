import path from 'node:path';
import {AsyncLocalStorage} from 'node:async_hooks';
import {createToolBroker} from '../core/broker.mjs';
import {makeRun} from '../core/contracts.mjs';
import {createFilesService} from '../core/files.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import bindings from '../core/bindings.cjs';
import {fail} from '../core/files.mjs';
import {LSI_LIMITS,knowledgeTokens,buildKnowledgeLSI,searchKnowledgeLSI,semanticKnowledgeStatus} from './stage4-knowledge-semantic.mjs';

const exact=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).sort().join(',')===keys.split(',').sort().join(',');
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const tokens=text=>[...new Set(knowledgeTokens(text))];
const MAX_BYTES=4*1024*1024,MAX_FRAGMENTS=8192;
const document=s=>['.pdf','.docx','.xlsx'].includes(path.extname(s.file).toLowerCase());
export function validateKnowledgeRequest(r){
 const shapes={list:'operation',create:'operation,name,sourceIds',update:'operation,id,revision,name,sourceIds',remove:'operation,id,revision',rebuild:'operation,id,revision',search:'operation,collectionId,query,limit',attach:'operation,fragmentId,dialogId',detach:'operation,attachmentId,dialogId',draft:'operation,dialogId'};
 const shape=shapes[r?.operation];
 if(!exact(r,shape??'!')&&!(r?.operation==='search'&&exact(r,shape+',mode')))throw fail('INVALID_KNOWLEDGE_REQUEST','Unexpected knowledge request fields');
 if(r.operation==='search'&&Object.hasOwn(r,'mode')&&!['lexical','semantic'].includes(r.mode))throw fail('INVALID_KNOWLEDGE_QUERY','Explicit lexical or semantic mode required');
 if(['create','update'].includes(r.operation)&&(!(typeof r.name==='string'&&r.name.trim()&&r.name.length<=100&&!r.name.includes('\0'))||!Array.isArray(r.sourceIds)||!r.sourceIds.length||r.sourceIds.length>256||r.sourceIds.some(x=>!uuid(x))||new Set(r.sourceIds).size!==r.sourceIds.length))throw fail('INVALID_KNOWLEDGE_COLLECTION','Name and explicit unique source IDs required');
 if(['update','remove','rebuild'].includes(r.operation)&&(!uuid(r.id)||!Number.isSafeInteger(r.revision)||r.revision<1))throw fail('INVALID_KNOWLEDGE_REVISION','Exact collection revision required');
 if(r.operation==='search'&&(!(r.collectionId===null||uuid(r.collectionId))||typeof r.query!=='string'||!r.query.trim()||r.query.length>200||!tokens(r.query).length||!Number.isInteger(r.limit)||r.limit<1||r.limit>50))throw fail('INVALID_KNOWLEDGE_QUERY','Bounded non-empty local query required');
 if(['attach','detach','draft'].includes(r.operation)&&!uuid(r.dialogId)||r.operation==='attach'&&!hash(r.fragmentId)||r.operation==='detach'&&!uuid(r.attachmentId))throw fail('INVALID_KNOWLEDGE_REFERENCE','Exact fragment and dialog IDs required');
 return structuredClone(r);
}

// withFiles(project,purpose,use) is a TRUSTED host callback. It creates a real
// Core Files broker/run, checks selection and returns use(files). No fs content
// reads, provider calls, renderer candidates or renderer-provided approvals here.
export function createStage4Knowledge({store,withFiles,currentProject,changed=()=>{}}){
 if(typeof withFiles!=='function'||typeof currentProject!=='function')throw Error('Trusted Core Files and selection callbacks required');
 store.db.exec('create table if not exists stage4_knowledge_collections(id text primary key, project text not null, revision integer not null, name text not null, sourceIds text not null)');
 const indexes=new Map(),jobs=new Map(),drafts=new Map();const inFlight=new Set();let stopped=false,owner=currentProject();
 const selected=project=>{if(stopped)throw fail('CANCELLED','Knowledge host stopped');const now=currentProject();if(now!==owner){invalidate(owner,'PROJECT_CHANGED');invalidate(now,'PROJECT_CHANGED');owner=now}store.requireProject(project);if(now!==project)throw fail('KNOWLEDGE_PROJECT_CHANGED','Project selection changed')};
 const epoch=project=>({...store.epochs(project)});
 const collection=(project,id)=>{const r=store.db.prepare('select * from stage4_knowledge_collections where id=? and project=?').get(id,project);if(!r)throw fail('KNOWLEDGE_COLLECTION_NOT_FOUND','Collection unavailable');return {id:r.id,projectId:r.project,revision:r.revision,name:r.name,sourceIds:JSON.parse(r.sourceIds)}};
 const collections=project=>store.db.prepare('select id from stage4_knowledge_collections where project=? order by rowid').all(project).map(r=>collection(project,r.id));
 function source(project,id){
  const p=store.project(project),s=p.sources.find(s=>s.id===id&&s.project===project&&s.enabled),root=s&&p.roots.find(r=>r.folder===s.root&&r.project===project&&r.enabled);
  if(!s||!root)throw fail('SOURCE_REVOKED','Source or root revoked');
  try{bindings.verifyRoot(root);bindings.sourcePath(root,s.file)}catch{throw fail('SCOPE_DENIED','Source identity or path unavailable')}
  return {...s,rootIdentity:{dev:root.dev,ino:root.ino}};
 }
 function scope(project,ids){return {epochs:epoch(project),sources:ids.map(id=>source(project,id))}}
 function fresh(project,saved){try{return isDeepStrictEqual(scope(project,saved.sources.map(s=>s.id)),saved)}catch{return false}}
 const draftKey=(p,d)=>JSON.stringify([p,d]);
 function dialog(project,id){selected(project);if(store.dialogState(project).activeDialogId!==id||!store.dialogState(project).dialogs.some(d=>d.id===id&&d.projectId===project))throw fail('STALE_DIALOG','Active project dialog required')}
 function invalidate(project,reason='SCOPE_CHANGED'){
  // Synchronous purge + generation tombstone happens BEFORE asynchronous work
  // can resume. A pending rebuild is never allowed to reinstall its old bytes.
  for(const [id,index] of indexes)if(index.projectId===project){indexes.delete(id)}
  for(const job of jobs.values())if(job.projectId===project){job.cancelled=true;job.reason=reason}
  for(const [key,d] of drafts)if(d.projectId===project)drafts.delete(key);
 }
 function invalidateCollection(project,id,reason){
  indexes.delete(id);const job=jobs.get(id);if(job){job.cancelled=true;job.reason=reason}
  for(const d of drafts.values())if(d.projectId===project)d.entries=d.entries.filter(e=>e.fragment.collectionId!==id);
 }
 function prune(project){
  let stale=false;
  for(const index of indexes.values())if(index.projectId===project&&!fresh(project,index.scope)){stale=true;break}
  for(const d of drafts.values())if(d.projectId===project&&d.entries.some(e=>!fresh(project,e.scope))){stale=true;break}
  if(stale)invalidate(project);
 }
 function list(project){selected(project);prune(project);return {projectId:project,epochs:epoch(project),engine:'local-token-index-v1',searchModes:['lexical','semantic'],semanticEngine:'local-corpus-lsi-v1',persistentIndex:false,collections:collections(project).map(c=>{const job=jobs.get(c.id),index=indexes.get(c.id);return {...c,status:job&&!job.done&&!job.cancelled?'working':job?.cancelled?'stale':job?.error?'error':index?'ready':'unindexed',fragmentCount:index?.fragments.size??0,semantic:semanticKnowledgeStatus(index?.semantic),diagnostic:job?.error??job?.reason??null}})}}
 function save(project,r){
  selected(project);r.sourceIds.forEach(id=>source(project,id));
  const previous=r.operation==='update'?collection(project,r.id):null;
  if(previous&&previous.revision!==r.revision)throw fail('STALE_KNOWLEDGE_REVISION','Collection changed');
  if(!previous&&collections(project).length>=64)throw fail('KNOWLEDGE_LIMIT','At most 64 collections per project');
  const id=previous?.id??randomUUID(),revision=(previous?.revision??0)+1;
  if(previous)store.db.prepare('update stage4_knowledge_collections set revision=?,name=?,sourceIds=? where id=? and project=? and revision=?').run(revision,r.name,JSON.stringify(r.sourceIds),id,project,r.revision);
  else store.db.prepare('insert into stage4_knowledge_collections values(?,?,?,?,?)').run(id,project,revision,r.name,JSON.stringify(r.sourceIds));
  if(previous)invalidateCollection(project,id,'COLLECTION_CHANGED');changed();return collection(project,id);
 }
 const descriptor=f=>({sourceId:f.sourceId,rootId:f.rootId,path:f.path,revision:f.version,document:f.document});
 async function rebuild(project,r){
  selected(project);const c=collection(project,r.id);if(c.revision!==r.revision)throw fail('STALE_KNOWLEDGE_REVISION','Collection changed');
  if(inFlight.size>=2||[...inFlight].some(j=>!j.cancelled))throw fail('KNOWLEDGE_BUSY','Local index build budget exhausted');
  const saved=scope(project,c.sourceIds),job={projectId:project,done:false,cancelled:false,error:null};inFlight.add(job);jobs.set(c.id,job);indexes.delete(c.id);
  const guard=()=>{selected(project);if(job.cancelled||jobs.get(c.id)!==job||collection(project,c.id).revision!==c.revision||!fresh(project,saved))throw fail('STALE_KNOWLEDGE_BUILD','Rebuild scope changed')};
  try{
   changed();const built=await withFiles(project,'Knowledge local rebuild',async(files,check=()=>{})=>{
    const checkBuild=()=>{guard();check()};
    const fragments=new Map(),postings=new Map();let bytes=0;
    function add(s,version,text,location){
     for(let start=0;start<text.length;start+=1000){
      const excerpt=text.slice(start,start+1000);bytes+=Buffer.byteLength(excerpt);
      if(bytes>MAX_BYTES||fragments.size>=MAX_FRAGMENTS)throw fail('KNOWLEDGE_LIMIT','Index exceeds 4 MiB / 8192 fragments; split collection');
      const pointer={...location,charStart:start,charEnd:start+excerpt.length},fragmentId=digest([project,c.id,c.revision,s.id,version,pointer,excerpt]);
      const f={fragmentId,collectionId:c.id,projectId:project,sourceId:s.id,rootId:s.root,path:s.file,document:document(s),version,location:pointer,text:excerpt};fragments.set(fragmentId,f);
      for(const token of tokens(excerpt)){if(!postings.has(token))postings.set(token,new Set());postings.get(token).add(fragmentId)}
     }
    }
    for(const s of saved.sources){
     checkBuild();const result=await files.execute(document(s)?{operation:'extract_document',rootId:s.root,path:s.file,expectedRevision:null}:{operation:'read_text',rootId:s.root,path:s.file});checkBuild();
     if(!hash(result.sha256))throw fail('KNOWLEDGE_UNVERIFIED','Core source revision required');
     if(document(s)){
      if(result.status!=='text'||result.completeness!=='complete')throw fail('KNOWLEDGE_PARTIAL_DOCUMENT','Only complete document extraction can be indexed');
      for(const unit of result.units)add(s,result.sha256,unit.text,{...unit.source});
     }else{
      if(result.completeness!=='complete'||typeof result.text!=='string')throw fail('KNOWLEDGE_UNVERIFIED','Complete bounded Core text required');
      let offset=0;for(const [i,line]of result.text.split('\n').entries()){add(s,result.sha256,line,{line:i+1,sourceCharStart:offset});offset+=line.length+1}
     }
    }
    const resident=[...indexes.values()].filter(i=>i.semantic.status==='ready').length;
    const semantic=resident>=LSI_LIMITS.residentModels?{engine:'local-corpus-lsi-v1',status:'unavailable',reason:'RESIDENT_MODEL_LIMIT'}:await buildKnowledgeLSI(fragments.values(),{guard:checkBuild});
    const index={projectId:project,scope:saved,fragments,postings,semantic,revision:c.revision};checkBuild();return index;
   });
   guard();indexes.set(c.id,built);job.done=true;changed();return list(project);
  }catch(error){job.done=true;job.error=error.code??'KNOWLEDGE_BUILD_FAILED';if(jobs.get(c.id)===job)indexes.delete(c.id);changed();throw error}finally{inFlight.delete(job)}
 }
 function search(project,r){
  selected(project);prune(project);if(r.collectionId!==null)collection(project,r.collectionId);
  const mode=r.mode??'lexical',matches=[],diagnostics=[];for(const [id,index]of indexes){if(index.projectId!==project||r.collectionId!==null&&id!==r.collectionId)continue;
   if(mode==='semantic'){
    const result=searchKnowledgeLSI(index.semantic,r.query);diagnostics.push({collectionId:id,status:result.status,reason:result.reason});
    for(const match of result.items){const fragment=index.fragments.get(match.fragmentId),overlap=tokens(r.query).filter(token=>index.postings.get(token)?.has(match.fragmentId)).length;matches.push({...fragment,match:{kind:'semantic',engine:'local-corpus-lsi-v1',score:match.score,tokenOverlap:overlap}})}
    continue;
   }
   const sets=tokens(r.query).map(t=>index.postings.get(t)??new Set());if(!sets.length)continue;
   const smallest=sets.reduce((a,b)=>a.size<b.size?a:b);for(const fid of smallest)if(sets.every(set=>set.has(fid)))matches.push({...index.fragments.get(fid)});
  }
  if(mode==='semantic')for(const c of collections(project))if((r.collectionId===null||r.collectionId===c.id)&&!diagnostics.some(d=>d.collectionId===c.id))diagnostics.push({collectionId:c.id,status:'unavailable',reason:'UNINDEXED'});
  matches.sort((a,b)=>(b.match?.score??0)-(a.match?.score??0)||a.path.localeCompare(b.path)||a.fragmentId.localeCompare(b.fragmentId));
  const ready=diagnostics.filter(d=>d.status==='ready').length,status=mode==='lexical'?'ready':!ready?'unavailable':ready<diagnostics.length?'partial':'ready';
  return {projectId:project,epochs:epoch(project),query:r.query,mode,status,diagnostics,engine:mode==='semantic'?'local-corpus-lsi-v1':'local-token-index-v1',items:matches.slice(0,r.limit),truncated:matches.length>r.limit,snapshot:true};
 }
 function find(project,id){prune(project);for(const index of indexes.values())if(index.projectId===project&&index.fragments.has(id))return {fragment:index.fragments.get(id),scope:index.scope};throw fail('KNOWLEDGE_FRAGMENT_UNAVAILABLE','Fragment unavailable; rebuild and search again')}
 function draft(project,dialogId){dialog(project,dialogId);prune(project);return {projectId:project,dialogId,attachments:(drafts.get(draftKey(project,dialogId))?.entries??[]).map(e=>({...e.fragment,attachmentId:e.attachmentId}))}}
 const scopeError=(project,error)=>{if(['REVISION_CONFLICT','STALE_SOURCE','SOURCE_REVOKED','STALE_EPOCH','SCOPE_DENIED'].includes(error.code)){invalidate(project,error.code);changed()}throw error};
 async function attach(project,r){
  dialog(project,r.dialogId);const found=find(project,r.fragmentId),saved=structuredClone(found);let entry;
  await withFiles(project,'Knowledge fragment to draft',async files=>{
   const use=await files.prepareSources([descriptor(saved.fragment)]);
   return use(()=>{
    // This synchronous continuation is adjacent to Core's final source/version
    // validation. No renderer text, version or path participates in authority.
    dialog(project,r.dialogId);if(!fresh(project,saved.scope)||find(project,r.fragmentId).fragment!==found.fragment)throw fail('KNOWLEDGE_FRAGMENT_UNAVAILABLE','Fragment invalidated');
    const key=draftKey(project,r.dialogId),d=drafts.get(key)??{projectId:project,entries:[]};entry=d.entries.find(e=>e.fragment.fragmentId===r.fragmentId);
    if(!entry){if(d.entries.length>=16)throw fail('KNOWLEDGE_LIMIT','At most 16 draft fragments');entry={attachmentId:randomUUID(),fragment:structuredClone(found.fragment),scope:structuredClone(found.scope)};d.entries.push(entry);drafts.set(key,d)}
   });
  }).catch(error=>scopeError(project,error));
  dialog(project,r.dialogId);prune(project);return draft(project,r.dialogId);
 }
 // Trusted host-only API for send. NEVER append excerpts/citations to prompt or
 // trust renderer attachment lists. Call during the real run with its Files broker.
 // The returned single-use synchronous continuation wraps provider dispatch; it
 // revalidates exact sources/epochs/dialog after async consent and before use.
 async function prepareDraft(project,dialogId,files){
  const view=draft(project,dialogId),ids=view.attachments.map(a=>a.attachmentId),entries=[...(drafts.get(draftKey(project,dialogId))?.entries??[])];
  const use=await files.prepareSources(entries.map(e=>descriptor(e.fragment))).catch(error=>scopeError(project,error));let used=false;
  return callback=>{
   if(used)throw fail('KNOWLEDGE_CONTEXT_REPLAY','Draft context lease already used');used=true;
   try{return use(()=>{dialog(project,dialogId);prune(project);const current=drafts.get(draftKey(project,dialogId))?.entries??[];
    if(!isDeepStrictEqual(current.map(e=>e.attachmentId),ids)||entries.some(e=>!fresh(project,e.scope)))throw fail('KNOWLEDGE_DRAFT_REVOKED','Draft changed or revoked before dispatch');
    return callback(entries.map(e=>({...structuredClone(e.fragment),attachmentId:e.attachmentId})));
   })}catch(error){return scopeError(project,error)}
  };
 }
 async function execute(project,input){
  const r=validateKnowledgeRequest(input);selected(project);
  switch(r.operation){
   case 'list':return list(project);
   case 'create':case 'update':return save(project,r);
   case 'remove':{const c=collection(project,r.id);if(c.revision!==r.revision)throw fail('STALE_KNOWLEDGE_REVISION','Collection changed');store.db.prepare('delete from stage4_knowledge_collections where id=? and project=?').run(c.id,project);invalidateCollection(project,c.id,'COLLECTION_REMOVED');changed();return {removed:true,id:c.id}}
   case 'rebuild':return rebuild(project,r);
   case 'search':return search(project,r);
   case 'attach':return attach(project,r);
   case 'draft':return draft(project,r.dialogId);
   case 'detach':{dialog(project,r.dialogId);const d=drafts.get(draftKey(project,r.dialogId));if(d)d.entries=d.entries.filter(e=>e.attachmentId!==r.attachmentId);changed();return draft(project,r.dialogId)}
  }
 }
 return Object.freeze({execute,list,invalidate,prepareDraft,draft,consumeDraft(project,dialogId){drafts.delete(draftKey(project,dialogId))},stop(){stopped=true;for(const job of jobs.values())job.cancelled=true;indexes.clear();drafts.clear()}});
}

// bind MUST be main.bind (trusted sender/mainFrame/canonical URL + scheduler
// AsyncLocalStorage scope), never raw ipcMain.handle. No authority from payload.
export function registerStage4Knowledge({bind,service,currentProject,selected,withSender=(_e,use)=>use()}){
 bind('knowledge',async(e,...args)=>{if(args.length!==1)throw fail('INVALID_KNOWLEDGE_REQUEST','One request required');validateKnowledgeRequest(args[0]);const project=currentProject();selected(project);return withSender(e,async()=>({ok:true,result:await service.execute(project,args[0])}))});
}

// Concrete production host. Only native trusted approve(event,preview,signal)
// and main.bind are supplied by main; all reads use the existing Core service.
export function createStage4KnowledgeHost({store,scheduler,bind,selected,approve,refresh=()=>{},isQuitting=()=>false,filesOptions={}}){
 if(typeof approve!=='function')throw Error('Trusted native approval required');
 const senders=new AsyncLocalStorage(),currentProject=()=>store.state().folder;
 const withFiles=async(project,purpose,use)=>{
  const event=senders.getStore();if(!event||isQuitting()||currentProject()!==project)throw fail('KNOWLEDGE_PROJECT_CHANGED','Trusted current request required');selected(project);
  const id=store.begin(purpose,'Core knowledge v1','',project),ac=new AbortController();scheduler.activate({id,ac});refresh();
  try{
   await scheduler.start([{key:'knowledge:'+project,mode:'exclusive'}]);
   if(currentProject()!==project)throw fail('KNOWLEDGE_PROJECT_CHANGED','Project selection changed');
   const snapshot=makeRun({runId:id,projectId:project,model:'Core knowledge v1',connectionId:'files',...scheduler.epochs()});store.record(id,'v1:Run',JSON.stringify(snapshot));
   const broker=createToolBroker({snapshot,currentEpochs:()=>({...store.epochs(project)}),policy:()=>store.policy(project),signal:ac.signal,journal:m=>store.record(id,'v1:'+m.kind,JSON.stringify(m)),approve:async preview=>{
    store.update(id,'Ожидает подтверждения',preview.resource);refresh();const accepted=await approve(event,preview,ac.signal);
    if(isQuitting()||currentProject()!==project||ac.signal.aborted)return false;return accepted===true;
   }});
   const files=createFilesService({...filesOptions,broker,projectId:project,projectContext:()=>store.project(project),currentEpochs:()=>({...store.epochs(project)}),signal:ac.signal});
   const check=()=>{scheduler.fresh();if(currentProject()!==project)throw fail('KNOWLEDGE_PROJECT_CHANGED','Project selection changed')};
   const result=await use(files,check);check();store.update(id,'Завершено','Local knowledge; no provider request');return result;
  }catch(error){store.update(id,['CANCELLED','STALE_SCOPE','STALE_EPOCH','KNOWLEDGE_PROJECT_CHANGED'].includes(error.code)?'Остановлено':['POLICY_DENIED','APPROVAL_DENIED','SOURCE_REVOKED'].includes(error.code)?'Отклонено':'Ошибка',error.code??'KNOWLEDGE_FAILED');throw error}
  finally{scheduler.finish();refresh()}
 };
 const service=createStage4Knowledge({store,withFiles,currentProject,changed:refresh});
 registerStage4Knowledge({bind,service,currentProject,selected,withSender:(e,use)=>senders.run(e,use)});return service;
}
