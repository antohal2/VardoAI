import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
// Removing the final scope/approval check, read-only gate or exact-args validation must fail.
test('UI broker validates own tools, requires exact native approval and rechecks scope before dispatch',async t=>{
 const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/b016-broker-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const schema={type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false};
 const manifest={schemaVersion:1,id:'dev.vardo.benign-ui',name:'Benign UI',version:'1.0.0',coreApi:'^1.0.0',runtime:{kind:'node-worker',entry:'worker.mjs'},tools:['echo','change'].map(name=>({name,title:name,inputSchema:schema,outputSchema:schema,effect:name==='echo'?'read':'write',capabilities:[],idempotency:'supported',cancellation:'cooperative'}))};
 await fs.writeFile(path.join(root,'worker.mjs'),'export default {async initialize(){},async invoke(n,a){return a},async health(){return {ok:true}},async shutdown(){}}');const {inspectLocalModule,ModuleWorker}=await import('../sdk/host.mjs'),worker=new ModuleWorker(await inspectLocalModule(root,manifest),{trusted:true});t.after(()=>worker.shutdown());await worker.start();
 const {createCoreUIBroker}=await import('../core/module-ui-broker.mjs');let live=true,allow=true,asked=0,deny=false,revoke=false;const records=[];const broker=createCoreUIBroker({worker,installationId:randomUUID(),snapshot:{projectId:root,runId:randomUUID(),contextEpoch:1,capabilityEpoch:1},current:()=>({active:live,contextEpoch:1,capabilityEpoch:1}),policy:()=>({mode:'autonomous',rules:deny?[{id:'synthetic',scope:'global',resource:'',project:null,tool:'*',decision:'deny'}]:[]}),journal:async r=>{records.push(r);if(revoke&&r.outcome==='dispatched')live=false;},approve:async preview=>{asked++;assert.equal(preview.origin,'module_ui');assert.equal(preview.projectId,root);assert.match(preview.actionDigest,/^[a-f0-9]{64}$/);return allow;}});
 await assert.rejects(broker.invoke('echo',{text:'x',origin:'user'}),{code:'INVALID_INPUT'});await assert.rejects(broker.invoke('missing',{text:'x'}),{code:'UNKNOWN_TOOL'});await assert.rejects(broker.invoke('change',{text:'x'}),{code:'UNSUPPORTED_UI_TOOL'});assert.equal(asked,0);
 allow=false;await assert.rejects(broker.invoke('echo',{text:'x'}),{code:'APPROVAL_DENIED'});assert.equal(asked,1);assert.equal(records.filter(r=>r.outcome==='dispatched').length,0);
 allow=true;deny=true;await assert.rejects(broker.invoke('echo',{text:'x'}),{code:'POLICY_DENIED'});assert.equal(asked,1);deny=false;const result=await broker.invoke('echo',{text:'benign'});assert.equal(result.output.text,'benign');assert.equal(asked,2);assert.equal(records.at(-1).outcome,'succeeded');
 revoke=true;await assert.rejects(broker.invoke('echo',{text:'revoked'}),{code:'STALE_SCOPE'});assert.equal(records.at(-1).outcome,'cancelled_before_dispatch');
});
