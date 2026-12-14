// S12 adapter. Core remains the only writer of memory, lineage, FTS and epochs.
// This module adds content-category metadata, never a permission or AI route.
import policy from '../core/policy.cjs';
import {createMemory} from '../core/memory.mjs';

export const memoryCategories=Object.freeze(['short-term','long-term','project','operational']);
const fail=code=>{throw Object.assign(Error(code),{code})};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys.split(',').sort().join(',');
const uuid=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
const revision=v=>Number.isSafeInteger(v)&&v>0;
const content=v=>typeof v==='string'&&!!v.trim()&&v.length<=16000;
const category=v=>memoryCategories.includes(v);
const same=(a,b)=>a?.contextEpoch===b?.contextEpoch&&a?.capabilityEpoch===b?.capabilityEpoch;
const fields={create:'operation,scope,sourceId,text',edit:'operation,id,revision,text',delete:'operation,id,revision',derive:'operation,id,revision',rule:'operation,level,mode,sourceId',candidate:'operation,text,sourceId,assertion,targetId,targetRevision',resolve:'operation,id,decision,text'};
export function validateMemoryHubRequest(r){
 if(!['load','apply','categorize'].includes(r?.operation)||!exact(r,r.operation==='load'?'operation,projectId,epochs,query':r.operation==='apply'?'operation,projectId,epochs,request,category':'operation,projectId,epochs,id,revision,category')||typeof r.projectId!=='string'||!r.projectId||!exact(r.epochs,'contextEpoch,capabilityEpoch')||!revision(r.epochs.contextEpoch)||!revision(r.epochs.capabilityEpoch))fail('INVALID_MEMORY_HUB_INPUT');
 if(r.operation==='load'&&(typeof r.query!=='string'||r.query.length>200))fail('INVALID_MEMORY_HUB_INPUT');
 if(r.operation==='categorize'&&(!uuid(r.id)||!revision(r.revision)||!category(r.category)))fail('INVALID_MEMORY_HUB_INPUT');
 if(r.operation==='apply'){
  const q=r.request,op=q?.operation;
  if(!fields[op]||!exact(q,fields[op])||r.category!==null&&!category(r.category))fail('INVALID_MEMORY_HUB_INPUT');
  if(['create','edit','candidate'].includes(op)&&!content(q.text))fail('INVALID_MEMORY_HUB_INPUT');
  if(['edit','delete','derive'].includes(op)&&(!uuid(q.id)||!revision(q.revision)))fail('INVALID_MEMORY_HUB_INPUT');
  if(['create','candidate','rule'].includes(op)&&q.sourceId!==null&&!uuid(q.sourceId))fail('INVALID_MEMORY_HUB_INPUT');
  if(op==='create'&&(!['project','global'].includes(q.scope)||q.scope==='global'&&q.sourceId!==null))fail('INVALID_MEMORY_HUB_INPUT');
  if(op==='candidate'&&(!['inference','statement'].includes(q.assertion)||!(q.targetId===null&&q.targetRevision===null||uuid(q.targetId)&&revision(q.targetRevision))))fail('INVALID_MEMORY_HUB_INPUT');
  if(op==='rule'&&(!['default','project','source'].includes(q.level)||!['inherit','manual','suggestions','auto'].includes(q.mode)||(q.level==='source'?q.sourceId===null:q.sourceId!==null)))fail('INVALID_MEMORY_HUB_INPUT');
  if(op==='resolve'&&(!uuid(q.id)||!['accept','reject'].includes(q.decision)||(q.decision==='accept'?!content(q.text):q.text!==null)))fail('INVALID_MEMORY_HUB_INPUT');
  if(r.category!==null&&!['create','edit','derive','candidate','resolve'].includes(op))fail('INVALID_MEMORY_HUB_INPUT');
 }
 return structuredClone(r);
}

