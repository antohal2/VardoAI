// Deterministic HTTP fixture + actual SDK child worker; NOT live inference.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {randomUUID,createHash} from 'node:crypto';
import {loadBuiltinText} from '../modules/text/index.mjs';
import {run} from '../core/run.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
async function setup(t,{args={text:'MODEL_CHOSEN\n🌍'},name='text_summarize',approve=()=>true,decision='ask',mutate=()=>{}}={}){
 const folder=await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/lm-broker-unit-'));await fs.writeFile(path.join(folder,'source.txt'),'SYNTHETIC_SOURCE');
 const worker=await loadBuiltinText();await worker.start();const journal=[],requests=[],epochs={contextEpoch:1,capabilityEpoch:1},ac=new AbortController();let dispatches=0;
 const invoke=worker.invoke.bind(worker);worker.invoke=(...a)=>{dispatches++;return invoke(...a)};
 const server=http.createServer(async(req,res)=>{let b='';for await(const c of req)b+=c;const q=JSON.parse(b);requests.push(q);res.setHeader('content-type','application/json');const first=requests.length===1;res.end(JSON.stringify({choices:[{finish_reason:first?'tool_calls':'stop',message:first?{role:'assistant',content:null,tool_calls:[{id:'choice-1',type:'function',function:{name,arguments:JSON.stringify(args)}}]}:{role:'assistant',content:'# Actual worker result\n'+q.messages.find(m=>m.role==='tool').content}}]}));});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));await worker.shutdown();await fs.rm(folder,{recursive:true,force:true})});
 const policy=()=>({mode:'rules',rules:[{scope:'project',project:folder,resource:'',tool:'text_summarize',decision}]});
 const runId=randomUUID();
 const {createBuiltinModelTools}=await import('../core/model-tools.mjs');
 const registry=createBuiltinModelTools({worker,installationId:randomUUID(),snapshot:{runId,projectId:folder,...epochs},current:()=>({active:true,...epochs}),policy,signal:ac.signal,journal:m=>{journal.push(m);mutate(m,{epochs,ac})},approve});
 const execute=(overrides={})=>run({folder,file:'source.txt',prompt:'Count supplied text with the trusted text tool',model:{id:'fixture',baseURL:`http://127.0.0.1:${server.address().port}/v1`},runId,currentEpochs:()=>epochs,policy,signal:ac.signal,onContract:m=>journal.push(m),approve,modelTools:registry,...overrides});
 return {execute,journal,requests,folder,dispatches:()=>dispatches};
}
test('model-chosen registered tool consumes actual worker output and saves attributed exact Markdown',async t=>{
 const f=await setup(t);const result=await f.execute();assert.equal(f.dispatches(),1);assert.equal(f.requests.length,2);
 assert.deepEqual(f.requests[0].tools.map(t=>t.function.name),['files_read','text_summarize']);
 const returned=JSON.parse(f.requests[1].messages.find(m=>m.role==='tool').content);assert.deepEqual(returned.output,{characters:14,lines:2});
 const saved=f.journal.find(m=>m.kind==='ModelToolResult');assert.ok(saved);assert.equal(saved.callId,'choice-1');assert.equal(saved.sha256,sha(saved.content));assert.equal(saved.content,JSON.stringify(returned));
 assert.ok(f.journal.some(m=>m.operationId===saved.operationId&&m.actionDigest===saved.actionDigest&&m.outcome==='succeeded'));
 assert.equal(await fs.readFile(result.path,'utf8'),result.markdown);assert.ok(result.markdown.includes(saved.sha256));assert.ok(result.markdown.includes(saved.moduleRevision));assert.ok(result.markdown.includes(saved.operationId));
});
for(const args of [{text:'x',approved:true},{text:42},{text:'x',projectId:'/other'}])test('full schema rejects authority/invalid args '+JSON.stringify(args),async t=>{const f=await setup(t,{args});await assert.rejects(f.execute(),{code:'INVALID_INPUT'});assert.equal(f.dispatches(),0);assert.equal(f.requests.length,1);assert.deepEqual(await fs.readdir(f.folder),['source.txt'])});
for(const name of ['terminal_execute','mcp_call','summarize_text'])test('unregistered provider tool rejected: '+name,async t=>{const f=await setup(t,{name});await assert.rejects(f.execute(),{code:'INVALID_TOOL_CALL'});assert.equal(f.dispatches(),0)});
for(const decision of ['allow','ask','deny'])test('effective policy '+decision,async t=>{let asked=0;const f=await setup(t,{decision,approve:p=>{if(p.tool==='text_summarize')asked++;return true}});if(decision==='deny'){await assert.rejects(f.execute(),{code:'POLICY_DENIED'});assert.equal(f.dispatches(),0)}else{await f.execute();assert.equal(f.dispatches(),1)}assert.equal(asked,decision==='ask'?1:0)});
test('decline prevents worker send and second provider request',async t=>{const f=await setup(t,{approve:p=>p.tool!=='text_summarize'});await assert.rejects(f.execute(),{code:'APPROVAL_DENIED'});assert.equal(f.dispatches(),0);assert.equal(f.requests.length,1)});
for(const key of ['contextEpoch','capabilityEpoch','cancel'])test('dispatch journal rechecks '+key,async t=>{const f=await setup(t,{mutate:(m,{epochs,ac})=>{if(m.outcome==='dispatched')key==='cancel'?ac.abort():epochs[key]++}});await assert.rejects(f.execute(),{code:key==='cancel'?'CANCELLED':'STALE_SCOPE'});assert.equal(f.dispatches(),0);assert.equal(f.requests.length,1)});
test('upstream registry assertions cannot mint provider tools',async t=>{const f=await setup(t);await assert.rejects(f.execute({modelTools:{definitions:[],invoke:()=>assert.fail('forged')}}),{code:'UNTRUSTED_TOOL_REGISTRY'});assert.equal(f.requests.length,0);assert.equal(f.dispatches(),0)});
test('a registry bound to another run cannot be reused',async t=>{const f=await setup(t);await assert.rejects(f.execute({runId:randomUUID()}),{code:'STALE_SCOPE'});assert.equal(f.requests.length,0);assert.equal(f.dispatches(),0)});
for(const phase of ['succeeded','ModelToolResult'])test('revocation after actual worker '+phase+' prevents transmission/write',async t=>{const f=await setup(t,{mutate:(m,{epochs})=>{if(m.outcome===phase||m.kind===phase)epochs.capabilityEpoch++}});await assert.rejects(f.execute(),e=>['STALE_SCOPE','STALE_EPOCH'].includes(e.code));assert.equal(f.dispatches(),1);assert.equal(f.requests.length,1);assert.deepEqual(await fs.readdir(f.folder),['source.txt'])});
