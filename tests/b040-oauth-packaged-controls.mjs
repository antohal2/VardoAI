// Main-component controls imported from exact packaged ASAR, real native crypto.
// This complements, not replaces, sender-gated UI tests. No model or MCP calls.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {_electron} from 'playwright-core';
import {cleanupSyntheticSecret} from './secret-isolated-launch.mjs';
const build=JSON.parse(await fs.readFile(process.argv[2],'utf8')),out=path.resolve(process.argv[3]);await fs.mkdir(out,{recursive:false});const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/b040-oauth-controls-'));let app,result;
try{
 app=await _electron.launch({executablePath:path.join(build.app,'Contents/MacOS/VardoAI'),args:['--user-data-dir='+path.join(root,'profile')],timeout:30000});
 result=await app.evaluate(async({app,safeStorage},expected)=>{
  const assert=process.getBuiltinModule('node:assert/strict'),fs=process.getBuiltinModule('node:fs'),crypto=process.getBuiltinModule('node:crypto'),url=process.getBuiltinModule('node:url'),module=process.getBuiltinModule('node:module');
  for(let n=0;n<100&&!globalThis.__oauthQA?.fixture;n++)await new Promise(r=>setTimeout(r,50));const f=globalThis.__oauthQA.fixture;assert.ok(f);assert.equal(app.getName(),expected.namespace);assert.equal(globalThis.__secretIsolation.beforeReady,true);
  assert.equal(crypto.createHash('sha256').update(module.createRequire(app.getAppPath()+'/package.json')('original-fs').readFileSync(app.getAppPath())).digest('hex'),expected.archiveSHA256);
  let nativeEncrypt=0,nativeDecrypt=0;const encrypt=safeStorage.encryptStringAsync,decrypt=safeStorage.decryptStringAsync;safeStorage.encryptStringAsync=async s=>{nativeEncrypt++;return encrypt.call(safeStorage,s)};safeStorage.decryptStringAsync=async b=>{nativeDecrypt++;return decrypt.call(safeStorage,b)};
  for(const name of ['encryptString','decryptString'])safeStorage[name]=()=>{throw Error('SYNC_FALLBACK_FORBIDDEN')};
  const require=module.createRequire(app.getAppPath()+'/package.json'),{MCPOAuth}=require('./desktop/mcp-oauth.mjs'),secrets=require('./desktop/secrets.cjs').getSecretService();assert.equal((await secrets.ready()).status,'PASS');
  const controls=[];
  for(const mode of ['foreign','stale','busy']){
   let hold=false,entered,release;const ready=new Promise(r=>entered=r),waiting=new Promise(r=>release=r),wrapped={encrypt:s=>secrets.encrypt(s),decrypt:async b=>{if(hold){entered();await waiting}return secrets.decrypt(b)}};
   const oauth=new MCPOAuth({secrets:wrapped,ca:f.ca,openAuthorization:f.browser});let first;
   try{
    const c=await oauth.authorize('/synthetic',f.config);hold=true;first=oauth.authorization('/synthetic',c);first.catch(()=>{});await ready;
    await assert.rejects(oauth.authorization(mode==='foreign'?'/foreign':'/synthetic',c,{current:()=>mode!=='stale'}),{code:mode==='stale'?'STALE_SCOPE':'MCP_CREDENTIAL_DENIED'});
    let settled=false;const third=oauth.authorization('/synthetic',c).then(()=>{settled=true;return 'unexpected'},e=>{settled=true;return e.code});await new Promise(r=>setImmediate(r));assert.equal(settled,true);assert.equal(await third,'MCP_CREDENTIAL_DENIED');release();await first;hold=false;await oauth.authorization('/synthetic',c);await oauth.revoke('/synthetic',c.auth.credentialRef);controls.push({name:'three-callers-'+mode,status:'PASS',thirdRejectedBeforeOwnerReleased:true});
   }finally{release();await first?.catch(()=>{});oauth.close()}
  }
  let now=Date.now();const oauth=new MCPOAuth({secrets,ca:f.ca,openAuthorization:f.browser,now:()=>now});
  try{
   f.fault('revoke-204');let c=await oauth.authorize('/synthetic',f.config);let r=await oauth.revoke('/synthetic',c.auth.credentialRef);assert.equal(r.remote,'acknowledged');controls.push({name:'204-revocation',status:'PASS',...r});
   c=await oauth.authorize('/synthetic',f.config);now+=31000;let entered,release;const ready=new Promise(r=>entered=r),hold=new Promise(r=>release=r);f.holdToken(async()=>{entered();await hold});const pending=oauth.authorization('/synthetic',c),rejected=assert.rejects(pending);await ready;r=await oauth.revoke('/synthetic',c.auth.credentialRef);release();await rejected;assert.equal(r.remote,'unknown');await assert.rejects(oauth.authorization('/synthetic',c),{code:'MCP_CREDENTIAL_DENIED'});controls.push({name:'revoke-inflight-refresh',status:'PASS',...r});f.fault(null);
   for(const fault of ['bad-access','bad-refresh','bad-type','bad-expiry']){f.fault(fault);await assert.rejects(oauth.authorize('/synthetic',f.config),e=>{assert.equal(f.scan(e.message),false);return /^MCP_OAUTH_/.test(e.code)});controls.push({name:fault,status:'PASS',secretInError:false})}f.fault(null);
  }finally{oauth.close()}
  const untrusted=new MCPOAuth({secrets,openAuthorization:f.browser}),before=f.rows.length;try{await assert.rejects(untrusted.authorize('/synthetic',f.config),{code:'MCP_OAUTH_TLS_OR_NETWORK'});assert.equal(f.rows.length,before);controls.push({name:'default-TLS-untrusted-cert',status:'PASS',requests:0})}finally{untrusted.close()}
  assert.equal(f.deliveries.length,0);assert.equal(f.scan(controls),false);assert.ok(nativeEncrypt>0);assert.ok(nativeDecrypt>0);
  return {status:'PASS_PACKAGED_NATIVE_OAUTH_CONTROLS',archiveSHA256:expected.archiveSHA256,scope:'Real packaged main component + real async OS crypto + official SDK; not IPC/LM',controls,nativeEncrypt,nativeDecrypt,handlerDeliveries:0,secretMatches:0};
 },build);
}finally{if(app){await app.evaluate(async()=>globalThis.__oauthQA?.fixture.close()).catch(()=>{});await app.close()}const cleanup=cleanupSyntheticSecret(build.namespace);assert.equal(cleanup.status,'ABSENT_VERIFIED');if(result){result.cleanup=cleanup;await fs.writeFile(path.join(out,'controls.json'),JSON.stringify(result,null,2),{flag:'wx'})}}
console.log(JSON.stringify(result));