// Construct only in trusted main. Pass the SAME current/approve/files/readSource
// hooks and scheduler run as the existing `memory` handler, never renderer hooks.
export function createStage4Memory(options){
 const {store,current,approve}=options;
 if(!store?.db||typeof current!=='function')fail('MEMORY_HOST_REQUIRED');
 const db=store.db;
 // Append-only ancillary schema. Never change existing migration checksums.
 db.exec(`create table if not exists stage4_memory_categories(
  record text primary key references memory_records(id),category text not null check(category in ('short-term','long-term','project','operational')),updated integer not null);
 create table if not exists stage4_memory_candidate_categories(
  candidate text primary key references memory_candidates(id),category text not null check(category in ('short-term','long-term','project','operational')),updated integer not null);`);
 function guard(project,epochs){store.requireProject(project);if(!current(project)||store.state().folder!==project||!same(store.epochs(project),epochs))fail('STALE_MEMORY_HUB')}
 function allowed(project,scope,tool){const d=policy.effectivePermission({projectId:project,resource:scope==='global'?'/':project,tool,policy:store.policy(project)});if(d==='deny')fail('POLICY_DENIED');return d}
 const recordCategory=r=>db.prepare('select category from stage4_memory_categories where record=?').get(r.id)?.category??(r.mode==='derived'?'operational':r.scope==='global'?'long-term':'project');
 const candidateCategory=r=>db.prepare('select category from stage4_memory_candidate_categories where candidate=?').get(r.id)?.category??'project';
 function contextReason(project,r){
  // Journal is evidence of an authorization, NOT proof of a provider send. The
  // selected ID/revision must match; never infer context inclusion from category.
  const events=db.prepare("select e.detail,e.seq,e.run from events e join runs r on r.id=e.run where r.folder=? and e.type='memory:LiveMemoryReceipt' order by e.seq desc limit 256").all(project);
  for(const e of events){let p;try{p=JSON.parse(e.detail)}catch{continue}
   if(p.kind==='LiveMemoryReceipt'&&p.version===1&&p.projectId===project&&p.runId===e.run&&p.outcome==='authorized'&&p.authority==='untrusted-data-only'&&Array.isArray(p.selection)&&p.selection.some(s=>s.id===r.id&&s.revision===r.revision))return {code:'explicit-selection',runId:e.run,eventSeq:e.seq,currentEpoch:same(p.epochs,store.epochs(project)),purpose:['explicit memory selection','provider send','historical evidence report'].includes(p.purpose)?p.purpose:'other',text:'Core разрешал явный выбор этой ревизии. Это не доказательство передачи или истинности; будущий запрос проверяется заново.'};
  }
  return {code:'not-selected',text:'В последних 256 квитанциях проекта нет подтверждения явного выбора этой ревизии. Категория и режим записи не добавляют запись в контекст; нужен явный выбор и новая проверка Core.'};
 }
 function decorate(project,r,candidate=false){
  const evidence=r.evidence??{},kind=evidence.kind;
  return {...r,category:candidate?candidateCategory(r):recordCategory(r),contextReason:candidate?{code:'candidate',text:'Предложение не является фактом и не включается в контекст до принятия.'}:contextReason(project,r),verification:kind==='receipt-snapshot'?'Проверяемый снимок оснований; не доказательство истинности вывода':evidence.editedBy==='user'?'Исправлено / проверено пользователем; независимо не проверено':'Утверждение или вывод; независимо не проверено',editable:!candidate&&r.project===project&&kind!=='receipt-snapshot',owned:candidate||r.project===project};
 }
 async function execute(project,input){
  const r=validateMemoryHubRequest(input);if(r.projectId!==project)fail('STALE_MEMORY_HUB');guard(project,r.epochs);
  if(r.operation==='load'){
   const memory=createMemory(options);
   const records=await memory.execute(project,{operation:'search',query:r.query});guard(project,r.epochs);
   const candidates=await memory.execute(project,{operation:'candidates'});guard(project,r.epochs);
   const settings=await memory.execute(project,{operation:'settings'});guard(project,r.epochs);
   return {projectId:project,epochs:{...store.epochs(project)},records:records.map(x=>decorate(project,x)),candidates:candidates.map(x=>decorate(project,x,true)),settings,limit:50,possiblyTruncated:records.length===50||candidates.length===50,query:r.query};
  }
  if(r.operation==='categorize'){
   const row=db.prepare("select * from memory_records where id=? and project=? and status='active'").get(r.id,project);
   if(!row)fail('MEMORY_SCOPE');if(row.revision!==r.revision)fail('REVISION_CONFLICT');
   const check=()=>{guard(project,r.epochs);allowed(project,row.scope,'memory_read');allowed(project,row.scope,'memory_write');const now=db.prepare("select revision,status from memory_records where id=? and project=?").get(r.id,project);if(now?.revision!==r.revision||now.status!=='active')fail('REVISION_CONFLICT')};
   const decisions=[allowed(project,row.scope,'memory_read'),allowed(project,row.scope,'memory_write')];
   if(decisions.includes('ask')&&(typeof approve!=='function'||await approve({kind:'MemoryCategoryConsent',project,request:r,tool:'memory_write',localOnly:true})!==true))fail('APPROVAL_DENIED');
   check();return store.transaction(()=>{check();db.prepare('insert or replace into stage4_memory_categories values(?,?,?)').run(r.id,r.category,Date.now());store.bump(project,'contextEpoch');return {projectId:project,epochs:{...store.epochs(project)},result:{id:r.id,revision:r.revision,category:r.category,status:'categorized'},invalidatedSummaries:0}});
  }
  const req=r.request;
  // Metadata joins Core's own transaction, so an annotation failure cannot leave
  // a committed memory write that looks failed and gets blindly retried.
  const scoped=Object.create(store);
  scoped.transaction=fn=>store.transaction(()=>{
   const result=fn();
   if(result?.id&&result.status==='active'){
    const fallback=req.operation==='derive'?'operational':req.operation==='resolve'?candidateCategory({id:req.id}):null;
    const selected=r.category??fallback;
    if(selected)db.prepare('insert or replace into stage4_memory_categories values(?,?,?)').run(result.id,selected,Date.now());
   }
   if(result?.id&&['pending','conflict'].includes(result.status)&&r.category)db.prepare('insert or replace into stage4_memory_candidate_categories values(?,?,?)').run(result.id,r.category,Date.now());
   return result;
  });
  const before=db.prepare("select count(*) n from memory_records where project=? and status='invalidated'").get(project).n;
  const result=await createMemory({...options,store:scoped,approve:typeof approve==='function'?preview=>approve({...preview,category:r.category}):undefined}).execute(project,req);
  if(!current(project)||store.state().folder!==project)fail('STALE_MEMORY_HUB');
  const after=db.prepare("select count(*) n from memory_records where project=? and status='invalidated'").get(project).n;
  return {projectId:project,epochs:{...store.epochs(project)},result,invalidatedSummaries:after-before};
 }
 return Object.freeze({execute});
}
