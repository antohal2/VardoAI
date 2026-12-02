import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID,createHash} from 'node:crypto';
// Removing staging validation, exact review binding or lease pinning must fail these tests.
const schema={type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false};
export const manifest={schemaVersion:1,id:'dev.vardo.install-fixture',name:'Benign install fixture',version:'1.0.0',coreApi:'^1.0.0',runtime:{kind:'node-worker',entry:'worker.mjs'},tools:[{name:'echo',title:'Echo',inputSchema:schema,outputSchema:schema,effect:'read',capabilities:[],idempotency:'supported',cancellation:'cooperative'}]};
const source=version=>`export default {async initialize(){},async invoke(n,a){await new Promise(r=>setTimeout(r,80));return {text:a.text+${JSON.stringify(version)}};},async health(){return {ok:true}},async shutdown(){}};`;
async function setup(t){const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/b015-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const folder=path.join(root,'source');await fs.mkdir(folder);await fs.writeFile(path.join(folder,'vardo.module.json'),JSON.stringify(manifest));await fs.writeFile(path.join(folder,'worker.mjs'),source('v1'));const {ModuleInstaller}=await import('../sdk/install.mjs');const installer=await ModuleInstaller.open(path.join(root,'managed'));return {root,folder,installer,ModuleInstaller};}
const approve=r=>({reviewId:r.reviewId,revision:r.revision,trust:true});
const ctx=revision=>({runId:randomUUID(),operationId:randomUUID(),deadline:Date.now()+5000,resourceHandles:[],moduleRevision:revision,settings:{},capabilityEpoch:1,contextEpoch:1,operationKey:null});
test('local stage is copied, reviewed exactly, installed disabled and persists without running code',async t=>{
 const {root,folder,installer,ModuleInstaller}=await setup(t);const review=await installer.stageLocal(folder);
 assert.equal(review.manifest.id,manifest.id);assert.equal(review.origin.kind,'local');assert.match(review.revision,/^[a-f0-9]{64}$/);assert.match(review.manifestHash,/^[a-f0-9]{64}$/);
 await assert.rejects(installer.commit({...approve(review),revision:'0'.repeat(64)}),{code:'REVIEW_MISMATCH'});
 await assert.rejects(installer.commit({...approve(review),trust:false}),{code:'TRUST_REQUIRED'});
 await fs.writeFile(path.join(folder,'worker.mjs'),'throw Error("not staged")');
 const installed=await installer.commit(approve(review));assert.equal(installed.state,'installed_disabled');
 await assert.rejects(installer.acquire(manifest.id),{code:'MODULE_DISABLED'});
 await assert.rejects(installer.commit(approve(review)),{code:'REVIEW_NOT_FOUND'});
 const reopened=await ModuleInstaller.open(path.join(root,'managed'));const [record]=await reopened.list();assert.equal(record.revision,review.revision);assert.equal(record.version,'1.0.0');assert.equal(record.trust,'user_reviewed');assert.equal(record.origin.folder,folder);assert.ok(record.installedAt);
});
test('benign worker invocation stays on old revision while update waits for the lease; changed tools disable',async t=>{
 const {folder,installer}=await setup(t);const {ModuleWorker}=await import('../sdk/host.mjs');
 const r1=await installer.stageLocal(folder);await installer.commit(approve(r1));await installer.setEnabled(manifest.id,true);
 const lease=await installer.acquire(manifest.id),worker=new ModuleWorker(lease.descriptor,{trusted:true});t.after(()=>worker.shutdown());await worker.start();
 const invocation=worker.invoke('echo',{text:'hello-'},ctx(worker.revision));
 await fs.writeFile(path.join(folder,'worker.mjs'),source('v2'));await fs.writeFile(path.join(folder,'vardo.module.json'),JSON.stringify({...manifest,version:'1.1.0'}));
 const r2=await installer.stageLocal(folder);await installer.commit(approve(r2));assert.notEqual(r2.revision,r1.revision);assert.equal((await installer.list())[0].revision,r1.revision);assert.equal((await installer.list())[0].pendingRevision,r2.revision);
 await assert.rejects(installer.acquire(manifest.id),{code:'UPDATE_PENDING'});assert.equal((await invocation).output.text,'hello-v1');await worker.shutdown();await lease.release();await lease.release();
 const next=await installer.acquire(manifest.id),w2=new ModuleWorker(next.descriptor,{trusted:true});t.after(()=>w2.shutdown());await w2.start();assert.equal((await w2.invoke('echo',{text:''},ctx(w2.revision))).output.text,'v2');await w2.shutdown();await next.release();
 const changed=structuredClone(manifest);changed.tools[0].capabilities=['files.write'];await fs.writeFile(path.join(folder,'vardo.module.json'),JSON.stringify(changed));const r3=await installer.stageLocal(folder);await installer.commit(approve(r3));const [state]=await installer.list();assert.equal(state.state,'installed_disabled');assert.equal(state.capabilityEpoch,2);await assert.rejects(installer.acquire(manifest.id),{code:'MODULE_DISABLED'});
});
test('staging rejects symlinks, path aliases, hooks, dependencies, invalid manifest, missing entry and size/count bounds',async t=>{
 for(const [name,mutate,code] of [
 ['symlink',f=>fs.symlink('/etc/passwd',path.join(f,'link')),'SYMLINK_DENIED'],
 ['path',f=>fs.writeFile(path.join(f,'bad\\name'),'x'),'INVALID_PACKAGE_PATH'],
 ['hooks',f=>fs.writeFile(path.join(f,'package.json'),JSON.stringify({scripts:{postinstall:'touch should-not-exist'}})),'BUILD_REQUIRED'],
 ['deps',f=>fs.writeFile(path.join(f,'package.json'),JSON.stringify({dependencies:{x:'*'}})),'BUILD_REQUIRED'],
 ['node_modules',f=>fs.mkdir(path.join(f,'node_modules')),'BUILD_REQUIRED'],
 ['incompatible',f=>fs.writeFile(path.join(f,'vardo.module.json'),JSON.stringify({...manifest,coreApi:'^2.0.0'})),'INCOMPATIBLE_API'],
 ['entry escape',f=>fs.writeFile(path.join(f,'vardo.module.json'),JSON.stringify({...manifest,runtime:{kind:'node-worker',entry:'../x'}})),'INVALID_ENTRY'],
 ['missing entry',f=>fs.unlink(path.join(f,'worker.mjs')),'ENOENT'],
 ['large file',f=>fs.writeFile(path.join(f,'big'),Buffer.alloc(4*1024*1024+1)),'PACKAGE_LIMIT'],
 ['count',async f=>{for(let i=0;i<1000;i++)await fs.mkdir(path.join(f,'d'+i));},'PACKAGE_LIMIT']
 ])await t.test(name,async st=>{const {folder,installer}=await setup(st);await mutate(folder);await assert.rejects(installer.stageLocal(folder),{code});assert.deepEqual(await installer.list(),[]);});
});
const sha=bytes=>createHash('sha1').update(Buffer.from(`blob ${bytes.length}\0`)).update(bytes).digest('hex');
async function githubFixture(t,alter=x=>x){const f=await setup(t),commit='a'.repeat(40),tree='b'.repeat(40),files={'vardo.module.json':Buffer.from(JSON.stringify(manifest)),'worker.mjs':Buffer.from('throw Error("FETCHED CODE MUST NEVER RUN")')},calls=[];
 const entries=Object.entries(files).map(([path,bytes])=>({path,type:'blob',mode:'100644',size:bytes.length,sha:sha(bytes)}));
 const fetcher=async(url,options)=>{calls.push(url);assert.equal(options.redirect,'error');let data;if(url.endsWith('/git/commits/'+commit))data={sha:commit,tree:{sha:tree}};else if(url.endsWith('/git/trees/'+tree+'?recursive=1'))data={sha:tree,truncated:false,tree:entries};else {const bytes=Object.values(files).find(b=>url.endsWith('/git/blobs/'+sha(b)));assert.ok(bytes);data={sha:sha(bytes),encoding:'base64',size:bytes.length,content:bytes.toString('base64')};}return new Response(JSON.stringify(alter(data)),{status:200});};
 const installer=await f.ModuleInstaller.open(path.join(f.root,'github'),{fetcher});return {...f,installer,calls,request:{owner:'vardo-fixture',repo:'benign',commit}};
}
test('GitHub immutable commit downloads validated blobs read-only, pins provenance and never executes fetched code',async t=>{const {installer,request,calls}=await githubFixture(t);for(const commit of ['main','v1','abc','A'.repeat(40),'../escape'])await assert.rejects(installer.stageGitHub({...request,commit}),{code:'IMMUTABLE_COMMIT_REQUIRED'});const review=await installer.stageGitHub(request);assert.equal(review.origin.commit,request.commit);assert.equal(calls.length,4);assert.ok(calls.every(u=>u.startsWith('https://api.github.com/repos/vardo-fixture/benign/git/')));await installer.commit(approve(review));assert.equal((await installer.list())[0].state,'installed_disabled');});
test('GitHub rejects traversal, symlink, submodule, truncation, corrupt blob, identity mismatch and network failure',async t=>{
 for(const [name,alter,code] of [
 ['case collision',x=>Array.isArray(x.tree)?{...x,tree:[...x.tree,{...x.tree[0],path:x.tree[0].path.toUpperCase()}]}:x,'PATH_COLLISION'],
 ['truncated',x=>x.tree instanceof Array?{...x,truncated:true}:x,'GITHUB_TREE_INVALID'],
 ['traversal',x=>x.tree instanceof Array?{...x,tree:[{...x.tree[0],path:'../escape'}]}:x,'INVALID_PACKAGE_PATH'],
 ['symlink',x=>x.tree instanceof Array?{...x,tree:[{...x.tree[0],mode:'120000'}]}:x,'GITHUB_ENTRY_DENIED'],
 ['submodule',x=>x.tree instanceof Array?{...x,tree:[{...x.tree[0],mode:'160000',type:'commit'}]}:x,'GITHUB_ENTRY_DENIED'],
 ['corrupt blob',x=>x.content?{...x,content:Buffer.from('bad').toString('base64')}:x,'GITHUB_BLOB_INVALID'],
 ['commit mismatch',x=>x.tree && !Array.isArray(x.tree)?{...x,sha:'c'.repeat(40)}:x,'GITHUB_COMMIT_INVALID']
 ])await t.test(name,async st=>{const f=await githubFixture(st,alter);await assert.rejects(f.installer.stageGitHub(f.request),{code});assert.deepEqual(await f.installer.list(),[]);});
 const f=await setup(t),i=await f.ModuleInstaller.open(path.join(f.root,'offline'),{fetcher:async()=>new Response('denied',{status:403})});await assert.rejects(i.stageGitHub({owner:'a',repo:'b',commit:'a'.repeat(40)}),{code:'GITHUB_HTTP_ERROR'});
});
test('discarded review and managed/staged tampering fail closed; reopen disables previous activation',async t=>{
 const {root,folder,installer,ModuleInstaller}=await setup(t);const r=await installer.stageLocal(folder);await installer.discard(r.reviewId);await assert.rejects(installer.commit(approve(r)),{code:'REVIEW_NOT_FOUND'});
 const r2=await installer.stageLocal(folder);const staging=path.join(root,'managed','staging',r2.reviewId,'worker.mjs');await fs.writeFile(staging,'modified');await assert.rejects(installer.commit(approve(r2)),{code:'REVISION_CHANGED'});
 const r3=await installer.stageLocal(folder);await installer.commit(approve(r3));await installer.setEnabled(manifest.id,true);const reopened=await ModuleInstaller.open(path.join(root,'managed'));await assert.rejects(reopened.acquire(manifest.id),{code:'MODULE_DISABLED'});
 await fs.writeFile(path.join(root,'managed','packages',r3.revision,'worker.mjs'),'tampered');await assert.rejects(installer.acquire(manifest.id),{code:'REVISION_CHANGED'});
});

