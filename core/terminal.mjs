import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createModuleBrokerAdapter} from '../sdk/broker.mjs';
import {check} from '../sdk/protocol.mjs';
import {validateCommand} from '../modules/terminal/contract.mjs';
import bindings from './bindings.cjs';
import policyModule from './policy.cjs';
export function createTerminalBroker({worker,installationId,snapshot,current,policy,signal,journal,approve,projectContext,skillScope=null,validateResources=()=>{}}){
 check(worker.manifest.id==='dev.vardo.terminal','UNSUPPORTED_MODULE');
 const boundSkill=skillScope===null?null:Object.freeze(structuredClone(skillScope));
 const fresh=()=>{check(!signal?.aborted,'CANCELLED');const c=current();check(c?.active===true&&c.contextEpoch===snapshot.contextEpoch&&c.capabilityEpoch===snapshot.capabilityEpoch,'STALE_SCOPE')};
 function resources(a){
  validateResources();
  const root=projectContext().roots.find(r=>r.enabled&&(a.cwd===r.folder||a.cwd.startsWith(r.folder+path.sep)));check(root,'CWD_DENIED');bindings.verifyRoot(root);check(fs.realpathSync(a.cwd)===a.cwd&&fs.statSync(a.cwd).isDirectory(),'CWD_DENIED');
  check(fs.realpathSync(a.executable)===a.executable&&fs.statSync(a.executable).isFile(),'EXECUTABLE_DENIED');fs.accessSync(a.executable,fs.constants.X_OK);
 }
 return Object.freeze({async invoke(input){
  const args=validateCommand(input);resources(args);fresh();let observation;const moduleRevision=worker.revision;
  // Adapter keeps its cancellation/unknown semantics. The Core-owned stop RPC
  // uses the exact run identity and does not give upstream a generic tool path.
  const proxy={get state(){return worker.state},get revision(){return worker.revision},validateInvocation:(...a)=>worker.validateInvocation(...a),async invoke(tool,a,context){
   const stop=()=>{const c={...context,operationId:randomUUID(),deadline:Date.now()+5000};worker.invoke('stop_command',{runId:context.runId},c).catch(()=>{});};
   signal?.addEventListener('abort',stop,{once:true});
   try{const pending=worker.invoke(tool,a,context);if(signal?.aborted)stop();const result=await pending;observation=result.output;await journal({kind:'TerminalObservation',runId:snapshot.runId,operationId:context.operationId,output:observation,externalEffects:'unknown-no-rollback'});return result}finally{signal?.removeEventListener('abort',stop)}
  }};
  const adapter=createModuleBrokerAdapter({worker:proxy,settings:{skill:boundSkill},snapshot:{...snapshot,installationId},current,journal,authorize:async(action,digest)=>{
   fresh();resources(action.args);const decision=()=>policyModule.effectivePermission({projectId:snapshot.projectId,tool:'terminal_execute',resource:action.args.cwd,action:{command:action.args,skill:boundSkill},policy:policy()});check(decision()!=='deny','POLICY_DENIED');
   await journal({kind:'ModuleInvocation',actionDigest:digest,action});fresh();
   // Only an exact host-owned command/skill scope can bypass action consent.
   const permitted=decision(),until=Date.now()+30000;if(permitted==='ask'){check(typeof approve==='function','APPROVAL_REQUIRED');const answer=await approve({tool:'terminal_execute',resource:action.args.cwd,actionDigest:digest,args:action.args,moduleRevision:worker.revision,skill:boundSkill});fresh();check(answer===true,'APPROVAL_DENIED')}resources(action.args);check(Date.now()<until,'GRANT_EXPIRED');const expires=Date.now()+args.timeoutMs+10000;
   return expected=>{fresh();check(worker.revision===moduleRevision,'STALE_MODULE');check(expected===digest,'GRANT_MISMATCH');check(Date.now()<expires,'GRANT_EXPIRED');check(decision()!=='deny','POLICY_DENIED');check(permitted==='ask'||decision()==='allow','APPROVAL_REQUIRED');resources(action.args);return true};
  }});
  try{return await adapter.invoke('execute_command',args,{signal,deadline:Date.now()+args.timeoutMs+40000})}catch(e){if(observation)e.observation=observation;throw e}
 }});
}
