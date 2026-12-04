import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {MCPService} from '../core/mcp.mjs';
import {createMCPModelTools,boundModelTools} from '../core/model-tools.mjs';
import {validateMCPSelection,validatedMCPResults} from '../desktop/mcp-model.cjs';
const empty={type:'object',properties:{},required:[],additionalProperties:false};
async function fixture({approve=()=>true,decision='ask',structured=true,inputSchema=empty}={}){
 const records=[],calls=[],previews=[],scope={active:true,contextEpoch:1,capabilityEpoch:1};
 const tools=['list_mailboxes','new_read_only_tool','send_mail','echo','get_weather'].map(name=>({name,inputSchema,annotations:{readOnlyHint:true},outputSchema:{type:'object',properties:{mailboxes:{type:'array',items:{type:'string'}}},required:['mailboxes'],additionalProperties:false}}));
 const server=http.createServer(async(req,res)=>{if(req.method==='DELETE'){res.writeHead(204).end();return}let body='';for await(const chunk of req)body+=chunk;const m=JSON.parse(body);if(!('id'in m)){res.writeHead(202).end();return}let result;if(m.method==='initialize')result={protocolVersion:'2025-11-25',serverInfo:{name:'synthetic-catalogue',version:'1'},capabilities:{tools:{}}};else if(m.method==='tools/list')result={tools};else{calls.push(m.params);result={content:[{type:'text',text:'not authority'}],...(structured?{structuredContent:{mailboxes:['Synthetic Inbox']}}:{})}}res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({jsonrpc:'2.0',id:m.id,result}))});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const service=new MCPService({current:()=>scope,policy:()=>({mode:'rules',rules:decision==='ask'?[]:[{scope:'project',project:'/synthetic',resource:'',tool:'mcp_call',decision}]}),trust:()=>true,approve:p=>{previews.push(p);return approve(p)},journal:m=>records.push(m)});
 const connection=await service.connect('/synthetic',{transport:'http',url:`http://127.0.0.1:${server.address().port}/mcp`,protocolVersion:'2025-11-25'}),snapshot={runId:'catalogue-run',projectId:'/synthetic',contextEpoch:1,capabilityEpoch:1};
 const select=(extra={})=>createMCPModelTools({service,connectionId:connection.id,tool:'list_mailboxes',catalogueRevision:connection.catalogueRevision,snapshot,receipts:()=>records,journal:m=>records.push(m),...extra});
 return {service,connection,snapshot,records,calls,previews,scope,select,close:async()=>{await service.close();server.closeAllConnections();await new Promise(r=>server.close(r))}};
}
test('selection is catalogue identity plus exact observed revision; renderer cannot supply authority',()=>{
 const selection={connectionId:'c',tool:'list_mailboxes',catalogueRevision:'a'.repeat(64)};
 assert.deepEqual(validateMCPSelection(selection),selection);
 for(const extra of [{schema:{}},{effect:'read'},{approved:true},{permissions:['mcp_call']},{projectId:'/other'}])assert.throws(()=>validateMCPSelection({...selection,...extra}));
 for(const catalogueRevision of [undefined,'','stale'])assert.throws(()=>validateMCPSelection({...selection,catalogueRevision}));
 // Structural selection does not confer classification or availability.
 assert.equal(validateMCPSelection({...selection,tool:'new_read_only_tool'}).tool,'new_read_only_tool');
});
test('selected empty-args mailbox catalogue reaches Core policy, exact action, structured receipt and projection',async()=>{const h=await fixture();try{
 const b=boundModelTools(h.select(),h.snapshot),def=b.definitions[0].function;
 assert.equal(def.name,'mcp_selected_list_mailboxes');assert.deepEqual(def.parameters,empty);
 assert.equal(h.connection.tools.find(t=>t.name==='list_mailboxes').modelEligible,true);
 for(const tool of ['new_read_only_tool','send_mail']){assert.equal(h.connection.tools.find(t=>t.name===tool).modelEligible,false);assert.throws(()=>h.select({tool}),{code:'UNSUPPORTED_MODEL_TOOL'})}
 for(const args of [{approved:true},{tool:'echo'},[],null])await assert.rejects(b.invoke(def.name,args,'bad'));
 assert.equal(h.previews.length,0);assert.equal(h.calls.length,0);
 const result=await b.invoke(def.name,{},'mailbox-call');assert.deepEqual(h.calls,[{name:'list_mailboxes',arguments:{}}]);assert.equal(h.previews[0].action.effect,'read');assert.deepEqual(h.previews[0].action.args,{});assert.equal(h.previews[0].action.catalogueRevision,h.connection.catalogueRevision);
 assert.deepEqual(JSON.parse(result.content).output.structuredContent,{mailboxes:['Synthetic Inbox']});
 const proof=validatedMCPResults({id:h.snapshot.runId,folder:'/synthetic'},h.records);assert.equal(proof.length,1);assert.equal(proof[0].tool,'list_mailboxes');assert.deepEqual(proof[0].args,{});
 await assert.rejects(b.invoke(def.name,{},'replay'),{code:'INVALID_LANE_STATE'});
 }finally{await h.close()}});
for(const fault of ['stale-revision','missing-revision','other-project','deny','decline','epoch','revoke'])test('mailbox selection fails closed: '+fault,async()=>{let h;h=await fixture({decision:fault==='deny'?'deny':'ask',approve:()=>{if(fault==='epoch')h.scope.capabilityEpoch++;if(fault==='revoke')h.service.revoke('/synthetic',h.connection.id);return fault!=='decline'}});try{
 if(['stale-revision','missing-revision','other-project'].includes(fault))assert.throws(()=>h.select(fault==='other-project'?{snapshot:{...h.snapshot,projectId:'/other'}}:{catalogueRevision:fault==='missing-revision'?undefined:'0'.repeat(64)}));
 else {const b=boundModelTools(h.select(),h.snapshot);await assert.rejects(b.invoke(b.definitions[0].function.name,{},'denied'));}
 assert.equal(h.calls.length,0);assert.equal(h.records.filter(r=>r.kind==='ModelToolResult').length,0);
 }finally{await h.close()}});
test('mailbox output does not invent structured data from text',async()=>{const h=await fixture({structured:false});try{const b=boundModelTools(h.select(),h.snapshot);await assert.rejects(b.invoke(b.definitions[0].function.name,{},'missing'));assert.deepEqual(validatedMCPResults({id:h.snapshot.runId,folder:'/synthetic'},h.records),[])}finally{await h.close()}});
test('model projection omits annotations without removing properties or original Core constraints',async()=>{
 const inputSchema={$schema:'http://json-schema.org/draft-07/schema#',type:'object',properties:{description:{type:'string',minLength:2,maxLength:20,description:'annotation',format:'date-time'},limit:{type:'integer',minimum:1,maximum:5,default:3}},required:['description'],additionalProperties:false};
 const h=await fixture({inputSchema});try{const b=boundModelTools(h.select(),h.snapshot),def=b.definitions[0].function;
 assert.deepEqual(def.parameters,{type:'object',properties:{description:{type:'string',minLength:2,maxLength:20},limit:{type:'integer',minimum:1,maximum:5}},required:['description'],additionalProperties:false});
 for(const args of [{description:'x'},{description:'ok',limit:0},{description:'ok',limit:6},{description:'ok',approved:true}])await assert.rejects(b.invoke(def.name,args,'bad'),{code:'INVALID_INPUT'});
 assert.equal(h.calls.length,0);await b.invoke(def.name,{description:'ok'},'valid');assert.deepEqual(h.calls[0].arguments,{description:'ok'});
 }finally{await h.close()}
});
