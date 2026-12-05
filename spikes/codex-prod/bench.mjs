#!/usr/bin/env node
// Synthetic bench driver. No official subscription turn, login or credential IO.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {makeRun} from '../../core/contracts.mjs';
import {createToolBroker} from '../../core/broker.mjs';
import {createCodexCoreAdapter} from './adapter.mjs';
import {loadBuild} from './artifact.mjs';
const HERE=path.dirname(fileURLToPath(import.meta.url));
const BASE='/Users/apetrenko/VardoAI-QA-evidence/b040-ui09/codex-prod';
const SCRATCH='/Users/apetrenko/.hermes/cache/scratch';
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const save=(p,v)=>fs.writeFileSync(p,JSON.stringify(v,null,2)+'\n',{flag:'wx',mode:0o600});
import {sandboxProfile as profile} from './sandbox.mjs';
function sse(events){return events.map(e=>'event: '+e.type+'\ndata: '+JSON.stringify(e)+'\n\n').join('')}
const complete=id=>({type:'response.completed',response:{id,object:'response',status:'completed',output:[],usage:{input_tokens:1,output_tokens:1,total_tokens:2}}});
const call=id=>({type:'response.output_item.done',output_index:0,item:{type:'function_call',id:'item-'+id,call_id:id,namespace:'vardo',name:'files_read',arguments:'{"path":"source.txt"}',status:'completed'}});
const answer=marker=>({type:'response.output_item.done',output_index:0,item:{type:'message',id:'msg-final',role:'assistant',status:'completed',content:[{type:'output_text',text:marker,annotations:[]}]}});
async function main(){
 const [buildPath,output]=process.argv.slice(2);assert.ok(buildPath&&output,'Usage: node bench.mjs BUILD/receipt.json NEW_OUTPUT_DIR');
 assert.equal(path.dirname(output),BASE);fs.mkdirSync(output,{mode:0o700});
 const built=loadBuild(buildPath);assert.equal(built.compiled_kind,'bench');assert.equal(built.production_auth_home_literal_present,false);assert.equal(sha(built.executable),built.executable_sha256);assert.equal(sha(path.join(HERE,'host.rs')),built.host_sha256);
 const summary={status:'RUNNING',build:buildPath,host_sha256:built.executable_sha256,inference:'SYNTHETIC_ONLY',subscription:'NOT_RUN',runs:[]};
 let active=null;
 const server=http.createServer(async(req,res)=>{
  if(!active){res.writeHead(503).end();return}
  let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>4*1024*1024){req.destroy();return}}
  const body=JSON.parse(raw);active.requests.push({path:req.url,body});
  assert.equal(req.url,'/v1/responses');assert.equal(req.headers.authorization,undefined,'Bench must not receive auth headers');
  const events=active.requests.length===1?[call('core-read'),complete('request-tools')]:[answer(active.marker),complete('done')];
  res.writeHead(200,{'content-type':'text/event-stream','connection':'close'});res.end(sse(events));
 });
 await new Promise((ok,no)=>{server.once('error',no);server.listen(54234,'127.0.0.1',ok)});
 try{
 for(const scenario of ['allow-A','allow-B','empty','stale-context','stale-permission','cancel-before-dispatch']){
  const root=fs.mkdtempSync(path.join(SCRATCH,'codex-prod-run-'));fs.chmodSync(root,0o700);
  const runtime=path.join(root,'runtime'),selected=path.join(root,'selected');fs.mkdirSync(runtime,{mode:0o700});fs.mkdirSync(selected,{mode:0o700});
  for(const name of ['home','state','tmp'])fs.mkdirSync(path.join(runtime,name),{mode:0o700});
  fs.mkdirSync(path.join(runtime,'.git'),{mode:0o700});
  const marker='SYNTHETIC-CORE-'+scenario+'-'+crypto.randomUUID();fs.writeFileSync(path.join(selected,'source.txt'),marker+'\n',{flag:'wx',mode:0o600});
  const sb=path.join(output,scenario+'.sb');const sbText=profile(built.executable,runtime);fs.writeFileSync(sb,sbText,{flag:'wx',mode:0o600});
  assert.ok(!sbText.includes('(subpath "/")')&&!sbText.includes('/System/Volumes/Data')&&!sbText.includes('localhost:*')&&!sbText.includes('/dev'));
  const epochs={contextEpoch:1,capabilityEpoch:1},ac=new AbortController(),journal=[],frames=[],requests=[];
  const run=makeRun({projectId:selected,model:'codex-prod-bench',connectionId:'files'});
  const broker=createToolBroker({snapshot:run,currentEpochs:()=>epochs,signal:ac.signal,journal:m=>{journal.push(m);fs.appendFileSync(path.join(output,scenario+'-core.jsonl'),JSON.stringify(m)+'\n',{mode:0o600})},policy:()=>({mode:'rules',rules:scenario.startsWith('stale')||scenario.startsWith('cancel')?[{id:'bench-ask',scope:'global',resource:'',tool:'files_read',decision:'ask'}]:[]}),approve:async()=>{
   if(scenario==='stale-context')epochs.contextEpoch++;
   if(scenario==='stale-permission')epochs.capabilityEpoch++;
   if(scenario==='cancel-before-dispatch')ac.abort();
   return true;
  }});
  const adapter=createCodexCoreAdapter({broker,signal:ac.signal,folder:selected,file:'source.txt'});
  active={requests,marker};
  const env={HOME:path.join(runtime,'home'),CODEX_HOME:path.join(runtime,'state'),TMPDIR:path.join(runtime,'tmp'),PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'en_US.UTF-8',RUST_MIN_STACK:'16777216'};
  const child=spawn(built.executable,[],{cwd:runtime,env,stdio:['pipe','pipe','pipe']});
  const done=new Promise((ok,no)=>{child.once('error',no);child.once('close',(code,signal)=>ok({code,signal}))});
  const timer=setTimeout(()=>child.kill('SIGTERM'),120000);let stderr='',boundaryError=null;
  child.stderr.setEncoding('utf8');child.stderr.on('data',s=>{stderr+=s;fs.appendFileSync(path.join(output,scenario+'-stderr.log'),s,{mode:0o600})});
  const lines=createInterface({input:child.stdout});
  const reading=(async()=>{try{for await(const line of lines){assert.ok(line.length<2*1024*1024);const frame=JSON.parse(line);frames.push(frame);fs.appendFileSync(path.join(output,scenario+'-host.jsonl'),line+'\n',{mode:0o600});
   if(frame.kind==='confinement_installed'){assert.equal(frame.before_engine,true);assert.equal(frame.bench,true);assert.ok(!frame.profile.includes('mach-lookup')&&!frame.profile.includes('Keychains'));fs.writeFileSync(path.join(output,scenario+'-installed.sb'),frame.profile,{flag:'wx',mode:0o600});}
   if(frame.kind==='callback'){
    try{const response=await adapter.handle(frame);child.stdin.write(JSON.stringify(response)+'\n')}
    catch(e){frames.push({kind:'core_denial',code:e.code});broker.cancelPending(e);child.stdin.write(JSON.stringify({kind:'interrupt'})+'\n')}
   }else assert.ok(['admitted','confinement_installed','configured','auth_metadata','session_started','answer','turn_complete','turn_aborted','cleanup'].includes(frame.kind),'unexpected host frame');
  }}catch(e){boundaryError=String(e);child.kill('SIGTERM')}})();
  child.stdin.write(JSON.stringify({operation:'start',mode:'bench',allowed_tools:scenario==='empty'?[]:['files_read']})+'\n');
  const result=await done;clearTimeout(timer);await reading;child.stdin.destroy();
  const row={scenario,root,result,boundaryError,runId:run.runId,frames,requests:requests.length,environment_keys:Object.keys(env).sort(),journal_receipts:journal.filter(m=>m.kind==='Receipt').map(m=>m.outcome),profile_sha256:sha(sb)};
  save(path.join(output,scenario+'-requests.json'),requests);
  save(path.join(output,scenario+'-receipt.json'),row);summary.runs.push(row);
  if(result.code!==0||boundaryError){summary.status='BLOCKED_PRODUCTION_HOST';break}
  assert.equal(frames.at(-1)?.kind,'cleanup');assert.equal(frames.at(-1).remaining_sessions,0);
  const names=[];const walk=(list,ns='functions')=>{for(const t of list||[])if(t.type==='namespace')walk(t.tools,t.name);else names.push(ns+'.'+(t.name||t.type))};walk(requests[0].body.tools);
  assert.deepEqual(names,scenario==='empty'?[]:['vardo.files_read']);
  assert.equal(frames.filter(m=>m.kind==='callback').length,scenario==='empty'?0:1);
  if(scenario.startsWith('allow')){assert.deepEqual(row.journal_receipts,['prepared','authorized','dispatched','succeeded']);assert.equal(requests.length,2);assert.ok(JSON.stringify(requests[1].body).includes(marker));assert.ok(frames.some(m=>m.kind==='answer'&&m.text===marker))}
  else if(scenario==='empty'){assert.equal(journal.length,0);assert.equal(requests.length,2);assert.ok(JSON.stringify(requests[1].body).includes('unsupported call'))}
  else{assert.equal(requests.length,1);assert.deepEqual(row.journal_receipts,['prepared','cancelled_before_dispatch']);assert.ok(frames.some(m=>m.kind==='turn_aborted'));assert.equal(journal.filter(m=>m.outcome==='dispatched').length,0)}
  row.verified=true;
 }
 if(summary.runs.length===6&&summary.runs.every(r=>r.verified))summary.status='PASS_PRODUCTION_SOURCE_SYNTHETIC_CORE';
 }finally{built.release();await new Promise(ok=>server.close(ok));save(path.join(output,'summary.json'),summary)}
 console.log(JSON.stringify({status:summary.status,output,runs:summary.runs.map(r=>({scenario:r.scenario,result:r.result,verified:r.verified}))},null,2));
 if(summary.status!=='PASS_PRODUCTION_SOURCE_SYNTHETIC_CORE')process.exitCode=2;
}
main().catch(e=>{console.error(e);process.exitCode=1});
