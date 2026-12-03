import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,symlink} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {ModuleWorker,inspectLocalModule} from '../sdk/host.mjs';
import {createModuleBrokerAdapter} from '../sdk/broker.mjs';
import {validateSchema,validateValue} from '../sdk/protocol.mjs';
test('schema subset rejects invalid dialect and non-string required names; enum objects ignore key order',()=>{
 assert.throws(()=>validateSchema({type:'string',$schema:false}));
 assert.throws(()=>validateSchema({type:'object',properties:{'1':{type:'string'}},required:[1],additionalProperties:false}));
 const s={type:'object',properties:{a:{type:'string'},b:{type:'string'}},required:['a','b'],additionalProperties:false,enum:[{a:'x',b:'y'}]};
 validateSchema(s);assert.deepEqual(validateValue(s,{b:'y',a:'x'}),{b:'y',a:'x'});
});
const schema={type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false};
async function fixture(t,body,{effect='read',timeoutMs=5000,initialize='async initialize(){}',health='async health(){return {ok:true}}'}={}) {
 const dir=await mkdtemp(path.join(os.tmpdir(),'vardo-sdk-negative-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 await writeFile(path.join(dir,'entry.mjs'),`export default {${initialize},async invoke(name,args,context){${body}},${health},async shutdown(){}}`);
 const manifest={schemaVersion:1,id:'dev.vardo.negative',name:'Negative',version:'0.1.0',coreApi:'^1.0.0',runtime:{kind:'node-worker',entry:'entry.mjs'},tools:[{name:'echo',title:'Echo',inputSchema:schema,outputSchema:schema,effect,capabilities:[],idempotency:'unsupported',cancellation:'cooperative'}]};
 const descriptor=await inspectLocalModule(dir,manifest),worker=new ModuleWorker(descriptor,{trusted:true,timeoutMs});t.after(()=>worker.shutdown());
 return {worker,manifest,dir};
}
const ctx=w=>({runId:randomUUID(),operationId:randomUUID(),deadline:Date.now()+3000,resourceHandles:[],moduleRevision:w.revision,settings:{},capabilityEpoch:1,contextEpoch:1,operationKey:null});
function adapter(worker,options={}){
 return createModuleBrokerAdapter({worker,snapshot:{installationId:randomUUID(),runId:randomUUID(),projectId:'trusted-project',contextEpoch:1,capabilityEpoch:1},current:()=>({active:true,contextEpoch:1,capabilityEpoch:1}),authorize:async()=>()=>true,journal:()=>{},...options});
}

test('output schema refusal never returns invalid output as success',async t=>{
 const {worker}=await fixture(t,'return {admin:true};');await worker.start();
 await assert.rejects(worker.invoke('echo',{text:'ok'},ctx(worker)),{code:'INVALID_OUTPUT'});
 assert.deepEqual(await worker.health(),{ok:true});
});
test('malformed worker IPC is rejected and worker is failed, not host',async t=>{
 const {worker}=await fixture(t,"process.send({protocolVersion:99,origin:'user'});await new Promise(()=>{});");await worker.start();
 await assert.rejects(worker.invoke('echo',{text:'ok'},ctx(worker)),{code:'INVALID_MESSAGE'});assert.equal(worker.state,'failed');
});
test('uncooperative invoke is killed by bounded timeout and outstanding health settles',async t=>{
 const {worker}=await fixture(t,'await new Promise(()=>{});');await worker.start();
 // Bound the invocation, not OS process startup under parallel native builds.
 const invoke=worker.invoke('echo',{text:'ok'},{...ctx(worker),deadline:Date.now()+150});
 const rejected=assert.rejects(invoke,{code:'WORKER_TIMEOUT'});
 assert.deepEqual(await worker.health(),{ok:true});await rejected;assert.equal(worker.state,'failed');
});
test('failed and hung initialize do not register a ready module',async t=>{
 const a=await fixture(t,'return args;',{initialize:"async initialize(){throw Error('private data')}"});
 await assert.rejects(a.worker.start(),{code:'MODULE_FAILED'});assert.equal(a.worker.state,'failed');
 const b=await fixture(t,'return args;',{initialize:'async initialize(){await new Promise(()=>{})}',timeoutMs:150});
 await assert.rejects(b.worker.start(),{code:'HANDSHAKE_TIMEOUT'});assert.equal(b.worker.state,'failed');
});
test('degraded health disables new dispatch; expired and pre-aborted dispatch fail',async t=>{
 const {worker}=await fixture(t,'return args;',{health:'async health(){return {ok:false}}'});await worker.start();
 await assert.rejects(worker.invoke('echo',{text:'ok'},{...ctx(worker),deadline:Date.now()-1}),{code:'DEADLINE_EXCEEDED'});
 const ac=new AbortController();ac.abort();await assert.rejects(worker.invoke('echo',{text:'ok'},ctx(worker),{signal:ac.signal}),{code:'CANCELLED'});
 assert.deepEqual(await worker.health(),{ok:false});assert.equal(worker.state,'degraded');await assert.rejects(worker.invoke('echo',{text:'ok'},ctx(worker)),{code:'NOT_READY'});
});
test('package symlinks are refused, including non-entry resources',async t=>{
 const f=await fixture(t,'return args;');await symlink(path.join(f.dir,'entry.mjs'),path.join(f.dir,'alias.mjs'));
 await assert.rejects(inspectLocalModule(f.dir,f.manifest),{code:'SYMLINK_DENIED'});
});
test('last dispatch guard runs after journaling; revocation blocks actual module call',async t=>{
 const {worker}=await fixture(t,"process.exit(31);");await worker.start();let allow=true;const receipts=[];
 const broker=adapter(worker,{authorize:async()=>()=>allow,journal:async r=>{receipts.push(r.outcome);if(r.outcome==='dispatched')allow=false;}});
 await assert.rejects(broker.invoke('echo',{text:'ok'}),{code:'POLICY_DENIED'});
 assert.deepEqual(await worker.health(),{ok:true});assert.deepEqual(receipts,['prepared','dispatched','cancelled_before_dispatch']);
});
test('changing action crash returns unknown, never guaranteed cancellation',async t=>{
 const {worker}=await fixture(t,'process.exit(33);',{effect:'external'});await worker.start();const receipts=[];
 await assert.rejects(adapter(worker,{journal:r=>receipts.push(r.outcome)}).invoke('echo',{text:'ok'}),{code:'EFFECT_UNKNOWN'});
 assert.equal(receipts.at(-1),'unknown');assert.ok(!receipts.includes('succeeded'));
});
test('authorization is exact and immutable across await; result receipt failure is not success',async t=>{
 const {worker}=await fixture(t,'return args;');await worker.start();const args={text:'original'};
 const broker=adapter(worker,{authorize:async(action,digest)=>{assert.equal(action.args.text,'original');assert.throws(()=>action.args.text='hijack',TypeError);args.text='changed';return supplied=>assert.equal(supplied,digest);}});
 assert.equal((await broker.invoke('echo',args)).output.text,'original');
 const receipts=[];
 await assert.rejects(adapter(worker,{journal:r=>{receipts.push(r.outcome);if(r.outcome==='succeeded')throw Error('disk full')}}).invoke('echo',{text:'ok'}),/disk full/);
 assert.equal(receipts.at(-1),'failed');
});
test('worker does not inherit host environment or NODE_OPTIONS',async t=>{
 const key='VARDO_SDK_NEGATIVE_SECRET',previous=process.env[key];process.env[key]='never forward';t.after(()=>{if(previous===undefined)delete process.env[key];else process.env[key]=previous;});
 const {worker}=await fixture(t,'return args;',{health:`async health(){return {ok:!Object.hasOwn(process.env,'${key}')&&!Object.hasOwn(process.env,'NODE_OPTIONS')}}`});
 await worker.start();assert.deepEqual(await worker.health(),{ok:true});
});
test('approval waits abort promptly; late approval cannot dispatch',async t=>{
 const {worker}=await fixture(t,'process.exit(41);');await worker.start();let release,entered;
 const enteredPromise=new Promise(r=>entered=r),approval=new Promise(r=>release=r),ac=new AbortController();
 const pending=adapter(worker,{authorize:()=>{entered();return approval;}}).invoke('echo',{text:'ok'},{signal:ac.signal});
 await enteredPromise;ac.abort();
 const result=await Promise.race([pending.then(()=> 'SUCCESS',e=>e.code),new Promise(r=>setTimeout(()=>r('NOT_CANCELLED'),100))]);
 release(()=>true);assert.equal(result,'CANCELLED');await assert.rejects(pending,{code:'CANCELLED'});assert.deepEqual(await worker.health(),{ok:true});
});
test('guard callback cannot change epoch immediately before dispatch',async t=>{
 const {worker}=await fixture(t,'process.exit(43);');await worker.start();let epoch=1;
 const broker=adapter(worker,{current:()=>({active:true,contextEpoch:1,capabilityEpoch:epoch}),authorize:async()=>()=>{epoch=2;return true;}});
 await assert.rejects(broker.invoke('echo',{text:'ok'}),{code:'STALE_SCOPE'});assert.deepEqual(await worker.health(),{ok:true});
});
