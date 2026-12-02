import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const load=()=>require('../desktop/secrets.cjs');
const backend=(extra={})=>({isAsyncEncryptionAvailable:async()=>true,encryptStringAsync:async()=>Buffer.from('cipher'),decryptStringAsync:async()=>({result:'synthetic',shouldReEncrypt:true}),...extra});
test('fixture preserves Electron asynchronous return contract, rotation metadata and separate timings',async()=>{
 const {SecretService}=load(); const s=new SecretService(backend());
 const encrypted=await s.encrypt('synthetic');assert.equal(encrypted.status,'PASS');assert.ok(Buffer.isBuffer(encrypted.value));
 const result=await s.decrypt(encrypted.value);assert.deepEqual(result.value,{result:'synthetic',shouldReEncrypt:true});
 assert.ok(result.readinessMs>=0);assert.ok(result.operationMs>=0);
});
test('pending initialization has bounded UNKNOWN and stays nonblocking without retry storm',async()=>{
 const {SecretService}=load();let resolve,calls=0;const pending=new Promise(r=>resolve=r);
 const s=new SecretService(backend({isAsyncEncryptionAvailable:()=>{calls++;return pending}}),{timeoutMs:25});
 const first=s.decrypt(Buffer.from('synthetic'));await new Promise(r=>setTimeout(r,5));assert.equal(s.status().readiness,'PENDING');
 assert.equal((await first).code,'READINESS_TIMEOUT');assert.equal((await s.ready()).status,'UNKNOWN');assert.equal(calls,1);
 resolve(true);await new Promise(r=>setImmediate(r));assert.equal((await s.ready()).status,'PASS');
});
test('fixture unavailable, rejected initialization and corrupt/locked errors do not fall back or leak details',async()=>{
 const {SecretService}=load();
 assert.equal((await new SecretService(backend({isAsyncEncryptionAvailable:async()=>false})).ready()).code,'BACKEND_UNAVAILABLE');
 assert.equal((await new SecretService(backend({isAsyncEncryptionAvailable:async()=>{throw Error('sensitive')}})).ready()).code,'READINESS_FAILED');
 const s=new SecretService(backend({decryptStringAsync:async()=>{throw Error('sensitive')}}));
 const result=await s.decrypt(Buffer.from('corrupt'));assert.equal(result.code,'DECRYPT_FAILED');assert.ok(!JSON.stringify(result).includes('sensitive'));
 assert.equal((await s.decrypt('not a buffer')).code,'INVALID_INPUT');
});
test('fixture pending decryption times out independently after readiness',async()=>{
 const {SecretService}=load();const s=new SecretService(backend({decryptStringAsync:()=>new Promise(()=>{})}),{timeoutMs:15});
 const result=await s.decrypt(Buffer.from('cipher'));assert.equal(result.status,'UNKNOWN');assert.equal(result.code,'DECRYPT_TIMEOUT');assert.ok(result.operationMs>=10);assert.ok(result.readinessMs>=0);
});
test('missing async backend never invokes synchronous fallback',async()=>{
 const {SecretService}=load();let calls=0;const s=new SecretService({isEncryptionAvailable:()=>{calls++;return true}});assert.equal((await s.ready()).code,'ASYNC_API_UNAVAILABLE');assert.equal(calls,0);
});
