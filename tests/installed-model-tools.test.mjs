import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {ModuleInstaller} from '../sdk/install.mjs';
import * as tools from '../core/model-tools.mjs';
import {makeInstalledFixture,inputSchema} from './installed-module-fixture.mjs';
async function setup(t,options={}){
 assert.equal(typeof tools.createInstalledModelTools,'function','generic installed model registry is missing');
 const {createInstalledModelModules}=await import('../desktop/installed-model-modules.mjs');
 const root=await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/installed-model-unit-'));let project=path.join(root,'Project');await fs.mkdir(project);const folder=path.join(root,'Package'),manifest=await makeInstalledFixture(folder,options),installer=await ModuleInstaller.open(path.join(root,'Managed'));
 const r=await installer.stageLocal(folder);await installer.commit({reviewId:r.reviewId,revision:r.revision,trust:true});
 const service=createInstalledModelModules({installer,currentProject:()=>project,transport:'node'});t.after(async()=>{await service.shutdown();await fs.rm(root,{recursive:true,force:true})});
 return {root,project,folder,manifest,installer,service,select:p=>project=p};
}
const allowed={mode:'rules',rules:[{scope:'project',project:null,resource:'',tool:'module_model_invoke',decision:'allow'}]};
function registry(s,{approve=async()=>true,decision='ask',current,signal}={}){
 const snapshot={runId:randomUUID(),projectId:s.project,contextEpoch:1,capabilityEpoch:1},records=[];
 const model=tools.createInstalledModelTools({entry:s.service.selected(s.project,s.manifest.id),snapshot,current:current??(()=>({active:true,contextEpoch:1,capabilityEpoch:1})),policy:()=>({mode:'rules',rules:[{scope:'project',project:s.project,resource:'',tool:'module_model_invoke',decision}]}),signal,journal:r=>records.push(r),approve});
 return {...tools.boundModelTools(model,snapshot),records};
}
test('post-install trust is separate; generic names/schema/worker/SDK provenance derive from installed revision',async t=>{
 const s=await setup(t,{id:'org.other.inert',tool:'convert'});assert.throws(()=>s.service.selected(s.project,s.manifest.id),{code:'MODULE_NOT_ACTIVE'});
 assert.equal((await s.service.activate(s.project,s.manifest.id,async()=>false)).cancelled,true);assert.equal(s.service.status(s.project).length,0);
 await s.service.activate(s.project,s.manifest.id,async()=>true);const r=registry(s),d=r.definitions[0];assert.deepEqual(d.function.parameters,inputSchema);assert.match(d.function.name,/^installed_/);assert.equal(r.boundedRounds,3);
 const result=await r.invoke(d.function.name,{text:'synthetic'},'call-1');assert.deepEqual(JSON.parse(result.content).output,{text:'SYNTHETIC',characters:9});assert.equal(result.lineage.installationId,s.service.selected(s.project,s.manifest.id).installationId);assert.equal(result.lineage.moduleRevision,s.service.selected(s.project,s.manifest.id).worker.revision);assert.equal(result.lineage.manifestTool,'convert');assert.ok(r.records.some(e=>e.outcome==='succeeded'&&e.actionDigest===result.lineage.actionDigest));
});
test('forged names/extra args, denied policy and revoked held approval produce no worker dispatch',async t=>{
 const s=await setup(t);await s.service.activate(s.project,s.manifest.id,async()=>true);const entry=s.service.selected(s.project,s.manifest.id);let calls=0;const actual=entry.worker.invoke.bind(entry.worker);entry.worker.invoke=(...args)=>{calls++;return actual(...args)};
 const r=registry(s);await assert.rejects(r.invoke('forged',{text:'x'},'x'),{code:'INVALID_TOOL_CALL'});await assert.rejects(r.invoke(r.definitions[0].function.name,{text:'x',approved:true},'x'));assert.equal(calls,0);
 const denied=registry(s,{decision:'deny'});await assert.rejects(denied.invoke(denied.definitions[0].function.name,{text:'x'},'x'),{code:'POLICY_DENIED'});assert.equal(calls,0);
 let release,entered;const pendingApproval=new Promise(r=>entered=r),held=registry(s,{approve:()=>{entered();return new Promise(r=>release=r)}});const pending=held.invoke(held.definitions[0].function.name,{text:'x'},'held');await pendingApproval;await s.service.revoke(s.project,s.manifest.id);release(true);await assert.rejects(pending);assert.equal(calls,0);
});
test('project switch, changed epochs and cancellation invalidate selected capability before dispatch',async t=>{
 const s=await setup(t);await s.service.activate(s.project,s.manifest.id,async()=>true);let epoch=1;const ac=new AbortController(),r=registry(s,{signal:ac.signal,current:()=>({active:true,contextEpoch:epoch,capabilityEpoch:1})});epoch=2;await assert.rejects(r.invoke(r.definitions[0].function.name,{text:'x'},'epoch'),{code:'STALE_SCOPE'});epoch=1;ac.abort();await assert.rejects(r.invoke(r.definitions[0].function.name,{text:'x'},'abort'),{code:'CANCELLED'});
 s.select(path.join(s.root,'Other'));assert.throws(r.fresh);assert.throws(()=>s.service.selected(path.join(s.root,'Other'),s.manifest.id),{code:'MODULE_NOT_ACTIVE'});
});
test('revocation and project switch invalidate held activation even after late literal-true consent',async t=>{
 const s=await setup(t);assert.equal((await s.service.activate(s.project,s.manifest.id,async()=> 'truthy')).cancelled,true);
 for(const fault of ['revoke','switch']){let release,entered;const waiting=new Promise(r=>entered=r),pending=s.service.activate(s.project,s.manifest.id,()=>{entered();return new Promise(r=>release=r)});await waiting;
  if(fault==='revoke')await s.service.revoke(s.project,s.manifest.id);else {s.select(path.join(s.root,'Other'));s.service.reconcileProject(path.join(s.root,'Other'));s.select(s.project)}
  release(true);await assert.rejects(pending,{code:'STALE_SCOPE'});assert.equal(s.service.status(s.project).length,0);
 }
});
test('read declarations with capabilities are not benign model authority; restart never restores activation',async t=>{
 const blocked=await setup(t,{capabilities:['network']});await assert.rejects(blocked.service.activate(blocked.project,blocked.manifest.id,async()=>true),{code:'UNSUPPORTED_MODEL_MODULE'});
 const s=await setup(t);await s.service.activate(s.project,s.manifest.id,async()=>true);await s.service.shutdown();const {createInstalledModelModules}=await import('../desktop/installed-model-modules.mjs'),restarted=createInstalledModelModules({installer:s.installer,currentProject:()=>s.project,transport:'node'});t.after(()=>restarted.shutdown());assert.equal(restarted.status(s.project).length,0);assert.throws(()=>restarted.selected(s.project,s.manifest.id),{code:'MODULE_NOT_ACTIVE'});
});
test('installation with changing tools is not accepted by benign model activation',async t=>{
 const s=await setup(t,{effect:'write'});await assert.rejects(s.service.activate(s.project,s.manifest.id,async()=>true),{code:'UNSUPPORTED_MODEL_MODULE'});assert.equal(s.service.status(s.project).length,0);
});
