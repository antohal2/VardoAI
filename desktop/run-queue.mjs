import {AsyncLocalStorage} from 'node:async_hooks';
import path from 'node:path';
import fs from 'node:fs';
import {RunQueue} from '../core/queue.mjs';
const fail=code=>Object.assign(Error(code),{code});
// Never exposed through IPC. This context is created by the trusted sender-bound
// host; payload origin/project/approval fields do not participate in authority.
export function createRunScheduler({store,changed,isQuitting}){
 const contexts=new AsyncLocalStorage(),live=new Map();
 const queue=new RunQueue({limit:store.preference('parallelLimit'),onChange:e=>{
  if(e.state==='closed')return;store.record(e.id,'queue:'+e.state,JSON.stringify(e));
  const status={queued:'В очереди',waiting_resource:'Ожидает ресурс',waiting_approval:'Ожидает подтверждения',running:'Выполняется'}[e.state];if(status)store.update(e.id,status);changed();
 }});
 const context=()=>contexts.getStore();
 const scoped=fn=>(...args)=>{const projectId=store.state().folder;return contexts.run({projectId,epochs:projectId?{...store.epochs(projectId)}:null,active:null},()=>fn(...args))};
 const current=()=>context()?.active;
 const project=()=>context()?.projectId??store.state().folder;
 const fresh=(c=context())=>{const a=c?.active;if(!a||isQuitting()||a.ac.signal.aborted)throw fail('CANCELLED');const now=store.epochs(c.projectId);if(now.contextEpoch!==c.epochs.contextEpoch||now.capabilityEpoch!==c.epochs.capabilityEpoch)throw fail('STALE_SCOPE')};
 function activate(a){const c=context();if(!c||c.active)throw fail('QUEUE_STATE');c.active=a;live.set(a.id,a);a.done=new Promise(resolve=>a.finish=resolve);}
 async function start(resources=[]){const a=current(),c=context();fresh(c);store.record(a.id,'queue:binding',JSON.stringify({runId:a.id,projectId:c.projectId,...c.epochs,resources,at:Date.now()}));a.lease=queue.create({id:a.id,signal:a.ac.signal,resources,check:()=>fresh(c)});await a.lease.enter();fresh(c);}
 function finish(){const c=context(),a=c?.active;if(!a)return;a.lease?.close();live.delete(a.id);a.finish();c.active=null;changed();}
 async function approval(window,options,dialog){const a=current();if(!a?.lease)return dialog.showMessageBox(window,options);const ac=new AbortController(),abort=()=>ac.abort();a.ac.signal.addEventListener('abort',abort,{once:true});try{return await a.lease.pause(()=>dialog.showMessageBox(window,{...options,signal:ac.signal}))}finally{ac.abort();a.ac.signal.removeEventListener('abort',abort)}}
 function abort(projectId=null,id=null){if(id!==null&&(!live.has(id)||live.get(id).projectId!==projectId))throw fail('UNKNOWN_RUN');for(const a of live.values())if((projectId===null||a.projectId===projectId)&&(id===null||a.id===id)){a.ac.abort();store.update(a.id,'Останавливается')}changed();}
 return {queue,state:()=>({...queue.state(),jobs:queue.state().jobs.map(j=>({...j,projectId:live.get(j.id)?.projectId}))}),current,project,scoped,fresh,start,finish,approval,abort,epochs:()=>({...context().epochs}),activate(a){a.projectId=project();activate(a)},busy:()=>live.size>0,settled:()=>Promise.all([...live.values()].map(a=>a.done))};
}
// Known file keys use real parent identity, not a renderer-provided lock key.
// Symlinks/non-canonical paths remain rejected by the Files service as before.
export function fileResource(root,relative,mode='shared'){
 if(typeof root!=='string'||!path.isAbsolute(root)||typeof relative!=='string'||path.isAbsolute(relative)||relative.includes('\\')||relative.includes('\0')||relative.split('/').some(p=>!p||p==='.'||p==='..'))throw fail('INVALID_INPUT');
 const target=path.join(root,relative),parent=fs.realpathSync(path.dirname(target));
 // macOS's usual case-insensitive filesystem: conservative folding serializes
 // case variants even on case-sensitive volumes; it never creates access.
 return {key:'file:'+path.join(parent,path.basename(target)).normalize('NFC').toLowerCase(),mode};
}
export function filesResources(r,project){
 for(const rootId of [r.rootId,...(r.operation==='move'?[r.destinationRootId]:[])])if(!project?.roots.some(root=>root.enabled&&root.folder===rootId))throw fail('SCOPE_DENIED');
 if(r.operation==='move')return [fileResource(r.rootId,r.path,'exclusive'),fileResource(r.destinationRootId,r.destination,'exclusive')];
 if(r.path&&['read_text','extract_document','write_text'].includes(r.operation))return [fileResource(r.rootId,r.path,r.operation==='write_text'?'exclusive':'shared')];
 return [];
}
