#!/usr/bin/env node
// Production AuthManager/Keyring preflight, after matching synthetic proof.
// No model session or turn. No external network or file-credential grants.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {sandboxProfile} from './sandbox.mjs';
const BASE='/Users/apetrenko/VardoAI-QA-evidence/b040-ui09/codex-prod';
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
async function main(){
 const [buildPath,syntheticPath,admissionPath,out]=process.argv.slice(2);assert.equal(path.dirname(out),BASE);fs.mkdirSync(out,{mode:0o700});
 const built=JSON.parse(fs.readFileSync(buildPath)),synthetic=JSON.parse(fs.readFileSync(syntheticPath)),admission=JSON.parse(fs.readFileSync(admissionPath));
 assert.equal(built.compiled_kind,'subscription');assert.equal(built.loopback_literal_present,false);assert.equal(sha(built.executable),built.executable_sha256);
 assert.equal(synthetic.status,'PASS_PRODUCTION_SOURCE_SYNTHETIC_CORE');assert.equal(synthetic.runs.length,6);assert.ok(synthetic.runs.every(r=>r.verified));assert.equal(admission.status,'PASS_ADMISSION');
 const syntheticBuild=JSON.parse(fs.readFileSync(synthetic.build));assert.equal(syntheticBuild.host_sha256,built.host_sha256);
 const root=fs.mkdtempSync('/Users/apetrenko/.hermes/cache/scratch/codex-prod-run-'),runtime=path.join(root,'runtime');fs.mkdirSync(runtime,{mode:0o700});for(const n of ['home','state','tmp'])fs.mkdirSync(path.join(runtime,n),{mode:0o700});
 let profile=sandboxProfile(built.executable,runtime).replace('(allow network-outbound (remote ip "localhost:54234"))\n','');
 // Necessary standard OS services, not filesystem credential extraction.
 profile+='(allow mach-lookup (global-name "com.apple.securityd.xpc") (global-name "com.apple.securityd") (global-name "com.apple.cfprefsd.agent") (global-name "com.apple.cfprefsd.daemon"))\n';
 profile+='(allow file-read* (literal "/Library/Managed Preferences/com.openai.codex.plist") (literal "/Library/Managed Preferences/apetrenko/com.openai.codex.plist"))\n';
 const sb=path.join(out,'preflight.sb');fs.writeFileSync(sb,profile,{flag:'wx',mode:0o600});
 assert.ok(!profile.includes('network-outbound')&&!profile.includes('/System/Volumes/Data')&&!profile.includes('(subpath "/")')&&!profile.includes('/Library/Keychains'));
 const env={HOME:'/Users/apetrenko',CODEX_HOME:path.join(runtime,'state'),TMPDIR:path.join(runtime,'tmp'),PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'en_US.UTF-8',RUST_MIN_STACK:'16777216'};
 const child=spawn('/usr/bin/sandbox-exec',['-f',sb,built.executable],{cwd:runtime,env,stdio:['pipe','pipe','pipe']});
 fs.writeFileSync(path.join(out,'started.json'),JSON.stringify({root,pid:child.pid,executable:built.executable,executable_sha256:built.executable_sha256,mode:'subscription-preflight',network:'DENIED',model_session:'NOT_STARTED',profile_sha256:sha(sb)},null,2)+'\n',{flag:'wx',mode:0o600});
 let stdout='',stderr='';child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');child.stdout.on('data',s=>{stdout+=s;fs.appendFileSync(path.join(out,'stdout.log'),s,{mode:0o600})});child.stderr.on('data',s=>{stderr+=s;fs.appendFileSync(path.join(out,'stderr.log'),s,{mode:0o600})});
 const done=new Promise((ok,no)=>{child.once('error',no);child.once('close',(code,signal)=>ok({code,signal}))});
 let timedOut=false;const timer=setTimeout(()=>{timedOut=true;child.kill('SIGTERM')},240000);child.stdin.end(JSON.stringify({operation:'start',mode:'subscription-preflight',allowed_tools:[]})+'\n');
 const result=await done;clearTimeout(timer);
 const frames=stdout.trim().split('\n').filter(Boolean).map(s=>JSON.parse(s));assert.ok(!frames.some(f=>['session_started','callback','turn_complete','answer'].includes(f.kind)));
 const report={status:result.code===0?'PASS_AUTH_PREFLIGHT_NO_INFERENCE':'BLOCKED_AUTH_OR_MANAGED_PREFLIGHT',result,timedOut,root,frames,model_session:'NOT_STARTED',inference:'NOT_RUN',network:'DENIED',file_credentials:'NOT_GRANTED',os_prompt:'REQUIRES_EXTERNAL_OBSERVATION_IF_ANY',stderr_empty:stderr.length===0};
 fs.writeFileSync(path.join(out,'receipt.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify(report,null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1});
