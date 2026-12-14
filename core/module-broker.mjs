// Async Core integration for the fixed, trusted text builtin only. Not a sandbox.
import path from 'node:path';
import {createModuleBrokerAdapter} from '../sdk/broker.mjs';
import {check} from '../sdk/protocol.mjs';
import policyModule from './policy.cjs';
export function createCoreModuleBroker({worker,installationId,snapshot,current,policy,signal,journal,approve,validateResources=()=>{},skillSources=[],clock=Date.now,ttl=30000}) {
 check(worker.manifest.id==='dev.vardo.text' && worker.manifest.tools.length===1 && worker.manifest.tools[0].name==='summarize_text' && worker.manifest.tools[0].effect==='read' && worker.manifest.tools[0].capabilities.length===0,'UNSUPPORTED_MODULE');
 check(typeof snapshot.projectId==='string' && path.isAbsolute(snapshot.projectId) && path.normalize(snapshot.projectId)===snapshot.projectId,'INVALID_PROJECT');
 const resource=snapshot.projectId,tool='text_summarize';
 const fresh=()=>{check(!signal?.aborted,'CANCELLED');const now=current();check(now?.active===true && now.contextEpoch===snapshot.contextEpoch && now.capabilityEpoch===snapshot.capabilityEpoch,'STALE_SCOPE');validateResources()};
 const decision=()=>policyModule.effectivePermission({projectId:snapshot.projectId,tool,resource,policy:policy()});
 const sources=skillSources.map(s=>({id:s.id,revision:s.revision,resources:(s.resources??[]).map(({handle,revision,sha256,path})=>({handle,revision,sha256,path}))}));
 const adapter=createModuleBrokerAdapter({worker,settings:sources.length?{skillSources:sources}:{},snapshot:{...snapshot,installationId},current, journal,authorize:async(action,digest)=>{
  fresh();const initial=decision();check(initial!=='deny','POLICY_DENIED');
  // Persist the immutable SDK action, not an upstream assertion of origin or approval.
  await journal({kind:'ModuleInvocation',actionDigest:digest,action});fresh();
  const expires=clock()+ttl;let asked=false;
  if(initial==='ask'){
   check(typeof approve==='function','APPROVAL_REQUIRED');
   asked=await approve(Object.freeze({tool,resource,actionDigest:digest,summary:'Count supplied text only; no file, network or process access requested.',text:action.args.text}));
   check(asked===true,'APPROVAL_DENIED');
  }
  const guard=expected=>{fresh();check(expected===digest,'GRANT_MISMATCH');check(clock()<expires,'GRANT_EXPIRED');const now=decision();check(now!=='deny','POLICY_DENIED');check(now!=='ask'||asked,'APPROVAL_REQUIRED');return true};
  guard(digest);return guard;
 }});
 return Object.freeze({invoke(args){return adapter.invoke('summarize_text',args,{signal,deadline:clock()+30000})}});
}
