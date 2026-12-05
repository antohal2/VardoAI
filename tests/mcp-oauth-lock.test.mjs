import test from 'node:test';
import assert from 'node:assert/strict';
import {MCPOAuth} from '../desktop/mcp-oauth.mjs';
import {oauthFixture} from './b040-oauth-fixture.mjs';
import {syntheticSecrets} from './b040-oauth-crypto.mjs';
for(const rejectedCaller of ['foreign','stale','busy'])test('three concurrent callers: only lock owner may unlock after '+rejectedCaller+' rejection',async()=>{
 const f=await oauthFixture();let hold=false,entered,release;const ready=new Promise(r=>entered=r),waiting=new Promise(r=>release=r),secrets=syntheticSecrets(),original=secrets.decrypt;secrets.decrypt=async b=>{if(hold){entered();await waiting}return original(b)};
 const oauth=new MCPOAuth({secrets,ca:f.ca,openAuthorization:f.browser});
 try{
  const c=await oauth.authorize('/synthetic',f.config);hold=true;const first=oauth.authorization('/synthetic',c);first.catch(()=>{});await ready;
  await assert.rejects(oauth.authorization(rejectedCaller==='foreign'?'/foreign':'/synthetic',c,{current:()=>rejectedCaller!=='stale'}),{code:rejectedCaller==='stale'?'STALE_SCOPE':'MCP_CREDENTIAL_DENIED'});
  let settled=false;const third=oauth.authorization('/synthetic',c).then(()=>{settled=true;return 'accepted'},e=>{settled=true;return e.code});
  await new Promise(r=>setImmediate(r));assert.equal(settled,true,'third must reject immediately rather than steal held owner lock');assert.equal(await third,'MCP_CREDENTIAL_DENIED');release();await first;
  hold=false;await oauth.authorization('/synthetic',c);
 }finally{release();oauth.close();await f.close()}
});
test('HTTP 204 revocation is acknowledged, not whole-session assurance; pending refresh outcome remains unknown',async()=>{
 const f=await oauthFixture();let now=Date.now();const oauth=new MCPOAuth({secrets:syntheticSecrets(),ca:f.ca,openAuthorization:f.browser,now:()=>now});
 try{
  let c=await oauth.authorize('/synthetic',f.config);f.fault('revoke-204');let r=await oauth.revoke('/synthetic',c.auth.credentialRef);assert.equal(r.remote,'acknowledged');assert.equal(r.local,'revoked');
  c=await oauth.authorize('/synthetic',f.config);now+=31000;let entered,release;const ready=new Promise(r=>entered=r),hold=new Promise(r=>release=r);f.holdToken(async()=>{entered();await hold});const pending=oauth.authorization('/synthetic',c);const rejected=assert.rejects(pending);await ready;r=await oauth.revoke('/synthetic',c.auth.credentialRef);release();await rejected;assert.equal(r.remote,'unknown');await assert.rejects(oauth.authorization('/synthetic',c),{code:'MCP_CREDENTIAL_DENIED'});
 }finally{oauth.close();await f.close()}
});
