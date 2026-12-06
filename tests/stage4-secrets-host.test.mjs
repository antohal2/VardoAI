import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fixture,config,deferred} from './stage4-secrets-fixture.mjs';
import {protectedFixture} from './protected-mcp-fixture.mjs';
import {MCPService} from '../core/mcp.mjs';

for(const reason of ['cancel','expire'])test('S16 '+reason+' during actual encryption zeroes late credential before publication',async()=>{
 const f=await fixture();try{
  const entered=deferred(),release=deferred();f.state.encryptHook=async()=>{entered.resolve();await release.promise};const pending=f.importSecret();await entered.promise;
  if(reason==='cancel')await f.request({operation:'cancel'});else f.state.clock+=1000;
  release.resolve();assert.equal((await pending).code,reason==='cancel'?'CANCELLED':'SECRETS_EXPIRED');assert.equal(f.blobs[0].every(b=>b===0),true);assert.deepEqual((await f.request({operation:'list'})).result.entries,[]);
 }finally{await f.close()}
});
const withFixture=fn=>async()=>{const f=await fixture();try{await fn(f)}finally{await f.close()}};
const ok=r=>{assert.equal(r.ok,true,JSON.stringify(r));return r.result};

test('S16 actual trusted importer → encrypted credential → consumer → copy → revoke, no value egress',withFixture(async f=>{
 const list=ok(await f.request({operation:'list'}));assert.deepEqual(list.entries,[]);assert.equal(list.backend.readiness,'NOT_STARTED');assert.equal(f.counts.ready,0);assert.equal(f.counts.pick,0);assert.equal(f.counts.approval,0);
 const result=ok(await f.importSecret()),e=result.entry;assert.equal(e.mask,'••••••••');assert.equal(result.receipt.outcome,'succeeded');assert.equal(f.counts.pick,1);assert.equal(f.counts.approval,2);assert.equal(f.counts.encrypt,1);assert.equal(f.counts.import,1);
 assert.equal(f.blobs[0].includes(Buffer.from(f.token)),false);assert.equal((await f.credentials.authorization(e.projectId,result.configuration))==='Bearer '+f.token,true);
 for(const [p,c] of [['/synthetic/other',result.configuration],[e.projectId,{...result.configuration,url:result.configuration.url+'/other'}],[e.projectId,{...result.configuration,protocolVersion:'2025-06-18'}],[e.projectId,{...result.configuration,auth:{...result.configuration.auth,type:'oauth'}}]])await assert.rejects(f.credentials.authorization(p,c),{code:'MCP_CREDENTIAL_DENIED'});
 const copied=ok(await f.request({operation:'copyReference',id:e.id,revision:e.revision}));assert.deepEqual(f.copies,[e.credentialRef]);assert.equal(copied.reference,e.credentialRef);assert.notEqual(copied.reference,f.token);
 const revoked=ok(await f.request({operation:'revoke',id:e.id,revision:e.revision}));assert.equal(revoked.entry.status,'revoked');assert.equal(revoked.entry.credentialRef,null);assert.equal(f.connections[0].ref,e.credentialRef);assert.equal(f.blobs[0].every(b=>b===0),true);
 await assert.rejects(f.credentials.authorization(e.projectId,result.configuration),{code:'MCP_CREDENTIAL_DENIED'});
 assert.equal((await f.request({operation:'copyReference',id:e.id,revision:2})).code,'SECRETS_NOT_FOUND');
 const publicData=JSON.stringify([list,result,copied,revoked,await f.request({operation:'list'}),f.dialogs.map(d=>({title:d.title,message:d.message,detail:d.detail})),f.connections]);assert.equal(publicData.includes(f.token),false);assert.equal(JSON.stringify(result).includes(f.file),false);
}));

test('S16 replace preserves old on failed save, then swaps exact revision and retires old consumer',withFixture(async f=>{
 const first=ok(await f.importSecret());f.state.encryptError=true;
 const failed=await f.request({operation:'replace',id:first.entry.id,revision:1});assert.equal(failed.code,'MCP_SECRET_BACKEND_UNAVAILABLE');assert.equal(JSON.stringify(failed).includes(f.token),false);
 assert.equal((await f.credentials.authorization(first.entry.projectId,first.configuration))==='Bearer '+f.token,true);assert.equal(ok(await f.request({operation:'list'})).entries[0].revision,1);assert.equal(f.connections.length,0);
 f.state.encryptError=false;const second=ok(await f.request({operation:'replace',id:first.entry.id,revision:1}));assert.equal(second.entry.id,first.entry.id);assert.equal(second.entry.revision,2);assert.notEqual(second.entry.credentialRef,first.entry.credentialRef);
 await assert.rejects(f.credentials.authorization(first.entry.projectId,first.configuration),{code:'MCP_CREDENTIAL_DENIED'});assert.equal((await f.credentials.authorization(second.entry.projectId,second.configuration))==='Bearer '+f.token,true);
 assert.equal((await f.request({operation:'revoke',id:first.entry.id,revision:1})).code,'SECRETS_STALE_REVISION');
}));

