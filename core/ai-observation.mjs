// Main/Core only, process-local metadata. No journal, prompt, response or authority.
import {AsyncLocalStorage} from 'node:async_hooks';
import {performance} from 'node:perf_hooks';
import path from 'node:path';
const scopes=new AsyncLocalStorage();
const inert=Object.freeze({finish(){},discard(){}});
export function supportsAIObservation(req,attachments=[]){
 return !!req?.file&&!attachments.length&&(req.mode===undefined||req.mode==='result')&&
  !['.pdf','.docx','.xlsx'].includes(path.extname(req.file).toLowerCase())&&
  [undefined,'builtin'].includes(req.modelFamily)&&
  ['memory','skillResource','destination','moduleSelection','mcpSelection','skillSelection'].every(k=>req[k]===undefined);
}
export function createAIObservations({monotonic=()=>performance.now(),wall=()=>Date.now()}={}){
 const latest=new Map();let closed=false;
 const key=(p,c)=>JSON.stringify([p,c]);
 return {
  async capture(identity,accept,work){
   if(closed)return work();
   const {projectId,connectionId,origin,model,kind,runId,signal}=identity;
   const scope={identity:{projectId,connectionId,origin,model,kind,runId},signal,monotonic,wall,pending:null};
   const result=await scopes.run(scope,work);
   // Failed Runs may return normally at the host boundary. Revalidate exact
   // route/epochs/terminal status there; selection is never the attribution key.
   if(!closed&&!signal?.aborted&&scope.pending&&accept()){
    const k=key(projectId,connectionId),old=latest.get(k),next=scope.pending;
    if(!old||next.endMono>old.endMono)latest.set(k,next);
   }
   return result;
  },
  latest(projectId,route){
   const value=latest.get(key(projectId,route.connectionId));
   if(!value||value.record.model!==route.model||value.record.origin!==route.origin||value.record.kind!==route.kind)return null;
   return {...value.record};
  },
  close(){closed=true;latest.clear()}
 };
}
export function beginAIObservation(kind,model,callbackId){
 const s=scopes.getStore();if(!s||s.signal?.aborted||s.identity.kind!==kind||s.identity.model!==model)return inert;
 if(kind==='codex-subscription'&&(typeof callbackId!=='string'||!callbackId||callbackId.length>256))return inert;
 const start=s.monotonic(),startedAt=s.wall();let ended=false;
 return {
  discard(){ended=true},
  finish(){
   if(ended)return;ended=true;const endMono=s.monotonic(),completedAt=s.wall(),duration=endMono-start;
   if(s.signal?.aborted||!Number.isFinite(duration)||duration<0||!Number.isSafeInteger(startedAt)||!Number.isSafeInteger(completedAt))return;
   s.pending={endMono,record:{...s.identity,boundary:kind==='lmstudio'?'lm-final-http':'codex-final-wait',durationMs:Math.round(duration*1000)/1000,startedAt,completedAt,...(kind==='codex-subscription'?{callbackId}:{}),storage:'process-memory',scope:'interactive-utf8-builtin-result'}};
  }
 };
}
