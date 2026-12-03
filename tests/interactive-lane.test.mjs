import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import policy from '../core/policy.cjs';
import {Skills} from '../core/skills.mjs';
import {loadBuiltinTerminal} from '../modules/terminal/index.mjs';
import {boundModelTools} from '../core/model-tools.mjs';
import * as tools from '../core/model-tools.mjs';
import {MCPService} from '../core/mcp.mjs';
import {protectedFixture} from './protected-mcp-fixture.mjs';
import bindings from '../core/bindings.cjs';
const root=fs.mkdtempSync(path.join(process.env.HOME,'.hermes/cache/scratch/interactive-unit-'));
const rule=(tool,decision,action)=>({scope:action?'resource':'project',project:root,resource:action?root:'',tool,decision,...(action?{action}:{})});
test('specific explicit allow overrides confirm default; deny and explicit ask still win',()=>{
 const p={mode:'confirm',rules:[rule('mcp_call','allow')]};
 assert.equal(policy.effectivePermission({projectId:root,resource:root,tool:'mcp_call',policy:p}),'allow');
 p.rules.push({scope:'global',project:null,resource:'',tool:'*',decision:'deny'});
 assert.equal(policy.effectivePermission({projectId:root,resource:root,tool:'mcp_call',policy:p}),'deny');
 assert.equal(policy.effectivePermission({projectId:root,resource:root,tool:'memory_write',policy:{mode:'confirm',rules:[]}}),'ask');
});
test('protected MCP allow invokes actual HTTP without action ask; trust remains independent',async t=>{
 const fixture=await protectedFixture();t.after(()=>fixture.close());let asks=0,trusts=0;
 const records=[],p={mode:'confirm',rules:[rule('mcp_call','allow')]};
 const service=new MCPService({current:()=>({active:true,contextEpoch:1,capabilityEpoch:1}),policy:()=>p,trust:async()=>{trusts++;return true},approve:async()=>{asks++;return false},journal:r=>records.push(r),authorization:async()=>['Bearer',fixture.token].join(' ')});t.after(()=>service.close());
 const c=await service.connect(root,{transport:'http',url:fixture.url,protocolVersion:'2025-11-25',allowInsecureLoopback:true,auth:{type:'bearer',credentialRef:'synthetic'}});
 const out=await service.invoke(root,{connectionId:c.id,tool:'echo',args:{text:'approved bytes'}},{runId:randomUUID()});
 assert.equal(out.content[0].text,'approved bytes');assert.equal(asks,0);assert.equal(trusts,1);assert.ok(records.some(r=>r.outcome==='succeeded'));assert.ok(fixture.requests.every(r=>r.authenticated));
});
test('selected skill diagnostic consumes approved bytes, is single-use, pins revision, rejects model paths',async t=>{
 assert.equal(typeof tools.createSkillModelTools,'function');
 const source=path.join(root,randomUUID());fs.mkdirSync(path.join(source,'scripts'),{recursive:true});fs.writeFileSync(path.join(source,'SKILL.md'),'---\nname: bounded-count\ndescription: Synthetic approved bytes only\n---\nDiagnostic only.\n');fs.writeFileSync(path.join(source,'scripts/count.sh'),'/usr/bin/printf "%s" "$1" | /usr/bin/wc -w\n');
 const skills=new Skills(path.join(root,randomUUID()),{permission:()=> 'allow'}),entry=skills.importLocal(source);skills.activate(root,entry.id);
 const worker=await loadBuiltinTerminal();await worker.start();t.after(()=>worker.shutdown());
 const snapshot={runId:randomUUID(),projectId:root,contextEpoch:1,capabilityEpoch:1};const records=[];let asks=0;
 const registry=tools.createSkillModelTools({skills,selection:{id:entry.id,path:'scripts/count.sh'},snapshot,worker,installationId:randomUUID(),current:()=>({active:true,contextEpoch:1,capabilityEpoch:1}),scriptOptions:{current:()=>true},policy:()=>({mode:'rules',rules:[]}),projectContext:()=>({roots:[{folder:root,enabled:true,...bindings.rootIdentity(root)}]}),journal:r=>records.push(r),approve:async()=>{asks++;return true}});
 const bound=boundModelTools(registry,snapshot);assert.equal(bound.requiredTool,'skill_selected_diagnostic');
 await bound.prepareSource({text:'one two three\n',sha256:'synthetic source hash'});
 await assert.rejects(bound.invoke('skill_selected_diagnostic',{path:'/other'},'bad'),{code:'INVALID_INPUT'});
 const result=await bound.invoke('skill_selected_diagnostic',{},'actual');assert.equal(JSON.parse(result.content).output.stdout.trim(),'3');assert.equal(asks,1);assert.equal(result.lineage.skillRevision,entry.revision);assert.equal(result.lineage.sourceSHA256,'synthetic source hash');
 await assert.rejects(bound.invoke('skill_selected_diagnostic',{},'repeat'),{code:'INVALID_LANE_STATE'});
 assert.equal(records.filter(r=>r.kind==='TerminalObservation').length,1);
});
// Deterministic provider protocol cases (NOT live inference); real workers/files.
for(const variant of ['success','extra-path','wrong-tool','second-call','source-during-consent','script-during-consent','revoke-during-consent','reordered','replayed-id','extra-calls','source-before-diagnostic','read-deny','read-decline','read-revoke','write-deny'])test('sequential selected skill lane: '+variant,async t=>{
 const {run}=await import('../core/run.mjs'),http=await import('node:http');
 const folder=fs.mkdtempSync(path.join(root,'finite-')),pkg=path.join(folder,'package'),source='one two three\n';fs.mkdirSync(path.join(pkg,'scripts'),{recursive:true});fs.writeFileSync(path.join(folder,'source.txt'),source);
 fs.writeFileSync(path.join(pkg,'SKILL.md'),'---\nname: bounded-count\ndescription: Synthetic unit fixture\n---\nOnly approved diagnostic.\n');fs.writeFileSync(path.join(pkg,'scripts/count.sh'),'/usr/bin/printf "%s" "$1" | /usr/bin/wc -w\n');
 const skills=new Skills(path.join(folder,'managed'),{permission:()=> 'allow'}),entry=skills.importLocal(pkg);skills.activate(folder,entry.id);
 const worker=await loadBuiltinTerminal();await worker.start();t.after(()=>worker.shutdown());let requests=0;const records=[],errors=[],epochs={contextEpoch:1,capabilityEpoch:1};
 const call=(name,args,id)=>({id,type:'function',function:{name,arguments:JSON.stringify(args)}});
 const server=http.createServer(async(req,res)=>{try{let b='';for await(const chunk of req)b+=chunk;const request=JSON.parse(b);requests++;let message;
  if(requests===1){assert.deepEqual(request.tools.map(t=>t.function.name),['files_read']);assert.ok(!b.includes(source));message={tool_calls:[call(variant==='reordered'?'skill_selected_diagnostic':'files_read',variant==='reordered'?{}:{path:'source.txt'},'read-call')]};}
  else if(requests===2){assert.deepEqual(request.tools.map(t=>t.function.name),['skill_selected_diagnostic']);const read=request.messages.find(m=>m.role==='tool');assert.equal(read.tool_call_id,'read-call');assert.equal(JSON.parse(read.content).text,source);if(variant==='source-before-diagnostic')fs.writeFileSync(path.join(folder,'source.txt'),'revised after read');
   message={tool_calls:[call(variant==='wrong-tool'?'files_read':'skill_selected_diagnostic',variant==='extra-path'?{path:'source.txt'}:variant==='wrong-tool'?{path:'source.txt'}:{},variant==='replayed-id'?'read-call':'diagnostic-call')]};if(variant==='extra-calls')message.tool_calls.push(call('skill_selected_diagnostic',{},'extra-call'));}
  else{assert.equal(requests,3);assert.deepEqual(request.tools,[]);const results=request.messages.filter(m=>m.role==='tool');assert.deepEqual(results.map(m=>m.tool_call_id),['read-call','diagnostic-call']);assert.equal(JSON.parse(results[1].content).output.stdout.trim(),'3');message=variant==='second-call'?{tool_calls:[call('skill_selected_diagnostic',{},'extra-final')]}:{content:'# Actual count 3'};}
  res.setHeader('content-type','application/json');res.end(JSON.stringify({choices:[{finish_reason:message.tool_calls?'tool_calls':'stop',message:{role:'assistant',...message}}]}));
 }catch(error){errors.push(error);res.statusCode=500;res.end('{}')}});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r))});
 const runId=randomUUID(),snapshot={runId,projectId:folder,...epochs};
 const modelTools=tools.createSkillModelTools({skills,selection:{id:entry.id,path:'scripts/count.sh'},snapshot,worker,installationId:randomUUID(),current:()=>({active:true,...epochs}),scriptOptions:{current:()=>true},policy:()=>({mode:'rules',rules:[]}),projectContext:()=>({roots:[{folder,enabled:true,...bindings.rootIdentity(folder)}]}),journal:r=>records.push(r),approve:async()=>{
  if(variant==='source-during-consent')fs.writeFileSync(path.join(folder,'source.txt'),'different bytes');
  if(variant==='script-during-consent'){const p=path.join(folder,'managed',entry.id,'scripts/count.sh');fs.chmodSync(p,0o600);fs.writeFileSync(p,'printf changed\n')}
  if(variant==='revoke-during-consent')skills.revoke(folder,entry.id);return true;
 }});
 const policy={mode:'rules',rules:variant==='read-deny'?[{scope:'project',project:folder,resource:'',tool:'files_read',decision:'deny'}]:variant==='write-deny'?[{scope:'project',project:folder,resource:'',tool:'files_create_markdown',decision:'deny'}]:variant.startsWith('read-')?[{scope:'project',project:folder,resource:'',tool:'files_read',decision:'ask'}]:[]};
 const pending=run({folder,file:'source.txt',prompt:'Selected diagnostic',model:{id:'synthetic-unit',baseURL:`http://127.0.0.1:${server.address().port}/v1`},runId,modelTools,initialEpochs:{...epochs},currentEpochs:()=>epochs,policy:()=>policy,approve:async preview=>{if(preview.tool==='files_read'&&variant==='read-decline')return false;if(preview.tool==='files_read'&&variant==='read-revoke')epochs.capabilityEpoch++;return true}});
 if(variant==='success'){const out=await pending;assert.match(fs.readFileSync(out.path,'utf8'),/Actual count 3/)}
 else{const expected={'extra-path':'INVALID_INPUT','wrong-tool':'INVALID_TOOL_CALL','second-call':'INVALID_OUTPUT','source-during-consent':'STALE_SOURCE','script-during-consent':'SKILL_CHANGED','revoke-during-consent':'SKILL_INACTIVE',reordered:'INVALID_TOOL_CALL','replayed-id':'INVALID_TOOL_CALL','extra-calls':'INVALID_TOOL_CALL','source-before-diagnostic':'STALE_SOURCE','read-deny':'POLICY_DENIED','read-decline':'APPROVAL_DENIED','read-revoke':'STALE_EPOCH','write-deny':'POLICY_DENIED'};await assert.rejects(pending,{code:expected[variant]});assert.equal(fs.readdirSync(folder).filter(p=>p.endsWith('.md')).length,0)}
 assert.equal(errors.length,0,errors[0]?.stack);assert.equal(requests,['success','second-call','write-deny'].includes(variant)?3:['reordered','read-deny','read-decline','read-revoke'].includes(variant)?1:2);assert.equal(records.filter(r=>r.kind==='TerminalObservation').length,['success','second-call','write-deny'].includes(variant)?1:0);
});
