// B016 bounded supplied-JSON/read-only external UI path, not general external effects.
import {createModuleBrokerAdapter} from '../sdk/broker.mjs';
import {check} from '../sdk/protocol.mjs';
import policyModule from './policy.cjs';
export function createCoreUIBroker({worker,installationId,snapshot,current,policy,signal,journal,approve,settings={}}){
 const fresh=()=>{check(!signal?.aborted,'CANCELLED');const now=current();check(now?.active===true && now.contextEpoch===snapshot.contextEpoch && now.capabilityEpoch===snapshot.capabilityEpoch,'STALE_SCOPE');};
 const decision=()=>policyModule.effectivePermission({projectId:snapshot.projectId,tool:'module_model_invoke',resource:snapshot.projectId,policy:policy()});
 const adapter=createModuleBrokerAdapter({worker,snapshot:{...snapshot,installationId},current,settings,journal,authorize:async(action,digest)=>{
  fresh();check(decision()!=='deny','POLICY_DENIED');await journal({kind:'ModuleInvocation',origin:'module_ui',actionDigest:digest,action});fresh();
  const expires=Date.now()+30000;
  let approved=false;if(decision()==='ask'){
  check(typeof approve==='function','APPROVAL_REQUIRED');approved=await approve(Object.freeze({origin:'module_ui',projectId:snapshot.projectId,installationId,moduleRevision:worker.revision,tool:action.tool,args:action.args,settings:action.context.settings,actionDigest:digest}));check(approved===true,'APPROVAL_DENIED');}
  return expected=>{fresh();check(expected===digest,'GRANT_MISMATCH');check(Date.now()<expires,'GRANT_EXPIRED');const now=decision();check(now!=='deny','POLICY_DENIED');check(now!=='ask'||approved,'APPROVAL_REQUIRED');return true;};
 }});
 return Object.freeze({async invoke(tool,args){const spec=worker.manifest.tools.find(t=>t.name===tool);check(spec,'UNKNOWN_TOOL');check(spec.effect==='read' && spec.capabilities.length===0,'UNSUPPORTED_UI_TOOL');return adapter.invoke(tool,args,{signal,deadline:Date.now()+30000});}});
}
