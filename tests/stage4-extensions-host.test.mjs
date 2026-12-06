import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fixture,deferred} from './stage4-extensions-fixture.mjs';
import {createStage4Extensions} from '../desktop/stage4-extensions-host.mjs';
import {createInstalledModelModules} from '../desktop/installed-model-modules.mjs';
import {createInstalledModelTools,boundModelTools} from '../core/model-tools.mjs';
import {startHTTP} from './mcp-fixture.mjs';

test('S11 main: independent module inspection validates bytes/schema without activation, Runs, rights, workers or network',async t=>{
 const f=await fixture(t),q=await f.request('modules',f.manifest.id),before=f.store.db.prepare('select count(*) n from events').get().n;
 const result=await f.api.inspect(q);assert.equal(result.detail.compatibility,'validated');assert.equal(result.detail.coreApi,'^1.0.0');assert.equal(result.detail.tools[0].name,'uppercase');assert.equal(result.detail.state,'installed_disabled');await assert.rejects(fs.stat(f.executionMarker),{code:'ENOENT'});
 await assert.rejects(f.installer.acquire(f.manifest.id),{code:'MODULE_DISABLED'});assert.equal(f.store.db.prepare('select count(*) n from runs').get().n,0);assert.equal(f.store.db.prepare('select count(*) n from events').get().n,before);assert.equal(f.trusts,0);assert.equal(f.approvals,0);assert.equal(f.records.length,0);
 const sourceBefore=await fs.readFile(path.join(f.pkg,'worker.mjs'),'utf8');await fs.appendFile(path.join(f.managedRoot,'packages',q.revision,'worker.mjs'),'\n// synthetic tampering');await assert.rejects(f.api.inspect(q),{code:'REVISION_CHANGED'});assert.equal(await fs.readFile(path.join(f.pkg,'worker.mjs'),'utf8'),sourceBefore);
});

test('S11 main: exact request, project, revision, epochs; pending inspection cannot cross project/revocation',async t=>{
 const f=await fixture(t),q=await f.request('modules',f.manifest.id);
 for(const patch of [{origin:'trusted'},{approved:true},{path:f.pkg},{enable:true},{revision:'bad'},{epochs:{...q.epochs,capabilityEpoch:0}}])await assert.rejects(f.api.inspect({...q,...patch}),{code:'INVALID_INPUT'});
 assert.throws(()=>f.handlers.extensionsInspect({},q,q),{code:'INVALID_INPUT'});await assert.rejects(f.api.inspect({...q,revision:'0'.repeat(64)}),{code:'STALE_REVISION'});
 const gate=deferred(),original=f.installer.list.bind(f.installer);let first=true;f.installer.list=async()=>{if(first){first=false;await gate.promise}return original()};const pending=f.api.inspect(q);f.store.select(f.b);gate.resolve();await assert.rejects(pending,{code:'STALE_SCOPE'});
 f.store.select(f.a);f.installer.list=original;f.store.bump(f.a,'capabilityEpoch');await assert.rejects(f.api.inspect(q),{code:'STALE_SCOPE'});
});

test('S11 main: skill review is inert; denied/tampered resources fail locally, data text does not activate or authorize scripts',async t=>{
 const f=await fixture(t),q=await f.request('skills',f.skill.id),result=await f.api.inspect(q);
 assert.match(result.detail.instruction,/data, not rights/);assert.equal(result.detail.authority,'data-only');assert.equal(result.detail.active,false);assert.equal(result.detail.manifest.length,3);assert.match(result.detail.dependencies,/не проверено/);
 assert.throws(()=>f.skills.script(f.a,{id:f.skill.id,path:'scripts/diagnostic.sh',argv:[],cwd:f.a}),{code:'SKILL_INACTIVE'});assert.equal(f.skills.list(f.a)[0].active,false);assert.equal(f.store.db.prepare('select count(*) n from runs').get().n,0);
 f.permission('deny');await assert.rejects(f.api.inspect(q),{code:'POLICY_DENIED'});f.permission('allow');await fs.chmod(path.join(f.root,'Skills',f.skill.id,'SKILL.md'),0o600);await fs.appendFile(path.join(f.root,'Skills',f.skill.id,'SKILL.md'),'mutated');await assert.rejects(f.api.inspect(q),{code:'SKILL_CHANGED'});
});

