import {randomUUID,createHash} from 'node:crypto';
import {check,fail,object,validateValue} from './protocol.mjs';
const freeze=x=>{if(x&&typeof x==='object'){Object.freeze(x);for(const v of Object.values(x))freeze(v);}return x;};
// Losing this wait must not resume dispatch when a late approval resolves.
function waitBounded(work,{signal,deadline}) {
 return new Promise((resolve,reject)=>{
  let timer;
  const abort=()=>finish(reject,fail('CANCELLED'));
  const finish=(fn,value)=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);fn(value);};
  if(signal?.aborted)return reject(fail('CANCELLED'));
  if(deadline<=Date.now())return reject(fail('DEADLINE_EXCEEDED'));
  signal?.addEventListener('abort',abort,{once:true});
  timer=setTimeout(()=>finish(reject,fail('DEADLINE_EXCEEDED')),Math.min(2147483647,deadline-Date.now()));
  Promise.resolve().then(work).then(value=>finish(resolve,value),error=>finish(reject,error));
 });
}
// Contract for a future Core async Broker. NOT a replacement for core/broker.mjs.
// Construction, authorize/current/journal, settings and resource handles are
// trusted Core inputs. Only the returned narrow invoke may be offered upstream.
export function createModuleBrokerAdapter({worker,snapshot,current,authorize,journal,settings={}}) {
 check(typeof current==='function' && typeof authorize==='function' && typeof journal==='function','BROKER_REQUIRED');
 const bound=freeze(structuredClone(snapshot)),configured=freeze(structuredClone(settings));
 check(typeof bound.installationId==='string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(bound.installationId),'INVALID_INSTALLATION');
 function fresh(signal,deadline) {
  check(!signal?.aborted,'CANCELLED');check(Date.now()<deadline,'DEADLINE_EXCEEDED');
  const now=current();check(now?.active===true && now.contextEpoch===bound.contextEpoch && now.capabilityEpoch===bound.capabilityEpoch,'STALE_SCOPE');
  check(worker.state==='ready','NOT_READY');
 }
 return Object.freeze({async invoke(tool,args,options={}) {
  check(object(options) && Object.keys(options).every(k=>['signal','deadline','resourceHandles','operationKey'].includes(k)),'INVALID_OPTIONS');
  const {signal,deadline=Date.now()+5000,resourceHandles=[],operationKey=null}=options;
  fresh(signal,deadline);
  const context={runId:bound.runId,operationId:randomUUID(),deadline,resourceHandles:structuredClone(resourceHandles),moduleRevision:worker.revision,settings:structuredClone(configured),contextEpoch:bound.contextEpoch,capabilityEpoch:bound.capabilityEpoch,operationKey};
  const spec=worker.validateInvocation(tool,args,context);validateValue(spec.inputSchema,args);
  const action=freeze({providerKind:'module',installationId:bound.installationId,schemaRevision:createHash('sha256').update(JSON.stringify([spec.inputSchema,spec.outputSchema])).digest('hex'),projectId:bound.projectId,tool,args:structuredClone(args),context,effect:spec.effect,capabilities:structuredClone(spec.capabilities)});
  const actionDigest=createHash('sha256').update(JSON.stringify(action)).digest('hex');
  let dispatched=false;
  const receipt=outcome=>journal(freeze({protocolVersion:1,receiptId:randomUUID(),operationId:context.operationId,runId:bound.runId,projectId:bound.projectId,moduleRevision:worker.revision,actionDigest,outcome}));
  try {
   await receipt('prepared');fresh(signal,deadline);
   // Core must resolve handles/resources, check policy and exact approval,
   // acquire conflicts and return a synchronous throw-on-denial recheck closure.
   const recheck=await waitBounded(()=>authorize(action,actionDigest),{signal,deadline});check(typeof recheck==='function','AUTHORIZATION_REQUIRED');
   await receipt('dispatched');
   fresh(signal,deadline);const decision=recheck(actionDigest);
   check(!decision || typeof decision.then!=='function','ASYNC_GUARD');check(decision!==false,'POLICY_DENIED');fresh(signal,deadline);
   // No await or user callback between final guard and worker IPC dispatch.
   const pending=worker.invoke(tool,action.args,context,{signal});dispatched=true;
   const result=await pending;fresh(signal,deadline);
   const after=recheck(actionDigest);check(!after||typeof after.then!=='function','ASYNC_GUARD');check(after!==false,'POLICY_DENIED');fresh(signal,deadline);
   await receipt('succeeded');fresh(signal,deadline);return result;
  } catch(error) {
   // A lost response after a changing action is never proof of cancellation.
   const outcome=!dispatched?'cancelled_before_dispatch':spec.effect==='read'?'failed':'unknown';
   try{await receipt(outcome);}catch{}
   if(dispatched && spec.effect!=='read')throw Object.assign(fail('EFFECT_UNKNOWN'),{cause:error,operationId:context.operationId});
   throw error;
  }
 }});
}
