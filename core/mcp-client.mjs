// Bounded legacy MCP tools client. Not an SDK-wide or modern-era implementation.
import {spawn} from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import {StringDecoder} from 'node:string_decoder';
import {randomUUID} from 'node:crypto';
import {bounded,check,fail,object,text} from '../sdk/protocol.mjs';
export const MCP_LIMITS=Object.freeze({bytes:262144,pages:16,tools:100,timeoutMs:5000,connections:8});
const parse=s=>{check(Buffer.byteLength(s)<=MCP_LIMITS.bytes,'MCP_MESSAGE_LIMIT');let m;try{m=JSON.parse(s)}catch{throw fail('MCP_INVALID_JSON')}bounded(m);check(object(m)&&m.jsonrpc==='2.0','MCP_INVALID_MESSAGE');return m};
function response(m,id){check(m.id===id&&!('method'in m)&&(('result'in m)!==('error'in m)),'MCP_INVALID_RESPONSE');if('error'in m){check(object(m.error)&&Number.isSafeInteger(m.error.code)&&typeof m.error.message==='string','MCP_INVALID_RESPONSE');throw Object.assign(fail('MCP_RPC_ERROR'),{rpcCode:m.error.code})}check(object(m.result),'MCP_INVALID_RESPONSE');return m.result}
export class MCPClient{
 #authorization;#guard;#authorizing=0;
 constructor(config,{changed=()=>{},authorization,guard=()=>{},tlsOptions,validateResponse}={}){this.config=config;this.validateResponse=validateResponse;this.tlsOptions=tlsOptions?.ca?{ca:tlsOptions.ca}:{};this.changed=changed;this.#authorization=authorization;this.#guard=guard;this.pending=new Map();this.controllers=new Set();this.closed=false;this.session=null;this.version=null;this.events=0;}
 async start(){
  if(this.config.transport==='stdio'){
   this.child=spawn(this.config.command,this.config.args,{cwd:this.config.cwd,env:{PATH:'/usr/bin:/bin',LANG:'C'},shell:false,detached:true,stdio:['pipe','pipe','pipe']});
   this.child.stdin.on('error',()=>this.break(fail('MCP_PIPE_CLOSED')));this.child.on('error',()=>this.break(fail('MCP_SPAWN_FAILED')));this.child.on('exit',()=>this.break(fail('MCP_PROCESS_EXIT')));
   // stderr is drained/discarded, never protocol or authorization input.
   this.child.stderr.resume();let buffer='',decoder=new StringDecoder('utf8');
   this.child.stdout.on('data',data=>{try{buffer+=decoder.write(data);check(Buffer.byteLength(buffer)<=MCP_LIMITS.bytes,'MCP_MESSAGE_LIMIT');let n;while((n=buffer.indexOf('\n'))!==-1){const line=buffer.slice(0,n);buffer=buffer.slice(n+1);this.incoming(parse(line));}}catch(e){this.break(e);void this.close()}});
  }
  const init=await this.request('initialize',{protocolVersion:this.config.protocolVersion,capabilities:{},clientInfo:{name:'VardoAI',version:'0.1.0'}});
  check(init.protocolVersion===this.config.protocolVersion,'UNSUPPORTED_PROTOCOL');check(object(init.capabilities)&&object(init.capabilities.tools)&&object(init.serverInfo)&&text(init.serverInfo.name)&&text(init.serverInfo.version),'MCP_INVALID_INITIALIZE');
  this.version=init.protocolVersion;this.serverInfo={name:init.serverInfo.name,version:init.serverInfo.version};await this.notify('notifications/initialized');return this;
 }
 incoming(m){
  check(++this.events<=4096,'MCP_EVENT_LIMIT');
  if('method'in m){check(typeof m.method==='string'&&!('result'in m)&&!('error'in m),'MCP_INVALID_MESSAGE');
   if('id'in m){check(this.config.transport==='stdio'||this.controllers.size+this.#authorizing<4,'MCP_CONCURRENCY_LIMIT');check(typeof m.id==='string'||Number.isSafeInteger(m.id),'MCP_INVALID_MESSAGE');void this.send({jsonrpc:'2.0',id:m.id,...(m.method==='ping'?{result:{}}:{error:{code:-32601,message:'Client capability not supported'}})}).catch(e=>this.break(e));}
   else if(m.method==='notifications/tools/list_changed')this.changed();
   return;
  }
  const p=this.pending.get(m.id);check(p,'MCP_UNEXPECTED_RESPONSE');try{p.resolve(response(m,m.id))}catch(e){p.reject(e)}
 }
 break(e){this.failure=e;for(const p of this.pending.values())p.reject(e);}
 async request(method,params,{signal,timeoutMs=MCP_LIMITS.timeoutMs,guard,onDispatch}={}){
  check(!this.closed&&!this.failure,'MCP_NOT_CONNECTED');check(!signal?.aborted,'CANCELLED');check(this.pending.size<1,'MCP_BUSY');
  const id=randomUUID(),m={jsonrpc:'2.0',id,method,params};let timer,abort;
  try{return await new Promise((resolve,reject)=>{
   this.pending.set(id,{resolve,reject});abort=()=>{void this.notify('notifications/cancelled',{requestId:id,reason:'Host cancelled'}).catch(()=>{});reject(fail('CANCELLED'))};signal?.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>{void this.notify('notifications/cancelled',{requestId:id,reason:'Host timeout'}).catch(()=>{});reject(fail('MCP_TIMEOUT'))},timeoutMs);
   // Protected sends resolve credentials first, then recheck before the wire.
   this.send(m,{signal,timeoutMs,onDispatch,guard:()=>{check(this.pending.has(id),'MCP_TIMEOUT');guard?.()}}).then(r=>{if(r)this.incoming(r)}).catch(reject);
  })}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);this.pending.delete(id)}
 }
 notify(method,params){return this.send({jsonrpc:'2.0',method,...(params?{params}:{})})}
 async send(m,{signal,timeoutMs=MCP_LIMITS.timeoutMs,guard,onDispatch}={}){
  check(!this.closed,'MCP_NOT_CONNECTED');const body=JSON.stringify(m);check(Buffer.byteLength(body)<=MCP_LIMITS.bytes,'MCP_MESSAGE_LIMIT');
  if(this.config.transport==='stdio'){check(this.child?.stdin.writable,'MCP_PIPE_CLOSED');guard?.();onDispatch?.();this.child.stdin.write(body+'\n');return null;}
  let authorization;
  if(this.config.auth){check(this.controllers.size+this.#authorizing<4,'MCP_CONCURRENCY_LIMIT');check(typeof this.#authorization==='function','MCP_CREDENTIAL_UNAVAILABLE');let timer;this.#authorizing++;try{authorization=await Promise.race([this.#authorization({signal,current:()=>{this.#guard();guard?.();return true}}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(fail('MCP_CREDENTIAL_UNAVAILABLE')),timeoutMs)})])}finally{this.#authorizing--;clearTimeout(timer)}}
  check(!this.closed&&!signal?.aborted,'CANCELLED');this.#guard();guard?.();
  check(this.controllers.size<4,'MCP_CONCURRENCY_LIMIT');const response=await this.http(m,body,{signal,timeoutMs,authorization,onDispatch});if(response)await this.validateResponse?.(response);check(!this.closed&&!signal?.aborted,'CANCELLED');this.#guard();guard?.();return response;
 }
 http(m,body,{signal,timeoutMs,authorization,onDispatch}){
  return new Promise((resolve,reject)=>{
   const headers={'Content-Type':'application/json',Accept:'application/json, text/event-stream','Content-Length':Buffer.byteLength(body)};if(this.version)headers['MCP-Protocol-Version']=this.version;if(this.session)headers['Mcp-Session-Id']=this.session;if(authorization)headers.Authorization=authorization;
   const secret=authorization?.slice(7),safeParse=s=>{const value=parse(s);check(!secret||!JSON.stringify(value).includes(secret),'MCP_SECRET_REFLECTION');return value};
   let settled=false;const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);this.controllers.delete(req);signal?.removeEventListener('abort',abort);req.destroy();error?reject(error):resolve(value)};
   const req=(this.config.url.startsWith('https:')?https:http).request(this.config.url,{method:'POST',headers,agent:false,...this.tlsOptions,rejectUnauthorized:true},res=>{
    const status=res.statusCode;if(status===401||status===403)return finish(fail(authorization?'MCP_AUTH_DENIED':'MCP_AUTH_UNSUPPORTED'));if(status===404)return finish(fail('MCP_SESSION_LOST'));if(status!==200&&status!==202)return finish(fail(status>=300&&status<400?'MCP_REDIRECT_DENIED':'MCP_HTTP_ERROR'));
    if(m.method==='initialize'&&res.headers['mcp-session-id']!==undefined){const session=res.headers['mcp-session-id'];if(typeof session!=='string'||!session.length||session.length>256||!/^[\x21-\x7e]+$/.test(session)||(secret&&session.includes(secret)))return finish(fail('MCP_INVALID_SESSION'));this.session=session;}
    if(!('id'in m)){if(status!==202)return finish(fail('MCP_INVALID_RESPONSE'));return finish(null,null)}
    const type=res.headers['content-type']?.split(';')[0].trim();if(status!==200||!['application/json','text/event-stream'].includes(type))return finish(fail('MCP_CONTENT_TYPE'));
    let buffer='',total=0;const decoder=new StringDecoder('utf8');
    res.on('data',data=>{try{
     total+=data.length;check(total<=MCP_LIMITS.bytes,'MCP_MESSAGE_LIMIT');buffer+=decoder.write(data);
     if(type==='text/event-stream'){
      buffer=buffer.replace(/\r\n/g,'\n');let n;while((n=buffer.indexOf('\n\n'))!==-1){const block=buffer.slice(0,n);buffer=buffer.slice(n+2);const data=block.split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5).replace(/^ /,'')).join('\n');if(!data)continue;const message=safeParse(data);if(message.id===m.id&&!('method'in message))return finish(null,message);this.incoming(message);}
     }
    }catch(e){finish(e)}});
    res.on('end',()=>{try{if(type==='application/json')finish(null,safeParse(buffer+decoder.end()));else finish(fail('MCP_STREAM_INCOMPLETE'))}catch(e){finish(e)}});res.on('error',()=>finish(fail('MCP_NETWORK_ERROR')));res.on('aborted',()=>finish(fail('MCP_STREAM_INCOMPLETE')));
   });const abort=()=>finish(fail('CANCELLED'));const timer=setTimeout(()=>finish(fail('MCP_TIMEOUT')),timeoutMs);this.controllers.add(req);signal?.addEventListener('abort',abort,{once:true});req.on('error',()=>finish(fail('MCP_NETWORK_ERROR')));onDispatch?.();req.end(body);if(signal?.aborted)abort();
  });
 }
 close(){if(!this.closing)this.closing=this.shutdown();return this.closing;}
 async shutdown(){
  if(this.closed)return;this.closed=true;this.break(fail('MCP_CLOSED'));for(const r of this.controllers)r.destroy();
  if(this.config.transport==='http'&&this.session){
   // Best-effort exact-endpoint teardown. A revoked credential must not be sent.
   let authorization,timer;try{if(this.config.auth)authorization=await Promise.race([this.#authorization(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(fail('MCP_CREDENTIAL_UNAVAILABLE')),500)})]);}catch{return}finally{clearTimeout(timer)}
   await new Promise(resolve=>{let timer;const done=()=>{clearTimeout(timer);r.destroy();resolve()};const r=(this.config.url.startsWith('https:')?https:http).request(this.config.url,{method:'DELETE',agent:false,...this.tlsOptions,rejectUnauthorized:true,headers:{'Mcp-Session-Id':this.session,'MCP-Protocol-Version':this.version??this.config.protocolVersion,...(authorization?{Authorization:authorization}:{})}},done);r.on('error',done);timer=setTimeout(done,500);r.end()});
  }
  if(this.child?.pid){const child=this.child;child.stdin.end();await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)return resolve();const kill=s=>{try{process.kill(-child.pid,s)}catch{}};const term=setTimeout(()=>kill('SIGTERM'),100),hard=setTimeout(()=>kill('SIGKILL'),300),end=setTimeout(resolve,700);child.once('exit',()=>{clearTimeout(term);clearTimeout(hard);clearTimeout(end);resolve()})});}
 }
}
