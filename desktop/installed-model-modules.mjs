// Main-only session/project activation of independently installed benign modules.
// Declarations constrain Core dispatch, NOT the ambient OS rights of trusted code.
import {ModuleWorker} from '../sdk/host.mjs';
import {check} from '../sdk/protocol.mjs';
export function createInstalledModelModules({installer,currentProject,access=()=>true,transport='electron'}){
 const entries=new Map(),busy=new Set(),generations=new Map();let stopping=false;
 const key=(p,id)=>JSON.stringify([p,id]);
 const fresh=e=>{check(access(e.projectId,e.id,e.revision)&&!stopping&&e.live&&currentProject()===e.projectId&&e.worker.state==='ready','MODULE_NOT_ACTIVE');check(e.worker.revision===e.revision,'STALE_REVISION')};
 async function close(e){if(e.closing)return e.closing;e.live=false;entries.delete(key(e.projectId,e.id));return e.closing=(async()=>{try{await e.worker.shutdown()}finally{await e.lease.release()}})()}
 return Object.freeze({
  status(projectId){return [...entries.values()].filter(e=>e.live&&e.projectId===projectId).map(e=>({id:e.id,projectId,installationId:e.installationId,revision:e.revision,manifestHash:e.manifestHash,state:e.worker.state,tools:e.worker.manifest.tools.map(t=>({name:t.name,title:t.title,inputSchema:structuredClone(t.inputSchema)}))}))},
  selected(projectId,id){const e=entries.get(key(projectId,id));check(e,'MODULE_NOT_ACTIVE');fresh(e);return Object.freeze({projectId,id,worker:e.worker,installationId:e.installationId,manifestHash:e.manifestHash,revision:e.revision,fresh:()=>fresh(e)})},
  async activate(projectId,id,approve){
   check(!stopping&&currentProject()===projectId&&typeof id==='string','INVALID_PROJECT');const k=key(projectId,id);check(!busy.has(k),'MODULE_ACTIVATION_BUSY');if(entries.has(k)){fresh(entries.get(k));return {active:true}}busy.add(k);const generation=generations.get(k)??0;const still=()=>check(!stopping&&currentProject()===projectId&&(generations.get(k)??0)===generation,'STALE_SCOPE');let lease,e;
   try{
    const record=(await installer.list()).find(r=>r.id===id);check(record&&!record.pendingRevision,'MODULE_NOT_FOUND');
    const permit=()=>{still();check(access(projectId,id,record.revision),'MODULE_NOT_ACTIVE')};permit();
    const answer=await approve(Object.freeze({projectId,id,installationId:record.installationId,revision:record.revision,manifestHash:record.manifestHash,origin:structuredClone(record.origin)}));if(answer!==true)return {cancelled:true};
    still();const now=(await installer.list()).find(r=>r.id===id);check(now?.revision===record.revision&&now.installationId===record.installationId&&!now.pendingRevision,'STALE_REVISION');
    permit();await installer.setEnabled(id,true);lease=await installer.acquire(id);
    check(lease.installationId===record.installationId&&lease.descriptor.revision===record.revision,'STALE_REVISION');
    check(lease.descriptor.manifest.tools.length>0&&lease.descriptor.manifest.tools.length<=8&&lease.descriptor.manifest.tools.every(t=>t.effect==='read'&&t.capabilities.length===0),'UNSUPPORTED_MODEL_MODULE');
    permit();const worker=new ModuleWorker(lease.descriptor,{trusted:true,transport});e={id,projectId,installationId:lease.installationId,revision:record.revision,manifestHash:record.manifestHash,lease,worker,live:false};
    await worker.start();permit();await worker.describe();permit();check((await worker.health()).ok,'MODULE_UNHEALTHY');permit();e.live=true;entries.set(k,e);return {active:true};
   }catch(error){if(e)await close(e);else await lease?.release();throw error}finally{busy.delete(k)}
  },
  async revoke(projectId,id){const k=key(projectId,id);generations.set(k,(generations.get(k)??0)+1);const e=entries.get(key(projectId,id));if(e)await close(e)},
  async revokeId(id){for(const k of busy)if(JSON.parse(k)[1]===id)generations.set(k,(generations.get(k)??0)+1);await Promise.all([...entries.values()].filter(e=>e.id===id).map(close))},
  reconcileProject(projectId){for(const k of busy)if(JSON.parse(k)[0]!==projectId)generations.set(k,(generations.get(k)??0)+1);for(const e of entries.values())if(e.projectId!==projectId)close(e).catch(console.error)},
  async shutdown(){stopping=true;await Promise.all([...entries.values()].map(close))}
 });
}
