import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {loadBuiltinText} from '../modules/text/index.mjs';
import {createCoreModuleBroker} from '../core/module-broker.mjs';
const rule=decision=>({scope:'project',project:'/synthetic',tool:'text_summarize',resource:'',decision});
async function setup(t,options={}){
 const worker=await loadBuiltinText();await worker.start();t.after(()=>worker.shutdown());
 let epochs={contextEpoch:1,capabilityEpoch:1},policy={mode:'rules',rules:[]};const receipts=[];
 const ac=new AbortController();const broker=createCoreModuleBroker({worker,installationId:randomUUID(),snapshot:{runId:randomUUID(),projectId:'/synthetic',...epochs},current:()=>({active:true,...epochs}),policy:()=>policy,signal:ac.signal,journal:m=>receipts.push(m),...options});
 return {worker,broker,ac,receipts,setPolicy:p=>policy=p,revoke:()=>epochs.capabilityEpoch++};
}
test('real Core asks exact action then awaits actual worker and journals success',async t=>{
 let preview;const s=await setup(t,{approve:async p=>{preview=p;return true}});
 const result=await s.broker.invoke({text:'hi\n🌍'});assert.deepEqual(result.output,{characters:4,lines:2});assert.match(preview.actionDigest,/^[a-f0-9]{64}$/);assert.equal(preview.tool,'text_summarize');assert.ok(s.receipts.some(r=>r.outcome==='succeeded'));
});
test('explicit deny never dispatches, including autonomous',async t=>{
 const s=await setup(t,{approve:()=>assert.fail('must not ask')});s.setPolicy({mode:'autonomous',rules:[rule('deny')]});await assert.rejects(s.broker.invoke({text:'secret'}),{code:'POLICY_DENIED'});assert.ok(!s.receipts.some(r=>r.outcome==='dispatched'));
});
test('pending approval revoked and late approval cannot dispatch',async t=>{
 let answer,entered;const ready=new Promise(r=>entered=r);const s=await setup(t,{approve:()=>{entered();return new Promise(r=>answer=r)}});const pending=s.broker.invoke({text:'revoked'});await ready;s.revoke();answer(true);await assert.rejects(pending,{code:'STALE_SCOPE'});assert.ok(!s.receipts.some(r=>r.outcome==='succeeded'));
});
test('cancel while approval pending and payload impersonation rejected',async t=>{
 let entered;const ready=new Promise(r=>entered=r);const s=await setup(t,{approve:()=>{entered();return new Promise(()=>{})}});await assert.rejects(s.broker.invoke({text:'x',projectId:'/other',approved:true}),{code:'INVALID_INPUT'});const pending=s.broker.invoke({text:'cancel'});await ready;s.ac.abort();await assert.rejects(pending,{code:'CANCELLED'});assert.ok(!s.receipts.some(r=>r.outcome==='dispatched'));
});
test('revocation from durable dispatch intent is caught before worker send',async t=>{
 let s; s=await setup(t,{approve:()=>true,journal:m=>{s?.receipts.push(m);if(m.outcome==='dispatched')s.revoke()}});await assert.rejects(s.broker.invoke({text:'x'}),{code:'STALE_SCOPE'});assert.ok(!s.receipts.some(r=>r.outcome==='succeeded'));
});
