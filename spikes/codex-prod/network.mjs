#!/usr/bin/env node
// Independent, credential-free public TLS/OS-ceiling proof. Never AuthManager.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';import {spawn,execFileSync} from 'node:child_process';
import {sandboxProfile} from './sandbox.mjs';import {createClosedConnectProxy,buildPeerChecker} from './connect-proxy.mjs';
const BASE='/Users/apetrenko/VardoAI-QA-evidence/b040-ui09/codex-prod';
async function main(){const [out]=process.argv.slice(2);assert.equal(path.dirname(out),BASE);fs.mkdirSync(out,{mode:0o700});
 const root=fs.mkdtempSync('/Users/apetrenko/.hermes/cache/scratch/codex-prod-network-');const runtime=path.join(root,'runtime');fs.mkdirSync(runtime,{mode:0o700});for(const n of ['home','state','tmp'])fs.mkdirSync(path.join(runtime,n));
 const env={HOME:path.join(runtime,'home'),CODEX_HOME:path.join(runtime,'state'),TMPDIR:path.join(runtime,'tmp'),PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'en_US.UTF-8'};
 const peerChecker=buildPeerChecker(out),tcp=path.join(out,'tcp-control');execFileSync('/usr/bin/clang',[new URL('./tcp-control.c',import.meta.url).pathname,'-o',tcp]);
 const profile=exe=>sandboxProfile(exe,runtime).replace('(allow network-outbound (remote ip "localhost:54234"))','(allow network-outbound (remote ip "localhost:54235"))')+'(allow file-read-data (literal "/private/etc/ssl/cert.pem") (literal "/private/etc/ssl/openssl.cnf"))\n';
 const tcpProfile=path.join(out,'tcp.sb'),curlProfile=path.join(out,'curl.sb');fs.writeFileSync(tcpProfile,profile(tcp),{flag:'wx'});fs.writeFileSync(curlProfile,profile('/usr/bin/curl'),{flag:'wx'});
 assert.ok(!profile(tcp).includes('localhost:*')&&!profile(tcp).includes('(subpath "/")')&&!profile(tcp).includes('/System/Volumes/Data'));
 const controls=[];for(const [name,ip,port]of [['direct-official','8.6.112.0','443'],['other-loopback-port','127.0.0.1','54236']]){const raw=execFileSync('/usr/bin/sandbox-exec',['-f',tcpProfile,tcp,ip,port],{cwd:runtime,env,encoding:'utf8'});const result=JSON.parse(raw);assert.equal(result.result,-1);assert.equal(result.errno,1);controls.push({name,ip,port,...result});}
 const results=[];
 for(const host of ['chatgpt.com','auth.openai.com']){
  const relay=await createClosedConnectProxy({peerChecker});try{
   const c=spawn('/usr/bin/sandbox-exec',['-f',curlProfile,'/usr/bin/curl','-q','--config','-'],{cwd:runtime,env,stdio:['pipe','pipe','pipe']});
   let stdout='',stderr='';c.stdout.on('data',b=>stdout+=b);c.stderr.on('data',b=>stderr+=b);const finished=new Promise(ok=>c.on('close',(code,signal)=>ok({code,signal})));
   try{relay.bindClient(c.pid)}catch(e){c.stdin.end();const exit=await finished;results.push({host,exit,summary:stdout,stderr,stats:relay.stats()});throw e}
   c.stdin.end(`url = "https://${host}/"\nproxy = "http://127.0.0.1:54235"\nnoproxy = ""\ncacert = "/private/etc/ssl/cert.pem"\nhead\nsilent\nshow-error\nconnect-timeout = 15\nmax-time = 25\noutput = "${path.join(runtime,host+'-headers')}"\nwrite-out = "SSL_VERIFY=%{ssl_verify_result} HTTP=%{http_code}"\n`);
   const exit=await new Promise(ok=>c.on('close',(code,signal)=>ok({code,signal})));await relay.close();const stats=relay.stats();results.push({host,exit,summary:stdout,stderr,stats});
   assert.equal(exit.code,0,stderr);assert.match(stdout,/SSL_VERIFY=0 HTTP=\d{3}/);assert.ok(stats.connected>=1);assert.equal(stats.activeSockets,0);
  }catch(e){try{await relay.close()}catch{};fs.writeFileSync(path.join(out,'failed.json'),JSON.stringify({error:String(e),controls,results,root},null,2));throw e}
 }
 const source_hashes={};for(const name of ['connect-proxy.mjs','tls-gate.mjs','peer-check.c','network.mjs','tcp-control.c']){const source=new URL('./'+name,import.meta.url);const bytes=fs.readFileSync(source);source_hashes[name]=crypto.createHash('sha256').update(bytes).digest('hex');fs.writeFileSync(path.join(out,name),bytes,{flag:'wx',mode:0o600})}
 const receipt={source_hashes,status:'PASS_PROFILE_TLS_AND_DIRECT_NEGATIVES',root,controls,results,auth:'NOT_ACCESSED',payload_logging:false,TLS_terminated:false,peer_binding:'KERNEL_PID_AND_PROCESS_START_AND_TCP_TUPLE',SNI:'EXACT_CONNECT_AUTHORITY_NO_ECH',cleanup:'PASS_NO_SOCKETS_LISTENER_CLOSED'};fs.writeFileSync(path.join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(receipt,null,2));}
main().catch(e=>{console.error(e);process.exitCode=1});
