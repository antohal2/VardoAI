import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {ModuleInstaller} from '../sdk/install.mjs';
import {createInstalledModelModules} from '../desktop/installed-model-modules.mjs';
import {createInstalledModelTools} from '../core/model-tools.mjs';
import {makeInstalledFixture} from './installed-module-fixture.mjs';
import {codexModelEpisode} from '../desktop/codex-model-episode.mjs';

test('episode binds installed revision, orders calls, and cannot deliver after revoke',async t=>{
 const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/codex-installed-')),project=path.join(root,'Project'),pkg=path.join(root,'Independent');await fs.mkdir(project);const manifest=await makeInstalledFixture(pkg);const installer=await ModuleInstaller.open(path.join(root,'Managed')),review=await installer.stageLocal(pkg);await installer.commit({reviewId:review.reviewId,revision:review.revision,trust:true});const service=createInstalledModelModules({installer,currentProject:()=>project,transport:'node'});t.after(async()=>{await service.shutdown();await fs.rm(root,{recursive:true,force:true})});await service.activate(project,manifest.id,async()=>true);
 const source={fresh(){},reply(f,send){send({kind:'callback_result',success:true,callId:f.callId,result:{text:'selected'}})}};
 const frame=(tool,callId,args)=>({kind:'callback',tool,callId,arguments:args});const reads=frame('files_read','read',{path:'source.txt'});
 function episode(approve){const snapshot={runId:randomUUID(),projectId:project,contextEpoch:1,capabilityEpoch:1};const records=[];const registry=createInstalledModelTools({entry:service.selected(project,manifest.id),snapshot,current:()=>({active:true,...snapshot}),policy:()=>({mode:'confirm',rules:[]}),journal:m=>records.push(m),approve});return {ep:codexModelEpisode({source,snapshot,registry}),records}}
 const {ep,records}=episode(async()=>true),name=ep.catalogue[0].name,out=[];const send=r=>out.push(r);assert.match(name,/^installed_[a-f0-9]{32}$/);assert.throws(()=>ep.catalogue[0].name='other');await assert.rejects(ep.reply(frame(name,'early',{text:'x'}),send));await ep.reply(reads,send);await assert.rejects(ep.reply(frame('unselected','foreign',{}),send));await assert.rejects(ep.reply(frame(name,'read',{text:'x'}),send));await ep.reply(frame(name,'real',{text:'alpha'}),send);assert.deepEqual(out[1].result,{output:{text:'ALPHA',characters:5}});assert.ok(ep.complete());assert.ok(records.some(m=>m.kind==='ModelToolResult'&&m.callId==='real'));await assert.rejects(ep.reply(frame(name,'again',{text:'x'}),send));
 let release,entered;const holding=new Promise(ok=>entered=ok),second=episode(()=>{entered();return new Promise(ok=>release=ok)}).ep;await second.reply(reads,send);const pending=second.reply(frame(name,'held',{text:'beta'}),send);await holding;await service.revoke(project,manifest.id);release(true);await assert.rejects(pending);assert.equal(out.length,3);assert.throws(()=>ep.fresh());assert.throws(()=>codexModelEpisode({source,snapshot:{},registry:{}}));
});
