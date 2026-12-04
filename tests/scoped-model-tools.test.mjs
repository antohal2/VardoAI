import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import bindings from '../core/bindings.cjs';
import * as tools from '../core/model-tools.mjs';
import {MCPService} from '../core/mcp.mjs';
import {loadBuiltinTerminal} from '../modules/terminal/index.mjs';
import {startHTTP} from './mcp-fixture.mjs';

for(const family of ['terminal','mcp'])for(const fault of ['deny','decline','revoke','cancel','revision','deadline','after-result'])test(`${family}: ${fault} closes scoped selection before dispatch/transmission`,async()=>{
 const folder=await fs.realpath(await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/b045-negative-'))),snap={...snapshot,runId:randomUUID(),projectId:folder},state={active:true,contextEpoch:1,capabilityEpoch:1},ac=new AbortController(),records=[];
 const worker=family==='terminal'?await loadBuiltinTerminal():null;if(worker)await worker.start();
 const http=family==='mcp'?await startHTTP():null;let service,connection,dispatches=0;const now=Date.now;
 const journal=m=>{records.push(m);if(m.kind==='ModelToolResult'&&fault==='after-result')ac.abort()};
 const approve=()=>{if(fault==='revoke')state.capabilityEpoch++;if(fault==='cancel')ac.abort();if(fault==='revision'){if(worker)Object.defineProperty(worker,'revision',{value:'changed'});else service.revoke(folder,connection.id)}if(fault==='deadline')Date.now=()=>now()+120000;return fault!=='decline'};
 const policy=()=>({mode:'rules',rules:fault==='deny'?[{scope:'project',project:folder,resource:'',tool:family==='mcp'?'mcp_call':'terminal_execute',decision:'deny'}]:[]});
 try{
 let registry;
 if(family==='terminal'){const invoke=worker.invoke.bind(worker);worker.invoke=(...a)=>{dispatches++;return invoke(...a)};registry=tools.createTerminalModelTools({worker,installationId:randomUUID(),snapshot:snap,current:()=>state,policy,signal:ac.signal,journal,approve,projectContext:()=>({roots:[{folder,enabled:true,...bindings.rootIdentity(folder)}]})})}
 else {service=new MCPService({current:()=>state,policy,trust:()=>true,approve,journal});connection=await service.connect(folder,{transport:'http',url:http.url,protocolVersion:'2025-11-25'});registry=tools.createMCPModelTools({service,connectionId:connection.id,catalogueRevision:connection.catalogueRevision,tool:'echo',snapshot:snap,receipts:()=>records,journal,signal:ac.signal})}
 const b=tools.boundModelTools(registry,snap),expected={deny:['POLICY_DENIED'],decline:['APPROVAL_DENIED'],revoke:['STALE_SCOPE'],cancel:['CANCELLED'],revision:family==='terminal'?['STALE_MODULE']:['CANCELLED','CONNECTION_DENIED'],deadline:['GRANT_EXPIRED'], 'after-result':['CANCELLED']};await assert.rejects(b.invoke(family==='mcp'?'mcp_selected_echo':'terminal_diagnostic',family==='mcp'?{text:'synthetic'}:{},'negative'),error=>{assert.ok(expected[fault].includes(error.code),`${family}/${fault}: ${error.code}`);return true});
 if(family==='mcp')dispatches=http.requests.filter(r=>r.message?.method==='tools/call').length;
 assert.equal(dispatches,fault==='after-result'?1:0);assert.ok(!records.some(m=>m.outcome==='succeeded')||fault==='after-result');
 }finally{Date.now=now;await service?.close();await http?.close();await worker?.shutdown();await fs.rm(folder,{recursive:true,force:true})}
});


test('MCP catalogue notification invalidates model selection, with no replay or success lineage',async()=>{
 const records=[],http=await startHTTP({mode:'changed'}),service=new MCPService({current:()=>({active:true,...snapshot}),policy:()=>({mode:'rules',rules:[]}),trust:()=>true,approve:()=>true,journal:m=>records.push(m)});
 try{const c=await service.connect(snapshot.projectId,{transport:'http',url:http.url,protocolVersion:'2025-11-25'}),registry=tools.createMCPModelTools({service,connectionId:c.id,catalogueRevision:c.catalogueRevision,tool:'echo',snapshot,receipts:()=>records,journal:m=>records.push(m)}),b=tools.boundModelTools(registry,snapshot);
 await assert.rejects(b.invoke('mcp_selected_echo',{text:'synthetic'},'c'),{code:'EFFECT_UNKNOWN'});assert.throws(()=>b.fresh(),{code:'CONNECTION_DENIED'});await assert.rejects(b.invoke('mcp_selected_echo',{text:'synthetic'},'c2'),{code:'CONNECTION_DENIED'});assert.equal(http.requests.filter(r=>r.message?.method==='tools/call').length,1);assert.ok(!records.some(m=>m.kind==='ModelToolResult'));
 }finally{await service.close();await http.close()}
});


test('MCP registry independently pins run epochs before service invocation',async()=>{
 let epoch=1;const records=[],http=await startHTTP(),service=new MCPService({current:()=>({active:true,contextEpoch:epoch,capabilityEpoch:epoch}),policy:()=>({mode:'rules',rules:[]}),trust:()=>true,approve:()=>true,journal:m=>records.push(m)});
 try{const c=await service.connect(snapshot.projectId,{transport:'http',url:http.url,protocolVersion:'2025-11-25'}),registry=tools.createMCPModelTools({service,connectionId:c.id,catalogueRevision:c.catalogueRevision,tool:'echo',snapshot,receipts:()=>records,journal:m=>records.push(m)});epoch++;
 await assert.rejects(tools.boundModelTools(registry,snapshot).invoke('mcp_selected_echo',{text:'synthetic'},'c'),{code:'STALE_SCOPE'});assert.equal(http.requests.filter(r=>r.message?.method==='tools/call').length,0);
 }finally{await service.close();await http.close()}
});

const snapshot={runId:randomUUID(),projectId:'/synthetic',contextEpoch:1,capabilityEpoch:1};
test('scoped MCP offers only user-selected echo and joins real protocol success receipt',async()=>{
 const records=[],http=await startHTTP(),s=new MCPService({current:()=>({active:true,...snapshot}),policy:()=>({mode:'rules',rules:[]}),trust:()=>true,approve:()=>true,journal:m=>records.push(m)});
 try{const c=await s.connect('/synthetic',{transport:'http',url:http.url,protocolVersion:'2025-11-25'});
 assert.equal(typeof tools.createMCPModelTools,'function');
 const r=tools.createMCPModelTools({service:s,connectionId:c.id,catalogueRevision:c.catalogueRevision,tool:'echo',snapshot,receipts:()=>records,journal:m=>records.push(m)}),b=tools.boundModelTools(r,snapshot);
 assert.deepEqual(b.definitions.map(d=>d.function.name),['mcp_selected_echo']);
 for(const extra of [{connectionId:c.id},{tool:'hang'},{url:'http://example.test'},{executable:'/bin/sh'},{approved:true}])await assert.rejects(b.invoke('mcp_selected_echo',{text:'x',...extra},'bad'),{code:'INVALID_INPUT'});
 await assert.rejects(b.invoke('mcp_call',{text:'x'},'bad'),{code:'INVALID_TOOL_CALL'});
 assert.throws(()=>tools.createMCPModelTools({service:s,connectionId:c.id,catalogueRevision:c.catalogueRevision,tool:'echo',snapshot:{...snapshot,projectId:'/other'},receipts:()=>records,journal:()=>{}}),{code:'CONNECTION_DENIED'});
 const result=await b.invoke('mcp_selected_echo',{text:'B045_SYNTHETIC'},'c');assert.equal(JSON.parse(result.content).output.structuredContent.text,'B045_SYNTHETIC');assert.ok(records.some(m=>m.actionDigest===result.lineage.actionDigest&&m.outcome==='succeeded'));
 assert.throws(()=>tools.createMCPModelTools({service:s,connectionId:c.id,catalogueRevision:c.catalogueRevision,tool:'hang',snapshot,receipts:()=>records,journal:()=>{}}),{code:'UNSUPPORTED_MODEL_TOOL'});
 assert.throws(()=>tools.boundModelTools(r,{...snapshot,projectId:'/other'}),{code:'STALE_SCOPE'});
 s.revoke('/synthetic',c.id);assert.throws(()=>b.fresh(),{code:'CONNECTION_DENIED'});
 }finally{await s.close();await http.close()}
});
test('Terminal model has zero command authority and uses actual sealed inert diagnostic',async()=>{
 const folder=await fs.realpath(await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/b045-unit-'))),worker=await loadBuiltinTerminal();await worker.start();
 try{const journal=[],snap={...snapshot,projectId:folder};
 assert.equal(typeof tools.createTerminalModelTools,'function');
 const registry=tools.createTerminalModelTools({worker,installationId:randomUUID(),snapshot:snap,current:()=>({active:true,...snap}),policy:()=>({mode:'rules',rules:[]}),projectContext:()=>({roots:[{folder,enabled:true,...bindings.rootIdentity(folder)}]}),journal:m=>journal.push(m),approve:()=>true});
 const b=tools.boundModelTools(registry,snap);for(const args of [{executable:'/bin/sh'},{argv:['x']},{text:'other'},{file:'private'},{url:'http://example.test'}])await assert.rejects(b.invoke('terminal_diagnostic',args,'bad'),{code:'INVALID_INPUT'});
 const result=await b.invoke('terminal_diagnostic',{},'ok');assert.equal(JSON.parse(result.content).output.stdout,'B045_SYNTHETIC_DIAGNOSTIC\n');assert.ok(journal.some(m=>m.actionDigest===result.lineage.actionDigest&&m.outcome==='succeeded'));
 }finally{await worker.shutdown();await fs.rm(folder,{recursive:true,force:true})}
});
