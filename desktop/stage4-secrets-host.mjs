// S16 main-process adapter. No plaintext IPC API; reuse the native MCP importer.
import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash,randomUUID} from 'node:crypto';
import {attachMCPAuth} from './mcp-auth.mjs';
import {validateMCPConnection} from '../core/mcp.mjs';

const fail=code=>Object.assign(Error(code),{code});
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join()===keys.sort().join();
const safeCodes=new Set(['INVALID_INPUT','INVALID_CONNECTION','INVALID_ENDPOINT','UNSUPPORTED_PROTOCOL','APPROVAL_DENIED','CANCELLED','STALE_SCOPE','SECRETS_BUSY','SECRETS_EXPIRED','SECRETS_NOT_FOUND','SECRETS_STALE_REVISION','SECRETS_CLIPBOARD_UNAVAILABLE','SECRETS_CLOSED','MCP_INVALID_CREDENTIAL','MCP_INVALID_CREDENTIAL_FILE','MCP_CREDENTIAL_LIMIT','MCP_CREDENTIAL_DENIED','MCP_SECRET_BACKEND_UNAVAILABLE','MCP_CREDENTIAL_IMPORT_FAILED']);
const codeOf=e=>safeCodes.has(e?.code)?e.code:'SECRETS_FAILED';
const freeze=x=>{if(x&&typeof x==='object'){Object.freeze(x);for(const v of Object.values(x))freeze(v)}return x};
const fingerprint=x=>JSON.stringify(x);
const digest=x=>createHash('sha256').update(fingerprint(x)).digest('hex');

/** bind MUST be main.cjs's sender/main-frame gated, scheduler.scoped binder.
 * Call INSTEAD OF attachMCPAuth, once. OAuth handlers are preserved. The same
 * original MCPCredentials must also supply MCPService.authorization.
 */