test('S16 full schema and trusted sender reject paths, values, authority, extra args before effects',withFixture(async f=>{
 const input={operation:'import',name:'Synthetic',configuration:config()};
 for(const r of [{...input,token:f.token},{...input,path:f.file},{...input,projectId:'/synthetic/other'},{...input,approved:true},{...input,origin:'main'},{...input,name:'bad\nname'},{...input,configuration:{...config(),token:f.token}},{...input,configuration:{...config(),auth:{type:'bearer',credentialRef:'existing'}}},null,[],{operation:'list',projectId:'/synthetic/other'},{operation:'revoke',id:'unknown',revision:1.2}])assert.equal((await f.request(r)).ok,false);
 assert.equal((await f.handlers.secrets(f.event,input,'extra')).code,'INVALID_INPUT');
 assert.throws(()=>f.handlers.secrets({sender:{},senderFrame:{}},input),/UNTRUSTED_SENDER/);
 assert.equal(f.counts.pick,0);assert.equal(f.counts.ready,0);assert.equal(f.counts.approval,0);assert.equal(f.counts.import,0);
}));

test('S16 actual native read path rejects nonprivate files, symlinks, directories and bad tokens',withFixture(async f=>{
 await fs.chmod(f.file,0o644);assert.equal((await f.importSecret()).code,'MCP_INVALID_CREDENTIAL_FILE');assert.equal(f.counts.import,0);await fs.chmod(f.file,0o600);
 const link=path.join(f.root,'symlink');await fs.symlink(f.file,link);f.state.file=link;assert.equal((await f.importSecret()).ok,false);assert.equal(f.counts.import,0);
 f.state.file=f.root;assert.equal((await f.importSecret()).ok,false);assert.equal(f.counts.import,0);
 f.state.file=f.file;await fs.writeFile(f.file,'a'.repeat(4097));assert.equal((await f.importSecret()).code,'MCP_INVALID_CREDENTIAL_FILE');
 await fs.writeFile(f.file,'invalid token with spaces');assert.equal((await f.importSecret()).code,'MCP_INVALID_CREDENTIAL');assert.equal(f.counts.encrypt,0);
}));

test('S16 unavailable isolated backend has explicit reason, no plaintext fallback or success receipt',withFixture(async f=>{
 f.state.available=false;const result=await f.importSecret();assert.deepEqual(result,{ok:false,code:'MCP_SECRET_BACKEND_UNAVAILABLE'});assert.equal(f.counts.encrypt,0);assert.equal(f.refs.length,0);
 const state=ok(await f.request({operation:'list'}));assert.deepEqual(state.entries,[]);assert.equal(state.backend.readiness,'BACKEND_UNAVAILABLE');
}));

test('S16 existing eight-credential capacity fails replacement safely without dropping old credential',withFixture(async f=>{
 const imported=[];for(let i=0;i<8;i++)imported.push(ok(await f.importSecret('Synthetic '+i)));
 const first=imported[0],result=await f.request({operation:'replace',id:first.entry.id,revision:1});assert.equal(result.code,'MCP_CREDENTIAL_LIMIT');assert.equal(ok(await f.request({operation:'list'})).entries.length,8);assert.equal((await f.credentials.authorization(first.entry.projectId,first.configuration))==='Bearer '+f.token,true);assert.equal(f.counts.revoke,0);
}));

for(const phase of ['first approval','picker','final approval','encryption'])test('S16 stale epoch at '+phase+' prevents credential publication',withFixture(async f=>{
 if(phase==='first approval')f.state.approvalHook=()=>{f.state.contextEpoch++;return {response:1}};
 if(phase==='picker')f.state.pickerHook=()=>{f.state.contextEpoch++};
 if(phase==='final approval')f.state.approvalHook=o=>{if(o.title==='Секреты · точный импорт')f.state.contextEpoch++;return {response:1}};
 if(phase==='encryption')f.state.encryptHook=()=>{f.state.contextEpoch++};
 const result=await f.importSecret();assert.equal(result.code,'STALE_SCOPE');assert.deepEqual(ok(await f.request({operation:'list'})).entries,[]);
 if(phase==='encryption'){assert.equal(f.refs.length,1);assert.equal(f.blobs[0].every(b=>b===0),true);await assert.rejects(f.credentials.authorization('/synthetic/secrets-A',{...config(),auth:{type:'bearer',credentialRef:f.refs[0]}}),{code:'MCP_CREDENTIAL_DENIED'})}else assert.equal(f.counts.import,0);
}));

