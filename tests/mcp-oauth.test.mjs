import test from 'node:test';
import assert from 'node:assert/strict';
import {validateMCPConnection,MCPService} from '../core/mcp.mjs';
import {oauthFixture} from './b040-oauth-fixture.mjs';
import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
const oauthModule=await import('../desktop/mcp-oauth.mjs').catch(()=>({}));
function syntheticSecrets(){const key=randomBytes(32);return {async encrypt(s){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv),body=Buffer.concat([c.update(s,'utf8'),c.final()]);return {status:'PASS',value:Buffer.concat([iv,c.getAuthTag(),body])}},async decrypt(b){const d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAuthTag(b.subarray(12,28));return {status:'PASS',value:{result:Buffer.concat([d.update(b.subarray(28)),d.final()]).toString()}}}}}
const oauthConfig={transport:'http',url:'https://127.0.0.1:4443/mcp',protocolVersion:'2025-11-25',auth:{type:'oauth',credentialRef:'pending',issuer:'https://127.0.0.1:4443',clientId:'vardo-synthetic',scope:'echo'}};
test('bounded OAuth accepts pinned HTTPS public-client configuration, not TLS controls, plaintext or alternate issuer',()=>{
 assert.deepEqual(validateMCPConnection(oauthConfig),oauthConfig);
 for(const c of [{...oauthConfig,url:'http://127.0.0.1:4443/mcp'},{...oauthConfig,ca:'untrusted renderer value'},{...oauthConfig,auth:{...oauthConfig.auth,issuer:'https://127.0.0.1:4444'}},{...oauthConfig,auth:{...oauthConfig.auth,redirectUri:'http://127.0.0.1:1/other'}},{...oauthConfig,allowInsecureLoopback:true}])assert.throws(()=>validateMCPConnection(c));
});
test('official SDK discovery, S256 exchange, encrypted scoped refs, rotation and server revocation over validated HTTPS',async()=>{
 assert.equal(typeof oauthModule.MCPOAuth,'function','OAuth implementation is missing');
 const f=await oauthFixture();let clock=Date.now();
 const auth=new oauthModule.MCPOAuth({secrets:syntheticSecrets(),ca:f.ca,openAuthorization:f.browser,now:()=>clock});
 try{
  const config=await auth.authorize('/synthetic',f.config,{current:()=>true});
  assert.notEqual(config.auth.credentialRef,'pending');assert.equal(f.rows.some(r=>r.pkceValidated),true);
  assert.equal((await auth.authorization('/synthetic',config)).startsWith('Bearer '),true);
  for(const [p,c] of [['/other',config],['/synthetic',{...config,auth:{...config.auth,scope:'extra'}}],['/synthetic',{...config,url:config.url+'/other'}]])await assert.rejects(auth.authorization(p,c),{code:'MCP_CREDENTIAL_DENIED'});
  clock+=31000;await auth.authorization('/synthetic',config);assert.equal(f.rows.filter(r=>r.rotationValidated).length,1);
  assert.equal(f.scan({config,auth,rows:f.rows}),false);
  const revoked=await auth.revoke('/synthetic',config.auth.credentialRef);assert.equal(revoked.remote,'acknowledged');
  await assert.rejects(auth.authorization('/synthetic',config),{code:'MCP_CREDENTIAL_DENIED'});
 }finally{auth.close();await f.close()}
});
test('TLS uses explicit per-instance CA and rejects unknown certificates without changing global trust',async()=>{
 assert.equal(typeof oauthModule.MCPOAuth,'function','OAuth implementation is missing');
 const f=await oauthFixture();const auth=new oauthModule.MCPOAuth({secrets:syntheticSecrets(),openAuthorization:f.browser});
 try{await assert.rejects(auth.authorize('/synthetic',f.config,{current:()=>true}),{code:'MCP_OAUTH_TLS_OR_NETWORK'});assert.equal(f.rows.length,0)}finally{auth.close();await f.close()}
});
for(const fault of ['resource','issuer','token-origin','state','callback-issuer','scope'])test('OAuth rejects '+fault+' mismatch without credential registration',async()=>{
 assert.equal(typeof oauthModule.MCPOAuth,'function','OAuth implementation is missing');
 const f=await oauthFixture();const auth=new oauthModule.MCPOAuth({secrets:syntheticSecrets(),ca:f.ca,openAuthorization:f.browser});f.fault(fault);
 try{await assert.rejects(auth.authorize('/synthetic',f.config,{current:()=>true}));assert.equal(f.deliveries.length,0);if(['resource','issuer','token-origin','state','callback-issuer'].includes(fault))assert.equal(f.rows.filter(r=>r.path==='/token').length,0)}finally{auth.close();await f.close()}
});
test('cancellation and project epoch change during token exchange never publish a ref',async()=>{
 assert.equal(typeof oauthModule.MCPOAuth,'function','OAuth implementation is missing');
 for(const mode of ['abort','stale']){
  const f=await oauthFixture(),ac=new AbortController();let current=true,entered,release;const ready=new Promise(r=>entered=r),held=new Promise(r=>release=r);f.holdToken(async()=>{entered();await held});
  const auth=new oauthModule.MCPOAuth({secrets:syntheticSecrets(),ca:f.ca,openAuthorization:f.browser});
  try{const p=auth.authorize('/synthetic',f.config,{signal:ac.signal,current:()=>current});await ready;if(mode==='abort')ac.abort();else current=false;release();await assert.rejects(p,{code:mode==='abort'?'CANCELLED':'STALE_SCOPE'});assert.equal(f.scan(auth),false)}finally{release();auth.close();await f.close()}
 }
});
test('OAuth HTTPS is delivered through unchanged Core ask/deny/revoke guards to real SDK server',async()=>{
 const f=await oauthFixture();const auth=new oauthModule.MCPOAuth({secrets:syntheticSecrets(),ca:f.ca,openAuthorization:f.browser});let allow=false,held=false,release,ready;const waiting=new Promise(r=>ready=r),journal=[];
 const service=new MCPService({current:()=>({active:true,contextEpoch:0,capabilityEpoch:0}),policy:()=>({mode:'confirm',rules:[]}),trust:()=>true,approve:async()=>{if(held){ready();return new Promise(r=>release=r)}return allow},journal:r=>journal.push(r),authorization:(p,c,o)=>auth.authorization(p,c,o),tlsOptions:()=>({ca:f.ca})});
 try{
  const config=await auth.authorize('/synthetic',f.config,{current:()=>true}),c=await service.connect('/synthetic',config);
  await assert.rejects(service.invoke('/synthetic',{connectionId:c.id,tool:'echo',args:{text:'denied'}},{runId:'deny'}),{code:'APPROVAL_DENIED'});assert.equal(f.deliveries.length,0);
  allow=true;const result=await service.invoke('/synthetic',{connectionId:c.id,tool:'echo',args:{text:'synthetic HTTPS'}},{runId:'allow'});assert.deepEqual(result.structuredContent,{text:'synthetic HTTPS'});assert.equal(f.deliveries.length,1);
  held=true;const pending=service.invoke('/synthetic',{connectionId:c.id,tool:'echo',args:{text:'revoked'}},{runId:'revoke'});await waiting;const rejected=assert.rejects(pending);const revocation=auth.revoke('/synthetic',config.auth.credentialRef);service.revokeCredential('/synthetic',config.auth.credentialRef);release(true);await revocation;await rejected;assert.equal(f.deliveries.length,1);assert.equal(journal.filter(r=>r.runId==='revoke'&&r.outcome==='cancelled_before_dispatch').length,1);assert.equal(f.scan({journal,config,result,rows:f.rows}),false);
 }finally{release?.(false);await service.close();auth.close();await f.close()}
});
test('revocation while SDK refresh is in flight cannot resurrect credential or dispatch MCP',async()=>{
 const f=await oauthFixture();let clock=Date.now(),entered,release;const ready=new Promise(r=>entered=r),held=new Promise(r=>release=r);
 const auth=new oauthModule.MCPOAuth({secrets:syntheticSecrets(),ca:f.ca,openAuthorization:f.browser,now:()=>clock});
 try{const c=await auth.authorize('/synthetic',f.config);clock+=31000;f.holdToken(async()=>{entered();await held});const pending=auth.authorization('/synthetic',c);await ready;const rejected=assert.rejects(pending,{code:'CANCELLED'});const revocation=auth.revoke('/synthetic',c.auth.credentialRef);release();await revocation;await rejected;await assert.rejects(auth.authorization('/synthetic',c),{code:'MCP_CREDENTIAL_DENIED'});assert.equal(f.deliveries.length,0)}finally{release?.();auth.close();await f.close()}
});
