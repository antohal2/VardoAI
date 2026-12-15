import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {catalog} from '../desktop/catalog023.mjs';
import {choices,selectedTool} from '../desktop/plan-tool026.cjs';

test('plan capabilities separate projects and exclude personal, denied and revoked tools',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 let rules=[];
 const store={db,requireProject:p=>assert.ok(['/A','/B'].includes(p)),policy:()=>({mode:'rules',rules})};
 const open=()=>catalog({store,personal:{connections:()=>[]}});
 let c=open();const list=p=>choices(store,c,p);
 c.set('/A','text',true);c.set('','text',true);
 assert.deepEqual(list(''),[]);assert.deepEqual(list('/B'),[]);
 const [tool]=list('/A');assert.equal(tool.id,'text');
 assert.deepEqual(Object.keys(tool).sort(),['digest','id','kind','name']);
 c.set('/B','text',true);assert.notEqual(list('/B')[0].digest,tool.digest);
 rules=[{project:'/A',scope:'project',resource:'',tool:'text_summarize',decision:'deny'}];
 assert.deepEqual(list('/A'),[]);assert.equal(list('/B').length,1);rules=[];
 for(const scope of ['/A',null]){
  const old=list('/A')[0];c.set(scope,'text',false);assert.deepEqual(list('/A'),[]);
  c.set(scope,'text',true);c=open();
  assert.throws(()=>selectedTool({tool:old,argument:'x'},list('/A')),/отключено/);
 }
});
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {Store} from '../desktop/store.cjs';
import {createFilesService} from '../core/files.mjs';
import {createToolBroker} from '../core/broker.mjs';
import {makeRun} from '../core/contracts.mjs';
function sources(t){
 const temp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'plan027-'))),folder=path.join(temp,'project');
 fs.mkdirSync(folder);const store=new Store(path.join(temp,'db'));
 t.after(()=>{store.close();fs.rmSync(temp,{recursive:true,force:true})});
 store.createProject(folder);store.select(folder);store.setMode(folder,'autonomous');
 for(const name of ['one.md','two.txt','three.csv','other.js']){
  fs.writeFileSync(path.join(folder,name),name+' synthetic');if(name!=='other.js')store.addSource(folder,folder,name);
 }
 fs.writeFileSync(path.join(temp,'outside.md'),'outside');fs.symlinkSync(temp,path.join(folder,'escape'));
 const project=()=>store.project(folder),currentEpochs=()=>store.epochs(folder);
 async function files(request){
  const runId=store.begin('test','Files v1','',folder),signal=new AbortController().signal;
  const snapshot=makeRun({runId,projectId:folder,model:'Files v1',connectionId:'files',...currentEpochs()});
  const broker=createToolBroker({snapshot,signal,currentEpochs,policy:()=>store.policy(folder),journal(){},approve:async()=>true});
  return {ok:true,...await createFilesService({broker,signal,currentEpochs,projectId:folder,projectContext:project}).execute(request)};
 }
 return {folder,store,project,files,currentEpochs};
}
test('plan path search uses Files, excludes symlinks, marks omissions and rejects revocation',async t=>{
 const {findSources}=await import('../core/plan-sources.cjs');
 const f=sources(t),result=await findSources('.',f);
 assert.deepEqual(result.items.map(x=>x.path).sort(),['one.md','three.csv','two.txt']);
 assert.equal(result.partial,true);assert.ok(result.items.every(x=>x.sourceId&&!x.text));
 await assert.rejects(findSources('.',{...f,files:async req=>{
  const page=await f.files(req);f.store.revokeRoot(f.folder,f.folder);return page;
 }}));
});