test('S16 picker project switch, denial, expiration and cancellation cause zero encryption',withFixture(async f=>{
 f.state.pickerHook=()=>{f.state.folder='/synthetic/secrets-B'};assert.equal((await f.importSecret()).code,'STALE_SCOPE');assert.equal(f.counts.encrypt,0);f.state.folder='/synthetic/secrets-A';f.state.pickerHook=null;
 f.state.approvalHook=()=>({response:0});assert.equal((await f.importSecret()).code,'APPROVAL_DENIED');assert.equal(f.counts.encrypt,0);
 f.state.approvalHook=o=>({response:o.title==='Секреты · точный импорт'?0:1});assert.equal((await f.importSecret()).code,'APPROVAL_DENIED');assert.equal(f.counts.encrypt,0);
 f.state.approvalHook=()=>{f.state.clock+=1000;return {response:1}};assert.equal((await f.importSecret()).code,'SECRETS_EXPIRED');assert.equal(f.counts.encrypt,0);
 const waiting=deferred(),release=deferred();f.state.approvalHook=async()=>{waiting.resolve();await release.promise;return {response:1}};const pending=f.importSecret();await waiting.promise;assert.equal(ok(await f.request({operation:'cancel'})).cancelled,true);release.resolve();assert.equal((await pending).code,'CANCELLED');assert.equal(f.counts.encrypt,0);
}));

test('S16 request mutation cannot alter exact approved target; two imports cannot reuse one pending action',withFixture(async f=>{
 const entered=deferred(),release=deferred();f.state.approvalHook=async()=>{entered.resolve();await release.promise;return {response:1}};
 const r={operation:'import',name:'Exact name',configuration:config()},pending=f.request(r);await entered.promise;r.name='Mutated';r.configuration.url='http://127.0.0.1:41235/evil';
 assert.equal((await f.importSecret()).code,'SECRETS_BUSY');release.resolve();const result=ok(await pending);assert.equal(result.entry.name,'Exact name');assert.equal(result.configuration.url,config().url);assert.equal(f.counts.encrypt,1);assert.equal(f.dialogs.some(d=>d.detail.includes('Mutated')),false);
}));

test('S16 concurrent revoke wins against pending replacement; late approval cannot resurrect reference',withFixture(async f=>{
 const first=ok(await f.importSecret()),waiting=deferred(),release=deferred();f.state.approvalHook=async o=>{if(o.title==='Секреты · точный импорт'){waiting.resolve();await release.promise}return {response:1}};
 const replacement=f.request({operation:'replace',id:first.entry.id,revision:1});await waiting.promise;
 ok(await f.request({operation:'revoke',id:first.entry.id,revision:1}));release.resolve();assert.equal((await replacement).code,'STALE_SCOPE');assert.equal(f.counts.encrypt,1);assert.equal(ok(await f.request({operation:'list'})).entries[0].status,'revoked');
}));

test('S16 two-window revoke decisions are single-use, revoked reference denied during actual async decrypt',withFixture(async f=>{
 const first=ok(await f.importSecret()),waiting=deferred(),release=deferred();f.state.decryptHook=async()=>{waiting.resolve();await release.promise};
 const auth=f.credentials.authorization(first.entry.projectId,first.configuration);await waiting.promise;
 const approve=deferred(),seen=deferred();let count=0;f.state.approvalHook=async()=>{count++;if(count===2)seen.resolve();await approve.promise;return {response:1}};
 const r={operation:'revoke',id:first.entry.id,revision:1},one=f.request(r),two=f.request(r);await seen.promise;approve.resolve();const both=await Promise.all([one,two]);assert.equal(both.filter(r=>r.ok).length,1);assert.equal(f.counts.revoke,1);release.resolve();await assert.rejects(auth,{code:'MCP_CREDENTIAL_DENIED'});
}));

test('S16 existing attachMCPAuth public Bearer routes are tracked and cannot bypass guards',withFixture(async f=>{
 const result=await f.handlers.mcpCredentialImport(f.event,config());assert.equal(result.ok,true);const list=ok(await f.request({operation:'list'}));assert.equal(list.entries.length,1);assert.equal(list.entries[0].credentialRef,result.configuration.auth.credentialRef);assert.equal(f.counts.approval,2);
 const bad={...config(),projectId:'/other'};assert.equal((await f.handlers.mcpCredentialImport(f.event,bad)).ok,false);
 assert.equal((await f.handlers.mcpCredentialImport(f.event,config(),f.file)).code,'INVALID_INPUT');
 const revoked=await f.handlers.mcpCredentialRevoke(f.event,list.entries[0].credentialRef);assert.equal(revoked.ok,true);await assert.rejects(f.credentials.authorization(list.projectId,result.configuration),{code:'MCP_CREDENTIAL_DENIED'});
 assert.equal((await f.handlers.mcpCredentialRevoke(f.event,list.entries[0].credentialRef)).code,'SECRETS_NOT_FOUND');
}));