export function registerStage4Secrets({bind,scheduler,store,selected,secrets,credentials,oauth,mcp,dialog,approval,main,windowFor=()=>main,refresh=()=>{},beginRun,isQuitting=()=>false,clipboard,now=()=>Date.now(),ttlMs=60000}){
 const entries=new Map(),pending=new Map(),reviews=new Set(),versions=new Map(),contexts=new AsyncLocalStorage(),legacy={};
 const selectedFolder=store.db?()=>store.db.prepare('select folder from selection where id=1').get()?.folder??null:()=>store.state().folder;
 let closed=false,selection=selectedFolder(),selectionRevision=0;
 function reconcileContext(){const next=selectedFolder();if(next!==selection){selection=next;selectionRevision++;for(const op of [...pending.values(),...reviews])op.ac.abort()}}
 function invalidateSender(sender){for(const op of [...pending.values(),...reviews])if(op.sender===sender)op.ac.abort()}
 const version=p=>versions.get(p)??0;
 const bump=p=>versions.set(p,version(p)+1);
 function project(){reconcileContext();const p=scheduler.project();if(typeof p!=='string'||!p)throw fail('STALE_SCOPE');selected(p);if(selectedFolder()!==p)throw fail('STALE_SCOPE');return p}
 function snapshot(p){return fingerprint(store.epochs(p))}
 function row(e){return {id:e.id,revision:e.revision,name:e.name,mask:'••••••••',scope:'project',projectId:e.project,status:e.status,credentialRef:e.status==='active'?e.ref:null,binding:{type:'bearer',transport:e.config.transport,url:e.config.url,protocolVersion:e.config.protocolVersion},storage:'os-backed-session',createdAt:e.createdAt,updatedAt:e.updatedAt}}
 function lookup(p,id,revision){const e=entries.get(id);if(!e||e.project!==p||e.status!=='active')throw fail('SECRETS_NOT_FOUND');if(!Number.isSafeInteger(revision)||revision!==e.revision)throw fail('SECRETS_STALE_REVISION');return e}
 function scope(p,epoch,signal,selectionBound=selectionRevision){reconcileContext();if(closed)throw fail('SECRETS_CLOSED');if(selectionBound!==selectionRevision)throw fail('STALE_SCOPE');if(isQuitting()||signal?.aborted)throw fail('CANCELLED');if(scheduler.project()!==p||selectedFolder()!==p||snapshot(p)!==epoch)throw fail('STALE_SCOPE');try{selected(p)}catch{throw fail('STALE_SCOPE')}}
 function receipt(operation,e){return {id:randomUUID(),operation,secretId:e.id,revision:e.revision,outcome:'succeeded',at:now()}}
 function validate(request){
  if(!request||typeof request.operation!=='string')throw fail('INVALID_INPUT');
  const keys={list:['operation'],import:['operation','name','configuration'],replace:['operation','id','revision'],revoke:['operation','id','revision'],copyReference:['operation','id','revision'],cancel:['operation']}[request.operation];
  if(!keys||!exact(request,keys))throw fail('INVALID_INPUT');
  if(['replace','revoke','copyReference'].includes(request.operation)&&(typeof request.id!=='string'||!Number.isSafeInteger(request.revision)||request.revision<1))throw fail('INVALID_INPUT');
  if(request.operation==='import'){
   if(typeof request.name!=='string'||request.name.trim()!==request.name||request.name.length<1||request.name.length>80||/[\u0000-\u001f\u007f]/.test(request.name))throw fail('INVALID_INPUT');
   // Validate BEFORE any picker, approval, read, or secret backend access.
   const config=validateMCPConnection(request.configuration);if(config.auth?.type!=='bearer'||config.auth.credentialRef!=='pending')throw fail('INVALID_CONNECTION');
   return freeze({...structuredClone(request),configuration:config});
  }
  return freeze(structuredClone(request));
 }
 function revokeEntry(e){credentials.revoke(e.project,e.ref);e.status='revoked';e.revision++;e.updatedAt=now();bump(e.project);mcp.revokeCredential(e.project,e.ref)}
 const wrappedCredentials={
  async importToken(p,config,token){
   const op=contexts.getStore();if(!op||op.project!==p||fingerprint(config)!==fingerprint(op.config))throw fail('MCP_CREDENTIAL_DENIED');op.fresh();
   // Token is the exact snapshot read by attachMCPAuth after O_NOFOLLOW/fstat.
   // Neither it nor a token hash is included in a dialog, receipt or registry.
   const approved=await approval(op.window,{type:'warning',title:'Секреты · точный импорт',message:op.old?'Заменить выбранную ссылку новым секретом?':'Сохранить выбранный секрет?',detail:JSON.stringify(op.action,null,2)+'\nИсточник: '+op.file+'\nЗначение скрыто. Сохраняется уже прочитанный снимок файла. Исходный файл остаётся на диске. Хранение зашифровано только до выхода; права MCP выдаются отдельно.',buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:op.ac.signal});
   op.fresh();if(approved?.response!==1){op.failure='APPROVAL_DENIED';throw fail('APPROVAL_DENIED')}
   let ref;
   try{ref=await credentials.importToken(p,config,token);op.fresh();return ref}
   catch(error){if(ref)credentials.revoke(p,ref);throw error}
  },
  revoke:(p,ref)=>credentials.revoke(p,ref)
 };
 // Existing attachMCPAuth remains the ONLY trusted file open/read path.
 attachMCPAuth({bind:(key,handler)=>{legacy[key]=handler},scheduler,store,credentials:wrappedCredentials,oauth,mcp,
  selected:p=>{selected(p);contexts.getStore()?.fresh()},
  dialog:{showOpenDialog:async(_parent,options)=>{const op=contexts.getStore();op.fresh();const answer=await dialog.showOpenDialog(op.window,options);op.fresh();op.file=answer.filePaths?.[0]??'';return answer}},
  approval:async(parent,options)=>{const op=contexts.getStore();if(!op)return approval(parent,options);op.fresh();const answer=await approval(op.window,{...options,signal:op.ac.signal,detail:options.detail+'\n\nТочное действие S16:\n'+JSON.stringify(op.action,null,2)});op.fresh();return answer},main,refresh,beginRun});

 async function importSecret(event,p,request,old){
  if(pending.has(p))throw fail('SECRETS_BUSY');
  const epoch=snapshot(p),revision=version(p),selectionBound=selectionRevision,ac=new AbortController(),parentSignal=scheduler.current?.()?.ac?.signal;
  const expiresAt=now()+ttlMs,config=old?freeze({...structuredClone(old.config),auth:{type:'bearer',credentialRef:'pending'}}):request.configuration;
  const action=freeze({operation:old?'replace':'import',operationId:randomUUID(),projectId:p,name:old?.name??request.name,configuration:config,previous:old?{id:old.id,revision:old.revision,credentialRef:old.ref}:null,expiresAt});
  const op={project:p,sender:event.sender,config,old,action,ac,file:'',window:windowFor(event),fresh(){try{scope(p,epoch,ac.signal,selectionBound);if(event.sender.isDestroyed?.())throw fail('CANCELLED');if(now()>=expiresAt)throw fail('SECRETS_EXPIRED');if(version(p)!==revision)throw fail('STALE_SCOPE');if(old)lookup(p,action.previous.id,action.previous.revision)}catch(error){this.failure=codeOf(error);throw error}}};
  const abort=()=>ac.abort();parentSignal?.addEventListener('abort',abort,{once:true});if(parentSignal?.aborted)abort();
  pending.set(p,op);
  try{
   op.fresh();const result=await contexts.run(op,()=>legacy.mcpCredentialImport(event,config));
   if(!result.ok)throw fail(op.failure??result.code);
   const ref=result.configuration.auth.credentialRef;
   try{
    op.fresh();
    // All checks above and swap/revoke below are synchronous: two-window replies
    // cannot commit a second revision. A failed encryption never revokes old.
    if(old)revokeEntry(old);
    const e={id:old?.id??randomUUID(),revision:old?old.revision:1,name:action.name,project:p,config:result.configuration,ref,status:'active',createdAt:old?.createdAt??now(),updatedAt:now()};
    entries.set(e.id,e);bump(p);return {entry:row(e),configuration:result.configuration,receipt:{...receipt(action.operation,e),actionDigest:digest(action)}};
   }catch(error){credentials.revoke(p,ref);throw error}
  }finally{if(pending.get(p)===op)pending.delete(p);parentSignal?.removeEventListener('abort',abort)}
 }
 async function request(event,...args){
  try{
   if(args.length!==1)throw fail('INVALID_INPUT');const r=validate(args[0]),p=project(),epoch=snapshot(p),selectionBound=selectionRevision;scope(p,epoch,undefined,selectionBound);
   let result;
   if(r.operation==='list')result={projectId:p,entries:[...entries.values()].filter(e=>e.project===p).map(row),backend:secrets.status(),storage:'os-backed-session',pending:pending.has(p)};
   else if(r.operation==='cancel'){invalidateSender(event.sender);result={cancelled:true}}
   else if(r.operation==='import')result=await importSecret(event,p,r);
   else{
    const e=lookup(p,r.id,r.revision);
    if(r.operation==='replace')result=await importSecret(event,p,r,e);
    else if(r.operation==='copyReference'){
     if(typeof clipboard?.writeText!=='function')throw fail('SECRETS_CLIPBOARD_UNAVAILABLE');
     scope(p,epoch,undefined,selectionBound);lookup(p,r.id,r.revision);clipboard.writeText(e.ref);result={copied:true,reference:e.ref};
    }else{
     const expires=now()+ttlMs,action=freeze({operation:'revoke',id:e.id,revision:e.revision,credentialRef:e.ref,projectId:p,binding:row(e).binding}),review={project:p,sender:event.sender,ac:new AbortController()};
     reviews.add(review);
     try{
      const answer=await approval(windowFor(event),{type:'warning',title:'Секреты · отзыв',message:'Отозвать точную ссылку и отключить её MCP-соединения?',detail:JSON.stringify(action,null,2)+'\nИсходный файл и уже переданные внешнему сервису данные не удаляются.',buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:review.ac.signal});
      scope(p,epoch,review.ac.signal,selectionBound);if(event.sender.isDestroyed?.())throw fail('CANCELLED');if(now()>=expires)throw fail('SECRETS_EXPIRED');lookup(p,r.id,r.revision);if(answer?.response!==1)throw fail('APPROVAL_DENIED');revokeEntry(e);result={entry:row(e),receipt:receipt('revoke',e)};
     }finally{reviews.delete(review)}
    }
   }
   return {ok:true,result};
  }catch(error){return {ok:false,code:codeOf(error)}}
 }
 bind('secrets',async(event,...args)=>{const result=await request(event,...args);if(result.ok&&args[0]?.operation!=='list')refresh();return result});
 // Close legacy bypasses: Bearer import/revoke use exactly the same registry and
 // guards; callers still receive the original shape. OAuth is not an S16 entry.
 bind('mcpCredentialImport',async(event,...args)=>{
  if(args.length!==1)return {ok:false,code:'INVALID_INPUT'};
  const result=await request(event,{operation:'import',name:'MCP Bearer',configuration:args[0]});if(!result.ok)return result;refresh();return {ok:true,configuration:result.result.configuration};
 });
 bind('mcpCredentialRevoke',async(event,...args)=>{
  if(args.length!==1||typeof args[0]!=='string')return {ok:false,code:'INVALID_INPUT'};
  let p;try{p=project()}catch(error){return {ok:false,code:codeOf(error)}}
  if(oauth?.has(p,args[0]))return legacy.mcpCredentialRevoke(event,...args);
  const e=[...entries.values()].find(e=>e.project===p&&e.ref===args[0]&&e.status==='active');if(!e)return {ok:false,code:'SECRETS_NOT_FOUND'};
  const result=await request(event,{operation:'revoke',id:e.id,revision:e.revision});if(result.ok)refresh();return result;
 });
 bind('mcpOAuthAuthorize',legacy.mcpOAuthAuthorize);
 return {request,reconcileContext,invalidateSender,close(){closed=true;for(const op of [...pending.values(),...reviews])op.ac.abort();for(const e of entries.values())if(e.status==='active')revokeEntry(e);entries.clear()}};
}
