import {fork} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readdir,readFile,realpath,lstat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {message,validateMessage,validateManifest,validateContext,validateValue,validateResult,check,fail,exact} from './protocol.mjs';
import {UI_MIME} from './ui.mjs';
const descriptors=new WeakMap();
// Snapshot only allowlisted static UI bytes at the same inspection boundary.
async function snapshotUI(root,manifest){
 if(!manifest.ui)return null;const resources=new Map();
 async function walk(dir){for(const name of (await readdir(dir)).sort()){const file=path.join(dir,name),s=await lstat(file);check(!s.isSymbolicLink(),'SYMLINK_DENIED');if(s.isDirectory())await walk(file);else{const rel=path.relative(root,file).split(path.sep).join('/');check(s.isFile() && s.size<=4*1024*1024,'INVALID_UI');check(/^ui\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.[a-z0-9]+$/.test(rel) && Object.hasOwn(UI_MIME,path.extname(rel)),'INVALID_UI');resources.set(rel,{body:await readFile(file),mime:UI_MIME[path.extname(rel)]});}}}
 try{await walk(path.join(root,'ui'));}catch(e){if(e.code==='ENOENT')check(false,'INVALID_UI');throw e;}check(resources.has(manifest.ui.entry),'INVALID_UI');
 return Object.freeze({entry:manifest.ui.entry,read:p=>{const r=resources.get(p);return r?{body:Buffer.from(r.body),mime:r.mime}:null;}});
}
export function moduleUIResources(descriptor){check(descriptors.has(descriptor),'UNBOUND_PACKAGE');const ui=descriptors.get(descriptor).ui;check(ui,'NO_MODULE_UI');return ui;}
const freeze=x=>{if(x && typeof x==='object'){Object.freeze(x);for(const v of Object.values(x))freeze(v);}return x;};
async function fingerprint(root,manifest) {
 const hash=createHash('sha256');let count=0,total=0;
 hash.update(JSON.stringify(manifest));
 async function walk(dir) {
  for(const name of (await readdir(dir)).sort()) {
   const file=path.join(dir,name),stat=await lstat(file);
   check(!stat.isSymbolicLink(),'SYMLINK_DENIED');
   if(stat.isDirectory())await walk(file);
   else {
    check(stat.isFile() && ++count<=1000 && (total+=stat.size)<=16*1024*1024,'PACKAGE_LIMIT');
    const bytes=await readFile(file);check(bytes.length===stat.size,'REVISION_CHANGED');
    hash.update(JSON.stringify([path.relative(root,file),bytes.length]));hash.update(bytes);
   }
  }
 }
 await walk(root);return hash.digest('hex');
}
// Inspection only, not installation. Caller must supply a trusted, managed package.
// Does not download, run hooks, install dependencies, or activate implicitly.
export async function inspectLocalModule(directory,inputManifest) {
 const manifest=freeze(structuredClone(validateManifest(inputManifest)));
 const root=await realpath(directory),entry=await realpath(path.join(root,manifest.runtime.entry));
 check(entry.startsWith(root+path.sep) && (await lstat(entry)).isFile(),'INVALID_ENTRY');
 const revision=await fingerprint(root,manifest),ui=await snapshotUI(root,manifest);
 check(await fingerprint(root,manifest)===revision,'REVISION_CHANGED');
 const descriptor=freeze({manifest,revision});descriptors.set(descriptor,{root,entry,manifest,revision,ui});return descriptor;
}

