// Pure offline evidence checks. No imports from production and no network/process launch.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
export const sha=x=>createHash('sha256').update(x).digest('hex');
export function parsePreview(text){
 // Only the leading host JSON is authoritative; warnings may contain braces.
 const start=text.indexOf('{');assert.ok(start>=0,'missing preview JSON');
 let depth=0,quoted=false,escaped=false;
 for(let i=start;i<text.length;i++){
  const c=text[i];if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;continue}
  if(c==='"')quoted=true;else if(c==='{')depth++;else if(c==='}'&&--depth===0)return JSON.parse(text.slice(start,i+1));
 }
 throw Error('partial preview JSON');
}
export function parseStdio(rows){
 const messages={},frames={};
 for(const row of rows.filter(r=>r.base64!==undefined)){
  assert.ok(['host-to-server','server-to-host','server-stderr'].includes(row.direction));
  const bytes=Buffer.from(row.base64,'base64');assert.equal(bytes.toString('base64'),row.base64,'canonical base64');assert.equal(sha(bytes),row.sha256,'stdio chunk digest');
 }
 for(const direction of ['host-to-server','server-to-host']){
  const bytes=Buffer.concat(rows.filter(r=>r.direction===direction).map(r=>Buffer.from(r.base64,'base64')));
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  assert.ok(!text||text.endsWith('\n'),'partial stdio frame');
  messages[direction]=text.split('\n').filter(l=>l.trim()).map(JSON.parse);
  let cursor=0;const segments=rows.filter(r=>r.direction===direction).map(row=>{const start=cursor;cursor+=Buffer.from(row.base64,'base64').length;return {start,end:cursor,time:row.time}});
  frames[direction]=[];let start=0,end;
  while((end=bytes.indexOf(10,start))!==-1){const line=bytes.subarray(start,end).toString('utf8');if(line.trim()){const touching=segments.filter(s=>s.end>start&&s.start<=end);frames[direction].push({message:JSON.parse(line),firstTime:touching[0]?.time,lastTime:touching.at(-1)?.time})}start=end+1}
 }
 const requests=messages['host-to-server'],responses=messages['server-to-host'];
 for(const list of [requests,responses]){
  const ids=list.filter(r=>r.id!==undefined).map(r=>JSON.stringify(r.id));assert.equal(new Set(ids).size,ids.length,'duplicate RPC ID');
 }
 return {requests,responses,calls:requests.filter(r=>r.method==='tools/call'),requestFrames:frames['host-to-server'],responseFrames:frames['server-to-host']};
}
function records(e,run,kind){return e.journal.filter(r=>r.run===run).map(r=>{try{return JSON.parse(r.detail)}catch{return null}}).filter(r=>r?.kind===kind)}
export function verifyEvidence(e,rows){
 assert.equal(e.version,1);assert.equal(e.scope,'B049-weather-live');assert.equal(e.noAutomaticRetry,true);assert.equal(e.archiveBefore,e.archiveAfter,'app unchanged');
 assert.equal(e.networkBlocked.length,0,'unexpected network attempt');assert.equal(e.cases.length,2,'exactly two user-triggered runs');assert.equal(new Set(e.cases.map(c=>c.id)).size,2);
 assert.deepEqual(e.plan.map(p=>p.label),['deny','allow-once']);assert.notEqual(e.plan[0].city,e.plan[1].city,'independent preplanned arguments');
 const parsed=parseStdio(rows);assert.equal(parsed.calls.length,1,'allow-once exactly one pipe delivery');
 const rpc=parsed.calls[0],reply=parsed.responses.filter(r=>r.id===rpc.id);assert.equal(reply.length,1,'unique correlated RPC response');assert.ok(reply[0].result&&!reply[0].error);
 const deny=e.cases[0],allow=e.cases[1];assert.ok(Date.parse(deny.startedAt)<=Date.parse(deny.finishedAt)&&Date.parse(deny.finishedAt)<=Date.parse(allow.startedAt)&&Date.parse(allow.startedAt)<=Date.parse(allow.finishedAt),'two separate ordered user Run windows');
 const callFrame=parsed.requestFrames.find(f=>f.message.method==='tools/call'),responseFrame=parsed.responseFrames.find(f=>f.message.id===rpc.id);
 for(const frame of [callFrame,responseFrame])assert.ok(Date.parse(frame.firstTime)>=Date.parse(allow.startedAt)&&Date.parse(frame.lastTime)<=Date.parse(allow.finishedAt),'pipe request/response belongs only to independent allowed Run');
 const mcpAsks=e.dialogs.filter(d=>d.title==='Разрешение MCP');assert.equal(mcpAsks.length,2,'two separate native review prompts');
 const allModelIDs=[];const perRun=[];
 for(const [index,c]of e.cases.entries()){
  const expected=e.plan[index],args={city:expected.city,country:expected.country};
  assert.equal(c.label,expected.label);assert.equal(c.policyDecision,'ask');assert.equal(c.toolSelection,'get_weather');assert.equal(c.run.folder,e.project);assert.equal(c.run.id,c.id);
  assert.equal(c.run.status,index?'Завершено':'Отклонено','length/unknown/error is not completion');
  assert.equal(c.pipeCallsBefore,0);assert.equal(c.pipeCallsAfter,index);
  const ask=mcpAsks.filter(d=>d.runId===c.id);assert.equal(ask.length,1,'one host prompt for exact Run');assert.equal(ask[0].response,index);assert.equal(ask[0].pipeCallsWhileHeld,0,'zero delivery during review');assert.equal(ask[0].defaultId,0);assert.equal(ask[0].cancelId,0);assert.deepEqual(ask[0].buttons,['Отклонить','Разрешить один раз']);
  const preview=parsePreview(ask[0].detail),action=preview.action;
  assert.equal(action.runId,c.id);assert.equal(action.projectId,e.project);assert.equal(action.connectionId,e.connection.id);assert.equal(action.tool,'get_weather');assert.deepEqual(action.args,args);
  assert.equal(action.configurationDigest,e.connection.configurationDigest);assert.equal(action.catalogueRevision,e.connection.catalogueRevision);assert.equal(action.protocolVersion,e.connection.protocolVersion);
  assert.equal(sha(JSON.stringify(action)),preview.actionDigest,'review action digest');
  const invocations=records(e,c.id,'MCPInvocation');assert.equal(invocations.length,1);assert.deepEqual(invocations[0].action,action);assert.equal(invocations[0].actionDigest,preview.actionDigest);
  const receipts=records(e,c.id,'MCPReceipt');assert.deepEqual(receipts.map(r=>r.outcome),index?['prepared','dispatched','succeeded']:['prepared','cancelled_before_dispatch']);
  for(const r of [...invocations,...receipts]){assert.equal(r.runId,c.id);assert.equal(r.projectId,e.project);if(r.kind==='MCPReceipt'){assert.equal(r.operationId,action.operationId);assert.equal(r.actionDigest,preview.actionDigest);assert.equal(r.connectionId,e.connection.id)}}
  const wire=e.wire.filter(q=>q.runId===c.id&&q.url.endsWith('/chat/completions'));assert.equal(wire.length,index?2:1,'no automatic provider retry');
  const requestBodies=[],responses=[];
  for(const q of wire){
   assert.equal(q.url,'http://127.0.0.1:1234/v1/chat/completions');assert.equal(q.status,200);assert.equal(sha(q.body),q.bodySHA256);assert.equal(Buffer.from(q.body).toString('base64'),q.bodyBase64);assert.equal(sha(q.response),q.responseSHA256);
   const b=JSON.parse(q.body),r=JSON.parse(q.response);assert.equal(b.model,e.model);assert.equal(r.model,e.model);assert.equal(b.temperature,0);assert.equal(b.max_tokens,2048,'normal generation budget');assert.equal(b.stream,false);assert.equal(r.choices.length,1);assert.ok(['stop','tool_calls'].includes(r.choices[0].finish_reason),'length/unknown finish forbidden');requestBodies.push(b);responses.push(r.choices[0]);
  }
  const first=requestBodies[0],names=first.tools.map(t=>t.function.name);assert.equal(new Set(names).size,names.length);assert.ok(names.every(n=>['files_read','mcp_selected_get_weather'].includes(n)),'no unselected tool offered');const def=first.tools.find(t=>t.function.name==='mcp_selected_get_weather')?.function;assert.ok(def,'selected MCP weather tool required');
  assert.deepEqual(Object.keys(def.parameters.properties).sort(),['city','country']);assert.deepEqual([...def.parameters.required].sort(),['city','country']);
  const calls=responses[0].message.tool_calls;assert.equal(responses[0].finish_reason,'tool_calls');assert.equal(calls.length,1);const call=calls[0];assert.equal(call.type,'function');assert.equal(call.function.name,def.name);assert.deepEqual(JSON.parse(call.function.arguments),args);assert.ok(call.id);allModelIDs.push(call.id);
  if(!index){assert.match(c.run.result,/APPROVAL_DENIED/);assert.equal(records(e,c.id,'ModelToolResult').length,0);assert.equal(c.uiResults.length,0);assert.equal(c.validatedMCPResults.length,0)}
  else{
   assert.deepEqual(rpc.params,{name:'get_weather',arguments:args});const result=reply[0].result,structured=result.structuredContent;assert.ok(structured);assert.notEqual(result.isError,true);assert.deepEqual(JSON.parse(result.content[0].text),structured);
   assert.equal(typeof structured.temperature.celsius,'number');assert.equal(typeof structured.temperature.fahrenheit,'number');assert.ok(['sunny','cloudy','rainy','stormy','snowy'].includes(structured.conditions));assert.ok(structured.humidity>=0&&structured.humidity<=100);assert.equal(typeof structured.wind.speed_kmh,'number');assert.equal(typeof structured.wind.direction,'string');
   const second=requestBodies[1];assert.deepEqual(second.tools,[]);const toolMessages=second.messages.filter(m=>m.role==='tool');assert.equal(toolMessages.length,1);assert.equal(toolMessages[0].tool_call_id,call.id);
   const content=toolMessages[0].content,output=JSON.parse(content).output;assert.deepEqual(output.structuredContent,structured);assert.deepEqual(output.content,result.content);assert.notEqual(output.isError,true);
   const assistant=second.messages.filter(m=>m.role==='assistant'&&m.tool_calls);assert.equal(assistant.length,1);assert.deepEqual(assistant[0].tool_calls,calls);
   const lineage=records(e,c.id,'ModelToolResult');assert.equal(lineage.length,1);const l=lineage[0];assert.equal(l.runId,c.id);assert.equal(l.projectId,e.project);assert.equal(l.connectionId,e.connection.id);assert.equal(l.operationId,action.operationId);assert.equal(l.actionDigest,preview.actionDigest);assert.equal(l.callId,call.id);assert.equal(l.tool,def.name);assert.equal(l.content,content);assert.equal(l.sha256,sha(content));assert.equal(l.family,'mcp');assert.equal(l.manifestTool,'get_weather');
   const final=responses[1];assert.equal(final.finish_reason,'stop');assert.ok(!final.message.tool_calls?.length);assert.equal(typeof final.message.content,'string');assert.ok(c.uiText.includes(final.message.content.trim()),'real dialog must show model output');
   assert.equal(c.uiResults.length,1,'one deterministic Core result displayed in the real dialog');const ui=c.uiResults[0];assert.equal(ui.tool,'get_weather');assert.equal(ui.callId,call.id);assert.deepEqual(parsePreview(ui.text),structured,'dialog values equal structured response');assert.ok(ui.text.includes(e.connection.id));
   assert.equal(c.validatedMCPResults.length,1);const projection=c.validatedMCPResults[0];assert.equal(projection.tool,'get_weather');assert.equal(projection.connectionId,e.connection.id);assert.equal(projection.callId,call.id);assert.equal(projection.operationId,action.operationId);assert.equal(projection.actionDigest,preview.actionDigest);assert.deepEqual(projection.args,args);assert.deepEqual(projection.structuredContent,structured);assert.equal(projection.sha256,sha(content));
  }
  perRun.push({runId:c.id,label:c.label,operationId:action.operationId,modelCallId:call.id,pipeCalls:index,status:c.run.status,warnings:c.warnings});
 }
 assert.equal(allModelIDs.length,2,'two Run-bound model proposals');
 return {acceptance:'PASS',runs:perRun,pipeCalls:parsed.calls.length,rpcId:rpc.id,structuredContent:reply[0].result.structuredContent,newProviderRequests:0,scope:'Saved-evidence verification only; no new model requests, Mail IPC, real weather, OAuth or external network'};
}
