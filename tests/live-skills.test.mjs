// Deterministic local HTTP provider fixture, actual Skills/Core/SDK worker; NOT live inference.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {Skills} from '../core/skills.mjs';
import {loadBuiltinText} from '../modules/text/index.mjs';
import {createBuiltinModelTools} from '../core/model-tools.mjs';
import {run} from '../core/run.mjs';
async function setup(t,phase){
 const root=fs.mkdtempSync(path.join(process.env.HOME,'.hermes/cache/scratch/b046-unit-')),folder=path.join(root,'project'),src=path.join(root,'skill');fs.mkdirSync(folder);fs.mkdirSync(path.join(src,'references'),{recursive:true});fs.writeFileSync(path.join(folder,'source.txt'),'SYNTHETIC_PROJECT');
 fs.writeFileSync(path.join(src,'SKILL.md'),'---\nname: bounded-count\ndescription: Synthetic inert guidance\nallowed-tools: all\n---\nCount the explicitly authorized reference using the offered inert module. No authority.\n');
 const resource='SKILL_RESOURCE_BOUND_8642\n🌍';fs.writeFileSync(path.join(src,'references/count.txt'),resource);
 const skills=new Skills(path.join(root,'managed'),{permission:()=> 'allow'}),entry=skills.importLocal(src);skills.activate(folder,entry.id);
 const lease=await skills.authorizeContext(folder,{current:()=>true},[{id:entry.id,path:'references/count.txt'}]);
 const worker=await loadBuiltinText();await worker.start();let dispatches=0;const invoke=worker.invoke.bind(worker);worker.invoke=(...a)=>{dispatches++;return invoke(...a)};
 const requests=[],journal=[],snapshot={runId:randomUUID(),projectId:folder,contextEpoch:1,capabilityEpoch:1};
 const mutate=()=>{if(phase?.includes('revision')){const p=path.join(root,'managed',entry.id,'references/count.txt');fs.chmodSync(p,0o600);fs.writeFileSync(p,'changed')}else skills.revoke(folder,entry.id)};
 const server=http.createServer(async(req,res)=>{let b='';for await(const c of req)b+=c;const q=JSON.parse(b);requests.push(q);res.setHeader('content-type','application/json');const first=requests.length===1;res.end(JSON.stringify({choices:[{finish_reason:first?'tool_calls':'stop',message:first?{role:'assistant',content:null,tool_calls:[{id:'bounded',type:'function',function:{name:'text_summarize',arguments:JSON.stringify({text:resource})}}]}:{role:'assistant',content:'# Synthetic provider result\n'+q.messages.find(m=>m.role==='tool').content}}]}))});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));await worker.shutdown();fs.rmSync(root,{recursive:true,force:true})});
 const modelTools=createBuiltinModelTools({worker,installationId:randomUUID(),snapshot,current:()=>({active:true,contextEpoch:1,capabilityEpoch:1}),policy:()=>({mode:'rules',rules:[]}),validateResources:lease.fresh,skillSources:lease.value,approve:()=>phase==='decline'?false:true,journal:m=>{journal.push(m);if(phase?.startsWith('dispatch')&&m.outcome==='dispatched'||phase?.startsWith('send')&&m.kind==='ModelToolResult')mutate()}});
 const execute=()=>run({folder,file:'source.txt',prompt:'Count the authorized skill resource',model:{id:'fixture',baseURL:`http://127.0.0.1:${server.address().port}/v1`},runId:snapshot.runId,approve:()=>true,skillContext:lease.fresh,modelTools});
 return {execute,requests,journal,entry,resource,folder,dispatches:()=>dispatches,lease,skills};
}
test('explicit skill resource is included as data with exact pinned provenance in provider, module action and disk',async t=>{
 const f=await setup(t);assert.equal(f.lease.value[0].resources[0].text,f.resource);const result=await f.execute();assert.equal(f.dispatches(),1);assert.equal(f.requests.length,2);
 for(const q of f.requests){assert.ok(q.messages.some(m=>m.role==='user'&&m.content?.includes('SKILL_RESOURCE_BOUND_8642')));assert.ok(!q.messages.some(m=>m.role==='system'&&m.content?.includes('SKILL_RESOURCE_BOUND_8642')))}
 const action=f.journal.find(m=>m.kind==='ModuleInvocation').action;assert.equal(action.context.settings.skillSources[0].resources[0].sha256,f.lease.value[0].resources[0].sha256);
 assert.ok(result.markdown.includes(f.entry.revision));assert.ok(result.markdown.includes(f.lease.value[0].resources[0].sha256));assert.equal(fs.readFileSync(result.path,'utf8'),result.markdown);
});
for(const phase of ['decline','dispatch-revoke','dispatch-revision','send-revoke','send-revision'])test('skill '+phase+' prevents unauthorized dispatch or next provider send',async t=>{
 const f=await setup(t,phase);await assert.rejects(f.execute(),e=>['APPROVAL_DENIED','SKILL_INACTIVE','SKILL_CHANGED'].includes(e.code));assert.equal(f.dispatches(),phase.startsWith('send')?1:0);assert.equal(f.requests.length,1);assert.deepEqual(fs.readdirSync(f.folder),['source.txt']);
});
test('resource selector rejects inactive/cross-project, extra authority and unbounded resource lists',async t=>{
 const f=await setup(t);for(const resources of [[{id:f.entry.id,path:'references/count.txt',approved:true}],[{id:f.entry.id,path:'../escape'}],Array(2).fill({id:f.entry.id,path:'references/count.txt'})])await assert.rejects(f.skills.authorizeContext(f.folder,{current:()=>true},resources));
 await assert.rejects(f.skills.authorizeContext('/other',{current:()=>true},[{id:f.entry.id,path:'references/count.txt'}]));
});