// Core-only class. Never expose instance or methods to renderer/model/module UI.
// IPC-channel identity is created here; no payload field selects the sender.
export class ModuleWorker {
 #descriptor;#trusted;#timeout;#transport;#child;#pending=new Map();#seen=new Set();#state='installed_disabled';#hello;#resolveHello;#rejectHello;
 constructor(descriptor,{trusted=false,timeoutMs=5000,transport='node'}={}) {
  check(descriptors.has(descriptor),'UNBOUND_PACKAGE');check(Number.isSafeInteger(timeoutMs) && timeoutMs>0 && timeoutMs<=60000,'INVALID_TIMEOUT');
  check(['node','electron'].includes(transport),'INVALID_TRANSPORT');this.#transport=transport;
  this.#descriptor=descriptors.get(descriptor);this.#trusted=trusted===true;this.#timeout=timeoutMs;
 }
 get state(){return this.#state;}
 get revision(){return this.#descriptor.revision;}
 get manifest(){return this.#descriptor.manifest;}
 get pid(){return this.#child?.pid;}
 async start(settings={}) {
  check(this.#state==='installed_disabled','INVALID_STATE');check(this.#trusted,'TRUST_REQUIRED');
  check(await fingerprint(this.#descriptor.root,this.manifest)===this.revision,'REVISION_CHANGED');
  const spawn=this.#transport==='electron'?(await import('./electron-transport.mjs')).forkUtility:fork;
  this.#state='starting';this.#seen.clear();
  let child;try{child=spawn(fileURLToPath(new URL('./bootstrap.mjs',import.meta.url)),[],{
   cwd:this.#descriptor.root,env:{},execArgv:[],serialization:'json',stdio:['ignore','ignore','ignore','ipc']
  });}catch(error){this.#state='failed';throw error}
  this.#hello=new Promise((resolve,reject)=>{this.#resolveHello=resolve;this.#rejectHello=reject;});
  this.#child=child;
  child.on('message',m=>this.#receive(m));
  child.on('error',()=>this.#fatal(fail('WORKER_ERROR')));
  child.on('exit',()=>{
   if(this.#child!==child)return;
   this.#child=undefined;
   if(this.#state!=='stopping')this.#fatal(fail('WORKER_EXIT'));
   else {for(const p of this.#pending.values())p.reject(fail('WORKER_EXIT'));this.#pending.clear();this.#state='installed_disabled';}
  });
  const timer=setTimeout(()=>this.#fatal(fail('HANDSHAKE_TIMEOUT')),this.#timeout);
  try {
   await this.#hello;
   const ready=await this.#request('initialize',{entry:this.#descriptor.entry,manifest:this.manifest,revision:this.revision,settings});
   check(exact(ready,['ready']) && ready.ready===true,'INVALID_HANDSHAKE');this.#state='ready';
  } catch(e) {this.#fatal(e);throw e;} finally {clearTimeout(timer);}
 }
 #fatal(error) {
  this.#state='failed';this.#rejectHello?.(error);this.#rejectHello=undefined;
  for(const p of this.#pending.values())p.reject(error);this.#pending.clear();
  this.#child?.kill('SIGKILL');
 }
 #receive(m) {
  try {
   validateMessage(m,'worker');check(!this.#seen.has(m.messageId),'MESSAGE_REPLAY');this.#seen.add(m.messageId);check(this.#seen.size<=100000,'MESSAGE_LIMIT');
   if(m.type==='hello') {check(this.#state==='starting' && this.#resolveHello,'INVALID_HANDSHAKE');this.#resolveHello();this.#resolveHello=undefined;this.#rejectHello=undefined;return;}
   const p=this.#pending.get(m.correlationId);check(p,'UNBOUND_RESPONSE');
   if(m.type==='progress') {check(p.type==='invoke','INVALID_PROGRESS');p.onProgress?.(structuredClone(m.payload));return;}
   if(m.type==='error')p.reject(fail(m.payload.code,m.payload.message));
   else {check(m.type==='result' && m.payload.requestType===p.type,'INVALID_RESPONSE');p.resolve(m.payload.data);}
  } catch(e) {this.#fatal(e);}
 }
 #request(type,payload,{signal,onProgress,deadline}={}) {
  const m=message(type,payload);validateMessage(m,'host');check(this.#child?.connected,'NOT_READY');
  check(!signal?.aborted,'CANCELLED');
  return new Promise((resolve,reject)=>{
   let timer;
   const finish=fn=>value=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);this.#pending.delete(m.messageId);fn(value);};
   const abort=()=>{if(this.#child?.connected)this.#request('cancel',{targetId:m.messageId}).catch(()=>{});};
   this.#pending.set(m.messageId,{type,resolve:finish(resolve),reject:finish(reject),onProgress});
   // Deadline or uncooperative cancellation never leaves an indefinitely live worker.
   const wait=Math.max(1,Math.min(this.#timeout,deadline===undefined?this.#timeout:deadline-Date.now()));
   timer=setTimeout(()=>this.#fatal(fail('WORKER_TIMEOUT')),wait);
   signal?.addEventListener('abort',abort,{once:true});
   this.#child.send(m,error=>{if(error)this.#fatal(fail('WORKER_SEND_FAILED'));});
  });
 }
 async describe(){check(this.#state==='ready','NOT_READY');const m=await this.#request('describe',{});check(JSON.stringify(m)===JSON.stringify(this.manifest),'MANIFEST_MISMATCH');return m;}
 async health(){check(this.#state==='ready','NOT_READY');const h=await this.#request('health',{});check(exact(h,['ok']) && typeof h.ok==='boolean','INVALID_HEALTH');if(!h.ok)this.#state='degraded';return h;}
 validateInvocation(tool,args,context) {
  check(this.#state==='ready','NOT_READY');const spec=this.manifest.tools.find(t=>t.name===tool);check(spec,'UNKNOWN_TOOL');
  validateValue(spec.inputSchema,args);validateContext(context);check(context.moduleRevision===this.revision,'STALE_REVISION');check(context.deadline>Date.now(),'DEADLINE_EXCEEDED');return spec;
 }
 async invoke(tool,args,context,options={}) {
  const spec=this.validateInvocation(tool,args,context);
  const result=await this.#request('invoke',{tool,args:structuredClone(args),context:structuredClone(context)},{...options,deadline:context.deadline});
  return validateResult(result,spec);
 }
 async shutdown() {
  const child=this.#child;
  if(!child){this.#state='installed_disabled';return;}
  if(this.#state==='stopping')return;
  const canRequest=['ready','degraded'].includes(this.#state);this.#state='stopping';
  try {if(canRequest)await this.#request('shutdown',{});}catch{}finally{
   if(child.exitCode===null && child.signalCode===null) {
    await new Promise(resolve=>{const timer=setTimeout(()=>child.kill('SIGKILL'),this.#timeout);child.once('exit',()=>{clearTimeout(timer);resolve();});});
   }
   if(this.#child===child)this.#child=undefined;this.#state='installed_disabled';
  }
 }
}
