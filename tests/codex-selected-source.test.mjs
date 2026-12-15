import {fixtureRoot} from './fixture-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import bindings from '../core/bindings.cjs';
import {makeRun} from '../core/contracts.mjs';
import {createToolBroker} from '../core/broker.mjs';
import {selectedCodexSource} from '../core/codex-selected-source.mjs';
const digest=x=>createHash('sha256').update(x).digest('hex');
for(const mode of ['allow','deny','revoke','cancel','replace','late-reply'])test('selected Codex source: '+mode,async t=>{
 const folder=fs.mkdtempSync(path.join(fixtureRoot,'vardo-selected-'));t.after(()=>fs.rmSync(folder,{recursive:true}));
 const file='выбор.md',target=path.join(folder,file);fs.writeFileSync(target,'selected only');fs.writeFileSync(path.join(folder,'unselected.txt'),'unselected');
 const project={roots:[{folder,project:folder,enabled:1,...bindings.rootIdentity(folder)}],sources:[{id:randomUUID(),file,root:folder,project:folder,enabled:1}]};
 const snapshot=makeRun({projectId:folder,model:'fixture',connectionId:'files'}),ac=new AbortController(),events=[],sent=[];
 const broker=createToolBroker({snapshot,signal:ac.signal,currentEpochs:()=>snapshot,policy:()=>({mode:'confirm',rules:[]}),journal:m=>events.push(m),approve:async preview=>{if(preview.tool==='files_read'&&mode==='deny')return false;if(preview.tool==='files_create_markdown'){if(mode==='revoke')project.sources[0].enabled=false;if(mode==='cancel')ac.abort();if(mode==='replace')fs.writeFileSync(target,'changed')}return true}});
 const lease=selectedCodexSource({snapshot,file,projectContext:()=>project,broker,signal:ac.signal,journal:m=>events.push(m)});
 const callback={kind:'callback',tool:'files_read',arguments:{path:'source.txt'},callId:'first'};
 const read=()=>lease.reply(callback,r=>sent.push(r));const dest=path.join(folder,'codex-'+snapshot.runId+'.md');
 if(mode==='deny'){await assert.rejects(read(),{code:'APPROVAL_DENIED'});assert.deepEqual(sent,[]);return}
 await assert.rejects(lease.save('no read yet'));await read();assert.equal(sent[0].result.text,'selected only');assert.equal(sent[0].result.path,'source.txt');assert.ok(!JSON.stringify(sent).includes(folder));
 if(mode==='late-reply'){await assert.rejects(read());return}
 if(mode!=='allow'){await assert.rejects(lease.save('answer'));assert.ok(!fs.existsSync(dest));assert.ok(!events.some(m=>m.outcome==='succeeded'&&m.detail.path===dest));return}
 const result=await lease.save('answer');assert.equal(result.path,dest);const bytes=fs.readFileSync(dest);assert.ok(bytes.toString().includes(digest('selected only')));assert.equal(events.find(m=>m.detail?.path===dest&&m.outcome==='succeeded').detail.sha256,digest(bytes));assert.equal(result.document.lineage[0].sourceId,project.sources[0].id);await assert.rejects(lease.save('another'));
});
