import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {makeRun} from '../../core/contracts.mjs';
import {createToolBroker} from '../../core/broker.mjs';
import {createCodexCoreAdapter} from './adapter.mjs';

function fixture(options={}) {
 const root=fs.mkdtempSync(path.join('/Users/apetrenko/.hermes/cache/scratch','codex-prod-unit-'));
 fs.writeFileSync(path.join(root,'source.txt'),'synthetic core result\n',{flag:'wx',mode:0o600});
 const epochs={contextEpoch:1,capabilityEpoch:1},ac=new AbortController(),journal=[];
 const snapshot=makeRun({projectId:root,model:'codex-prod-synthetic',connectionId:'files'});
 const broker=createToolBroker({snapshot,currentEpochs:()=>epochs,signal:ac.signal,journal:m=>journal.push(m),policy:()=>({mode:'rules',rules:[]}),...options});
 return {root,epochs,ac,journal,snapshot,broker,adapter:createCodexCoreAdapter({broker,signal:ac.signal,folder:root,file:'source.txt'}),cleanup:()=>fs.rmSync(root,{recursive:true})};
}
const callback=(id='one')=>({kind:'callback',callId:id,tool:'files_read',arguments:{path:'source.txt'}});
test('exact callback executes real Core scoped read and returns bound success receipt',async()=>{
 const f=fixture();try {const result=await f.adapter.handle(callback());assert.equal(result.success,true);assert.equal(result.result.text,'synthetic core result\n');assert.deepEqual(f.journal.filter(m=>m.kind==='Receipt').map(m=>m.outcome),['prepared','authorized','dispatched','succeeded']);assert.ok(f.journal.every(m=>m.runId===f.snapshot.runId));assert.equal(result.invocationId,f.journal[0].invocationId);assert.equal(f.journal.at(-1).outcome,'succeeded');}finally{f.cleanup()}
});
test('strict callback fields reject foreign context, paths and extra arguments before broker',async()=>{
 for(const change of [m=>m.runId='foreign',m=>m.arguments.path='other.txt',m=>m.arguments.extra=true,m=>m.tool='files_read_extra',m=>m.namespace='other',m=>m.approved=true]){const f=fixture();try{const m=callback();change(m);await assert.rejects(f.adapter.handle(m),{code:'INVALID_CODEX_CALLBACK'});assert.equal(f.journal.length,0);}finally{f.cleanup()}}
});
test('call identity cannot replay even on same trusted transport',async()=>{
 const f=fixture();try{await f.adapter.handle(callback());await assert.rejects(f.adapter.handle(callback()),{code:'CODEX_CALL_REPLAY'});assert.equal(f.journal.filter(m=>m.outcome==='dispatched').length,1)}finally{f.cleanup()}
});
for(const change of ['contextEpoch','capabilityEpoch','abort'])test('Core dispatch fails closed after authorization: '+change,async()=>{
 let f;f=fixture({policy:()=>({mode:'rules',rules:[{id:'ask',project:f?.root,scope:'global',resource:'',tool:'files_read',decision:'ask'}]}),approve:async()=>{if(change==='abort')f.ac.abort();else f.epochs[change]++;return true}});
 try{await assert.rejects(f.adapter.handle(callback()));assert.equal(f.journal.filter(m=>m.outcome==='dispatched').length,0);assert.equal(f.journal.at(-1).outcome,'cancelled_before_dispatch')}finally{f.cleanup()}
});
test('two independently bound adapters keep run and selected content separate',async()=>{
 const a=fixture(),b=fixture();try{fs.writeFileSync(path.join(b.root,'source.txt'),'synthetic B\n');const [x,y]=await Promise.all([a.adapter.handle(callback()),b.adapter.handle(callback())]);assert.notEqual(x.result.text,y.result.text);assert.equal(a.journal[0].runId,a.snapshot.runId);assert.equal(b.journal[0].runId,b.snapshot.runId);assert.notEqual(x.invocationId,y.invocationId)}finally{a.cleanup();b.cleanup()}
});
