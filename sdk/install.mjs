// Core-owned data-only installer. No subprocess, module import, hooks, npm or activation.
import * as fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {inspectLocalModule} from './host.mjs';
import {check,exact,validateManifest} from './protocol.mjs';
export const PACKAGE_LIMITS=Object.freeze({entries:1000,bytes:16*1024*1024,fileBytes:4*1024*1024,depth:16,pathBytes:512,reviewMs:15*60*1000});
const digest=x=>createHash('sha256').update(x).digest('hex');
const clone=x=>structuredClone(x);
const sha=x=>typeof x==='string' && /^[a-f0-9]{40}$/.test(x);
function packagePath(p){
 check(typeof p==='string' && p.length>0 && Buffer.byteLength(p)<=PACKAGE_LIMITS.pathBytes,'INVALID_PACKAGE_PATH');
 const parts=p.split('/');check(parts.length<=PACKAGE_LIMITS.depth && parts.every(s=>/^[A-Za-z0-9_. -]+$/.test(s) && s!=='.' && s!=='..' && !s.endsWith('.') && !s.endsWith(' ') && !s.startsWith(' ')),'INVALID_PACKAGE_PATH');
 check(!parts.some(s=>['node_modules','.git'].includes(s.toLowerCase())),'BUILD_REQUIRED');return p;
}
function budget(){return {entries:0,bytes:0,paths:new Set()};}
function account(b,p,size=0){packagePath(p);const key=p.toLowerCase();check(!b.paths.has(key),'PATH_COLLISION');b.paths.add(key);check(++b.entries<=PACKAGE_LIMITS.entries && Number.isSafeInteger(size) && size>=0 && size<=PACKAGE_LIMITS.fileBytes && (b.bytes+=size)<=PACKAGE_LIMITS.bytes,'PACKAGE_LIMIT');}
async function readBounded(file,max=PACKAGE_LIMITS.fileBytes){
 const handle=await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{const before=await handle.stat();check(before.isFile() && before.size<=max,'PACKAGE_LIMIT');const bytes=Buffer.alloc(before.size+1);let n=0;while(n<bytes.length){const r=await handle.read(bytes,n,bytes.length-n,null);if(!r.bytesRead)break;n+=r.bytesRead;}const after=await handle.stat();check(n===before.size && after.size===before.size && after.mtimeMs===before.mtimeMs,'REVISION_CHANGED');return bytes.subarray(0,n);}finally{await handle.close();}
}
async function copyPackage(source,destination){
 check(!(await fs.lstat(source)).isSymbolicLink(),'SYMLINK_DENIED');const root=await fs.realpath(source);check((await fs.lstat(root)).isDirectory(),'INVALID_PACKAGE_PATH');
 const b=budget();
 async function walk(rel=''){
  const dir=path.join(root,rel);check(await fs.realpath(dir)===dir,'SYMLINK_DENIED');
  for(const name of (await fs.readdir(dir)).sort()){
   const p=rel?rel+'/'+name:name,file=path.join(root,p),s=await fs.lstat(file);check(!s.isSymbolicLink(),'SYMLINK_DENIED');check(s.isFile() || s.isDirectory(),'PACKAGE_TYPE_DENIED');account(b,p,s.isFile()?s.size:0);
   if(s.isDirectory()){await fs.mkdir(path.join(destination,p));await walk(p);}else{const bytes=await readBounded(file);check(bytes.length===s.size,'REVISION_CHANGED');await fs.writeFile(path.join(destination,p),bytes,{flag:'wx',mode:0o600});}
  }
 }
 await walk();return b;
}
async function inspect(root){
 // Rewalk the managed copy before every trust boundary; do not trust cached manifest.
 const b=budget();
 async function walk(rel=''){for(const name of (await fs.readdir(path.join(root,rel))).sort()){const p=rel?rel+'/'+name:name,s=await fs.lstat(path.join(root,p));check(!s.isSymbolicLink(),'SYMLINK_DENIED');check(s.isFile()||s.isDirectory(),'PACKAGE_TYPE_DENIED');account(b,p,s.isFile()?s.size:0);if(s.isDirectory())await walk(p);}}
 check(!(await fs.lstat(root)).isSymbolicLink(),'SYMLINK_DENIED');await walk();
 const raw=await readBounded(path.join(root,'vardo.module.json'),1024*1024),manifest=validateManifest(JSON.parse(raw.toString('utf8')));
 for(const p of b.paths)if(p==='package.json'||p.endsWith('/package.json')){
  // Paths are recovered case-insensitively only for collision detection, not disk lookup.
  const original=await findPath(root,p);const pkg=JSON.parse((await readBounded(path.join(root,original),1024*1024)).toString('utf8'));
  check(!['scripts','dependencies','optionalDependencies','peerDependencies','devDependencies'].some(k=>pkg[k] && Object.keys(pkg[k]).length),'BUILD_REQUIRED');
 }
 const descriptor=await inspectLocalModule(root,manifest);return {descriptor,manifest,revision:descriptor.revision,manifestHash:digest(raw),bytes:b.bytes,entries:b.entries};
}
async function findPath(root,lower){let dir=root,parts=[];for(const segment of lower.split('/')){const name=(await fs.readdir(dir)).find(n=>n.toLowerCase()===segment);check(name,'INVALID_PACKAGE_PATH');parts.push(name);dir=path.join(dir,name);}return parts.join('/');}
async function githubJSON(fetcher,url,max,signal){
 const response=await fetcher(url,{method:'GET',redirect:'error',headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'VardoAI-data-only-installer'},signal});
 check(response.status===200,'GITHUB_HTTP_ERROR');const reader=response.body?.getReader();check(reader,'GITHUB_HTTP_ERROR');const chunks=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;check(total<=max,'GITHUB_RESPONSE_LIMIT');chunks.push(value);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}finally{await reader.cancel().catch(()=>{});}
}
async function downloadGitHub(fetcher,request,destination){
 check(exact(request,['owner','repo','commit']),'INVALID_GITHUB_SOURCE');const {owner,repo,commit}=request;check(sha(commit),'IMMUTABLE_COMMIT_REQUIRED');
 check(typeof owner==='string' && /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(owner) && typeof repo==='string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(repo),'INVALID_GITHUB_SOURCE');
 const base=`https://api.github.com/repos/${owner}/${repo}/git/`,signal=AbortSignal.timeout(60000),get=(suffix,max=2*1024*1024)=>githubJSON(fetcher,base+suffix,max,signal);
 const c=await get('commits/'+commit);check(c.sha===commit && sha(c.tree?.sha),'GITHUB_COMMIT_INVALID');
 const tree=await get('trees/'+c.tree.sha+'?recursive=1');check(tree.sha===c.tree.sha && tree.truncated===false && Array.isArray(tree.tree) && tree.tree.length<=PACKAGE_LIMITS.entries,'GITHUB_TREE_INVALID');
 const b=budget();for(const e of tree.tree){account(b,e.path,e.type==='blob'?e.size:0);check((e.type==='tree'&&e.mode==='040000') || (e.type==='blob'&&['100644','100755'].includes(e.mode)&&sha(e.sha)),'GITHUB_ENTRY_DENIED');}
 const byPath=new Map(tree.tree.map(e=>[e.path,e]));for(const e of tree.tree){const parts=e.path.split('/');for(let n=1;n<parts.length;n++)check(byPath.get(parts.slice(0,n).join('/'))?.type==='tree','GITHUB_TREE_INVALID');}
 // All metadata validated before creating a single downloaded path. No archive extractor.
 for(const e of [...tree.tree].sort((a,b)=>a.path.localeCompare(b.path))){
  const target=path.join(destination,e.path);if(e.type==='tree'){await fs.mkdir(target,{recursive:true});continue;}
  const blob=await get('blobs/'+e.sha,Math.ceil(e.size*1.5)+4096);
  check(blob.sha===e.sha && blob.encoding==='base64' && blob.size===e.size && typeof blob.content==='string','GITHUB_BLOB_INVALID');
  const encoded=blob.content.replace(/\n/g,''),bytes=Buffer.from(encoded,'base64');
  check(bytes.toString('base64')===encoded && bytes.length===e.size && createHash('sha1').update(Buffer.from(`blob ${bytes.length}\0`)).update(bytes).digest('hex')===e.sha,'GITHUB_BLOB_INVALID');
  await fs.mkdir(path.dirname(target),{recursive:true});await fs.writeFile(target,bytes,{flag:'wx',mode:0o600});
 }
 return {kind:'github',owner,repo,commit,tree:c.tree.sha};
}
const toolSignature=m=>digest(JSON.stringify(m.tools));
// One instance per app. Serial mutation queue prevents competing review/activation races.
// Storage is private Core-owned data; not a defense against a same-user OS attacker.
export class ModuleInstaller{
 #root;#fetcher;#records=Object.create(null);#reviews=new Map();#leases=new Map();#enabled=new Set();#tail=Promise.resolve();
 static async open(root,{fetcher=globalThis.fetch}={}){const i=new ModuleInstaller();i.#root=path.resolve(root);i.#fetcher=fetcher;await fs.mkdir(i.#root,{recursive:true,mode:0o700});check(!(await fs.lstat(i.#root)).isSymbolicLink(),'SYMLINK_DENIED');for(const d of ['packages','staging']){await fs.mkdir(path.join(i.#root,d),{recursive:true,mode:0o700});check(!(await fs.lstat(path.join(i.#root,d))).isSymbolicLink(),'SYMLINK_DENIED');}
  try{i.#records=JSON.parse((await readBounded(path.join(i.#root,'registry.json'),2*1024*1024)).toString());check(i.#records && typeof i.#records==='object' && !Array.isArray(i.#records),'REGISTRY_INVALID');for(const [id,r] of Object.entries(i.#records)){check(r.id===id && /^[a-f0-9]{64}$/.test(r.revision) && validateManifest(r.manifest).id===id && r.trust==='user_reviewed','REGISTRY_INVALID');if(r.pending){check(/^[a-f0-9]{64}$/.test(r.pending.revision) && validateManifest(r.pending.manifest).id===id,'REGISTRY_INVALID');i.#promote(r);}}}catch(e){if(e.code!=='ENOENT')throw e;}
  i.#records=Object.assign(Object.create(null),i.#records);
  // Activation never persists across restart; abandoned review bytes confer no trust.
  await i.#save();return i;
 }
 #serial(fn){const p=this.#tail.then(fn);this.#tail=p.catch(()=>{});return p;}
 async #save(){const tmp=path.join(this.#root,'registry-'+randomUUID()+'.json');await fs.writeFile(tmp,JSON.stringify(this.#records,null,2),{flag:'wx',mode:0o600});await fs.rename(tmp,path.join(this.#root,'registry.json'));}
 async #stage(load){return this.#serial(async()=>{
  check(this.#reviews.size<8,'REVIEW_LIMIT');const reviewId=randomUUID(),dir=path.join(this.#root,'staging',reviewId);await fs.mkdir(dir,{mode:0o700});
  try{const origin=await load(dir),data=await inspect(dir);const review={reviewId,origin,...data,createdAt:new Date().toISOString(),expiresAt:Date.now()+PACKAGE_LIMITS.reviewMs};delete review.descriptor;this.#reviews.set(reviewId,clone(review));return clone(review);}catch(e){await fs.rm(dir,{recursive:true,force:true});throw e;}
 });}
 stageLocal(folder){check(typeof folder==='string' && path.isAbsolute(folder),'INVALID_PACKAGE_PATH');check(!path.resolve(folder).startsWith(this.#root+path.sep) && path.resolve(folder)!==this.#root && !this.#root.startsWith(path.resolve(folder)+path.sep),'INVALID_PACKAGE_PATH');return this.#stage(async dir=>{const canonical=await fs.realpath(folder),managed=await fs.realpath(this.#root);check(canonical!==managed && !canonical.startsWith(managed+path.sep) && !managed.startsWith(canonical+path.sep),'INVALID_PACKAGE_PATH');await copyPackage(folder,dir);return {kind:'local',folder:canonical};});}
 stageGitHub(request){return this.#stage(dir=>downloadGitHub(this.#fetcher,request,dir));}
 discard(reviewId){return this.#serial(async()=>{check(this.#reviews.has(reviewId),'REVIEW_NOT_FOUND');this.#reviews.delete(reviewId);await fs.rm(path.join(this.#root,'staging',reviewId),{recursive:true,force:true});});}
 list(){return this.#serial(async()=>Object.values(this.#records).map(r=>({id:r.id,installationId:r.installationId,version:r.manifest.version,revision:r.revision,manifestHash:r.manifestHash,origin:clone(r.origin),installedAt:r.installedAt,trust:r.trust,settings:clone(r.manifest.settings??[]),ui:r.manifest.ui?clone(r.manifest.ui):null,state:this.#enabled.has(r.id)?'ready_for_activation':'installed_disabled',capabilityEpoch:r.capabilityEpoch,pendingRevision:r.pending?.revision??null})));}
 commit(request){return this.#serial(async()=>{
  check(exact(request,['reviewId','revision','trust']),'REVIEW_MISMATCH');const review=this.#reviews.get(request.reviewId);check(review,'REVIEW_NOT_FOUND');check(review.expiresAt>Date.now(),'REVIEW_EXPIRED');check(request.revision===review.revision,'REVIEW_MISMATCH');check(request.trust===true,'TRUST_REQUIRED');
  const stage=path.join(this.#root,'staging',review.reviewId),data=await inspect(stage);check(data.revision===review.revision && data.manifestHash===review.manifestHash,'REVISION_CHANGED');
  const id=data.manifest.id,previous=Object.hasOwn(this.#records,id)?this.#records[id]:undefined;check(!previous?.pending,'UPDATE_PENDING');
  const target=path.join(this.#root,'packages',review.revision);try{const exists=await inspect(target);check(exists.revision===review.revision,'REVISION_CHANGED');await fs.rm(stage,{recursive:true,force:true});}catch(e){if(e.code!=='ENOENT')throw e;await fs.rename(stage,target);}
  const record={id,installationId:previous?.installationId??randomUUID(),manifest:data.manifest,revision:data.revision,manifestHash:data.manifestHash,origin:review.origin,installedAt:new Date().toISOString(),trust:'user_reviewed',capabilityEpoch:previous?.capabilityEpoch??1};
  if(previous && (this.#leases.get(id)??0)>0){check(!previous.pending,'UPDATE_PENDING');previous.pending=record;}
  else{this.#records[id]=record;if(previous && toolSignature(previous.manifest)!==toolSignature(record.manifest)){record.capabilityEpoch++;this.#enabled.delete(id);}}
  await this.#save();this.#reviews.delete(review.reviewId);return {id,revision:data.revision,state:'installed_disabled',pending:!!this.#records[id].pending};
 });}
 #promote(r){if(!r.pending)return;const next=r.pending;if(toolSignature(r.manifest)!==toolSignature(next.manifest)){next.capabilityEpoch=r.capabilityEpoch+1;this.#enabled.delete(r.id);}this.#records[r.id]=next;}
 setEnabled(id,enabled){return this.#serial(async()=>{check(this.#records[id],'MODULE_NOT_FOUND');check(typeof enabled==='boolean','TRUST_REQUIRED');if(enabled)this.#enabled.add(id);else this.#enabled.delete(id);});}
 // One reviewed invocation; never enable a module for another consumer.
 acquireReviewed(id,revision){return this.#acquire(id,revision)}
 acquire(id){return this.#acquire(id,null)}
 #acquire(id,revision){return this.#serial(async()=>{
  const r=this.#records[id];check(r,'MODULE_NOT_FOUND');check(revision===null?this.#enabled.has(id):typeof revision==='string'&&revision===r.revision&&r.trust==='user_reviewed','MODULE_DISABLED');check(!r.pending,'UPDATE_PENDING');const data=await inspect(path.join(this.#root,'packages',r.revision));check(data.revision===r.revision && data.manifestHash===r.manifestHash,'REVISION_CHANGED');this.#leases.set(id,(this.#leases.get(id)??0)+1);let released=false;
  return Object.freeze({descriptor:data.descriptor,installationId:r.installationId,capabilityEpoch:r.capabilityEpoch,release:()=>this.#serial(async()=>{if(released)return;released=true;const count=this.#leases.get(id)-1;this.#leases.set(id,count);if(count===0 && this.#records[id].pending){this.#promote(this.#records[id]);await this.#save();}})});
 });}
}
