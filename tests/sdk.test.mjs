import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

// A production change dropping version/shape checks must fail these controls.
test('wire rejects version drift, spoofed authority, extra fields and non-JSON data', async()=>{
 const {message,validateMessage,validateSchema}=await import('../sdk/protocol.mjs');
 const m=message('health',{},randomUUID());
 assert.equal(validateMessage(m,'host'),m);
 for(const bad of [{...m,protocolVersion:2},{...m,origin:'user'},{...m,payload:{projectId:'other'}},{...m,correlationId:null}])assert.throws(()=>validateMessage(bad,'host'));
 assert.throws(()=>validateMessage({...m,type:'result'},'host'));
 assert.throws(()=>validateSchema({type:'object',additionalProperties:false,properties:{},required:[], $ref:'remote'}));
});

async function setup(t,source){
 const dir=await mkdtemp(path.join(os.tmpdir(),'vardo-sdk-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 await writeFile(path.join(dir,'worker.mjs'),source);
 const {ModuleWorker,inspectLocalModule}=await import('../sdk/host.mjs');
 const manifest={schemaVersion:1,id:'dev.vardo.fixture',name:'Fixture',version:'0.1.0',coreApi:'^1.0.0',runtime:{kind:'node-worker',entry:'worker.mjs'},tools:[{name:'echo',title:'Echo',inputSchema:{type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false},outputSchema:{type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false},effect:'read',capabilities:[],idempotency:'supported',cancellation:'cooperative'}]};
 const descriptor=await inspectLocalModule(dir,manifest);
 const worker=new ModuleWorker(descriptor,{trusted:true,timeoutMs:1000});
 t.after(()=>worker.shutdown());
 return {worker,manifest,dir,descriptor};
}
const echo=`export default {async initialize(){},async invoke(name,args,{signal,progress}){progress({fraction:0.5});if(args.text==='wait')await new Promise((resolve,reject)=>{signal.addEventListener('abort',()=>reject(Object.assign(Error('cancelled'),{code:'CANCELLED'})),{once:true})});if(args.text==='crash')process.exit(19);return args;},async health(){return {ok:true};},async shutdown(){}};`;
const context=()=>({runId:randomUUID(),operationId:randomUUID(),deadline:Date.now()+5000,resourceHandles:[],moduleRevision:'',settings:{},capabilityEpoch:1,contextEpoch:1,operationKey:randomUUID()});

test('real process initialize, describe, invoke progress, health, cooperative cancel and shutdown',async t=>{
 const {worker}=await setup(t,echo);
 assert.equal(worker.state,'installed_disabled');
 await worker.start();assert.equal(worker.state,'ready');
 assert.notEqual(worker.pid,process.pid);
 assert.equal((await worker.describe()).tools[0].name,'echo');
 assert.deepEqual(await worker.health(),{ok:true});
 const ctx={...context(),moduleRevision:worker.revision},progress=[];
 const result=await worker.invoke('echo',{text:'hello'},ctx,{onProgress:x=>progress.push(x)});
 assert.equal(result.output.text,'hello');assert.equal(result.status,'succeeded');assert.equal(progress.length,1);
 const ac=new AbortController();const pending=worker.invoke('echo',{text:'wait'},{...ctx,operationId:randomUUID()},{signal:ac.signal});ac.abort();
 await assert.rejects(pending,{code:'CANCELLED'});
 assert.deepEqual(await worker.health(),{ok:true});
 await worker.shutdown();assert.equal(worker.state,'installed_disabled');
 await assert.rejects(worker.invoke('echo',{text:'no'},ctx),{code:'NOT_READY'});
});

test('crash is confined to worker; independent worker remains usable',async t=>{
 const a=await setup(t,echo),b=await setup(t,echo);await Promise.all([a.worker.start(),b.worker.start()]);
 await assert.rejects(a.worker.invoke('echo',{text:'crash'},{...context(),moduleRevision:a.worker.revision}),{code:'WORKER_EXIT'});
 assert.equal(a.worker.state,'failed');assert.deepEqual(await b.worker.health(),{ok:true});
 assert.equal((await b.worker.invoke('echo',{text:'alive'},{...context(),moduleRevision:b.worker.revision})).output.text,'alive');
});

test('untrusted activation, incompatible manifest, revision mutation and invalid arguments fail closed',async t=>{
 const f=await setup(t,echo);const {ModuleWorker,inspectLocalModule}=await import('../sdk/host.mjs');
 await assert.rejects(new ModuleWorker(f.descriptor,{trusted:false}).start(),{code:'TRUST_REQUIRED'});
 await assert.rejects(inspectLocalModule(f.dir,{...f.manifest,coreApi:'^2.0.0'}),{code:'INCOMPATIBLE_API'});
 await assert.rejects(inspectLocalModule(f.dir,{...f.manifest,runtime:{kind:'node-worker',entry:'../escape.mjs'}}));
 await writeFile(path.join(f.dir,'worker.mjs'),echo+'\n// changed');
 await assert.rejects(f.worker.start(),{code:'REVISION_CHANGED'});
 const g=await setup(t,echo);await g.worker.start();
 const ctx={...context(),moduleRevision:g.worker.revision};
 await assert.rejects(g.worker.invoke('echo',{text:'ok',approved:true},ctx),{code:'INVALID_INPUT'});
 await assert.rejects(g.worker.invoke('echo',{text:'ok'},{...ctx,projectId:'other'}));
 await assert.rejects(g.worker.invoke('echo',{text:'ok'},{...ctx,moduleRevision:'0'.repeat(64)}),{code:'STALE_REVISION'});
});

test('broker binds trusted scope, exact action, guards revocation and records results',async t=>{
 const {createModuleBrokerAdapter}=await import('../sdk/broker.mjs');const {worker}=await setup(t,echo);await worker.start();
 let epoch=1,allow=true,approvals=0;const receipts=[];
 const installationId=randomUUID();
 const broker=createModuleBrokerAdapter({worker,snapshot:{installationId,projectId:'host-project',runId:randomUUID(),contextEpoch:1,capabilityEpoch:1},current:()=>({active:true,contextEpoch:1,capabilityEpoch:epoch}),authorize:async action=>{approvals++;assert.equal(action.installationId,installationId);assert.match(action.schemaRevision,/^[a-f0-9]{64}$/);assert.equal(action.projectId,'host-project');assert.equal(action.args.text,'hello');if(!allow)throw Object.assign(Error('deny'),{code:'POLICY_DENIED'});return ()=>{if(!allow)throw Object.assign(Error('revoked'),{code:'POLICY_DENIED'})};},journal:r=>receipts.push(r)});
 assert.equal((await broker.invoke('echo',{text:'hello'})).output.text,'hello');
 assert.deepEqual(receipts.map(r=>r.outcome),['prepared','dispatched','succeeded']);
 allow=false;await assert.rejects(broker.invoke('echo',{text:'hello'}),{code:'POLICY_DENIED'});assert.equal(receipts.at(-1).outcome,'cancelled_before_dispatch');
 epoch++;await assert.rejects(broker.invoke('echo',{text:'hello'}),{code:'STALE_SCOPE'});
 await assert.rejects(broker.invoke('echo',{text:'hello'},{projectId:'other'}));assert.equal(approvals,2);
});

test('builtin text module uses same SDK and has no requested capabilities',async t=>{
 const {loadBuiltinText}=await import('../modules/text/index.mjs');const worker=await loadBuiltinText();t.after(()=>worker.shutdown());await worker.start();
 assert.deepEqual((await worker.describe()).tools[0].capabilities,[]);
 assert.equal((await worker.invoke('summarize_text',{text:'one\ntwo'},{...context(),moduleRevision:worker.revision})).output.lines,2);
});
