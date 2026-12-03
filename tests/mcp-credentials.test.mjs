import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import credentials from '../desktop/mcp-credentials.cjs';
import secretModule from '../desktop/secrets.cjs';
const config={url:'http://127.0.0.1:1234/mcp',protocolVersion:'2025-11-25',auth:{type:'bearer'}};
test('credentials are encrypted, opaque, scoped to project endpoint revision and revoked across async decryption',async()=>{
 let encrypted,hold=false,release,ready;const waiting=new Promise(r=>ready=r),key=randomBytes(32);
 // Synthetic crypto backend is a unit dependency, NOT OS-backed evidence.
 const backend={isAsyncEncryptionAvailable:async()=>true,encryptStringAsync:async s=>{encrypted=Buffer.from(s).map((b,i)=>b^key[i%key.length]);return encrypted},decryptStringAsync:async b=>{if(hold){ready();await new Promise(r=>release=r)}return {result:b.map((x,i)=>x^key[i%key.length]).toString(),shouldReEncrypt:false}}};
 const store=new credentials.MCPCredentials(new secretModule.SecretService(backend)),token=randomBytes(32).toString('base64url');
 const ref=await store.importToken('/synthetic',config,token),bound={...config,auth:{type:'bearer',credentialRef:ref}};
 assert.equal(encrypted.includes(Buffer.from(token)),false);assert.equal(JSON.stringify(store).includes(token),false);assert.equal((await store.authorization('/synthetic',bound))==='Bearer '+token,true);
 for(const [p,c] of [['/other',bound],['/synthetic',{...bound,url:bound.url+'/other'}],['/synthetic',{...bound,protocolVersion:'2025-06-18'}]])await assert.rejects(store.authorization(p,c),{code:'MCP_CREDENTIAL_DENIED'});
 hold=true;const pending=store.authorization('/synthetic',bound);await waiting;store.revoke('/synthetic',ref);release();await assert.rejects(pending,{code:'MCP_CREDENTIAL_DENIED'});await assert.rejects(store.authorization('/synthetic',bound),{code:'MCP_CREDENTIAL_DENIED'});
});
test('close during pending OS encryption never resurrects a credential',async()=>{
 let release,ready;const pending=new Promise(r=>ready=r),blob=Buffer.from('synthetic ciphertext');
 const store=new credentials.MCPCredentials({encrypt:async()=>{ready();await new Promise(r=>release=r);return {status:'PASS',value:blob}}});
 const p=store.importToken('/synthetic',config,randomBytes(32).toString('base64url'));await pending;store.close();release();await assert.rejects(p,{code:'MCP_CREDENTIAL_DENIED'});assert.equal(blob.every(b=>b===0),true);
});
test('unavailable real secret prerequisite is not replaced with plaintext; injection and oversize rejected',async()=>{
 const store=new credentials.MCPCredentials(new secretModule.SecretService({isAsyncEncryptionAvailable:async()=>false,encryptStringAsync:async()=>{throw Error('not called')},decryptStringAsync:async()=>{throw Error('not called')}}));
 await assert.rejects(store.importToken('/synthetic',config,randomBytes(32).toString('base64url')),{code:'MCP_SECRET_BACKEND_UNAVAILABLE'});
 for(const token of ['x\r\nAuthorization: x','', 'x'.repeat(4097)])await assert.rejects(store.importToken('/synthetic',config,token),{code:'MCP_INVALID_CREDENTIAL'});
});
