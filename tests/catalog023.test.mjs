import test from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../desktop/store.cjs';
import {catalog} from '../desktop/catalog023.mjs';
import {loadBuiltinText} from '../modules/text/index.mjs';
import {mkdtempSync,mkdirSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
test('no project: real SDK + local MCP, explicit independent grants, restart, removal and stale approval',async t=>{
 const dir=mkdtempSync(join(realpathSync(tmpdir()),'catalog-')),file=join(dir,'db');let store=new Store(file),calls=0;
 const worker=await loadBuiltinText();await worker.start();await worker.describe();t.after(()=>worker.shutdown());
 const server=createServer(async(req,res)=>{
  let body='';for await(const chunk of req)body+=chunk;const {id,method,params}=JSON.parse(body);
  if(!id){res.writeHead(202);res.end();return}
  if(method==='tools/call')calls++;
  const result=method==='initialize'?{protocolVersion:params.protocolVersion,serverInfo:{name:'fixture',version:'1'},capabilities:{tools:{}}}:method==='tools/list'?{tools:[{name:'echo',inputSchema:{type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false}}]}:{content:[{type:'text',text:params.arguments.text}]};
  res.setHeader('content-type','application/json');res.end(JSON.stringify({jsonrpc:'2.0',id,result}));
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const open=()=>catalog({store,textModule:{ready:async()=>worker},personal:{state:()=>({connections:[]})}});let c=open();
 const ok=async()=>true,call=(id,scope='',approve=ok)=>c.call(scope,id,'Маяк',approve),grant=(id,scope,enabled=true)=>c.set(scope,id,enabled);
 const id=c.install('mcp','echo','http://127.0.0.1:'+server.address().port+'/mcp');assert.throws(()=>c.install('mcp','echo','http://example.org'));
 await assert.rejects(call(id));grant(id,'');await assert.rejects(call(id,'',async()=>false));assert.equal(calls,0);assert.equal(await call(id),'Маяк');assert.equal(calls,1);
 grant('text','');assert.match(await call('text'),/4/);assert.deepEqual(store.state().projects,[]);
 const skill=c.install('skill','Стиль','Кратко');const [a,b]=['A','B'].map(x=>{const p=join(dir,x);mkdirSync(p);store.createProject(p);grant(skill,p);return p});grant(skill,a,false);await assert.rejects(call(skill,a));assert.equal(await call(skill,b),'Кратко');await assert.rejects(call(skill));
 store.db.close();store=new Store(file);c=open();await assert.rejects(call(skill,a));assert.equal(await call(skill,b),'Кратко');
 await assert.rejects(call(id,'',async()=>{grant(id,null,false);grant(id,null);return true}));assert.equal(calls,1);
 c.remove(skill);await assert.rejects(call(skill,b));store.db.close();
});
test('revision-bound installed SDK package runs without project and stays disabled for other clients',async()=>{
 const {ModuleInstaller}=await import('../sdk/install.mjs'),{manifest}=await import('../modules/text/index.mjs');
 const {writeFileSync,copyFileSync}=await import('node:fs');
 const dir=mkdtempSync(join(realpathSync(tmpdir()),'catalog-')),src=join(dir,'src');mkdirSync(src);
 writeFileSync(join(src,'vardo.module.json'),JSON.stringify({...manifest,id:'test.vardo.stats'}));copyFileSync('modules/text/worker.mjs',join(src,'worker.mjs'));
 const installer=await ModuleInstaller.open(join(dir,'managed')),review=await installer.stageLocal(src);
 const record=await installer.commit({reviewId:review.reviewId,revision:review.revision,trust:true});
 const store=new Store(join(dir,'db')),c=catalog({installer,store,personal:{state:()=>({connections:[]})}});c.register(record);
 const id='sdk:'+record.revision;c.set('',id,true);assert.match(await c.call('',id,'Маяк',async()=>true),/characters":4/);
 await assert.rejects(installer.acquire(record.id));c.remove(id);await assert.rejects(c.call('',id,'Маяк',async()=>true));c.register(record);await assert.rejects(c.call('',id,'Маяк',async()=>true));store.db.close();
});
test('project catalogue cannot dispatch opaque tools under local-only policy',async()=>{
 const {privacyAdmission}=await import('../desktop/stage4-admission-privacy.mjs');
 const gate=privacyAdmission({policy:{guard(){throw Error('LOCAL_ONLY')}},consumers:()=>false});
 await assert.rejects(gate('A','catalogTool',[],()=>assert.fail()),/LOCAL_ONLY/);
});