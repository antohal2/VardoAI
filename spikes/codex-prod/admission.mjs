#!/usr/bin/env node
// Defensive admission checks. No actual credentials and no native effect probes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {sandboxProfile} from './sandbox.mjs';
import {loadBuild} from './artifact.mjs';
const BASE='/Users/apetrenko/VardoAI-QA-evidence/b040-ui09/codex-prod';
const SCRATCH='/Users/apetrenko/.hermes/cache/scratch';
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
async function main(){
 const [benchPath,prodPath,out]=process.argv.slice(2);assert.equal(path.dirname(out),BASE);fs.mkdirSync(out,{mode:0o700});
 const bench=JSON.parse(fs.readFileSync(benchPath)),prod=JSON.parse(fs.readFileSync(prodPath));
 assert.equal(bench.compiled_kind,'bench');assert.equal(prod.compiled_kind,'subscription');
 assert.equal(bench.production_auth_home_literal_present,false);assert.equal(prod.loopback_literal_present,false);
 let active=loadBuild(benchPath);
 const requests=[];const server=http.createServer((req,res)=>{requests.push(req.url);res.writeHead(500).end()});
 await new Promise((ok,no)=>{server.once('error',no);server.listen(54234,'127.0.0.1',ok)});
 const rows=[];
 try {
 for(const name of ['missing-policy','wrong-ceiling','resume','fork','child','bench-rejects-subscription','unknown-context-field','foreign-codex-home','nonempty-state','ambient-api-variable','production-rejects-bench']){
  const root=fs.mkdtempSync(path.join(SCRATCH,'codex-prod-run-')),runtime=path.join(root,'runtime');fs.mkdirSync(runtime,{mode:0o700});for(const n of ['home','state','tmp'])fs.mkdirSync(path.join(runtime,n),{mode:0o700});
  if(name==='production-rejects-bench'){active.release();active=loadBuild(prodPath)}
  const b=active;
  const frame={operation:'start',mode:'bench',allowed_tools:['files_read']};
  const env={HOME:path.join(runtime,'home'),CODEX_HOME:path.join(runtime,'state'),TMPDIR:path.join(runtime,'tmp'),PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'en_US.UTF-8',RUST_MIN_STACK:'16777216'};
  let expected;
  if(name==='missing-policy'){delete frame.allowed_tools;expected='mandatory explicit ToolPolicy missing'}
  if(name==='wrong-ceiling'){frame.allowed_tools=['files_read_extra'];expected='only exact Core ceiling allowed'}
  if(['resume','fork','child'].includes(name)){frame.operation=name;expected='unsupported lifecycle'}
  if(name==='bench-rejects-subscription'){frame.mode='subscription';expected='mode unavailable in this binary'}
  if(name==='production-rejects-bench')expected='mode unavailable in this binary';
  if(name==='unknown-context-field'){frame.runId='synthetic-not-authority';expected='unknown field'}
  if(name==='foreign-codex-home'){env.CODEX_HOME=env.HOME;expected='foreign CODEX_HOME denied'}
  if(name==='nonempty-state'){fs.writeFileSync(path.join(env.CODEX_HOME,'unexpected.txt'),'synthetic-only',{flag:'wx',mode:0o600});expected='nonempty initial runtime state denied'}
  if(name==='ambient-api-variable'){env.OPENAI_API_KEY='INERT-TEST-NOT-A-CREDENTIAL';expected='ambient environment denied'}
  const profile=path.join(out,name+'.sb');fs.writeFileSync(profile,sandboxProfile(b.executable,runtime),{flag:'wx',mode:0o600});
  const child=spawn('/usr/bin/sandbox-exec',['-f',profile,b.executable],{cwd:runtime,env,stdio:['pipe','pipe','pipe']});
  let stdout='',stderr='';child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');child.stdout.on('data',s=>stdout+=s);child.stderr.on('data',s=>stderr+=s);
  const done=new Promise((ok,no)=>{child.once('error',no);child.once('close',(code,signal)=>ok({code,signal}))});
  const timeout=setTimeout(()=>child.kill('SIGTERM'),20000);child.stdin.end(JSON.stringify(frame)+'\n');const result=await done;clearTimeout(timeout);
  fs.writeFileSync(path.join(out,name+'-stdout.log'),stdout,{flag:'wx',mode:0o600});fs.writeFileSync(path.join(out,name+'-stderr.log'),stderr,{flag:'wx',mode:0o600});
  assert.notEqual(result.code,0);assert.ok(stderr.includes(expected),name+': '+stderr);assert.ok(!stdout.includes('configured')&&!stdout.includes('session_started'));assert.equal(requests.length,0);
  rows.push({name,root,result,expected,requests:0,configured:false,credentials:'NOT_ACCESSED',status:'PASS'});
 }
 } finally {active.release();await new Promise(ok=>server.close(ok));fs.writeFileSync(path.join(out,'receipt.json'),JSON.stringify({rows,requests,status:rows.length===11?'PASS_ADMISSION':'INCOMPLETE'},null,2)+'\n',{flag:'wx',mode:0o600})}
 console.log(JSON.stringify({status:'PASS_ADMISSION',checks:rows.length,requests:requests.length,out},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1});
