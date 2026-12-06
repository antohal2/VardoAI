import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStage4Improve,registerStage4Improve,validateImproveRequest} from '../desktop/stage4-improve-host.mjs';
import {fixture,failedRead} from './stage4-improve-fixture.mjs';

const service=f=>createStage4Improve({store:f.store,currentProject:()=>f.store.state().folder});
const counts=s=>({runs:s.db.prepare('select count(*) n from runs').get().n,events:s.db.prepare('select count(*) n from events').get().n,epochs:s.db.prepare('select * from epochs order by folder').all(),policies:s.db.prepare('select * from tool_policies').all(),version:s.db.prepare('pragma user_version').get().user_version});
const request=p=>({operation:'consider',id:p.id,revision:p.revision});

test('S17 Core broker failure → deterministic evidence proposal → single persisted consideration; no run, event, policy, epoch or version mutation',async t=>{
 const f=fixture(t),s=service(f);await failedRead(f.store,f.a);const before=counts(f.store);
 const first=await s.execute(f.a,{operation:'list'}),again=await s.execute(f.a,{operation:'list'});
 assert.deepEqual(first,again);assert.equal(first.proposals.length,1);const p=first.proposals[0];assert.equal(p.rule,'tool-failed');assert.equal(p.evidence.length,1);assert.equal(p.evidence[0].outcome,'failed');assert.ok(p.problem&&p.hypothesis&&p.criterion&&p.risks.length);
 assert.equal(/SYNTHETIC_.*SECRET/.test(JSON.stringify(first)),false);assert.equal(first.executionAvailable,false);
 const one=await s.execute(f.a,request(p)),two=await s.execute(f.a,request(p));assert.equal(one.review.id,two.review.id);assert.equal(one.review.consideredAt,two.review.consideredAt);assert.equal(two.reused,true);assert.equal((await s.execute(f.a,{operation:'list'})).history.length,1);assert.deepEqual(counts(f.store),before);
 const reopened=f.reopen(),next=createStage4Improve({store:reopened,currentProject:()=>reopened.state().folder});const after=await next.execute(f.a,{operation:'list'});assert.equal(after.history.length,1);assert.equal(after.history[0].status,'considered');assert.equal(after.proposals[0].considered,true);assert.deepEqual(counts(reopened),before);
 await assert.rejects(next.execute(f.a,request(p)),{code:'IMPROVE_STALE'});
});

test('S17 distinguishes unknown outcomes, prevented dispatch and provider failures without inventing causal diagnosis',async t=>{
 const f=fixture(t);const unknown=await failedRead(f.store,f.a,{unknown:true}),blocked=await failedRead(f.store,f.a,{cancelled:true});assert.equal(unknown.effects,1);assert.equal(blocked.effects,0);
 const event=unknown.broker.event('provider_failed',{code:'SYNTHETIC_PROVIDER_SECRET'});f.store.record(unknown.runId,'v1:AdapterEvent',JSON.stringify(event));
 const result=await service(f).execute(f.a,{operation:'list'});assert.deepEqual(result.proposals.map(p=>p.rule),['tool-unknown','tool-blocked','provider-failed']);assert.match(result.proposals[0].criterion,/повтор/i);assert.match(result.proposals[1].problem,/не.*дефект/i);assert.equal(JSON.stringify(result).includes('SYNTHETIC_PROVIDER_SECRET'),false);
});

test('S17 unbound, cross-project, malformed or unsupported evidence is not a diagnosis',async t=>{
 const f=fixture(t);const {runId,snapshot}=await failedRead(f.store,f.a);const row=f.store.db.prepare("select detail from events where run=? and type='v1:Receipt' order by seq desc limit 1").get(runId);const real=JSON.parse(row.detail);
 f.store.record(runId,'v1:Receipt',JSON.stringify({...real,projectId:f.b,receiptId:randomUUID()}));f.store.record(runId,'v1:Receipt',JSON.stringify({...real,invocationId:randomUUID(),receiptId:randomUUID()}));f.store.record(runId,'v1:Receipt','{bad');f.store.record(runId,'terminal:Receipt',JSON.stringify({...real,detail:{code:'SYNTHETIC_RAW_SECRET'}}));
 const foreign=f.store.begin('synthetic','model',null,f.b);f.store.record(foreign,'v1:Run',JSON.stringify({...snapshot,runId:foreign}));f.store.record(foreign,'v1:Receipt',JSON.stringify({...real,runId:foreign}));
 const s=service(f),a=await s.execute(f.a,{operation:'list'});assert.equal(a.proposals.length,1);assert.equal(a.proposals[0].evidence.length,1);assert.ok(a.diagnostics.ignoredEvents>=3);
 f.store.select(f.b);const b=await s.execute(f.b,{operation:'list'});assert.equal(b.proposals.length,0);assert.equal(b.history.length,0);assert.equal(JSON.stringify(b).includes(runId),false);await assert.rejects(s.execute(f.b,request(a.proposals[0])),{code:'IMPROVE_STALE'});
 await assert.rejects(s.execute(f.a,{operation:'list'}),{code:'IMPROVE_PROJECT_CHANGED'});
});

