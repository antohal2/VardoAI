// Main-only bounded OAuth public-client flow. Official SDK primitives; no automatic
// action replay or dynamic registration. TLS test CA is a host dependency, never IPC.
import https from 'node:https';
import http from 'node:http';
import {randomBytes,randomUUID} from 'node:crypto';
import {discoverOAuthProtectedResourceMetadata,discoverAuthorizationServerMetadata,startAuthorization,exchangeAuthorization,refreshAuthorization} from '@modelcontextprotocol/sdk/client/auth.js';
import {validateMCPConnection} from '../core/mcp.mjs';
const fail=code=>Object.assign(Error(code),{code});
const check=(v,code)=>{if(!v)throw fail(code)};
const token=v=>typeof v==='string'&&v.length>=16&&v.length<=4096&&/^[A-Za-z0-9._~+\/-]+=*$/.test(v);
const binding=c=>JSON.stringify([c.url,c.protocolVersion,c.auth.issuer,c.auth.clientId,c.auth.scope]);
const safeError=e=>e?.code&&['CANCELLED','STALE_SCOPE','MCP_CREDENTIAL_DENIED','MCP_SECRET_BACKEND_UNAVAILABLE','MCP_OAUTH_TLS_OR_NETWORK','MCP_OAUTH_TIMEOUT','MCP_OAUTH_REDIRECT_DENIED','MCP_OAUTH_BINDING','MCP_OAUTH_CALLBACK','MCP_OAUTH_TOKENS','MCP_SECRET_REFLECTION','MCP_CREDENTIAL_LIMIT','INVALID_CONNECTION','INVALID_ENDPOINT','UNSUPPORTED_PROTOCOL'].includes(e.code)?e:fail('MCP_OAUTH_FAILED');
function pinnedURL(value,origin){let u;try{u=new URL(value)}catch{throw fail('MCP_OAUTH_BINDING')}check(u.origin===origin&&u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash,'MCP_OAUTH_BINDING');return u}
// Deliberately buffers only bounded JSON bodies. No proxy/env/global trust hooks.
export function oauthFetch({origin,ca,signal,current=()=>true}){
 return async(input,init={})=>{
  const u=pinnedURL(String(input),origin);check(!signal?.aborted&&!init.signal?.aborted,'CANCELLED');check(current(),'STALE_SCOPE');
  const combined=AbortSignal.any([signal,init.signal].filter(Boolean));
  return new Promise((resolve,reject)=>{
   let done=false,total=0;const chunks=[];
   const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);combined.removeEventListener('abort',abort);req.destroy();error?reject(error):resolve(value)};
   const req=https.request(u,{method:init.method??'GET',headers:Object.fromEntries(new Headers(init.headers)),agent:false,rejectUnauthorized:true,...(ca?{ca}:{})},res=>{
    if(res.statusCode>=300&&res.statusCode<400)return finish(fail('MCP_OAUTH_REDIRECT_DENIED'));
    res.on('data',b=>{total+=b.length;if(total>262144)return finish(fail('MCP_OAUTH_BINDING'));chunks.push(b)});
    res.on('end',()=>{try{check(!combined.aborted,'CANCELLED');check(current(),'STALE_SCOPE');finish(null,new Response([204,205].includes(res.statusCode)?null:Buffer.concat(chunks),{status:res.statusCode,headers:res.headers}))}catch(e){finish(e)}});
    res.on('error',()=>finish(fail('MCP_OAUTH_TLS_OR_NETWORK')));res.on('aborted',()=>finish(fail('MCP_OAUTH_TLS_OR_NETWORK')));
   });
   const abort=()=>finish(fail('CANCELLED')),timer=setTimeout(()=>finish(fail('MCP_OAUTH_TIMEOUT')),5000);
   combined.addEventListener('abort',abort,{once:true});req.on('error',()=>finish(fail('MCP_OAUTH_TLS_OR_NETWORK')));
   try{check(!combined.aborted,'CANCELLED');check(current(),'STALE_SCOPE');req.end(init.body?.toString())}catch(e){finish(e)}
  });
 };
}
async function callbackReceiver({state,issuer,signal}){
 let resolve,reject,timer,settled=false,redirect;
 const result=new Promise((a,b)=>{resolve=a;reject=b});result.catch(()=>{});
 const settle=(error,code)=>{if(settled)return;settled=true;error?reject(error):resolve(code)};
 const endpoint=http.createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'none'");res.setHeader('Connection','close');
  try{
   check(req.method==='GET'&&req.url.length<=8192&&req.headers.host===new URL(redirect).host,'MCP_OAUTH_CALLBACK');const u=new URL(req.url,redirect);
   check(u.origin===new URL(redirect).origin&&u.pathname===new URL(redirect).pathname,'MCP_OAUTH_CALLBACK');
   check([...u.searchParams.keys()].every(k=>['code','state','iss','error'].includes(k))&&[...u.searchParams.keys()].every(k=>u.searchParams.getAll(k).length===1)&&u.searchParams.get('state')===state&&u.searchParams.get('iss')===issuer&&!u.searchParams.has('error')&&token(u.searchParams.get('code')),'MCP_OAUTH_CALLBACK');
   res.writeHead(200,{'content-type':'text/plain'});res.end('Authorization received. You may close this window.');settle(null,u.searchParams.get('code'));
  }catch(e){res.writeHead(400,{'content-type':'text/plain'});res.end('Authorization rejected.');settle(fail('MCP_OAUTH_CALLBACK'))}
 });
 const abort=()=>settle(fail('CANCELLED'));
 signal.addEventListener('abort',abort,{once:true});
 try{
  await new Promise((r,j)=>{endpoint.once('error',j);endpoint.listen(0,'127.0.0.1',r)});
  redirect=`http://127.0.0.1:${endpoint.address().port}/oauth/${randomBytes(24).toString('base64url')}`;
  timer=setTimeout(()=>settle(fail('MCP_OAUTH_TIMEOUT')),60000);if(signal.aborted)abort();
  return {redirect,result,async close(){clearTimeout(timer);signal.removeEventListener('abort',abort);settle(fail('CANCELLED'));endpoint.closeAllConnections();await new Promise(r=>endpoint.close(r))}};
 }catch(e){signal.removeEventListener('abort',abort);endpoint.close();throw e}
}
export class MCPOAuth{
 #secrets;#ca;#open;#now;#entries=new Map();#pending=new Set();#closed=false;
 constructor({secrets,ca,openAuthorization,now=Date.now}){this.#secrets=secrets;this.#ca=ca;this.#open=openAuthorization;this.#now=now}
 async #encrypt(tokens,config,current){
  check(token(tokens.access_token)&&(!tokens.refresh_token||token(tokens.refresh_token))&&tokens.token_type.toLowerCase()==='bearer'&&Number.isFinite(tokens.expires_in)&&tokens.expires_in>0&&tokens.expires_in<=86400&&(!tokens.scope||tokens.scope.split(' ').every(s=>config.auth.scope.split(' ').includes(s))),'MCP_OAUTH_TOKENS');
  const value={access_token:tokens.access_token,refresh_token:tokens.refresh_token,token_type:tokens.token_type,scope:tokens.scope,issuer:config.auth.issuer,expiresAt:this.#now()+tokens.expires_in*1000};
  const encrypted=await this.#secrets.encrypt(JSON.stringify(value));check(encrypted.status==='PASS'&&Buffer.isBuffer(encrypted.value),'MCP_SECRET_BACKEND_UNAVAILABLE');
  try{current();return encrypted.value}catch(e){encrypted.value.fill(0);throw e}
 }
 async #decrypt(ciphertext){const r=await this.#secrets.decrypt(ciphertext);check(r.status==='PASS'&&typeof r.value?.result==='string','MCP_SECRET_BACKEND_UNAVAILABLE');try{return JSON.parse(r.value.result)}catch{throw fail('MCP_SECRET_BACKEND_UNAVAILABLE')}}
 async authorize(project,input,{signal,current=()=>true}={}){
  const config=validateMCPConnection(input);check(config.auth?.type==='oauth'&&typeof project==='string'&&project.startsWith('/'),'INVALID_CONNECTION');check(!this.#closed,'MCP_CREDENTIAL_DENIED');check(this.#entries.size+this.#pending.size<8,'MCP_CREDENTIAL_LIMIT');
  const ac=new AbortController(),abort=()=>ac.abort();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)ac.abort();this.#pending.add(ac);let receiver,ciphertext;
  const fresh=()=>{check(!ac.signal.aborted,'CANCELLED');check(!this.#closed,'MCP_CREDENTIAL_DENIED');check(current(),'STALE_SCOPE')};
  try{
   fresh();const issuer=config.auth.issuer,fetchFn=oauthFetch({origin:issuer,ca:this.#ca,signal:ac.signal,current:()=>{fresh();return true}});
   const resource=await discoverOAuthProtectedResourceMetadata(config.url,{},fetchFn);fresh();
   check(resource.resource===config.url&&resource.authorization_servers?.length===1&&resource.authorization_servers[0]===issuer,'MCP_OAUTH_BINDING');
   const metadata=await discoverAuthorizationServerMetadata(issuer,{fetchFn});fresh();
   check(metadata?.issuer===issuer&&metadata.code_challenge_methods_supported?.includes('S256')&&metadata.token_endpoint_auth_methods_supported?.includes('none'),'MCP_OAUTH_BINDING');
   for(const k of ['authorization_endpoint','token_endpoint','revocation_endpoint'])pinnedURL(metadata[k],issuer);
   const state=randomBytes(32).toString('base64url');receiver=await callbackReceiver({state,issuer,signal:ac.signal});fresh();
   const {authorizationUrl,codeVerifier}=await startAuthorization(issuer,{metadata,clientInformation:{client_id:config.auth.clientId},redirectUrl:receiver.redirect,scope:config.auth.scope,state,resource:config.url});fresh();
   check(authorizationUrl.origin===issuer&&authorizationUrl.searchParams.get('redirect_uri')===receiver.redirect,'MCP_OAUTH_BINDING');
   const codePromise=receiver.result;
   const opened=Promise.resolve().then(()=>{fresh();return this.#open(authorizationUrl.href)});
   const authorizationCode=await Promise.race([codePromise,opened.then(()=>codePromise)]);fresh();await receiver.close();receiver=null;
   const tokens=await exchangeAuthorization(issuer,{metadata,clientInformation:{client_id:config.auth.clientId},authorizationCode,codeVerifier,redirectUri:authorizationUrl.searchParams.get('redirect_uri'),resource:config.url,fetchFn});fresh();
   ciphertext=await this.#encrypt(tokens,config,fresh);fresh();check(this.#entries.size<8,'MCP_CREDENTIAL_LIMIT');const ref=randomUUID();
   this.#entries.set(ref,{project,binding:binding(config),config,metadata,ciphertext,history:[],ac:new AbortController(),busy:false});ciphertext=null;
   return {...config,auth:{...config.auth,credentialRef:ref}};
  }catch(e){throw safeError(e)}finally{ciphertext?.fill(0);await receiver?.close();this.#pending.delete(ac);signal?.removeEventListener('abort',abort)}
 }
 async authorization(project,config,{signal,current=()=>true}={}){
  const ref=config.auth?.credentialRef,e=this.#entries.get(ref);let ownsLock=false;
  const fresh=()=>{check(!this.#closed&&e&&this.#entries.get(ref)===e&&e.project===project&&e.binding===binding(config),'MCP_CREDENTIAL_DENIED');check(!signal?.aborted&&!e.ac.signal.aborted,'CANCELLED');check(current(),'STALE_SCOPE')};
  try{
   fresh();check(!e.busy,'MCP_CREDENTIAL_DENIED');e.busy=true;ownsLock=true;let tokens=await this.#decrypt(e.ciphertext);fresh();check(tokens.issuer===config.auth.issuer,'MCP_CREDENTIAL_DENIED');
   if(tokens.expiresAt<=this.#now()+5000){
    check(token(tokens.refresh_token)&&e.history.length<16,'MCP_CREDENTIAL_DENIED');
    const fetchFn=oauthFetch({origin:config.auth.issuer,ca:this.#ca,signal:AbortSignal.any([signal,e.ac.signal].filter(Boolean)),current:()=>{fresh();return true}});
    tokens=await refreshAuthorization(config.auth.issuer,{metadata:e.metadata,clientInformation:{client_id:config.auth.clientId},refreshToken:tokens.refresh_token,resource:config.url,fetchFn});fresh();
    const ciphertext=await this.#encrypt(tokens,config,fresh);fresh();e.history.push(e.ciphertext);e.ciphertext=ciphertext;
   }
   fresh();check(token(tokens.access_token),'MCP_SECRET_BACKEND_UNAVAILABLE');return 'Bearer '+tokens.access_token;
  }catch(error){throw safeError(error)}finally{if(ownsLock)e.busy=false}
 }
 async revoke(project,ref){
  const e=this.#entries.get(ref);check(e&&e.project===project,'MCP_CREDENTIAL_DENIED');const inFlight=e.busy;this.#entries.delete(ref);e.ac.abort();const copy=Buffer.from(e.ciphertext);e.ciphertext.fill(0);for(const old of e.history)old.fill(0);
  try{
   const tokens=await this.#decrypt(copy),fetchFn=oauthFetch({origin:e.config.auth.issuer,ca:this.#ca});
   for(const [kind,value] of [['refresh_token',tokens.refresh_token],['access_token',tokens.access_token]])if(value){const response=await fetchFn(e.metadata.revocation_endpoint,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:value,token_type_hint:kind,client_id:e.config.auth.clientId})});check(response.ok,'MCP_OAUTH_FAILED')}
   return {local:'revoked',remote:inFlight?'unknown':'acknowledged'};
  }catch{return {local:'revoked',remote:'unknown'}}finally{copy.fill(0)}
 }
 async assertSafeResponse(project,config,response){
  const ref=config.auth?.credentialRef,e=this.#entries.get(ref);
  const fresh=()=>check(e&&this.#entries.get(ref)===e&&e.project===project&&e.binding===binding(config),'MCP_CREDENTIAL_DENIED');
  fresh();const data=JSON.stringify(response);
  for(const ciphertext of [e.ciphertext,...e.history]){
   const tokens=await this.#decrypt(ciphertext);fresh();
   for(const secret of [tokens.access_token,tokens.refresh_token].filter(Boolean))for(const value of [secret,Buffer.from(secret).toString('base64'),Buffer.from(secret).toString('hex')])check(!data.includes(value),'MCP_SECRET_REFLECTION');
  }
  fresh();
 }
 has(project,ref){return !this.#closed&&this.#entries.get(ref)?.project===project}
 close(){this.#closed=true;for(const ac of this.#pending)ac.abort();for(const e of this.#entries.values()){e.ac.abort();e.ciphertext.fill(0);for(const old of e.history)old.fill(0)}this.#entries.clear()}
}
