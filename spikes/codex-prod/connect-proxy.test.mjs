import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import tls from 'node:tls';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {createClosedConnectProxy,buildPeerChecker} from './connect-proxy.mjs';
const peerChecker=buildPeerChecker(fs.mkdtempSync('/Users/apetrenko/.hermes/cache/scratch/codex-prod-peer-unit-'));
const exchange=(port,request)=>new Promise((resolve,reject)=>{const s=net.connect(port,'127.0.0.1');let result='';s.setEncoding('utf8');s.once('error',reject);s.on('data',d=>result+=d);s.once('close',()=>resolve(result));s.once('connect',()=>s.write(request));});
const make=async()=>{const p=await createClosedConnectProxy({port:0,peerChecker,initialMs:300,idleMs:300});p.bindClient(process.pid);return p};
const connectHeader=port=>new Promise((resolve,reject)=>{const s=net.connect(port,'127.0.0.1');s.once('error',reject);s.once('connect',()=>s.write('CONNECT chatgpt.com:443 HTTP/1.1\r\nHost: chatgpt.com:443\r\n\r\n'));s.once('data',b=>{assert.match(b.toString(),/^HTTP\/1\.1 200/);s.removeListener('error',reject);resolve(s)});});
test('closed CONNECT authorities reject disallowed methods/origins/ports before DNS',async()=>{
 const proxy=await make();try{
  const requests=[
   'GET https://chatgpt.com/ HTTP/1.1\r\nHost: chatgpt.com\r\n\r\n',
   'CONNECT example.com:443 HTTP/1.1\r\nHost: example.com:443\r\n\r\n',
   'CONNECT chatgpt.com.example:443 HTTP/1.1\r\nHost: chatgpt.com.example:443\r\n\r\n',
   'CONNECT chatgpt.com:80 HTTP/1.1\r\nHost: chatgpt.com:80\r\n\r\n',
   'CONNECT 127.0.0.1:443 HTTP/1.1\r\nHost: 127.0.0.1:443\r\n\r\n',
   'CONNECT user@chatgpt.com:443 HTTP/1.1\r\nHost: user@chatgpt.com:443\r\n\r\n',
   'CONNECT auth.openai.com:443 HTTP/1.1\r\nHost: other.example:443\r\n\r\n',
   'CONNECT chatgpt.com:443 HTTP/1.1\r\nContent-Length: 1\r\n\r\nx',
  ];
  for(const request of requests)assert.match(await exchange(proxy.port,request),/^HTTP\/1\.1 [45]\d\d/);
  assert.equal(proxy.stats().denied,requests.length);assert.equal(proxy.stats().resolutionAttempts,0);
 }finally{await proxy.close()}
});
test('kernel process/generation gate rejects another process',async()=>{
 const proxy=await make();try{const code=`const n=require('node:net');const s=n.connect(${proxy.port},'127.0.0.1');s.on('connect',()=>s.write('CONNECT chatgpt.com:443 HTTP/1.1\\r\\nHost: chatgpt.com:443\\r\\n\\r\\n'));s.on('data',b=>{process.exitCode=/^HTTP\\/1.1 403/.test(b.toString())?0:3;s.destroy()});s.on('error',()=>process.exitCode=4);`;
  const c=spawn(process.execPath,['-e',code],{env:{PATH:'/usr/bin:/bin',HOME:'/nonexistent'},stdio:'pipe'});let err='';c.stderr.on('data',b=>err+=b);const exit=await new Promise(ok=>c.on('close',ok));assert.equal(exit,0,err);assert.equal(proxy.stats().peerDenied,1);assert.equal(proxy.stats().resolutionAttempts,0);
 }finally{await proxy.close()}
});
test('non-TLS bytes are rejected before DNS',async()=>{const proxy=await make();try{const s=await connectHeader(proxy.port);const closed=new Promise(ok=>s.once('close',ok));s.write('ORDINARY_NON_TLS_BYTES');await closed;assert.equal(proxy.stats().tlsDenied,1);assert.equal(proxy.stats().resolutionAttempts,0)}finally{await proxy.close()}});
test('different SNI is rejected before connecting to shared CDN',async()=>{const proxy=await make();try{const s=await connectHeader(proxy.port);await new Promise(ok=>{const t=tls.connect({socket:s,servername:'example.com',rejectUnauthorized:true});t.on('error',()=>{});t.once('close',ok)});assert.equal(proxy.stats().tlsDenied,1);assert.equal(proxy.stats().resolutionAttempts,0)}finally{await proxy.close()}});
test('idle ClientHello wait is bounded and close cleans sockets/listener',async()=>{const proxy=await make();const port=proxy.port;const s=await connectHeader(port);await new Promise(ok=>s.once('close',ok));assert.equal(proxy.stats().timeouts,1);await proxy.close();assert.equal(proxy.stats().activeSockets,0);await assert.rejects(new Promise((ok,no)=>{const n=net.connect(port,'127.0.0.1');n.once('error',no);n.once('connect',()=>{n.destroy();ok()})}),{code:'ECONNREFUSED'});});
