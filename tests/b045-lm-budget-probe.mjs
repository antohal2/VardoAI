// Capped, inference-only replay of one historical tool-free final request.
// This never starts VardoAI, dispatches tools, or writes any project document.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {extractFile} from '@electron/asar';
const [historical,app,out]=process.argv.slice(2);assert.ok([historical,app,out].every(x=>x&&path.isAbsolute(x)));
const sha=b=>createHash('sha256').update(b).digest('hex'),bytes=await fs.readFile(historical),trace=JSON.parse(bytes);
const endpoint='http://127.0.0.1:1234/v1/chat/completions';
const matches=trace.wire.filter(q=>q.url===endpoint&&JSON.parse(q.response).choices[0].finish_reason==='length'&&JSON.parse(q.body).tools.length===0);
assert.equal(matches.length,1);const wire=matches[0],input=JSON.parse(wire.body),original=JSON.parse(wire.response);
assert.equal(input.model,'qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive');assert.equal(input.tool_choice,'none');assert.equal(input.max_tokens,2048);assert.equal(input.temperature,0);assert.equal(original.usage.completion_tokens_details.reasoning_tokens,1934);
const archive=path.join(app,'Contents/Resources/app.asar'),archiveHash=sha(await fs.readFile(archive));
assert.equal(archiveHash,trace.archiveHash,'historical and candidate must use the same runtime archive');
const adapter=extractFile(archive,'core/lmstudio.mjs');assert.deepEqual(adapter,await fs.readFile('core/lmstudio.mjs'));
const design=[[2048,0],[4096,0],[1024,0],[2048,0.2],[1024,0],[4096,0],[2048,0],[2048,0.2]],results=[];
const report={status:'RUNNING',historical,historicalSHA256:sha(bytes),historicalRequestSHA256:sha(wire.body),originalUsage:original.usage,archiveHash,app,adapterSHA256:sha(adapter),model:input.model,endpoint,scope:'local direct real inference; identical historical messages, tools=[], no app Run, no dispatch, no project write, no automatic retry',design,results};
for(const [max_tokens,temperature] of design){
 const body=JSON.stringify({...input,max_tokens,temperature}),t=performance.now(),step={max_tokens,temperature,requestSHA256:sha(body)};
 try{
  const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body,redirect:'error',signal:AbortSignal.timeout(105000)});
  step.http=r.status;const text=await r.text();step.responseSHA256=sha(text);const p=JSON.parse(text);
  assert.equal(r.status,200);assert.equal(p.model,input.model);assert.equal(p.choices.length,1);const c=p.choices[0];assert.equal(c.message.role,'assistant');assert.ok(!c.message.tool_calls?.length);
  step.finish=c.finish_reason;step.usage=p.usage;step.content=c.message.content;
  step.completeNonempty=c.finish_reason==='stop'&&typeof c.message.content==='string'&&!!c.message.content.trim();
  step.containsExpectedNumbers=step.completeNonempty&&/\b4\b/.test(c.message.content)&&/\b0\b/.test(c.message.content);
 }catch(e){step.error=e.message;}
 step.durationMs=Math.round(performance.now()-t);results.push(step);console.log(JSON.stringify({max_tokens,temperature,finish:step.finish,usage:step.usage,durationMs:step.durationMs,error:step.error,containsExpectedNumbers:step.containsExpectedNumbers}));
 await fs.writeFile(out,JSON.stringify(report,null,2)+'\n');
}
assert.equal(sha(await fs.readFile(archive)),archiveHash);
report.status=results.some(x=>x.error)?'PARTIAL':'MEASURED';await fs.writeFile(out,JSON.stringify(report,null,2)+'\n');if(report.status!=='MEASURED')process.exitCode=1;
