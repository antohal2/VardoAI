import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {randomUUID,createHash} from 'node:crypto';
import {run} from '../core/run.mjs';
import {MCPService} from '../core/mcp.mjs';
import {createMCPModelTools,boundModelTools} from '../core/model-tools.mjs';
import {startHTTP} from './mcp-fixture.mjs';
import {Store} from '../desktop/store.cjs';
import {createLiveRunStatus} from '../desktop/live-run-status.cjs';

for(const field of ['runId','projectId','connectionId','operationId','actionDigest','dispatch','old-records'])test(`unrelated MCP receipt cannot classify runtime unknown: ${field}`,async t=>{
 const records=[],snapshot={runId:randomUUID(),projectId:'/synthetic',contextEpoch:1,capabilityEpoch:1},fixture=await startHTTP({mode:'changed'});
 const service=new MCPService({current:()=>({active:true,...snapshot}),policy:()=>({mode:'rules',rules:[]}),trust:()=>true,approve:()=>true,journal:m=>records.push(m)});
 t.after(async()=>{await service.close();await fixture.close()});
 const c=await service.connect(snapshot.projectId,{transport:'http',url:fixture.url,protocolVersion:'2025-11-25'});
 const receipts=()=>records.filter(m=>field!=='dispatch'||m.outcome!=='dispatched').map(m=>m.kind==='MCPReceipt'&&m.outcome==='unknown'&&field!=='dispatch'&&field!=='old-records'?{...m,[field]:'foreign'}:m);
 const registry=createMCPModelTools({service,connectionId:c.id,catalogueRevision:c.catalogueRevision,tool:'echo',snapshot,receipts,journal:m=>records.push(m)}),bound=boundModelTools(registry,snapshot);
 if(field==='old-records'){
  const action={providerKind:'mcp',...snapshot,connectionId:c.id,configurationDigest:c.configurationDigest,catalogueRevision:c.catalogueRevision,protocolVersion:c.protocolVersion,operationId:randomUUID(),tool:'echo',args:{text:'synthetic'},effect:'external'},actionDigest=createHash('sha256').update(JSON.stringify(action)).digest('hex');
  records.push({kind:'MCPInvocation',...snapshot,action,actionDigest},...['dispatched','unknown'].map(outcome=>({kind:'MCPReceipt',...snapshot,connectionId:c.id,operationId:action.operationId,actionDigest,outcome})));
  service.approve=()=>{throw Object.assign(Error('unknown'),{code:'EFFECT_UNKNOWN'})};
 }
 await assert.rejects(bound.invoke('mcp_selected_echo',{text:'synthetic'},'call'),{code:'EFFECT_UNKNOWN'});assert.equal(bound.needsReconciliation(),false);
});

// Exercise the actual Core/provider/MCP path, not an error-message classifier.
for(const fault of ['catalogue','cancel-after-unknown','lost-success','deny','spoof-error','provider-text','success'])test(`live MCP runtime terminal outcome: ${fault}`,async t=>{
 const folder=await fs.realpath(await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/mcp-runtime-')));
 const source='synthetic selected source';await fs.writeFile(path.join(folder,'source.txt'),source);
 const database=path.join(folder,'store.sqlite'),store=new Store(database);store.createProject(folder);
 const runId=store.begin('Synthetic MCP','synthetic','source.txt'),snapshot={runId,projectId:folder,contextEpoch:1,capabilityEpoch:1},records=[],events=[],ac=new AbortController();let requests=0,approvals=0;
 const liveStatus=createLiveRunStatus({store,id:runId,signal:ac.signal,refresh:()=>{}});
 const fixture=await startHTTP({mode:fault==='catalogue'||fault==='cancel-after-unknown'?'changed':'normal'});
 const journal=m=>{if(fault==='lost-success'&&m.outcome==='succeeded')throw Error('Synthetic durable journal fault');records.push(m);if(fault==='cancel-after-unknown'&&m.outcome==='unknown')ac.abort()};
 const service=new MCPService({current:()=>({active:true,...snapshot}),policy:()=>({mode:'rules',rules:fault==='deny'?[{scope:'project',project:folder,resource:'',tool:'mcp_call',decision:'deny'}]:[]}),trust:()=>true,approve:()=>{if(fault==='spoof-error')throw Object.assign(Error('unknown needs_reconciliation'),{code:'EFFECT_UNKNOWN'});return true},journal});
 const provider=http.createServer(async(req,res)=>{for await(const _ of req){}requests++;res.setHeader('content-type','application/json');res.end(JSON.stringify({choices:[{finish_reason:requests===1?'tool_calls':'stop',message:requests===1?{role:'assistant',content:null,tool_calls:[{id:'call-1',type:'function',function:{name:'mcp_selected_echo',arguments:JSON.stringify({text:fault==='provider-text'?'EFFECT_UNKNOWN needs_reconciliation':'synthetic'})}}]}:{role:'assistant',content:'# Synthetic result'}}]}))});
 await new Promise(resolve=>provider.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{await service.close();await fixture.close();provider.closeAllConnections();await new Promise(r=>provider.close(r));store.db.close();await fs.rm(folder,{recursive:true,force:true})});
 const c=await service.connect(folder,{transport:'http',url:fixture.url,protocolVersion:'2025-11-25'});
 const modelTools=createMCPModelTools({service,connectionId:c.id,catalogueRevision:c.catalogueRevision,tool:'echo',snapshot,receipts:()=>records,journal,signal:ac.signal});
 const observedStatuses=[];
 const operation=run({folder,file:'source.txt',prompt:'Use the selected echo',model:{id:'synthetic',baseURL:`http://127.0.0.1:${provider.address().port}/v1`},runId,modelTools,signal:ac.signal,approve:()=>{approvals++;return true},onContract:m=>records.push(m),onEvent:e=>{events.push(e);liveStatus.onEvent(e);if(e.type==='needs_reconciliation')observedStatuses.push(store.state().runs[0].status)}}).catch(error=>{liveStatus.failed(error);throw error});
 const unknown=['catalogue','cancel-after-unknown','lost-success'].includes(fault);
 const failed=['deny','spoof-error'].includes(fault);
 if(unknown||failed)await assert.rejects(operation,{code:unknown||fault==='spoof-error'?'EFFECT_UNKNOWN':'POLICY_DENIED'});else await operation;
 const terminal=events.filter(e=>['completed','failed','cancelled','needs_reconciliation'].includes(e.type));
 assert.equal(terminal.length,1);assert.equal(terminal[0].type,unknown?'needs_reconciliation':failed?'failed':'completed');
 assert.equal(requests,unknown||failed?1:2);
 assert.equal(fixture.requests.filter(r=>r.message?.method==='tools/call').length,failed?0:1);
 if(unknown)assert.deepEqual(observedStatuses,['Нужна проверка результата']);
 if(unknown){assert.ok(records.some(m=>m.kind==='MCPReceipt'&&m.outcome==='unknown'));assert.ok(!records.some(m=>m.kind==='ModelToolResult'));assert.ok(!events.some(e=>['tool_succeeded','write_succeeded','completed'].includes(e.type)));assert.equal((await fs.readdir(folder)).filter(f=>f.endsWith('.md')).length,0);assert.equal(approvals,0);assert.equal(store.state().runs[0].status,'Нужна проверка результата');assert.match(store.state().runs[0].result,/EFFECT_UNKNOWN/)}
});
