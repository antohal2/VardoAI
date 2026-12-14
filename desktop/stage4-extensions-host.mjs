// S11: data-only, main-owned inspection. Never acquire/enable/import a worker.
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {inspectLocalModule} from '../sdk/host.mjs';
import {bounded,check,exact} from '../sdk/protocol.mjs';

const sameEpoch=(a,b)=>a?.contextEpoch===b?.contextEpoch&&a?.capabilityEpoch===b?.capabilityEpoch;
const revision=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const pick=(row,keys)=>Object.fromEntries(keys.filter(k=>row[k]!==undefined).map(k=>[k,structuredClone(row[k])]));

export function createStage4Extensions({store,installer,managedRoot,skills,mcp,currentProject=()=>store.state().folder,isQuitting=()=>false}){
 const fresh=(project,epochs)=>{
  check(!isQuitting()&&currentProject()===project&&store.state().folder===project,'STALE_SCOPE');
  store.requireProject(project);check(sameEpoch(store.epochs(project),epochs),'STALE_SCOPE');
 };
 return Object.freeze({async inspect(request){
  bounded(request);check(exact(request,['projectId','kind','id','revision','epochs']),'INVALID_INPUT');
  const q=structuredClone(request);
  check(typeof q.projectId==='string'&&typeof q.id==='string'&&q.id.length>0&&q.id.length<=256&&['modules','mcp','skills'].includes(q.kind)&&revision(q.revision),'INVALID_INPUT');
  check(exact(q.epochs,['contextEpoch','capabilityEpoch'])&&Object.values(q.epochs).every(n=>Number.isSafeInteger(n)&&n>0),'INVALID_INPUT');
  fresh(q.projectId,q.epochs);let detail;
  if(q.kind==='modules'){
   const record=(await installer.list()).find(r=>r.id===q.id);fresh(q.projectId,q.epochs);
   check(record?.revision===q.revision&&!record.pendingRevision,'STALE_REVISION');
   // managedRoot is host configuration, NEVER a path from the renderer. Recheck
   // canonical directories and immutable package bytes just as SDK inspection does.
   const root=await fs.realpath(managedRoot),folder=path.join(root,'packages',record.revision);
   check(await fs.realpath(folder)===folder,'REVISION_CHANGED');
   const file=path.join(folder,'vardo.module.json'),handle=await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);let bytes;
   try{const stat=await handle.stat();check(stat.isFile()&&stat.size<=1048576,'INVALID_MANIFEST');bytes=await handle.readFile();check(bytes.length<=1048576,'INVALID_MANIFEST')}finally{await handle.close()}
   check(createHash('sha256').update(bytes).digest('hex')===record.manifestHash,'REVISION_CHANGED');
   const descriptor=await inspectLocalModule(folder,JSON.parse(bytes.toString('utf8')));check(descriptor.revision===record.revision,'REVISION_CHANGED');
   const now=(await installer.list()).find(r=>r.id===q.id);
   check(now?.revision===record.revision&&now.installationId===record.installationId&&!now.pendingRevision,'STALE_REVISION');
   detail={...pick(now,['id','installationId','version','revision','manifestHash','origin','trust','state','settings','ui','installedAt']),name:descriptor.manifest.name,coreApi:descriptor.manifest.coreApi,runtime:descriptor.manifest.runtime,tools:descriptor.manifest.tools,compatibility:'validated',isolation:'trusted-process-not-os-sandbox'};
  }else if(q.kind==='mcp'){
   const row=mcp.list(q.projectId).find(r=>r.id===q.id);check(row?.catalogueRevision===q.revision,'STALE_REVISION');
   // Config may reference credentials; never ask an auth service for their values.
   detail=pick(row,['id','configuration','configurationDigest','authentication','transport','protocolVersion','serverInfo','catalogueRevision','tools','state']);
   detail.isolation='trusted-process-or-endpoint-not-os-sandbox';
  }else{
   // Reuse the exact existing read-only review boundary (policy deny + immutable
   // revision check), NOT authorizeContext/Script and NOT activation.
   const row=skills.review(q.projectId,q.id);check(row.revision===q.revision,'STALE_REVISION');
   detail={...pick(row,['id','revision','origin','info','manifest','installedAt','instruction','authority']),active:skills.list(q.projectId).find(s=>s.id===q.id)?.active===true,runtime:'scripts/*.sh → управляемый Terminal /bin/sh',dependencies:'Произвольные runtime/dependency manifests не поддерживаются; наличие команд внутри скрипта не проверено.'};
  }
  fresh(q.projectId,q.epochs);bounded(detail);
  return {projectId:q.projectId,kind:q.kind,id:q.id,revision:q.revision,epochs:{...q.epochs},detail};
 }});
}

// bind MUST be the main application's existing sender-checked binder. Never bind
// ipcMain directly or expose store/installer/generic invoke to a renderer.
export function registerStage4Extensions({bind,selected,service}){
 bind('extensionsInspect',(_event,...args)=>{
  check(args.length===1,'INVALID_INPUT');const request=args[0];check(typeof request?.projectId==='string','INVALID_INPUT');selected(request.projectId);return service.inspect(request);
 });
}
