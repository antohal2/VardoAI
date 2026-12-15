import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import os from 'node:os';import path from 'node:path';
import {Store} from '../desktop/store.cjs';
import {createStage4Connections} from '../desktop/stage4-connections-host.mjs';
import {createStage4Privacy} from '../desktop/stage4-privacy-host.mjs';

function fixture(t,origin='http://127.0.0.1:1234'){
 const dir=mkdtempSync(path.join(os.tmpdir(),'stage4-connections-')),file=path.join(dir,'test.sqlite');let store=new Store(file);
 const a='/synthetic/connections-A',b='/synthetic/connections-B';store.select(b);store.select(a);
 const remote=store.addCodexConnection(a,'gpt-6.2-sol'),local=store.addLocalConnection(a,{origin,model:'fixture-local'}),dialog=store.createDialog(a);
 let selected=()=>store.db.prepare('select folder from selection where id=1').get().folder;
 const f={remote,local,dialog,a,b,reviews:[],codexReads:0,generation:0,allow:true,status:{available:true,authenticated:false}};
 const make=()=>{const privacy=createStage4Privacy({store,profileDir:dir,selectedProject:selected,approve:async()=>false});return createStage4Connections({store,selectedProject:selected,scopeVersion:()=>f.generation,guard:(p,r)=>privacy.guard(p,r),getCodexStatus:()=>{f.codexReads++;return f.status;},review:async(_,q)=>{f.reviews.push(q);return f.review?f.review(q):f.allow;},changed(){}});};
 f.service=make();f.snapshot=()=>f.service.snapshot(selected());f.call=(operation,c,extra={})=>f.service.request(null,{operation,projectId:selected(),connectionId:c.connectionId,key:f.snapshot().key,...extra});
 f.reopen=()=>{store.close();store=new Store(file);f.service=make();};Object.defineProperty(f,'store',{get:()=>store});t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});return f;
}
async function server(t){const calls=[];let code=200,body={data:[{id:'fixture-local'},{id:'other'}]};const s=http.createServer((r,res)=>{calls.push([r.method,r.url,r.headers.authorization]);res.writeHead(code).end(JSON.stringify(body));});await new Promise(ok=>s.listen(0,'127.0.0.1',ok));t.after(()=>new Promise(ok=>s.close(ok)));return {calls,origin:'http://127.0.0.1:'+s.address().port,response(c,b){code=c;body=b;}};}
test('snapshot is inert; explicit pinned GET reports ready, no model, auth and failure without contacting the reserve',async t=>{
 const endpoint=await server(t),f=fixture(t,endpoint.origin);await f.call('reserve',f.remote);f.snapshot();assert.equal(endpoint.calls.length,0);
 const check=()=>f.call('probe',f.local);const ok=await check();assert.equal(ok.state,'ready');assert.deepEqual(ok.models,['fixture-local','other']);assert.ok(ok.latencyMs>=0);
 endpoint.response(200,{data:[]});assert.equal((await check()).state,'no_model');endpoint.response(403,{});assert.equal((await check()).state,'auth_required');endpoint.response(503,{});assert.equal((await check()).state,'unavailable');
 assert.deepEqual(endpoint.calls,Array(4).fill(['GET','/v1/models',undefined]));assert.equal(f.codexReads,0);assert.equal(f.reviews.length,0);assert.equal(f.store.dialogState(f.a).activeDialogId,f.dialog.id);
});
test('Codex readiness requires BOTH observed subscription session and completion bound to this profile',async t=>{
 const f=fixture(t);const check=()=>f.call('probe',f.remote);f.status.available=false;assert.equal((await check()).state,'no_adapter');f.status.available=true;assert.equal((await check()).state,'auth_required');f.status.authenticated=true;assert.equal((await check()).state,'unverified');
 const d=await f.call('dialog',f.remote);const run=f.store.beginDialogRun(f.a,{dialogId:d.dialogId,model:f.remote.model,prompt:'fixture',file:''});f.store.db.prepare('insert into privacy_facts values(?,?,?,?,?,?)').run(f.a,run,42,1000,'codex-subscription','provider_completed');const result=await check();assert.equal(result.completed.run,run);assert.equal(result.state,'ready');assert.equal(result.latencyMs,undefined);assert.equal(result.cost,undefined);
});
test('persist name, reserve and priority; explicit reserve starts empty dialog, not a resend or a rebind',async t=>{
 const f=fixture(t);const run=f.store.beginDialogRun(f.a,{dialogId:f.dialog.id,prompt:'private-fixture',model:f.local.model,file:'source-fixture'});await f.call('rename',f.local,{name:'Локальный редактор'});await f.call('reserve',f.remote);f.reopen();assert.equal(f.snapshot().reserveId,f.remote.connectionId);assert.ok(f.snapshot().profiles.some(c=>c.name==='Локальный редактор'));
 const switched=await f.call('dialog',f.remote);assert.notEqual(switched.dialogId,f.dialog.id);assert.equal(f.snapshot().defaultId,f.local.connectionId);assert.equal(f.store.dialogRoute(f.a,switched.dialogId).connectionId,f.remote.connectionId);assert.deepEqual(f.store.dialogRuns(f.a,switched.dialogId),[]);assert.equal(f.store.runRoute(run).connectionId,f.local.connectionId);assert.equal(f.store.dialogRoute(f.a,f.dialog.id).connectionId,f.local.connectionId);assert.equal(f.reviews[0].recipient.origin,'codex:subscription');assert.doesNotMatch(JSON.stringify(f.reviews[0]),/private-fixture|source-fixture/);
 await f.call('default',f.remote);assert.equal(f.snapshot().reserveId,null);await f.call('default',f.local);assert.equal(f.store.createDialog(f.a).connectionId,f.local.connectionId);assert.equal(f.codexReads,0);
 f.store.select(f.b);assert.deepEqual(f.snapshot().profiles,[]);await assert.rejects(f.call('probe',f.remote),/UNKNOWN_CONNECTION/);
});
test('no external selection on denial, stale approval, project round-trip, or S15 local-only; forged route never reaches review',async t=>{
 const f=fixture(t);f.allow=false;await assert.rejects(f.call('dialog',f.remote),/DENIED/);assert.equal(f.snapshot().activeDialogId,f.dialog.id);
 f.review=()=>{f.generation++;return true;};await assert.rejects(f.call('dialog',f.remote),/STALE_CONNECTION_VIEW/);
 f.review=()=>{f.store.db.prepare('insert into privacy_policy values(?,1,0,1)').run(f.a);return true;};await assert.rejects(f.call('dialog',f.remote),/STALE_CONNECTION_VIEW/);const count=f.reviews.length;await assert.rejects(f.call('default',f.remote),/PRIVACY_LOCAL_ONLY/);assert.equal(f.reviews.length,count);
 await assert.rejects(f.call('default',f.remote,{approved:true,origin:'https://example.invalid'}),/INVALID_INPUT/);assert.equal(f.snapshot().activeDialogId,f.dialog.id);assert.equal(f.snapshot().defaultId,f.local.connectionId);assert.equal(f.codexReads,0);
});
