import test from 'node:test';
import assert from 'node:assert/strict';
import {createAIObservations, beginAIObservation, supportsAIObservation} from '../core/ai-observation.mjs';
import {complete, listModels, withLocalLMRoute} from '../core/lmstudio.mjs';
const route={projectId:'/synthetic/A',connectionId:'immutable-A',origin:'http://127.0.0.1:1234',model:'same-model',kind:'lmstudio',runId:'run-A'};
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
function fixture(){let mono=0,wall=1700000000000;const observations=createAIObservations({monotonic:()=>mono,wall:()=>wall});return {observations,advance:n=>{mono+=n;wall+=n},wall:n=>{wall=n},read:(r=route)=>observations.latest(r.projectId,r)}};
const segment=()=>beginAIObservation('lmstudio','same-model');
test('supported slice is explicit: ordinary interactive UTF-8 builtin result only',()=>{
 const r={file:'source.txt',mode:'result'};assert.equal(supportsAIObservation(r),true);assert.equal(supportsAIObservation({...r,modelFamily:'builtin'}),true);
 for(const extra of [{mode:'proposal'},{file:'report.PDF'},{file:'doc.docx'},{file:'book.xlsx'},{memory:[]},{skillResource:{}},{destination:'out.md'},{modelFamily:'installed'},{modelFamily:'mcp'},{modelFamily:'terminal'},{modelFamily:'skill'}])assert.equal(supportsAIObservation({...r,...extra}),false);
 assert.equal(supportsAIObservation(r,[{}]),false);
});
test('monotonic interval excludes queue/approval/tools/write and survives wall-clock corrections',async()=>{
 const f=fixture();await f.observations.capture({...route,signal:new AbortController().signal},()=>true,async()=>{
  f.advance(30000);const s=segment();f.advance(125.75);f.wall(1600000000000);s.finish();f.advance(50000);
 });const o=f.read();assert.equal(o.durationMs,125.75);assert.equal(o.startedAt,1700000030000);assert.equal(o.completedAt,1600000000000);assert.equal(o.boundary,'lm-final-http');assert.equal(o.runId,'run-A');assert.equal(Object.hasOwn(o,'prompt'),false);
});
test('late completion stays on exact immutable pair; newest completed segment wins, not last file save',async()=>{
 const f=fixture(),hold=deferred();const old=f.observations.capture(route,()=>true,async()=>{const s=segment();f.advance(12);s.finish();await hold.promise});
 const newer={...route,runId:'new'};await f.observations.capture(newer,()=>true,async()=>{f.advance(10);const s=segment();f.advance(17);s.finish()});
 hold.resolve();await old;assert.equal(f.read().runId,'new');assert.equal(f.read({...route,connectionId:'new-profile'}),null);assert.equal(f.read({...route,projectId:'/synthetic/B'}),null);assert.equal(f.read({...route,model:'other'}),null);
 const copy=f.read();copy.runId='forged';assert.equal(f.read().runId,'new');
});
test('denial, cancellation, revocation, failure and restart never fabricate success; retain last good',async()=>{
 const f=fixture();await f.observations.capture(route,()=>true,async()=>{const s=segment();f.advance(4);s.finish()});const good=f.read();
 for(const outcome of ['deny','abort','revoke','failed-run','transport']){
  const ac=new AbortController();let fresh=true;const work=()=>f.observations.capture({...route,runId:outcome,signal:ac.signal},()=>fresh,async()=>{
   if(outcome==='deny')throw Error('DENIED');const s=segment();f.advance(500);if(outcome==='transport')throw Error('TRANSPORT');s.finish();if(outcome==='abort')ac.abort();if(['revoke','failed-run'].includes(outcome))fresh=false;
  });if(['deny','transport'].includes(outcome))await assert.rejects(work());else await work();assert.deepEqual(f.read(),good);
 }
 assert.equal(createAIObservations().latest(route.projectId,route),null);
 const hold=deferred(),late=f.observations.capture(route,()=>true,async()=>{const s=segment();f.advance(9);s.finish();await hold.promise});f.observations.close();hold.resolve();await late;assert.equal(f.read(),null);
});
test('Codex final wait replaces discarded pre-tool segment, excludes consent/cleanup and keeps callback correlation',async()=>{
 const f=fixture(),r={...route,kind:'codex-subscription',origin:'codex:subscription'};
 await f.observations.capture(r,()=>true,async()=>{
  f.advance(9000);const first=beginAIObservation('codex-subscription',r.model,'read-1');f.advance(10);first.discard();f.advance(45000);
  const last=beginAIObservation('codex-subscription',r.model,'read-2');f.advance(211);last.finish();f.advance(60000);
 });const o=f.read(r);assert.equal(o.durationMs,211);assert.equal(o.callbackId,'read-2');assert.equal(o.boundary,'codex-final-wait');
});
test('catalogue and non-final LM requests are inert; exact fetch-to-complete-body interval after authorization',async t=>{
 const f=fixture(),original=globalThis.fetch;let posts=0,phase='ok';t.after(()=>{globalThis.fetch=original});
 globalThis.fetch=async(url,o)=>{if(o.method==='GET'){f.advance(400);return Response.json({data:[{id:route.model}]})}posts++;f.advance(11);if(phase==='transport')throw Error('offline');return {ok:true,body:(async function*(){f.advance(23);yield Buffer.from(JSON.stringify({model:phase==='model'?'foreign':route.model,choices:[{finish_reason:phase==='length'?'length':o.body.includes('"tool_choice":"none"')?'stop':'tool_calls',message:{role:'assistant',content:'synthetic only'}}]}))})()}};
 const run=()=>f.observations.capture(route,()=>true,()=>withLocalLMRoute(route,async()=>{
  await listModels();await complete({id:route.model},[],[{function:{name:'files_read'}}],undefined);
  assert.equal(f.read(),null);await complete({id:route.model},[],[],undefined,undefined,{authorizeSend:async send=>{f.advance(8000);return send()}});f.advance(10000);
 }));await run();assert.equal(posts,2);assert.equal(f.read().durationMs,34);const good=f.read();
 for(phase of ['transport','model','length'])await assert.rejects(f.observations.capture(route,()=>true,()=>withLocalLMRoute(route,()=>complete({id:route.model},[],[],undefined))));assert.deepEqual(f.read(),good);
});
