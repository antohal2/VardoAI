import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {MCPService} from '../core/mcp.mjs';
import {createMCPModelTools,boundModelTools} from '../core/model-tools.mjs';
import {validateSchema} from '../sdk/protocol.mjs';
import {compileMCPSchema,validateMCPValue} from '../core/mcp-schema.mjs';
import {run} from '../core/run.mjs';
import {validatedMCPResults} from '../desktop/mcp-model.cjs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
const catalogue=JSON.parse(fs.readFileSync(new URL('./weather-catalogue.json',import.meta.url)));
const output={temperature:{celsius:22,fahrenheit:71.6},conditions:'sunny',humidity:45,wind:{speed_kmh:10,direction:'NW'}};
async function setup({mutate=()=>{},result=()=>structuredClone(output),approve=()=>true}={}){
 const tools=structuredClone(catalogue);mutate(tools.tools[0]);const wire=[],records=[];let epoch=1;
 const server=http.createServer(async(req,res)=>{if(req.method==='DELETE'){res.writeHead(204).end();return}let text='';for await(const chunk of req)text+=chunk;const m=JSON.parse(text);wire.push(m);if(!('id'in m)){res.writeHead(202).end();return}const value=m.method==='initialize'?{protocolVersion:'2025-11-25',serverInfo:{name:'weather-unit-fixture',version:'1'},capabilities:{tools:{}}}:m.method==='tools/list'?tools:{content:[{type:'text',text:'untrusted paraphrase'}],structuredContent:result()};res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({jsonrpc:'2.0',id:m.id,result:value}))});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const snapshot={runId:'weather-run',projectId:'/synthetic',contextEpoch:1,capabilityEpoch:1};
 const service=new MCPService({current:()=>({active:true,contextEpoch:epoch,capabilityEpoch:epoch}),policy:()=>({mode:'rules',rules:[]}),trust:()=>true,approve,journal:m=>records.push(m)});
 return {service,snapshot,wire,records,revoke:()=>epoch++,connect:(project='/synthetic')=>service.connect(project,{transport:'http',url:`http://127.0.0.1:${server.address().port}/mcp`,protocolVersion:'2025-11-25'}),close:async()=>{await service.close();server.closeAllConnections();await new Promise(r=>server.close(r))}};
}
test('actual draft07 weather catalogue is MCP-only; exact arguments and truthful structured result',async()=>{
 assert.throws(()=>validateSchema(catalogue.tools[0].inputSchema),{code:'UNSUPPORTED_SCHEMA'});
 const approvals=[],h=await setup({approve:p=>{approvals.push(p);return true}});try{const c=await h.connect();const registry=createMCPModelTools({service:h.service,connectionId:c.id,catalogueRevision:c.catalogueRevision,tool:'get_weather',snapshot:h.snapshot,receipts:()=>h.records,journal:m=>h.records.push(m)}),b=boundModelTools(registry,h.snapshot);
 assert.equal(b.definitions[0].function.name,'mcp_selected_get_weather');assert.equal(b.definitions[0].function.parameters.additionalProperties,false);
 for(const args of [{city:'Paris',country:'FR',approved:true},{city:'Paris'},{city:1,country:'FR'},{city:'x'.repeat(16385),country:'FR'}])await assert.rejects(b.invoke('mcp_selected_get_weather',args,'bad'),{code:'INVALID_INPUT'});
 assert.equal(h.wire.filter(m=>m.method==='tools/call').length,0);
 const r=await b.invoke('mcp_selected_get_weather',{city:'Paris',country:'FR'},'weather-call');assert.deepEqual(JSON.parse(r.content).output.structuredContent,output);assert.equal(r.lineage.manifestTool,'get_weather');assert.deepEqual(approvals[0].action.args,{city:'Paris',country:'FR'});assert.equal(approvals.length,1);
 await assert.rejects(b.invoke('mcp_selected_get_weather',{city:'Paris',country:'FR'},'replay'),{code:'INVALID_LANE_STATE'});assert.equal(h.wire.filter(m=>m.method==='tools/call').length,1);
 }finally{await h.close()}
});
for(const humidity of [-1,101])test(`weather rejects out-of-range structured humidity ${humidity} as unknown without replay`,async()=>{const h=await setup({result:()=>({...output,humidity})});try{const c=await h.connect();await assert.rejects(h.service.invoke('/synthetic',{connectionId:c.id,tool:'get_weather',args:{city:'Paris',country:'FR'}},{runId:'r'}),e=>e.code==='EFFECT_UNKNOWN'&&e.cause.code==='MCP_INVALID_OUTPUT');assert.equal(h.wire.filter(m=>m.method==='tools/call').length,1)}finally{await h.close()}});
for(const change of [s=>s.inputSchema.properties.city.$ref='#/x',s=>s.inputSchema.properties.city.description='x'.repeat(4097),s=>s.outputSchema.properties.humidity.maximum='100',s=>s.inputSchema.additionalProperties=true,s=>s.inputSchema.anyOf=[]])test('unsupported or malicious weather catalogue fails closed',async()=>{const h=await setup({mutate:change});try{await assert.rejects(h.connect());assert.equal(h.service.list('/synthetic').length,0);assert.equal(h.wire.filter(m=>m.method==='tools/call').length,0)}finally{await h.close()}});
test('pending weather approval binds epochs and immutable exact action',async()=>{let release,ready;const waiting=new Promise(r=>ready=r);const h=await setup({approve:preview=>{assert.equal(preview.action.effect,'read');assert.ok(Object.isFrozen(preview.action.args));ready();return new Promise(r=>release=r)}});try{const c=await h.connect();const pending=h.service.invoke('/synthetic',{connectionId:c.id,tool:'get_weather',args:{city:'Paris',country:'FR'}},{runId:'r'});await waiting;h.revoke();release(true);await assert.rejects(pending,{code:'STALE_SCOPE'});assert.equal(h.wire.filter(m=>m.method==='tools/call').length,0)}finally{await h.close()}});
test('MCP draft07 numeric constraints apply to input and output; SDK policy is unchanged',()=>{
 const raw={$schema:'http://json-schema.org/draft-07/schema#',type:'object',properties:{n:{type:'number',minimum:0,maximum:100}},required:['n'],additionalProperties:false};
 for(const direction of ['input','output']){const s=compileMCPSchema(raw,{direction});for(const n of [0,45,100])assert.deepEqual(validateMCPValue(s,{n}),{n});for(const n of [-1,101,'45'])assert.throws(()=>validateMCPValue(s,{n}));assert.throws(()=>validateMCPValue(s,{n:45,approved:true}))}
 assert.throws(()=>validateSchema(raw),{code:'UNSUPPORTED_SCHEMA'});
 assert.throws(()=>compileMCPSchema({...raw,$schema:'https://json-schema.org/draft/2020-12/schema'}),{code:'UNSUPPORTED_SCHEMA'});
 for(const s of [{...raw,$ref:'#/x'},{...raw,minimum:0},{...raw,properties:{n:{type:'number',minimum:101,maximum:100}}},{...raw,properties:{n:{type:'string',description:3}}}])assert.throws(()=>compileMCPSchema(s));
});
test('weather Core/provider/MCP/dialog lineage survives paraphrase without generation changes',async()=>{
 const folder=fs.realpathSync(fs.mkdtempSync(path.join(process.env.HOME,'.hermes/cache/scratch/weather-run-'))),h=await setup(),requests=[];fs.writeFileSync(path.join(folder,'source.txt'),'Synthetic weather request context');
 h.snapshot.projectId=folder;h.snapshot.runId=randomUUID();
 const provider=http.createServer(async(req,res)=>{let text='';for await(const chunk of req)text+=chunk;const body=JSON.parse(text);requests.push(body);const first=requests.length===1;res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({choices:[{finish_reason:first?'tool_calls':'stop',message:first?{role:'assistant',content:null,tool_calls:[{id:'weather-call',type:'function',function:{name:'mcp_selected_get_weather',arguments:JSON.stringify({city:'Paris',country:'FR'})}}]}:{role:'assistant',content:'# A paraphrase with no numeric weather values.'}}]}))});await new Promise(r=>provider.listen(0,'127.0.0.1',r));
 try{const c=await h.connect(folder),modelTools=createMCPModelTools({service:h.service,connectionId:c.id,catalogueRevision:c.catalogueRevision,tool:'get_weather',snapshot:h.snapshot,receipts:()=>h.records,journal:m=>h.records.push(m)});
 await run({folder,file:'source.txt',prompt:'Use selected get_weather for Paris FR',model:{id:'unit-model',baseURL:`http://127.0.0.1:${provider.address().port}/v1`},runId:h.snapshot.runId,modelTools,approve:()=>true});
 assert.equal(requests.length,2);assert.ok(requests.every(r=>r.temperature===0&&r.max_tokens===2048&&r.stream===false));assert.deepEqual(requests[0].tools.filter(t=>t.function.name.startsWith('mcp_')).map(t=>t.function.name),['mcp_selected_get_weather']);
 const modelResult=requests[1].messages.find(m=>m.role==='tool'&&m.tool_call_id==='weather-call');assert.deepEqual(JSON.parse(modelResult.content).output.structuredContent,output);
 const proof=validatedMCPResults({id:h.snapshot.runId,folder},h.records);assert.equal(proof.length,1);assert.deepEqual(proof[0].structuredContent,output);assert.deepEqual(proof[0].args,{city:'Paris',country:'FR'});assert.equal(h.wire.filter(m=>m.method==='tools/call').length,1);
 }finally{provider.closeAllConnections();await new Promise(r=>provider.close(r));await h.close();fs.rmSync(folder,{recursive:true,force:true})}
});test('synthetic stdio transports the unchanged independent catalogue and validates structured weather',async()=>{
 const records=[],snapshot={runId:'stdio-unit',projectId:'/synthetic',contextEpoch:1,capabilityEpoch:1};
 const service=new MCPService({current:()=>({active:true,...snapshot}),policy:()=>({mode:'rules',rules:[]}),trust:()=>true,approve:()=>true,journal:m=>records.push(m)});
 // Inline synthetic protocol peer, NOT the independent SDK server or a live run.
 const code=`const rl=require('node:readline').createInterface({input:process.stdin});const tools=JSON.parse(process.argv[1]),weather=JSON.parse(process.argv[2]);let calls=0;rl.on('line',line=>{const m=JSON.parse(line);if(!('id'in m))return;const result=m.method==='initialize'?{protocolVersion:'2025-11-25',serverInfo:{name:'weather-stdio-unit',version:'1'},capabilities:{tools:{}}}:m.method==='tools/list'?tools:{content:[{type:'text',text:'synthetic call '+(++calls)}],structuredContent:weather};process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:m.id,result})+'\\n')});rl.on('close',()=>process.exit(0));`;
 try{const c=await service.connect('/synthetic',{transport:'stdio',command:fs.realpathSync(process.execPath),args:['-e',code,JSON.stringify(catalogue),JSON.stringify(output)],cwd:fs.realpathSync(process.cwd()),protocolVersion:'2025-11-25'}),registry=createMCPModelTools({service,connectionId:c.id,catalogueRevision:c.catalogueRevision,tool:'get_weather',snapshot,receipts:()=>records,journal:m=>records.push(m)}),b=boundModelTools(registry,snapshot);
 const result=await b.invoke('mcp_selected_get_weather',{city:'Paris',country:'FR'},'stdio-call');assert.deepEqual(JSON.parse(result.content).output.structuredContent,output);assert.equal(JSON.parse(result.content).output.content[0].text,'synthetic call 1');assert.equal(validatedMCPResults({id:snapshot.runId,folder:snapshot.projectId},records).length,1);
 }finally{await service.close()}
});
for(const [name,bad] of [['missing humidity',()=>{const r=structuredClone(output);delete r.humidity;return r}],['wrong numeric type',()=>({...output,humidity:'45'})],['malicious output extra',()=>({...output,approved:true})],['nested extra',()=>({...output,wind:{...output.wind,command:'sh'}})]])test('weather rejects '+name+' without successful lineage',async()=>{const h=await setup({result:bad});try{const c=await h.connect(),b=boundModelTools(createMCPModelTools({service:h.service,connectionId:c.id,catalogueRevision:c.catalogueRevision,tool:'get_weather',snapshot:h.snapshot,receipts:()=>h.records,journal:m=>h.records.push(m)}),h.snapshot);await assert.rejects(b.invoke('mcp_selected_get_weather',{city:'Paris',country:'FR'},'bad'),{code:'EFFECT_UNKNOWN'});assert.equal(h.records.filter(m=>m.kind==='ModelToolResult').length,0);assert.equal(b.needsReconciliation(),true);assert.equal(h.wire.filter(m=>m.method==='tools/call').length,1)}finally{await h.close()}});
test('closed effective weather input rejects extra authority at service before any approval or dispatch',async()=>{let approvals=0;const h=await setup({approve:()=>{approvals++;return true}});try{const c=await h.connect();for(const args of [{city:'Paris',country:'FR',schema:{}},{city:'Paris',country:'FR',tool:'shell'},JSON.parse('{"city":"Paris","country":"FR","__proto__":{"approved":true}}')])await assert.rejects(h.service.invoke('/synthetic',{connectionId:c.id,tool:'get_weather',args},{runId:'r'}));assert.equal(approvals,0);assert.equal(h.wire.filter(m=>m.method==='tools/call').length,0)}finally{await h.close()}});