test('storage overlap, root symlink, nested path depth, aggregate bytes and replayed pending update fail closed',async t=>{
 const {root,folder,installer}=await setup(t);
 const alias=path.join(root,'alias');await fs.symlink(folder,alias);await assert.rejects(installer.stageLocal(alias),{code:'SYMLINK_DENIED'});
 const parentAlias=path.join(root,'parent-alias');await fs.symlink(root,parentAlias);await assert.rejects(installer.stageLocal(path.join(parentAlias,'managed')),{code:'INVALID_PACKAGE_PATH'});
 assert.throws(()=>installer.stageLocal(path.join(root,'managed')),{code:'INVALID_PACKAGE_PATH'});
 let dir=folder;for(let i=0;i<17;i++){dir=path.join(dir,'nested');await fs.mkdir(dir);}await assert.rejects(installer.stageLocal(folder),{code:'INVALID_PACKAGE_PATH'});await fs.rm(path.join(folder,'nested'),{recursive:true});
 for(let i=0;i<5;i++)await fs.writeFile(path.join(folder,'large'+i),Buffer.alloc(4*1024*1024));await assert.rejects(installer.stageLocal(folder),{code:'PACKAGE_LIMIT'});for(let i=0;i<5;i++)await fs.unlink(path.join(folder,'large'+i));
 const r1=await installer.stageLocal(folder);await installer.commit(approve(r1));await installer.setEnabled(manifest.id,true);const lease=await installer.acquire(manifest.id);
 await fs.writeFile(path.join(folder,'worker.mjs'),source('v2'));const r2=await installer.stageLocal(folder);await installer.commit(approve(r2));await fs.writeFile(path.join(folder,'worker.mjs'),source('v3'));const r3=await installer.stageLocal(folder);await assert.rejects(installer.commit(approve(r3)),{code:'UPDATE_PENDING'});
 // Rejected concurrent update must leave its exact reviewed stage intact and retryable.
 assert.ok((await fs.stat(path.join(root,'managed/staging',r3.reviewId))).isDirectory());await lease.release();await installer.commit(approve(r3));assert.equal((await installer.list())[0].revision,r3.revision);
});
test('GitHub bounds response bytes before parsing, rejects missing parent metadata and never follows redirects',async t=>{
 const f=await githubFixture(t,x=>Array.isArray(x.tree)?{...x,tree:[{...x.tree[0],path:'missing/file'}]}:x);await assert.rejects(f.installer.stageGitHub(f.request),{code:'GITHUB_TREE_INVALID'});
 const {root,ModuleInstaller}=await setup(t);const i=await ModuleInstaller.open(path.join(root,'oversize-response'),{fetcher:async()=>new Response(' '.repeat(2*1024*1024+1),{status:200})});await assert.rejects(i.stageGitHub(f.request),{code:'GITHUB_RESPONSE_LIMIT'});
 const r=await ModuleInstaller.open(path.join(root,'redirect'),{fetcher:async()=>new Response('',{status:302,headers:{Location:'https://evil.invalid'}})});await assert.rejects(r.stageGitHub(f.request),{code:'GITHUB_HTTP_ERROR'});
});
