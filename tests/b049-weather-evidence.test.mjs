// Provider-free regression of the evidence parser/verdict, never packaged execution.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {parseStdio, parsePreview, verifyEvidence} from './b049-weather-evidence.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const chunk=(direction,text)=>({time:'2026-01-01T00:01:10.000Z',direction,base64:Buffer.from(text).toString('base64'),sha256:sha(text)});
test('stdio parser reassembles arbitrary UTF-8 byte chunks independently by direction',()=>{
 const raw=Buffer.from(JSON.stringify({id:9,result:{text:'雪'}})+'\n');
 const rows=[{event:'spawn'},...Array.from(raw,(b)=>{const bytes=Buffer.from([b]);return {direction:'server-to-host',base64:bytes.toString('base64'),sha256:sha(bytes)}})];
 assert.equal(parseStdio(rows).responses[0].result.text,'雪');
});
test('stdio parser fails closed on tampering, partial frame and duplicate response IDs',()=>{
 assert.throws(()=>parseStdio([{...chunk('host-to-server','{}\n'),sha256:'bad'}]),/digest/);
 assert.throws(()=>parseStdio([chunk('host-to-server','{"id":1}')]),/partial/);
 assert.throws(()=>parseStdio([chunk('server-to-host','{"id":1,"result":{}}\n{"id":1,"result":{}}\n')]),/duplicate/);
});
test('native preview extracts JSON without trusting suffix text or JSON escaping',()=>{
 const preview={action:{args:{city:'quote" and }',country:'ZZ'}}};
 assert.deepEqual(parsePreview(JSON.stringify(preview)+'\n\nWarning: {}'),preview);
 assert.throws(()=>parsePreview('not JSON'));
});
// A positive, explicitly synthetic regression case. Never emitted as live evidence.
function fixture(){
 const project='/synthetic',connection={id:'conn',configurationDigest:'cfg',catalogueRevision:'cat',protocolVersion:'2025-11-25'},model='qwen-test';
 const weather={temperature:{celsius:10,fahrenheit:50},conditions:'sunny',humidity:20,wind:{speed_kmh:3,direction:'N'}};
 const result={content:[{type:'text',text:JSON.stringify(weather)}],structuredContent:weather};
 const e={version:1,scope:'B049-weather-live',model,project,connection,noAutomaticRetry:true,archiveBefore:'same',archiveAfter:'same',plan:[{label:'deny',city:'B049_DENY',country:'ZZ'},{label:'allow-once',city:'B049_ALLOW',country:'ZZ'}],cases:[],dialogs:[],wire:[],journal:[],networkBlocked:[]};
 const rows=[];const records=[];
 for(const [i,p]of e.plan.entries()){
  const id='run'+i,args={city:p.city,country:p.country},action={projectId:project,runId:id,connectionId:'conn',tool:'get_weather',args,operationId:'op'+i,configurationDigest:'cfg',catalogueRevision:'cat',protocolVersion:'2025-11-25'},digest=sha(JSON.stringify(action));
  const invocation={kind:'MCPInvocation',runId:id,projectId:project,action,actionDigest:digest};records.push({run:id,type:'mcp:MCPInvocation',detail:JSON.stringify(invocation)});
  for(const outcome of i?['prepared','dispatched','succeeded']:['prepared','cancelled_before_dispatch'])records.push({run:id,type:'mcp:MCPReceipt',detail:JSON.stringify({kind:'MCPReceipt',runId:id,projectId:project,connectionId:'conn',operationId:action.operationId,actionDigest:digest,outcome})});
  e.dialogs.push({title:'Разрешение MCP',detail:JSON.stringify({action,actionDigest:digest})+'\nwarning',response:i,runId:id,pipeCallsWhileHeld:0,defaultId:0,cancelId:0,buttons:['Отклонить','Разрешить один раз']});
  const call={id:'model'+i,type:'function',function:{name:'mcp_selected_get_weather',arguments:JSON.stringify(args)}};
  const body={model,temperature:0,max_tokens:2048,stream:false,tools:[{type:'function',function:{name:call.function.name,parameters:{type:'object',properties:{city:{type:'string'},country:{type:'string'}},required:['city','country']}}}],messages:[{role:'user',content:p.city}]};
  const wire=(b,r)=>{const text=JSON.stringify(b),response=JSON.stringify({model,choices:[r]});return {runId:id,url:'http://127.0.0.1:1234/v1/chat/completions',body:text,bodyBase64:Buffer.from(text).toString('base64'),bodySHA256:sha(text),status:200,response,responseSHA256:sha(response)}};
  e.wire.push(wire(body,{finish_reason:'tool_calls',message:{role:'assistant',content:null,tool_calls:[call]}}));
  const run={id,folder:project,status:i?'Завершено':'Отклонено',result:i?'/synthetic/output.md':'APPROVAL_DENIED'};
  const c={label:p.label,id,run,prompt:p.city,startedAt:i?'2026-01-01T00:01:00.000Z':'2026-01-01T00:00:00.000Z',finishedAt:i?'2026-01-01T00:01:30.000Z':'2026-01-01T00:00:30.000Z',policyDecision:'ask',toolSelection:'get_weather',uiText:i?JSON.stringify(weather):'APPROVAL_DENIED',warnings:[],uiResults:[],validatedMCPResults:[]};
  if(i){
   rows.push(chunk('host-to-server',JSON.stringify({jsonrpc:'2.0',id:10,method:'tools/call',params:{name:'get_weather',arguments:args}})+'\n'));
   rows.push(chunk('server-to-host',JSON.stringify({jsonrpc:'2.0',id:10,result})+'\n'));
   const content=JSON.stringify({output:{...result,isError:false}});
   e.wire.push(wire({...body,tools:[],messages:[...body.messages,{role:'assistant',content:null,tool_calls:[call]},{role:'tool',tool_call_id:call.id,content}]},{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(weather)}}));
   const lineage={kind:'ModelToolResult',family:'mcp',manifestTool:'get_weather',runId:id,projectId:project,connectionId:'conn',operationId:action.operationId,actionDigest:digest,callId:call.id,tool:call.function.name,sha256:sha(content),content};records.push({run:id,type:'model-tool:ModelToolResult',detail:JSON.stringify(lineage)});
   c.uiResults=[{tool:'get_weather',callId:call.id,text:'Core get_weather conn\n'+JSON.stringify(weather)}];c.validatedMCPResults=[{tool:'get_weather',callId:call.id,connectionId:'conn',args,operationId:action.operationId,actionDigest:digest,sha256:sha(content),structuredContent:weather}];
  }
  c.pipeCallsBefore=0;c.pipeCallsAfter=i;e.cases.push(c);
 }
 e.journal=records;return {e,rows};
}
test('complete synthetic deny/allow evidence is accepted with ID/receipt correlation',()=>{const {e,rows}=fixture();assert.equal(verifyEvidence(e,rows).acceptance,'PASS');});
test('model paraphrase cannot replace or invalidate deterministic receipt-backed dialog values',()=>{
 const {e,rows}=fixture(),q=e.wire.at(-1),r=JSON.parse(q.response);r.choices[0].message.content='Synthetic tool completed.';q.response=JSON.stringify(r);q.responseSHA256=sha(q.response);e.cases[1].uiText='Synthetic tool completed.';assert.equal(verifyEvidence(e,rows).acceptance,'PASS');
});
test('additional delivered tools/call or missing RPC correlation can never pass',()=>{
 for(const row of [chunk('host-to-server','{"jsonrpc":"2.0","id":11,"method":"tools/call","params":{"name":"get_weather","arguments":{}}}\n'),chunk('server-to-host','{"jsonrpc":"2.0","id":99,"result":{}}\n')]){
  const {e,rows}=fixture();if(row.direction==='server-to-host')rows.splice(1,1,row);else rows.push(row);assert.throws(()=>verifyEvidence(e,rows));
 }
});
for(const [name,mutate]of Object.entries({
 'length is not completion':e=>{e.wire.at(-1).response=JSON.stringify({model:e.model,choices:[{finish_reason:'length',message:{role:'assistant',content:'partial'}}]});e.wire.at(-1).responseSHA256=sha(e.wire.at(-1).response)},
 'unknown is not completion':e=>e.cases[1].run.status='Нужна проверка результата',
 'extra user run':e=>e.cases.push(structuredClone(e.cases[1])),
 'missing separate ask':e=>e.dialogs.pop(),
 'foreign Run receipt':e=>{const r=e.journal.findLast(r=>r.type==='mcp:MCPReceipt');const d=JSON.parse(r.detail);d.runId='foreign';r.detail=JSON.stringify(d)},
 'forged UI values':e=>e.cases[1].uiResults[0].text='Core get_weather conn\n{"temperature":{"celsius":99}}',
 'missing lineage':e=>e.journal=e.journal.filter(r=>r.type!=='model-tool:ModelToolResult'),
 'generation settings changed':e=>{const q=e.wire[0];const b=JSON.parse(q.body);b.max_tokens=32;q.body=JSON.stringify(b);q.bodySHA256=sha(q.body);q.bodyBase64=Buffer.from(q.body).toString('base64')},
})){test('rejects '+name,()=>{const {e,rows}=fixture();mutate(e);assert.throws(()=>verifyEvidence(e,rows))});}
test('offline CLI preserves a blocked attempt and creates separate sidecars without live execution',async()=>{
 const scratch=path.join(process.env.HOME,'.hermes/cache/scratch');await fs.mkdir(scratch,{recursive:true});
 const dir=await fs.mkdtemp(path.join(scratch,'b049-weather-offline-regression-'));
 const bytes=JSON.stringify({version:1,scope:'B049-weather-live',status:'BLOCKED',blocker:{phase:'synthetic-regression',message:'No app or provider launched'},cases:[],journal:[],networkBlocked:[]});
 await fs.writeFile(path.join(dir,'evidence.json'),bytes,{flag:'wx'});
 for(let i=0;i<2;i++){
  const child=spawnSync(process.execPath,[path.join(import.meta.dirname,'b049-weather-verify.mjs'),dir],{encoding:'utf8',timeout:15000});assert.equal(child.status,1,child.stderr);const report=JSON.parse(child.stdout.trim());assert.equal(report.acceptance,'BLOCKED');assert.equal(report.newProviderRequests,0);assert.ok(report.errors.length>0);
  const saved=JSON.parse(await fs.readFile(path.join(report.sidecar,'verification.json'),'utf8'));assert.equal(saved.originalBlocker.phase,'synthetic-regression');
 }
 assert.equal(await fs.readFile(path.join(dir,'evidence.json'),'utf8'),bytes);assert.equal((await fs.readdir(dir)).filter(f=>f.startsWith('verification-')).length,2);
});