test('S16 close during real encryption erases late ciphertext and denies publication',withFixture(async f=>{
 const waiting=deferred(),release=deferred();f.state.encryptHook=async()=>{waiting.resolve();await release.promise};const pending=f.importSecret();await waiting.promise;f.host.close();release.resolve();assert.equal((await pending).code,'SECRETS_CLOSED');assert.equal(f.blobs[0].every(b=>b===0),true);assert.equal((await f.request({operation:'list'})).code,'SECRETS_CLOSED');
}));

test('S16 host selection reconciliation prevents A→B→A late approval even without Core epoch bump',withFixture(async f=>{
 const waiting=deferred(),release=deferred();f.state.approvalHook=async()=>{waiting.resolve();await release.promise;return {response:1}};
 const pending=f.importSecret();await waiting.promise;f.state.folder='/synthetic/secrets-B';f.host.reconcileContext();f.state.folder='/synthetic/secrets-A';f.host.reconcileContext();release.resolve();assert.equal((await pending).code,'STALE_SCOPE');assert.equal(f.counts.encrypt,0);
}));

test('S16 revoke cancellation, expiration, denial and selection roundtrip leave live credential unchanged',withFixture(async f=>{
 const first=ok(await f.importSecret()),r={operation:'revoke',id:first.entry.id,revision:1};
 f.state.approvalHook=()=>({response:0});assert.equal((await f.request(r)).code,'APPROVAL_DENIED');
 f.state.approvalHook=()=>{f.state.clock+=1000;return {response:1}};assert.equal((await f.request(r)).code,'SECRETS_EXPIRED');
 let waiting=deferred(),release=deferred();f.state.approvalHook=async()=>{waiting.resolve();await release.promise;return {response:1}};let pending=f.request(r);await waiting.promise;ok(await f.request({operation:'cancel'}));release.resolve();assert.equal((await pending).code,'CANCELLED');
 waiting=deferred();release=deferred();pending=f.request(r);await waiting.promise;f.state.folder='/synthetic/secrets-B';f.host.reconcileContext();f.state.folder='/synthetic/secrets-A';f.host.reconcileContext();release.resolve();assert.equal((await pending).code,'STALE_SCOPE');assert.equal(f.counts.revoke,0);assert.equal((await f.credentials.authorization(first.entry.projectId,first.configuration))==='Bearer '+f.token,true);
}));

test('S16 real MCPService Bearer consumer receives auth on synthetic wire only for exact binding; revoke disconnects',withFixture(async f=>{
 const wire=await protectedFixture(),wrongWire=await protectedFixture(),journal=[];let trust=0,approve=0;
 const service=new MCPService({current:()=>({active:true,contextEpoch:1,capabilityEpoch:1}),policy:()=>({mode:'confirm',rules:[]}),trust:()=>{trust++;return true},approve:()=>{approve++;return true},journal:r=>journal.push(r),authorization:(p,c)=>f.credentials.authorization(p,c)});f.state.mcpService=service;
 try{
  await fs.writeFile(f.file,wire.token);const imported=ok(await f.request({operation:'import',name:'Wire fixture',configuration:{...config(),url:wire.url}}));assert.equal(wire.requests.length,0);assert.equal(trust,0);assert.equal(approve,0);
  const connection=await service.connect(imported.entry.projectId,imported.configuration);const result=await service.invoke(imported.entry.projectId,{connectionId:connection.id,tool:'echo',args:{text:'synthetic only'}},{runId:'synthetic-secret-wire-run'});assert.equal(result.content[0].text,'synthetic only');assert.equal(wire.effects,1);assert.equal(wire.requests.every(r=>r.authenticated),true);assert.equal(trust,1);assert.equal(approve,1);
  await assert.rejects(service.connect('/synthetic/secrets-B',imported.configuration),{code:'MCP_CREDENTIAL_DENIED'});await assert.rejects(service.connect(imported.entry.projectId,{...imported.configuration,url:wrongWire.url}),{code:'MCP_CREDENTIAL_DENIED'});assert.equal(wrongWire.requests.length,0);
  ok(await f.request({operation:'revoke',id:imported.entry.id,revision:1}));assert.deepEqual(service.list(imported.entry.projectId),[]);await assert.rejects(service.invoke(imported.entry.projectId,{connectionId:connection.id,tool:'echo',args:{text:'must not send'}},{runId:'after-revoke'}),{code:'CONNECTION_DENIED'});assert.equal(wire.effects,1);assert.equal(JSON.stringify([journal,wire.requests,imported]).includes(wire.token),false);
 }finally{await service.close();f.state.mcpService=null;await wire.close();await wrongWire.close()}
}));