test('S17 revocation, source/policy epoch changes, new evidence and explicit selection invalidation reject stale review and redact old history',async t=>{
 const f=fixture(t),s=service(f);await failedRead(f.store,f.a);const p=(await s.execute(f.a,{operation:'list'})).proposals[0];await s.execute(f.a,request(p));f.store.revokeRoot(f.a,f.a);
 await assert.rejects(s.execute(f.a,request(p)),{code:'IMPROVE_STALE'});const revoked=await s.execute(f.a,{operation:'list'});assert.equal(revoked.proposals.length,0);assert.equal(revoked.history[0].status,'stale');assert.equal(revoked.history[0].proposal,null);
 await failedRead(f.store,f.a);const fresh=(await s.execute(f.a,{operation:'list'})).proposals[0];await failedRead(f.store,f.a);await assert.rejects(s.execute(f.a,request(fresh)),{code:'IMPROVE_STALE'});
 const current=(await s.execute(f.a,{operation:'list'})).proposals[0];s.invalidate(f.a);await assert.rejects(s.execute(f.a,request(current)),{code:'IMPROVE_STALE'});
 s.stop();await assert.rejects(s.execute(f.a,{operation:'list'}),{code:'IMPROVE_STOPPED'});
});

test('S17 empty bounded diagnostics do not fabricate measurements; over-limit runs cannot yield partial proposals',async t=>{
 const f=fixture(t),s=service(f);const empty=await s.execute(f.a,{operation:'list'});assert.equal(empty.proposals.length,0);assert.equal(empty.diagnostics.sampledRuns,0);assert.equal(empty.measurements,null);
 const {runId}=await failedRead(f.store,f.a);for(let n=0;n<513;n++)f.store.record(runId,'v1:Receipt','{}');const result=await s.execute(f.a,{operation:'list'});assert.equal(result.proposals.length,0);assert.equal(result.diagnostics.truncated,true);assert.equal(result.diagnostics.skippedRuns,1);
});

test('S17 validates exact shape and binds only the trusted current project; no renderer authority, effects or raw errors',async t=>{
 for(const input of [null,{},{'!':true},[],{operation:'apply'},{operation:'list',projectId:'evil'},{operation:'consider',id:'a'.repeat(64),revision:'a'.repeat(64),approved:true},{operation:'consider',id:'invalid',revision:'a'.repeat(64)}])assert.throws(()=>validateImproveRequest(input),{code:'INVALID_IMPROVE_REQUEST'});
 const f=fixture(t),handlers={},s=service(f);let selections=0;registerStage4Improve({bind:(n,fn)=>{handlers[n]=fn},service:s,currentProject:()=>f.store.state().folder,selected:p=>{assert.equal(p,f.a);selections++}});const result=await handlers.improve({}, {operation:'list'});assert.equal(result.ok,true);assert.equal(result.result.projectId,f.a);assert.equal(selections,1);assert.deepEqual(await handlers.improve({}, {operation:'list'},{}),{ok:false,code:'INVALID_IMPROVE_REQUEST'});
});

test('S17 persisted review stores the sanitized proposal, write rollback is honest and retry saves once',async t=>{
 const f=fixture(t),s=service(f);await failedRead(f.store,f.a);const p=(await s.execute(f.a,{operation:'list'})).proposals[0],before=counts(f.store);
 f.store.db.exec("create trigger synthetic_review_failure before insert on stage4_improve_reviews begin select raise(abort,'SYNTHETIC_STORAGE_SECRET'); end");
 await assert.rejects(s.execute(f.a,request(p)),error=>error.code==='IMPROVE_SAVE_FAILED'&&!error.message.includes('SECRET'));assert.equal(f.store.db.prepare('select count(*) n from stage4_improve_reviews').get().n,0);assert.deepEqual(counts(f.store),before);
 f.store.db.exec('drop trigger synthetic_review_failure');await s.execute(f.a,request(p));
 const stored=f.store.db.prepare('select proposal from stage4_improve_reviews where project=? and id=?').get(f.a,p.id);const saved=JSON.parse(stored.proposal);assert.equal(saved.problem,p.problem);assert.equal(saved.hypothesis,p.hypothesis);assert.equal(saved.criterion,p.criterion);assert.deepEqual(saved.evidence,p.evidence);assert.equal(stored.proposal.includes('SECRET'),false);assert.equal(Object.hasOwn(saved,'revision'),false);
 f.store.db.prepare("delete from events where run=? and seq=?").run(p.evidence[0].runId,p.evidence[0].eventSeq);const after=await s.execute(f.a,{operation:'list'});assert.equal(after.history[0].status,'stale');assert.equal(after.history[0].proposal,null);
});

test('S17 IPC envelopes preserve safe stale codes across Electron and contain no raw host error',async t=>{
 const f=fixture(t);await failedRead(f.store,f.a);const s=service(f),handlers={};registerStage4Improve({bind:(n,fn)=>{handlers[n]=fn},service:s,currentProject:()=>f.store.state().folder,selected:()=>{}});const p=(await handlers.improve({}, {operation:'list'})).result.proposals[0];f.store.revokeRoot(f.a,f.a);assert.deepEqual(await handlers.improve({},request(p)),{ok:false,code:'IMPROVE_STALE'});
 const broken={};registerStage4Improve({bind:(n,fn)=>{broken[n]=fn},service:s,currentProject:()=>f.a,selected:()=>{throw Error('SYNTHETIC_IPC_SECRET')}});const failure=await broken.improve({}, {operation:'list'});assert.deepEqual(failure,{ok:false,code:'IMPROVE_PROJECT_CHANGED'});
});
