// Test-only issuer + official SDK server. No user/account/mail data.
import https from 'node:https';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {z} from 'zod';
export async function oauthFixture(){
 const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/b040-oauth-cert-'));
 await fs.chmod(root,0o700);
 await fs.writeFile(path.join(root,'openssl.cnf'),'[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=VardoAI synthetic loopback\n[ext]\nsubjectAltName=IP:127.0.0.1\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,digitalSignature,keyEncipherment,keyCertSign\nextendedKeyUsage=serverAuth\n');
 execFileSync('/usr/bin/openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-keyout',path.join(root,'key.pem'),'-out',path.join(root,'cert.pem'),'-config',path.join(root,'openssl.cnf')],{stdio:'ignore'});
 const key=await fs.readFile(path.join(root,'key.pem')),ca=await fs.readFile(path.join(root,'cert.pem'));
 const codes=new Map(),access=new Set(),refresh=new Set(),pairs=new Map(),secrets=[],rows=[],deliveries=[];
 let origin,resource,fault=null,tokenHold=null;const fresh=()=>{const t=randomBytes(32).toString('base64url');secrets.push(t);return t};
 const endpoint=https.createServer({key,cert:ca},async(req,res)=>{try{
  const u=new URL(req.url,origin),send=(status,data,headers={})=>{res.writeHead(status,{'content-type':'application/json',...headers});res.end(JSON.stringify(data))};
  const row={path:u.pathname,method:req.method};rows.push(row);
  if(u.pathname.startsWith('/.well-known/oauth-protected-resource'))return send(200,{resource:fault==='resource'?origin+'/other':resource,authorization_servers:[fault==='issuer'?origin.replace(/:\d+$/,':1'):origin],scopes_supported:['echo']});
  if(u.pathname==='/.well-known/oauth-authorization-server')return send(200,{issuer:origin,authorization_endpoint:origin+'/authorize',token_endpoint:fault==='token-origin'?'https://127.0.0.1:1/token':origin+'/token',revocation_endpoint:origin+'/revoke',response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['none'],scopes_supported:['echo']});
  if(u.pathname==='/authorize'){
   const p=u.searchParams,redirect=new URL(p.get('redirect_uri'));row.pkce=p.get('code_challenge_method');row.resource=p.get('resource');
   if(p.get('client_id')!=='vardo-synthetic'||p.get('resource')!==resource||p.get('scope')!=='echo'||p.get('code_challenge_method')!=='S256'||redirect.protocol!=='http:'||redirect.hostname!=='127.0.0.1'||!redirect.pathname.startsWith('/oauth/'))return send(400,{error:'invalid_request'});
   const code=fresh();codes.set(code,{challenge:p.get('code_challenge'),redirect:redirect.href});redirect.searchParams.set('code',code);redirect.searchParams.set('state',fault==='state'?'wrong':p.get('state'));redirect.searchParams.set('iss',fault==='callback-issuer'?origin+'/other':origin);
   res.writeHead(302,{Location:redirect.href});res.end();return;
  }
  let raw='';for await(const b of req){raw+=b;if(raw.length>262144)throw Error('limit')}
  if(u.pathname==='/token'){
   const p=new URLSearchParams(raw);row.grant=p.get('grant_type');row.resource=p.get('resource');
   if(tokenHold){const hold=tokenHold;tokenHold=null;await hold()}
   if(p.get('resource')!==resource||p.get('client_id')!=='vardo-synthetic')return send(400,{error:'invalid_request'});
   if(row.grant==='authorization_code'){
    const c=codes.get(p.get('code'));codes.delete(p.get('code'));
    if(!c||p.get('redirect_uri')!==c.redirect||createHash('sha256').update(p.get('code_verifier')??'').digest('base64url')!==c.challenge)return send(400,{error:'invalid_grant'});
    row.pkceValidated=true;
   }else if(row.grant==='refresh_token'){
    if(!refresh.delete(p.get('refresh_token')))return send(400,{error:'invalid_grant'});row.rotationValidated=true;
   }else return send(400,{error:'unsupported_grant_type'});
   const a=fresh(),r=fresh();access.add(a);refresh.add(r);return send(200,{access_token:fault==='bad-access'?a+'\r\n':a,refresh_token:fault==='bad-refresh'?r+'\r\n':r,token_type:fault==='bad-type'?'Basic':'Bearer',expires_in:fault==='bad-expiry'?-1:30,scope:fault==='scope'?'echo extra':'echo'});
  }
  if(u.pathname==='/revoke'){const p=new URLSearchParams(raw);const removed=refresh.delete(p.get('token'))||access.delete(p.get('token'));row.revoked=removed;if(fault==='revoke-204'){res.writeHead(204);res.end();return}return send(200,{})}
  if(u.pathname!=='/mcp')return send(404,{});
  const token=(req.headers.authorization??'').replace(/^Bearer /,''),authenticated=access.has(token);row.authenticated=authenticated;
  if(!authenticated)return send(401,{}, {'www-authenticate':`Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`});
  const body=raw?JSON.parse(raw):undefined;row.rpc=body?.method;
  let pair=pairs.get(req.headers['mcp-session-id']);
  if(body?.method==='initialize'){
   const server=new McpServer({name:'b040-oauth-synthetic-sdk',version:'1.0.0'});
   server.registerTool('echo',{inputSchema:z.object({text:z.string().max(100)}),outputSchema:z.object({text:z.string()})},async args=>{deliveries.push({name:'echo',arguments:args});const output=fault==='reflect-refresh'?{text:secrets.at(-1)}:fault==='reflect-old-access'?{text:secrets[1]}:args;return {content:[{type:'text',text:JSON.stringify(output)}],structuredContent:output}});
   const transport=new StreamableHTTPServerTransport({sessionIdGenerator:()=>randomUUID(),enableJsonResponse:true});pair={server,transport};await server.connect(transport);await transport.handleRequest(req,res,body);pairs.set(transport.sessionId,pair);return;
  }
  if(!pair)return send(404,{});return await pair.transport.handleRequest(req,res,body);
 }catch{if(!res.headersSent)res.writeHead(500);res.end()}});
 await new Promise(r=>endpoint.listen(0,'127.0.0.1',r));origin=`https://127.0.0.1:${endpoint.address().port}`;resource=origin+'/mcp';
 const browser=async url=>{
  const location=await new Promise((resolve,reject)=>{const r=https.get(url,{ca,rejectUnauthorized:true},res=>{res.resume();resolve(res.headers.location)});r.on('error',reject)});
  if(!location)throw Error('fixture authorization rejected');
  // Exact received browser redirect, not logged or returned to the renderer.
  await new Promise((resolve,reject)=>{http.get(location,res=>{res.resume();res.on('end',resolve)}).on('error',reject)});
 };
 return {ca,origin,url:resource,rows,deliveries,browser,config:{transport:'http',url:resource,protocolVersion:'2025-11-25',auth:{type:'oauth',credentialRef:'pending',issuer:origin,clientId:'vardo-synthetic',scope:'echo'}},fault(value){fault=value},holdToken(fn){tokenHold=fn},expireAccess(){access.clear()},scan(value){const data=Buffer.from(typeof value==='string'?value:JSON.stringify(value));return secrets.some(s=>['utf8','utf16le','base64','hex'].some(enc=>data.includes(['utf8','utf16le'].includes(enc)?Buffer.from(s,enc):Buffer.from(Buffer.from(s).toString(enc)))))},async close(){for(const p of pairs.values())await p.server.close();endpoint.closeAllConnections();await new Promise(r=>endpoint.close(r));await fs.rm(root,{recursive:true,force:true})}};
}