test('S11 main: real MCP catalog inspection sends zero POST; invoke uses exact schema and fresh policy; revoke blocks next call',async t=>{
 const f=await fixture(t),http=await startHTTP();t.after(()=>http.close());const connected=await f.mcp.connect(f.a,{transport:'http',url:http.url,protocolVersion:'2025-11-25'}),before=http.requests.length;
 const q=await f.request('mcp',connected.id),result=await f.api.inspect(q);assert.equal(result.detail.tools[0].name,'echo');assert.equal(result.detail.state,'ready');assert.equal(http.requests.length,before);assert.equal(f.approvals,0);assert.equal(f.trusts,1);
 const request={connectionId:connected.id,tool:'echo',args:{text:'synthetic first'}};assert.equal((await f.mcp.invoke(f.a,request,{runId:'synthetic-run-1'})).structuredContent.text,'synthetic first');assert.equal(f.approvals,1);
 await assert.rejects(f.mcp.invoke(f.a,{...request,args:{text:'synthetic',approved:true}},{runId:'invalid'}),{code:'INVALID_INPUT'});assert.equal(f.approvals,1);
 await f.mcp.invoke(f.a,{...request,args:{text:'changed argument'}},{runId:'synthetic-run-2'});assert.equal(f.approvals,2);const invocations=f.records.filter(r=>r.kind==='MCPInvocation');assert.notEqual(invocations[0].actionDigest,invocations[1].actionDigest);
 f.mcp.revoke(f.a,connected.id);await assert.rejects(f.mcp.invoke(f.a,request,{runId:'revoked'}),{code:'CONNECTION_DENIED'});await assert.rejects(f.api.inspect(q),{code:'STALE_REVISION'});assert.equal(http.requests.filter(r=>r.message?.method==='tools/call').length,2);
});

test('S11 AC11 component: independently installed real node worker, separately activate, broker result, disable blocks retained and new calls',async t=>{
 const f=await fixture(t),modules=createInstalledModelModules({installer:f.installer,currentProject:()=>f.store.state().folder,transport:'node'});t.after(()=>modules.shutdown());let activationPrompts=0;
 await f.api.inspect(await f.request('modules',f.manifest.id));assert.equal(modules.status(f.a).length,0);
 await modules.activate(f.a,f.manifest.id,async preview=>{activationPrompts++;assert.equal(preview.projectId,f.a);return true});assert.equal(activationPrompts,1);assert.equal(await fs.readFile(f.executionMarker,'utf8'),'SYNTHETIC_STARTED');
 const entry=modules.selected(f.a,f.manifest.id),journal=[],snapshot={runId:'11111111-1111-4111-8111-111111111111',projectId:f.a,...f.store.epochs(f.a)};
 const broker=createInstalledModelTools({entry,snapshot,signal:new AbortController().signal,current:()=>({active:true,...f.store.epochs(f.a)}),policy:()=>({mode:'autonomous',rules:[]}),journal:r=>journal.push(r),approve:async()=>true});
 const bound=boundModelTools(broker,snapshot),tools=bound.definitions;assert.ok(tools,'real model registry exports tools');
 const definition=tools[0],name=definition.function.name;const result=await bound.invoke(name,{text:'synthetic ✓'},'synthetic-call-1');assert.match(JSON.stringify(result),/SYNTHETIC/);assert.ok(journal.some(r=>r.kind==='ModelToolResult'));
 await modules.revoke(f.a,f.manifest.id);await f.installer.setEnabled(f.manifest.id,false);assert.throws(()=>modules.selected(f.a,f.manifest.id),{code:'MODULE_NOT_ACTIVE'});await assert.rejects(bound.invoke(name,{text:'after disable'},'synthetic-call-2'));await assert.rejects(f.installer.acquire(f.manifest.id),{code:'MODULE_DISABLED'});
});
