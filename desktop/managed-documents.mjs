// B041: SQLite is the canonical text store. No external file is a managed head.
// This host-only service is not exposed to AI tools. All writes require explicit
// native review, even under an allow rule. The receipt and bytes commit together.
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import bindings from '../core/bindings.cjs';
import {effectivePermission} from '../core/broker.mjs';
import {fail} from '../core/files.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex'),json=JSON.stringify;
const check=(x,c)=>{if(!x)throw fail(c,c)};
export function createManagedDocuments({store,clock,context,rawDoc,version,draft,drafts,writeDraft,metadata,onCommitted=()=>{}}){
 const db=store.db;
 db.exec(`CREATE TABLE IF NOT EXISTS stage4_managed_text(version TEXT PRIMARY KEY,document TEXT NOT NULL,project TEXT NOT NULL,text TEXT NOT NULL,receipt TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS stage4_managed_commands(project TEXT NOT NULL,id TEXT NOT NULL,digest TEXT NOT NULL,document TEXT NOT NULL,version TEXT NOT NULL,PRIMARY KEY(project,id));`);
 const resource=(p,id)=>path.join(p,'.vardo-managed',id); // policy identity only; never opened as a file
 function access(p,d,write=false){
  const c=context(p),root=c.roots.find(r=>r.folder===p&&r.enabled);check(root,'SOURCE_REVOKED');
  try{bindings.verifyRoot(root)}catch{throw fail('SOURCE_REVOKED','Project root identity changed')}
  for(const s of d.lineage??[]){
   const r=c.roots.find(r=>r.folder===s.rootId&&r.enabled);check(r,'SOURCE_REVOKED');
   try{bindings.verifyRoot(r)}catch{throw fail('SOURCE_REVOKED','Source root identity changed')}
   check(!c.sources.some(x=>x.root===s.rootId&&x.file===s.path&&!x.enabled),'SOURCE_REVOKED');
   if(s.sourceId)check(c.sources.some(x=>x.id===s.sourceId&&x.enabled&&x.root===s.rootId&&x.file===s.path),'SOURCE_REVOKED');
   check(effectivePermission({projectId:p,tool:s.document?'files_extract_document':s.readTool==='files_read'?'files_read':'files_read_text',resource:path.join(s.rootId,s.path),policy:store.policy(p)})!=='deny','SOURCE_REVOKED');
  }
  for(const tool of ['managed_document_read',...(write?['managed_document_write']:[])])check(effectivePermission({projectId:p,tool,resource:resource(p,d.id),policy:store.policy(p)})!=='deny','POLICY_DENIED');
 }
 function bytes(p,d,v){
  const row=db.prepare('select text,receipt from stage4_managed_text where project=? and document=? and version=?').get(p,d.id,v.id);
  check(row&&sha(row.text)===v.sha256,'MANAGED_INTEGRITY');const receipt=JSON.parse(row.receipt);
  check(receipt.kind==='ManagedDocumentReceipt'&&receipt.version===1&&receipt.projectId===p&&receipt.documentId===d.id&&receipt.versionId===v.id&&receipt.sha256===v.sha256&&receipt.runId===v.creatorRunId&&receipt.parentVersionId===v.parentVersionId,'MANAGED_INTEGRITY');
  const event=db.prepare("select 1 from events e join runs r on r.id=e.run where e.run=? and r.folder=? and e.type='managed:Receipt' and e.detail=?").get(v.creatorRunId,p,row.receipt);check(event,'MANAGED_INTEGRITY');return {text:row.text,receipt};
 }
 function result(p,d,v,reused=false){access(p,d);return {ok:true,document:metadata(p,d.id),version:v,receipt:bytes(p,d,v).receipt,reused,epochs:store.epochs(p)}}
 async function execute(p,r,io,d){
  const {fresh=()=>{},approve,files,artifacts,runId}=io;fresh();
  if(d)access(p,d,['save','draft','discard'].includes(r.operation));
  if(['open','compare','drafts'].includes(r.operation)){
   if(effectivePermission({projectId:p,tool:'managed_document_read',resource:resource(p,d.id),policy:store.policy(p)})==='ask'){
    check(typeof approve==='function','APPROVAL_REQUIRED');
    check(await approve(Object.freeze({purpose:'Прочитать внутренний управляемый документ',projectId:p,documentId:d.id,operation:r.operation,versionId:r.versionId??d.headVersionId,draftId:r.draftId??null}))===true,'APPROVAL_DENIED');
   }
   fresh();access(p,d);check(rawDoc(p,d.id)?.headVersionId===d.headVersionId,'VERSION_CONFLICT');
  }
  if(r.operation==='drafts')return {ok:true,drafts:drafts(p,d),epochs:store.epochs(p)};
  if(r.operation==='open'){const v=version(p,d,r.versionId),value=bytes(p,d,v);return {...result(p,d,v),text:value.text}}
  if(r.operation==='compare'){
   const dr=draft(p,d,r.draftId),head=version(p,d,d.headVersionId),base=version(p,d,dr.baseVersionId);
   return {ok:true,draft:dr,currentVersion:head,currentText:bytes(p,d,head).text,baseVersion:base,baseText:bytes(p,d,base).text,different:sha(dr.text)!==head.sha256,epochs:store.epochs(p)};
  }
  check(typeof approve==='function'&&typeof runId==='string','DOCUMENT_HOST_REQUIRED');
  let body,parent=null,dr=null,base=d,commandId,digest;
  if(r.operation==='save'){
   dr=draft(p,d,r.draftId);commandId='draft:'+dr.id+':'+r.revision;
   if(dr.state==='saved'){check(dr.revision===r.revision+1,'DRAFT_CONFLICT');return result(p,d,version(p,d,dr.committedVersionId),true)}
   check(dr.revision===r.revision,'DRAFT_CONFLICT');check(['editing','conflict'].includes(dr.state),'DRAFT_CONFLICT');
   if(d.headVersionId!==dr.baseVersionId){writeDraft({...dr,state:'conflict'});return {ok:false,code:'VERSION_CONFLICT',draft:dr,document:metadata(p,d.id)}}
   parent=version(p,d,dr.baseVersionId);body=dr.text;
  }else{
   commandId=r.requestId;digest=sha(json(r));
   const prior=db.prepare('select * from stage4_managed_commands where project=? and id=?').get(p,commandId);
   if(prior){check(prior.digest===digest,'REQUEST_CONFLICT');const doc=rawDoc(p,prior.document);return result(p,doc,version(p,doc,prior.version),true)}
   let lineage=[],source=null,title=r.title,bounds={completeness:'not_applicable',warnings:[],truncated:false};
   if(r.operation==='importManaged'){
    const found=context(p).sources.find(s=>s.root===r.rootId&&s.file===r.path&&s.enabled);
    source={rootId:r.rootId,path:r.path,revision:r.expectedRevision,...(found?{sourceId:found.id}:{})};
    const provisional={id:r.requestId,lineage:[source]};access(p,provisional,true);
    const read=await files.execute({operation:'read_text',rootId:r.rootId,path:r.path});fresh();access(p,provisional,true);
    check(read.sha256===r.expectedRevision,'REVISION_CONFLICT');body=read.text;title=path.basename(r.path);lineage=[source];
    const registered=db.prepare("select e.run,e.detail from events e join runs r on r.id=e.run where r.folder=? and e.type='artifact:Artifact' and json_extract(e.detail,'$.path')=? order by e.seq desc limit 1").get(p,path.join(r.rootId,r.path));
    if(registered){
     const a=JSON.parse(registered.detail),verified=artifacts.get(registered.run,a.id);
     check(verified.sha256===read.sha256,'ARTIFACT_CHANGED');
     check(!verified.memoryLineage?.length&&!db.prepare("select 1 from events where run=? and type='memory:LiveMemoryReceipt' limit 1").get(registered.run),'MEMORY_UNVERIFIED');
     await artifacts.open(registered.run,a.id,files);fresh();lineage=[source,...verified.lineage];bounds={completeness:verified.completeness,warnings:verified.warnings,truncated:verified.truncated};
    }
   }else body=r.text;
   base={id:r.requestId,projectId:p,title,kind:'managed',storage:'sqlite-v1',source,lineage,...bounds,headVersionId:null,created:clock()};
  }
  access(p,base,true);const before=parent?bytes(p,d,parent).text:null,versionId=randomUUID();
  const exact={operation:r.operation,projectId:p,documentId:base.id,commandId,baseVersionId:parent?.id??null,baseSHA256:parent?.sha256??null,sha256:sha(body),draftRevision:dr?.revision??null};
  const actionDigest=sha(json(exact));
  const guard=()=>{
   fresh();access(p,base,true);
   if(d){check(rawDoc(p,d.id)?.headVersionId===parent.id,'VERSION_CONFLICT');const latest=draft(p,d,dr.id);check(latest.revision===dr.revision&&latest.text===body&&latest.baseVersionId===parent.id&&['editing','conflict'].includes(latest.state),'DRAFT_CONFLICT');}
  };
  guard();store.record(runId,'managed:Action',json({...exact,actionDigest}));
  const eventType=parent?'managed_version':'managed_created';
  const eventRules=()=>db.prepare("select 1 from sqlite_schema where type='table' and name='managed_event_rules'").get()?db.prepare('select id,revision from managed_event_rules where projectId=? and type=? and enabled=1 order by id').all(p,eventType):[];
  const reviewedRules=Object.freeze(eventRules().map(Object.freeze));
  const boundary='Обычные файлы и опубликованные копии не изменяются. Само сохранение локальное, без AI. '+(reviewedRules.length?'После успешного сохранения событие может запустить отдельно включённый сценарий S09 с его выбранным источником и маршрутом. Его чтение, передача AI и запись подчиняются независимым правам и согласиям. Текст, черновик и история этого документа не передаются событием.':'Подходящих включённых событийных правил нет: AI этим действием не вызывается.');
  const accepted=await approve(Object.freeze({...exact,actionDigest,kind:'ManagedDocumentAction',purpose:parent?'Применить редакцию к управляемому документу':'Создать управляемый документ во внутреннем хранилище',boundary,eventRules:reviewedRules,before,after:body}));
  if(accepted!==true){store.record(runId,'managed:Denied',json({...exact,actionDigest}));throw fail('APPROVAL_DENIED','Managed document change was not approved')}
  guard();
  check(json(eventRules())===json(reviewedRules),'EVENT_RULES_CHANGED');
  const v={id:versionId,documentId:base.id,projectId:p,ordinal:(parent?.ordinal??0)+1,parentVersionId:parent?.id??null,creatorRunId:runId,storage:'sqlite-v1',sha256:sha(body),created:clock()};
  const receipt={kind:'ManagedDocumentReceipt',version:1,receiptId:randomUUID(),runId,projectId:p,documentId:base.id,versionId,parentVersionId:v.parentVersionId,baseSHA256:parent?.sha256??null,sha256:v.sha256,commandId,actionDigest,outcome:'succeeded',created:clock()};
  store.transaction(()=>{
   guard();
   check(json(eventRules())===json(reviewedRules),'EVENT_RULES_CHANGED');
   check(!db.prepare('select 1 from stage4_managed_commands where project=? and id=?').get(p,commandId),'REQUEST_CONFLICT');
   db.prepare('insert into stage4_document_versions values(?,?,?,?,?)').run(v.id,base.id,p,v.ordinal,json(v));
   db.prepare('insert into stage4_managed_text values(?,?,?,?,?)').run(v.id,base.id,p,body,json(receipt));
   const next={...base,headVersionId:v.id};
   if(d){const changed=db.prepare("update stage4_documents set payload=? where project=? and id=? and json_extract(payload,'$.headVersionId')=?").run(json(next),p,d.id,parent.id);check(changed.changes===1,'VERSION_CONFLICT')}
   else db.prepare('insert into stage4_documents values(?,?,?)').run(base.id,p,json(next));
   if(dr)writeDraft({...dr,revision:dr.revision+1,state:'saved',committedVersionId:v.id,updated:clock()});
   db.prepare('insert into stage4_managed_commands values(?,?,?,?,?)').run(p,commandId,digest??actionDigest,base.id,v.id);
   store.record(runId,'managed:Receipt',json(receipt));
   check(db.prepare("update runs set status='Завершено',result=? where id=? and folder=?").run('Управляемый документ · версия '+v.ordinal,runId,p).changes===1,'DOCUMENT_RUN_SCOPE');
  });
  // Wakeup only: receipt/outbox have committed; notification is not authority.
  try{onCommitted()}catch{}
  return result(p,rawDoc(p,base.id),v);
 }
 return {access,execute};
}
