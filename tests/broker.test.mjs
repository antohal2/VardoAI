import test from 'node:test';
import assert from 'node:assert/strict';
import {makeRun} from '../core/contracts.mjs';
import {createToolBroker,effectivePermission} from '../core/broker.mjs';
const resource='/project/a.txt';
const rule=(decision,scope='project',extra={})=>({id:'r',project:'/project',tool:'files_read',scope,resource:scope==='resource'?resource:scope==='root'?'/project':'',decision,...extra});
function fixture(options={}){let policy={mode:'rules',rules:[]},epochs={contextEpoch:1,capabilityEpoch:1};const wire=[],ac=new AbortController();const broker=createToolBroker({snapshot:makeRun({projectId:'/project',model:'fixture'}),currentEpochs:()=>epochs,policy:()=>policy,signal:ac.signal,journal:m=>wire.push(m),approve:async()=>true,...options});return {broker,wire,policy,epochs,ac};}
test('deny dominates narrow allow; specific ask overrides broad allow; unrelated project/root never matches',()=>{
 const action={projectId:'/project',tool:'files_read',resource};
 assert.equal(effectivePermission({...action,policy:{mode:'rules',rules:[rule('deny','global',{project:null}),rule('allow','resource')]}}),'deny');
 assert.equal(effectivePermission({...action,policy:{mode:'rules',rules:[rule('allow'),rule('ask','resource')]}}),'ask');
 assert.equal(effectivePermission({...action,policy:{mode:'rules',rules:[rule('deny','root',{resource:'/proj'}),rule('deny','project',{project:'/other'})]}}),'allow');
 assert.equal(effectivePermission({...action,policy:{mode:'confirm',rules:[rule('allow')]}}),'allow');
 const write={...action,tool:'files_create_markdown'};
 assert.equal(effectivePermission({...write,policy:{mode:'confirm',rules:[]}}),'ask');
 assert.equal(effectivePermission({...write,policy:{mode:'confirm',rules:[rule('allow','resource',{tool:write.tool})]}}),'allow');
 assert.equal(effectivePermission({...write,resource:'/project/other.md',policy:{mode:'confirm',rules:[rule('allow','resource',{tool:write.tool})]}}),'ask');
 assert.equal(effectivePermission({...action,tool:'files_create_markdown',policy:{mode:'autonomous',rules:[]}}),'allow');
});
test('ask grant is exact, private, expires and dispatches once; deny does not call approval or effect',async()=>{
 let now=0,approvals=0,effects=0;const f=fixture({clock:()=>now,ttl:10,approve:async()=>{approvals++;return true}});f.policy.rules=[rule('ask')];
 const action=f.broker.prepare('files_read',{path:'a.txt'},resource);const grant=await f.broker.authorize(action,{purpose:'context'});
 assert.throws(()=>f.broker.dispatch({...grant},()=>effects++),{code:'UNBOUND_GRANT'});
 now=10;assert.throws(()=>f.broker.dispatch(grant,()=>effects++),{code:'GRANT_EXPIRED'});
 now=0;const second=await f.broker.authorize(f.broker.prepare('files_read',{path:'a.txt'},resource));f.broker.dispatch(second,()=>{effects++;return {path:'a.txt'}});
 assert.throws(()=>f.broker.dispatch(second,()=>effects++),{code:'GRANT_MISMATCH'});assert.equal(effects,1);assert.equal(approvals,2);
 f.policy.rules=[rule('deny')];await assert.rejects(f.broker.execute('files_read',{path:'a.txt'},resource,()=>effects++),{code:'POLICY_DENIED'});assert.equal(approvals,2);assert.equal(effects,1);
});
for(const change of ['deny','ask','epoch','abort'])test('effective permissions rechecked at dispatch: '+change,async()=>{
 const f=fixture();let effects=0;const grant=await f.broker.authorize(f.broker.prepare('files_read',{path:'a.txt'},resource));
 if(change==='deny'||change==='ask')f.policy.rules=[rule(change)];if(change==='epoch')f.epochs.capabilityEpoch++;if(change==='abort')f.ac.abort();
 assert.throws(()=>f.broker.dispatch(grant,()=>effects++));assert.equal(effects,0);
});
test('approval payload cannot grant itself access; pending ask stops on abort and late approval cannot execute',async()=>{
 const f=fixture({approve:async()=>({approved:true})});f.policy.rules=[rule('ask')];await assert.rejects(f.broker.execute('files_read',{path:'a.txt'},resource,()=>assert.fail()),{code:'APPROVAL_DENIED'});
 const g=fixture({approve:()=>new Promise(()=>{})});g.policy.rules=[rule('ask')];const p=g.broker.execute('files_read',{path:'a.txt'},resource,()=>assert.fail());g.ac.abort();await assert.rejects(p,{code:'CANCELLED'});
});
test('receipts distinguish known failure, verified result and dispatched unknown; no false success after journal failure',async()=>{
 const f=fixture();await f.broker.execute('files_read',{path:'a.txt'},resource,()=>({path:'a.txt',sha256:'a'.repeat(64)}));assert.deepEqual(f.wire.filter(m=>m.kind==='Receipt').map(m=>m.outcome),['prepared','authorized','dispatched','succeeded']);assert.ok(f.wire.filter(m=>m.kind==='Receipt').every(m=>m.detail.path===resource));
 const g=fixture();await assert.rejects(g.broker.execute('files_read',{path:'a.txt'},resource,()=>{throw Object.assign(Error('no'),{code:'SOURCE_UNAVAILABLE'})}));assert.equal(g.wire.at(-1).outcome,'failed');
 const h=fixture();await assert.rejects(h.broker.execute('files_create_markdown',{name:'a.md',sha256:'a'.repeat(64)},'/project/a.md',()=>{throw Object.assign(Error('readback'),{code:'WRITE_UNKNOWN',path:'/project/a.md'})}),{code:'WRITE_UNKNOWN'});assert.equal(h.wire.at(-1).outcome,'unknown');
 const j=fixture({journal:m=>{if(m.kind==='Receipt'&&m.outcome==='succeeded')throw Error('disk full')}});await assert.rejects(j.broker.execute('files_create_markdown',{name:'a.md',sha256:'a'.repeat(64)},'/project/a.md',()=>({path:'/project/a.md'})),{code:'WRITE_UNKNOWN'});
});
test('prepared invocations left by a failed run get terminal cancellation receipts without dispatch',async()=>{
 const f=fixture();f.broker.prepare('files_read',{path:'a.txt'},resource);f.broker.cancelPending(Object.assign(Error('stale'),{code:'STALE_SOURCE'}));assert.equal(f.wire.at(-1).outcome,'cancelled_before_dispatch');assert.equal(f.wire.at(-1).detail.code,'STALE_SOURCE');const count=f.wire.length;f.broker.cancelPending(Error('again'));assert.equal(f.wire.length,count);
});