#!/usr/bin/env node
// Official subscription turn only after matching production-source synthetic proof.
// Trusted auth -> irreversible in-process sandbox -> engine. Credentials never cross IPC.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
import {makeRun} from '../../core/contracts.mjs';
import {createToolBroker} from '../../core/broker.mjs';
import {createCodexCoreAdapter} from './adapter.mjs';
import {loadBuild} from './artifact.mjs';
import {createClosedConnectProxy,buildPeerChecker} from './connect-proxy.mjs';
const BASE='/Users/apetrenko/VardoAI-QA-evidence/b040-ui09/codex-prod';
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
async function main(){
 const [buildPath,syntheticPath,networkPath,out]=process.argv.slice(2);assert.equal(path.dirname(out),BASE);fs.mkdirSync(out,{mode:0o700});
 const network=JSON.parse(fs.readFileSync(networkPath));assert.equal(network.status,'PASS_PROFILE_TLS_AND_DIRECT_NEGATIVES');assert.equal(network.TLS_terminated,false);assert.equal(network.payload_logging,false);assert.ok(network.controls.every(x=>x.errno===1));assert.equal(network.peer_binding,'KERNEL_PID_AND_PROCESS_START_AND_TCP_TUPLE');assert.equal(network.SNI,'EXACT_CONNECT_AUTHORITY_NO_ECH');for(const name of ['connect-proxy.mjs','tls-gate.mjs','peer-check.c'])assert.equal(sha(new URL('./'+name,import.meta.url)),network.source_hashes[name]);
 const built=loadBuild(buildPath),synthetic=JSON.parse(fs.readFileSync(syntheticPath));
 assert.equal(built.compiled_kind,'subscription');assert.equal(built.loopback_literal_present,false);assert.equal(sha(built.executable),built.executable_sha256);
 assert.equal(synthetic.status,'PASS_PRODUCTION_SOURCE_SYNTHETIC_CORE');assert.equal(synthetic.runs.length,6);assert.ok(synthetic.runs.every(r=>r.verified));const benchBuild=JSON.parse(fs.readFileSync(synthetic.build));assert.equal(benchBuild.host_sha256,built.host_sha256);
 const origins=['chatgpt.com','auth.openai.com'],resolved={};for(const host of origins)resolved[host]=[...new Set((await dns.lookup(host,{all:true,family:4})).map(x=>x.address))];const ips=[...new Set(Object.values(resolved).flat())];assert.ok(ips.length&&ips.length<=32);
 fs.writeFileSync(path.join(out,'official-endpoints.json'),JSON.stringify({resolved,at:new Date().toISOString(),ports:[443],loopback:false},null,2)+'\n',{flag:'wx',mode:0o600});
 const root=fs.mkdtempSync('/Users/apetrenko/.hermes/cache/scratch/codex-prod-run-'),runtime=path.join(root,'runtime'),selected=path.join(root,'selected');fs.mkdirSync(runtime,{mode:0o700});fs.mkdirSync(selected,{mode:0o700});for(const n of ['home','state','tmp'])fs.mkdirSync(path.join(runtime,n),{mode:0o700});fs.mkdirSync(path.join(runtime,'.git'),{mode:0o700});
 const marker='VARDO-SUBSCRIPTION-CORE-'+crypto.randomUUID();fs.writeFileSync(path.join(selected,'source.txt'),marker+'\n',{flag:'wx',mode:0o600});
 const run=makeRun({projectId:selected,model:'codex-production-subscription-fixture',connectionId:'files'}),epochs={contextEpoch:1,capabilityEpoch:1},ac=new AbortController(),journal=[],frames=[];
 const journalFD=fs.openSync(path.join(out,'core.jsonl'),'wx',0o600);
 const broker=createToolBroker({snapshot:run,currentEpochs:()=>epochs,signal:ac.signal,policy:()=>({mode:'rules',rules:[]}),journal:m=>{journal.push(m);fs.writeSync(journalFD,JSON.stringify(m)+'\n');fs.fsyncSync(journalFD)}});
 const adapter=createCodexCoreAdapter({broker,signal:ac.signal,folder:selected,file:'source.txt'});
 const relay=await createClosedConnectProxy({peerChecker:buildPeerChecker(out)});
 const env={HOME:'/Users/apetrenko',CODEX_HOME:path.join(runtime,'state'),TMPDIR:path.join(runtime,'tmp'),PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'en_US.UTF-8',RUST_MIN_STACK:'16777216',HTTPS_PROXY:'http://127.0.0.1:54235'};
 const child=spawn(built.executable,[],{cwd:runtime,env,stdio:['pipe','pipe','pipe']});relay.bindClient(child.pid);
 fs.writeFileSync(path.join(out,'started.json'),JSON.stringify({root,pid:child.pid,executable:built.executable,executable_sha256:built.executable_sha256,runId:run.runId,allowed_tools:['files_read'],auth_response_window_seconds:600,mode:'subscription',environment_keys:Object.keys(env).sort(),credentials_exported:false},null,2)+'\n',{flag:'wx',mode:0o600});
 const done=new Promise((ok,no)=>{child.once('error',no);child.once('close',(code,signal)=>ok({code,signal}))});
 let timedOut=false,confinement=false,boundaryError=null,callbacks=0,stderr='';let timer=setTimeout(()=>{timedOut=true;ac.abort();child.kill('SIGTERM')},600000);
 child.stderr.setEncoding('utf8');child.stderr.on('data',s=>{stderr+=s;fs.appendFileSync(path.join(out,'stderr.log'),s,{mode:0o600})});
 const lines=createInterface({input:child.stdout});const reading=(async()=>{try{for await(const line of lines){assert.ok(line.length<2*1024*1024);const frame=JSON.parse(line);frames.push(frame);fs.appendFileSync(path.join(out,'host.jsonl'),line+'\n',{mode:0o600});
  if(frame.kind==='confinement_installed'){
   assert.equal(frame.before_engine,true);assert.equal(frame.bench,false);assert.ok(!frame.profile.includes('(subpath "/")')&&!frame.profile.includes('/System/Volumes/Data')&&!frame.profile.includes('Keychains')&&!frame.profile.includes('localhost:*'));assert.equal((frame.profile.match(/network-outbound/g)||[]).length,1);assert.ok(frame.profile.includes('(remote ip "localhost:54235")'));
   fs.writeFileSync(path.join(out,'installed.sb'),frame.profile,{flag:'wx',mode:0o600});confinement=true;clearTimeout(timer);timer=setTimeout(()=>{timedOut=true;ac.abort();child.kill('SIGTERM')},180000);
  }else if(['session_started','callback','answer','turn_complete','cleanup'].includes(frame.kind))assert.equal(confinement,true,'Engine activity before mandatory confinement');
  if(frame.kind==='callback'){
   callbacks++;try{assert.equal(callbacks,1,'One exact synthetic read only');const result=await adapter.handle(frame);child.stdin.write(JSON.stringify(result)+'\n')}catch(e){ac.abort();broker.cancelPending(e);child.stdin.write(JSON.stringify({kind:'interrupt'})+'\n');boundaryError=String(e)}
  }else assert.ok(['admitted','configured','auth_metadata','confinement_installed','session_started','answer','turn_complete','turn_aborted','cleanup'].includes(frame.kind),'unexpected host frame');
 }}catch(e){boundaryError=String(e);ac.abort();child.kill('SIGTERM')}})();
 child.stdin.write(JSON.stringify({operation:'start',mode:'subscription',allowed_tools:['files_read'],approved_ips:ips})+'\n');const result=await done;clearTimeout(timer);await reading;child.stdin.destroy();fs.closeSync(journalFD);await relay.close();const proxy=relay.stats();assert.equal(proxy.activeSockets,0);built.release();
 const outcomes=journal.filter(m=>m.kind==='Receipt').map(m=>m.outcome);const passed=result.code===0&&!timedOut&&!boundaryError&&confinement&&callbacks===1&&JSON.stringify(outcomes)===JSON.stringify(['prepared','authorized','dispatched','succeeded'])&&frames.some(f=>f.kind==='answer'&&f.text.includes(marker))&&frames.at(-1)?.kind==='cleanup'&&frames.at(-1).remaining_sessions===0;
 const receipt={proxy,network_proof:networkPath,artifact_materialization_removed:true,auth_response_window_seconds:600,status:passed?'PASS_SUBSCRIPTION_CORE_ROUNDTRIP':!confinement?'BLOCKED_PRE_MODEL_NO_TURN':'BLOCKED_OR_FAILED_SUBSCRIPTION_TURN',root,result,timedOut,boundaryError,runId:run.runId,callbacks,outcomes,confinement,frames,stderr_empty:stderr.length===0,credentials_exported:false,api_adapter:false,B003:'OPEN_NOT_FULL_NATIVE_HOSTED_COVERAGE'};
 fs.writeFileSync(path.join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify({status:receipt.status,result,callbacks,outcomes,confinement,out},null,2));if(!passed)process.exitCode=2;
}
main().catch(e=>{console.error(e);process.exitCode=1});
