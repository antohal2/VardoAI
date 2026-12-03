import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {nativeHarness} from './native-harness.mjs';
import {ModuleInstaller} from '../sdk/install.mjs';
import {createInstalledModelModules} from '../desktop/installed-model-modules.mjs';
import {makeInstalledFixture} from './installed-module-fixture.mjs';
const native=nativeHarness({runtime:true});
const {run}=await import(native.runURL),tools=await import(new URL('./model-tools.mjs',native.runURL));
for(const fault of ['none','limit','duplicate-id','malformed','after-result-revoke'])test('installed common loop: '+fault,async t=>{
 const root=await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/installed-loop-')),folder=path.join(root,'Project'),pkg=path.join(root,'Package');await fs.mkdir(folder);await fs.writeFile(path.join(folder,'source.txt'),'synthetic binding\n');
 const manifest=await makeInstalledFixture(pkg),installer=await ModuleInstaller.open(path.join(root,'Managed')),review=await installer.stageLocal(pkg);await installer.commit({reviewId:review.reviewId,revision:review.revision,trust:true});const service=createInstalledModelModules({installer,currentProject:()=>folder,transport:'node'});await service.activate(folder,manifest.id,async()=>true);
 t.after(async()=>{globalThis.fetch=original;await service.shutdown();await fs.rm(root,{recursive:true,force:true})});
 const records=[],snapshot={runId:randomUUID(),projectId:folder,contextEpoch:1,capabilityEpoch:1},ac=new AbortController();let request=0,dispatch=0;const entry=service.selected(folder,manifest.id),invoke=entry.worker.invoke.bind(entry.worker);entry.worker.invoke=(...args)=>{dispatch++;return invoke(...args)};
 const registry=tools.createInstalledModelTools({entry,snapshot,signal:ac.signal,current:()=>({active:true,contextEpoch:1,capabilityEpoch:1}),policy:()=>({mode:'autonomous',rules:[]}),journal:r=>{records.push(r);if(r.kind==='ModelToolResult'&&fault==='after-result-revoke')ac.abort()},approve:async()=>true});
 const original=globalThis.fetch,requests=[];
 globalThis.fetch=async(_url,options)=>{const body=JSON.parse(options.body);requests.push(body);const n=request++;let message;if((fault==='none'&&n===2)||n>3)message={role:'assistant',content:'# Actual SYNTHETIC'};else message={role:'assistant',content:null,tool_calls:[{id:fault==='duplicate-id'?'same':'call-'+n,type:'function',function:{name:body.tools.find(t=>t.function.name.startsWith('installed_'))?.function.name??'unexpected',arguments:JSON.stringify(fault==='malformed'?{text:'x',approved:true}:{text:'synthetic'})}}]};return Response.json({choices:[{finish_reason:message.tool_calls?'tool_calls':'stop',message}]})};
 const pending=run({folder,file:'source.txt',prompt:'Use installed transform twice then report',model:'synthetic',runId:snapshot.runId,modelTools:registry,initialEpochs:{contextEpoch:1,capabilityEpoch:1},policy:()=>({mode:'autonomous',rules:[]}),signal:ac.signal,approve:async()=>true});
 if(fault==='none'){const r=await pending,md=await fs.readFile(r.path,'utf8');assert.equal(dispatch,2);assert.equal(requests.length,3);assert.equal(requests[2].messages.filter(m=>m.role==='tool').length,2);assert.equal((md.match(/"family":"installed-module"/g)??[]).length,2);assert.ok(md.includes(entry.installationId));}
 else {await assert.rejects(pending);assert.equal((await fs.readdir(folder)).filter(f=>f.endsWith('.md')).length,0);assert.equal(dispatch,fault==='malformed'?0:fault==='limit'?3:1)}
});
