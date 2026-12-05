import test from 'node:test';
import assert from 'node:assert/strict';
import {MCPOAuth} from '../desktop/mcp-oauth.mjs';
import {MCPService} from '../core/mcp.mjs';
import {oauthFixture} from './b040-oauth-fixture.mjs';
import {syntheticSecrets} from './b040-oauth-crypto.mjs';
for(const fault of ['bad-access','bad-refresh','bad-type','bad-expiry'])test('reject malformed token field '+fault+' without reflecting SDK errors',async()=>{
 const f=await oauthFixture(),oauth=new MCPOAuth({secrets:syntheticSecrets(),ca:f.ca,openAuthorization:f.browser});f.fault(fault);
 try{await assert.rejects(oauth.authorize('/synthetic',f.config),e=>{assert.equal(f.scan(e.message),false);return /^MCP_OAUTH_/.test(e.code)});assert.equal(f.deliveries.length,0)}finally{oauth.close();await f.close()}
});
for(const fault of ['reflect-refresh','reflect-old-access'])test('OAuth '+fault+' never reaches success receipt or caller result',async()=>{
 const f=await oauthFixture();let now=Date.now();const oauth=new MCPOAuth({secrets:syntheticSecrets(),ca:f.ca,openAuthorization:f.browser,now:()=>now}),journal=[];
 const service=new MCPService({current:()=>({active:true,contextEpoch:0,capabilityEpoch:0}),policy:()=>({mode:'autonomous',rules:[]}),trust:()=>true,approve:()=>true,journal:r=>journal.push(r),authorization:(p,c,o)=>oauth.authorization(p,c,o),validateResponse:(p,c,r)=>oauth.assertSafeResponse(p,c,r),tlsOptions:()=>({ca:f.ca})});
 try{
  const config=await oauth.authorize('/synthetic',f.config),c=await service.connect('/synthetic',config);now+=31000;await oauth.authorization('/synthetic',config);f.fault(fault);
  await assert.rejects(service.invoke('/synthetic',{connectionId:c.id,tool:'echo',args:{text:'public input'}},{runId:'reflected'}),e=>{assert.equal(f.scan(e.message),false);return e.code==='EFFECT_UNKNOWN'});
  assert.equal(f.deliveries.length,1);assert.equal(journal.some(r=>r.outcome==='succeeded'),false);assert.equal(journal.at(-1).outcome,'unknown');assert.equal(f.scan(journal),false);
 }finally{await service.close();oauth.close();await f.close()}
});
