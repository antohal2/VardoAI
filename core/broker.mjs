import path from 'node:path';
import {channel} from './contracts.mjs';
import {createActionGrant} from './action-grant.mjs';
import {fail,checkCancelled} from './files.mjs';
import policyModule from './policy.cjs';
export const effectivePermission=policyModule.effectivePermission;
// Trusted Core owns this instance. Never expose it or grant objects to renderer,
// providers or workers. The registered filesystem effects remain application scope,
// not an OS sandbox for arbitrary executable code.
export function createToolBroker({snapshot,currentEpochs,policy=()=>({mode:'rules',rules:[]}),signal,journal=()=>{},approve,clock,ttl,singleSearch=false}){
 const gate=channel(snapshot,currentEpochs),actions=new WeakMap(),grants=new WeakMap(),pending=new Set();
 function record(message){const ret=journal(message);if(ret&&typeof ret.then==='function')throw fail('ASYNC_JOURNAL','Contract journal must be synchronous')}
 function fresh(){checkCancelled(signal);gate.fresh()}
 function decision(a){const rules=policy();const decisions=a.resources.map(resource=>effectivePermission({projectId:snapshot.projectId,tool:a.invocation.tool,resource,policy:rules}));return decisions.includes('deny')?'deny':decisions.includes('ask')?'ask':'allow'}
 function receipt(a,outcome,detail={}){record(gate.receipt(a.invocation,outcome,{...detail,path:a.resource}))}
 function blocked(a,error){pending.delete(a);try{receipt(a,'cancelled_before_dispatch',{code:error.code||'BROKER_FAILED'})}catch{}return error}
 function cancelPending(error){for(const a of pending)blocked(a,error)}
 function known(action){const a=actions.get(action);if(!a)throw fail('UNBOUND_INVOCATION','Invocation not issued by this broker');return a}
 function prepare(tool,args,resource,resources=[resource]){fresh();if(!Array.isArray(resources)||!resources.length||resources[0]!==resource||resources.some(r=>typeof r!=='string'||!path.isAbsolute(r)||path.normalize(r)!==r||r.includes('\0')))throw fail('SCOPE_DENIED','Canonical absolute resources required');const invocation=gate.invocation(tool,args);const action=Object.freeze({invocation,resource,resources:Object.freeze([...resources])});actions.set(action,action);pending.add(action);record(invocation);receipt(action,'prepared');return action}
 // Only Core threads a pending search token through its own traversal.
 function checkSearch(parent,a){
  const scope=grants.get(parent),outer=scope?.a,args=a.invocation.args,base=outer?.invocation.args;
  if(!scope?.search||!pending.has(outer)||decision(outer)==='deny')throw fail('POLICY_DENIED','Search permission revoked');
  if(performance.now()>=scope.deadline)throw fail('GRANT_EXPIRED','Search expired');
  const rel=path.relative(outer.resource,a.resource),tool=a.invocation.tool;
  if((tool!=='files_list'&&a.resources.length!==1)||args.rootId!==base.rootId||rel==='..'||rel.startsWith('../')||path.isAbsolute(rel)||
    !(tool==='files_search_text'?rel&&args.query===base.query&&args.path===base.path&&args.limit===base.limit&&args.cursor===null:
      (tool==='files_list'&&args.cursor===null||tool==='files_read_text')&&path.join(base.rootId,args.path)===a.resource))throw fail('SCOPE_DENIED','Outside selected search');
 }
 async function authorize(action,preview={},parent=null){const a=known(action);try{
  fresh();const initial=decision(a);if(initial==='deny')throw fail('POLICY_DENIED','Action denied by effective policy');
  const exact=createActionGrant(a.invocation,{clock,ttl,resource:a.resource});
  const search=singleSearch&&a.invocation.tool==='files_search_text'&&!parent&&a.invocation.args.cursor===null&&a.resource===path.join(a.invocation.args.rootId,a.invocation.args.path||'');
  const deadline=performance.now()+(ttl??300000);
  if(parent)checkSearch(parent,a);
  if(search||initial==='ask'&&!parent){
   if(typeof approve!=='function')throw fail('APPROVAL_REQUIRED','Trusted approval required');
   const request=Object.freeze({...preview,search,tool:a.invocation.tool,resource:a.resource,actionDigest:exact.actionDigest});
   if(await waitApproval(()=>approve(request),signal)!==true)throw fail('APPROVAL_DENIED','Exact action was not approved');
  }
  fresh();if(decision(a)==='deny')throw fail('POLICY_DENIED','Permission revoked during approval');
  const token=Object.freeze({});grants.set(token,{a,exact,asked:search||initial==='ask',parent,search,deadline});return token;
 }catch(error){throw blocked(a,error)}}
 function dispatch(token,effect){const g=grants.get(token);if(!g)throw fail('UNBOUND_GRANT','Grant not issued by this broker');const {a,exact,asked}=g;if(!pending.has(a))throw fail('GRANT_MISMATCH','Action already settled or cancelled');let dispatched=false,result;
  try{
   fresh();const now=decision(a);if(now==='deny')throw fail('POLICY_DENIED','Permission revoked before dispatch');if(now==='ask'&&!asked)throw fail('APPROVAL_REQUIRED','Policy now requires confirmation');
   // Journaling can run arbitrary host code; repeat every guard after it, with no
   // await/callback between the final check and the synchronous effect.
   receipt(a,'authorized',{sha256:exact.actionDigest});receipt(a,'dispatched');
   const guard=()=>{fresh();if(g.parent)checkSearch(g.parent,a);const last=decision(a);if(last==='deny')throw fail('POLICY_DENIED','Permission revoked before effect');if(last==='ask'&&!asked)throw fail('APPROVAL_REQUIRED','Policy now requires confirmation')};guard();exact.consume(a.invocation);
   result=gate.dispatch(a.invocation,()=>{dispatched=true;return effect(guard)});
   if(result&&typeof result.then==='function')throw fail('ASYNC_EFFECT','Broker effects must synchronously return verified outcomes');
   const detail={};if(typeof result?.path==='string')detail.path=result.path;if(typeof result?.sha256==='string')detail.sha256=result.sha256;else if(a.invocation.tool==='files_create_markdown')detail.sha256=a.invocation.args.sha256;
   try{receipt(a,'succeeded',detail)}catch(cause){if(['files_create_markdown','files_write_text','files_move'].includes(a.invocation.tool))throw Object.assign(fail('WRITE_UNKNOWN','Write returned but durable receipt failed'),{path:result?.path,cause});throw cause}
   pending.delete(a);return result;
  }catch(error){pending.delete(a);try{receipt(a,!dispatched?'cancelled_before_dispatch':error.code==='WRITE_UNKNOWN'?'unknown':'failed',{code:error.code||'BROKER_FAILED',...(error.path?{path:error.path}:{})})}catch{}throw error}
 }
 // Async dispatch is deliberately limited to the read-only document action.
 // It retains the original policy/epoch guard through parsing and records success
 // only after the verified result, never merely after a subprocess was started.
 async function dispatchRead(token,effect){
  const g=grants.get(token);if(!g)throw fail('UNBOUND_GRANT','Grant not issued by this broker');
  const {a,exact,asked}=g;if(a.invocation.tool!=='files_extract_document')throw fail('ASYNC_EFFECT','Only registered read-only document extraction supports async dispatch');
  if(!pending.has(a))throw fail('GRANT_MISMATCH','Action already settled or cancelled');let dispatched=false;
  const guard=()=>{fresh();const last=decision(a);if(last==='deny')throw fail('POLICY_DENIED','Permission revoked before read/result');if(last==='ask'&&!asked)throw fail('APPROVAL_REQUIRED','Policy now requires confirmation')};
  try{
   guard();receipt(a,'authorized',{sha256:exact.actionDigest});receipt(a,'dispatched');guard();exact.consume(a.invocation);
   const promise=gate.dispatch(a.invocation,()=>{dispatched=true;return effect(guard)}),result=await promise;guard();
   receipt(a,'succeeded',{sha256:result.sha256});pending.delete(a);return result;
  }catch(error){pending.delete(a);try{receipt(a,!dispatched?'cancelled_before_dispatch':'failed',{code:error.code||'DOCUMENT_FAILED'})}catch{}throw error}
 }
 async function execute(tool,args,resource,effect,preview){return dispatch(await authorize(prepare(tool,args,resource),preview),effect)}
 return Object.freeze({prepare,authorize,searchParent:token=>grants.get(token)?.search?token:null,dispatch,dispatchRead,execute,cancelPending,fresh,event:gate.event});
}
function waitApproval(approve,signal){checkCancelled(signal);return new Promise((resolve,reject)=>{const abort=()=>reject(fail('CANCELLED','Approval wait cancelled'));signal?.addEventListener('abort',abort,{once:true});Promise.resolve().then(()=>{checkCancelled(signal);return approve()}).then(resolve,reject).finally(()=>signal?.removeEventListener('abort',abort))})}