// Core-owned authority. Never export this instance or MCPClient to providers.
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {MCPClient,MCP_LIMITS} from './mcp-client.mjs';
import {bounded,check,exact,fail,object,text} from '../sdk/protocol.mjs';
import {compileMCPSchema,validateMCPValue} from './mcp-schema.mjs';
import policyModule from './policy.cjs';
const revisions=['2025-11-25','2025-06-18'];
// Host-owned semantic classification, not server annotations or renderer input.
// Unknown tools remain external and are never eligible for the model lane.
const readOnlyTools=new Set(['echo','get_weather','list_mailboxes']);
function classification(name){const read=readOnlyTools.has(name);return {effect:read?'read':'external',modelEligible:read}}
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const freeze=x=>{if(x&&typeof x==='object'){Object.freeze(x);for(const v of Object.values(x))freeze(v)}return x};
export function validateMCPConnection(input){
 bounded(input);check(object(input),'INVALID_CONNECTION');check(revisions.includes(input.protocolVersion),'UNSUPPORTED_PROTOCOL');
 if(input.transport==='stdio'){
  check(exact(input,['transport','command','args','cwd','protocolVersion'])&&text(input.command)&&text(input.cwd)&&Array.isArray(input.args)&&input.args.length<=64&&input.args.every(a=>typeof a==='string'&&a.length<=4096&&!a.includes('\0')),'INVALID_CONNECTION');
  for(const p of [input.command,input.cwd])check(path.isAbsolute(p)&&fs.realpathSync(p)===p,'INVALID_CONNECTION');check(fs.statSync(input.command).isFile()&&fs.statSync(input.cwd).isDirectory(),'INVALID_CONNECTION');fs.accessSync(input.command,fs.constants.X_OK);
 }else{
  const protectedHTTP=Object.hasOwn(input,'auth'),oauth=input.auth?.type==='oauth';
  check(input.transport==='http'&&exact(input,oauth?['transport','url','protocolVersion','auth']:protectedHTTP?['transport','url','protocolVersion','allowInsecureLoopback','auth']:['transport','url','protocolVersion'])&&text(input.url),'INVALID_CONNECTION');
  if(protectedHTTP){
   check(object(input.auth)&&typeof input.auth.credentialRef==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(input.auth.credentialRef),'INVALID_CONNECTION');
   if(oauth)check(exact(input.auth,['type','credentialRef','issuer','clientId','scope'])&&text(input.auth.clientId)&&input.auth.clientId.length<=128&&typeof input.auth.scope==='string'&&/^[A-Za-z0-9_.:-]+(?: [A-Za-z0-9_.:-]+)*$/.test(input.auth.scope)&&input.auth.scope.length<=256,'INVALID_CONNECTION');
   else check(input.allowInsecureLoopback===true&&exact(input.auth,['type','credentialRef'])&&input.auth.type==='bearer','INVALID_CONNECTION');
  }
  let u;try{u=new URL(input.url)}catch{throw fail('INVALID_ENDPOINT')}
  // Bounded numeric loopback only. CA/trust options are never renderer data.
  check(u.protocol===(oauth?'https:':'http:')&&['127.0.0.1','[::1]'].includes(u.hostname)&&u.port&&Number(u.port)>0&&!u.username&&!u.password&&!u.search&&!u.hash,'INVALID_ENDPOINT');
  if(oauth)check(input.auth.issuer===u.origin,'INVALID_CONNECTION');
 }
 return freeze(structuredClone(input));
}
function snapshot(current,project){const c=current(project);check(c?.active===true,'STALE_SCOPE');return {contextEpoch:c.contextEpoch,capabilityEpoch:c.capabilityEpoch}}
function fresh(current,project,bound,signal){check(!signal?.aborted,'CANCELLED');const c=snapshot(current,project);check(c.contextEpoch===bound.contextEpoch&&c.capabilityEpoch===bound.capabilityEpoch,'STALE_SCOPE')}
async function wait(work,signal,ms){check(!signal?.aborted,'CANCELLED');let timer,abort;try{return await Promise.race([Promise.resolve().then(work),new Promise((_,reject)=>{abort=()=>reject(fail('CANCELLED'));signal?.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>reject(fail('MCP_TIMEOUT')),ms)})])}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}}
export class MCPService{
 #connections=new Map();#pending=0;#closed=false;#closing=new Set();
 constructor({current,policy,trust,approve,journal,authorization,tlsOptions,validateResponse}){check([current,policy,trust,approve,journal].every(f=>typeof f==='function'),'BROKER_REQUIRED');this.current=current;this.policy=policy;this.trust=trust;this.approve=approve;this.journal=journal;this.authorization=authorization;this.tlsOptions=tlsOptions;this.validateResponse=validateResponse;}
 list(project){return [...this.#connections.values()].filter(c=>c.project===project&&!c.revoked).map(c=>structuredClone({id:c.id,configuration:c.config,configurationDigest:digest(c.config),authentication:c.config.auth?.type??'none',transport:c.config.transport,protocolVersion:c.client.version,serverInfo:c.client.serverInfo,catalogueRevision:c.revision,tools:c.tools.map(t=>({...t,...classification(t.name)})),state:c.stale?'catalogue_stale':c.client.failure?'disconnected':'ready'}))}
 async connect(project,input,{signal}={}){
  check(!this.#closed,'MCP_CLOSED');check(typeof project==='string'&&path.isAbsolute(project),'INVALID_PROJECT');const config=validateMCPConnection(input),bound=snapshot(this.current,project);check(this.#connections.size+this.#pending<MCP_LIMITS.connections,'MCP_CONNECTION_LIMIT');this.#pending++;
  let client;
  try{
   check(await wait(()=>this.trust(freeze({projectId:project,config,configurationDigest:digest(config),warning:'Trusted process/endpoint, NOT OS sandbox. Arguments are not secret storage.'})),signal,30000)===true,'HOST_TRUST_DENIED');check(!this.#closed,'MCP_CLOSED');fresh(this.current,project,bound,signal);
   const c={id:randomUUID(),project,config,revoked:false,stale:false,busy:false};
   const authorization=config.auth?async options=>{check(typeof this.authorization==='function','MCP_CREDENTIAL_UNAVAILABLE');const value=await this.authorization(project,config,options);check(typeof value==='string'&&/^Bearer [A-Za-z0-9._~+\/-]+=*$/.test(value)&&value.length<=4103,'MCP_CREDENTIAL_UNAVAILABLE');return value}:undefined;
   const guard=()=>{check(!this.#closed&&!c.revoked,'CONNECTION_DENIED');if(!c.ready)fresh(this.current,project,bound,signal)};
   client=c.client=new MCPClient(config,{changed:()=>{c.stale=true},authorization,guard,tlsOptions:this.tlsOptions?.(project,config),validateResponse:this.validateResponse?response=>this.validateResponse(project,config,response):undefined});await client.start();fresh(this.current,project,bound,signal);
   const tools=[],names=new Set(),cursors=new Set();let cursor;
   for(let page=0;;page++){
    check(page<MCP_LIMITS.pages,'MCP_PAGE_LIMIT');const result=await client.request('tools/list',cursor?{cursor}:{},{signal});check(Array.isArray(result.tools),'MCP_INVALID_CATALOGUE');
    for(const raw of result.tools){check(object(raw)&&typeof raw.name==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(raw.name)&&!names.has(raw.name),'MCP_INVALID_CATALOGUE');check(!raw.execution||raw.execution.taskSupport!=='required','MCP_UNSUPPORTED_TASK');const inputSchema=compileMCPSchema(raw.inputSchema),outputSchema=raw.outputSchema?compileMCPSchema(raw.outputSchema,{direction:'output'}):undefined;check(inputSchema.type==='object','INVALID_SCHEMA');for(const k of ['title','description'])if(k in raw)check(typeof raw[k]==='string'&&raw[k].length<=4096,'MCP_INVALID_CATALOGUE');
     names.add(raw.name);tools.push({name:raw.name,...(raw.title?{title:raw.title}:{}),...(raw.description?{description:raw.description}:{}),inputSchema,...(outputSchema?{outputSchema}:{})});check(tools.length<=MCP_LIMITS.tools,'MCP_TOOL_LIMIT');
    }
    if(result.nextCursor===undefined)break;check(text(result.nextCursor)&&!cursors.has(result.nextCursor),'MCP_CURSOR_CYCLE');cursor=result.nextCursor;cursors.add(cursor);
   }
   check(!this.#closed,'MCP_CLOSED');check(!c.stale,'MCP_CATALOGUE_CHANGED');bounded(tools);fresh(this.current,project,bound,signal);c.tools=freeze(tools);c.revision=digest(tools);c.ready=true;this.#connections.set(c.id,c);return this.list(project).find(x=>x.id===c.id);
  }catch(e){await client?.close();throw e}finally{this.#pending--}
 }
 #retire(c){const p=c.client.close();this.#closing.add(p);p.finally(()=>this.#closing.delete(p));return p}
 revoke(project,id){const c=this.#connections.get(id);check(c&&c.project===project,'CONNECTION_DENIED');c.revoked=true;c.ac?.abort();this.#connections.delete(id);void this.#retire(c);}
 revokeCredential(project,ref){for(const c of this.#connections.values())if(c.project===project&&c.config.auth?.credentialRef===ref)this.revoke(project,c.id)}
 async invoke(project,request,{runId,signal,catalogueRevision}={}){
  bounded(request);check(exact(request,['connectionId','tool','args'])&&text(runId),'INVALID_INPUT');const c=this.#connections.get(request.connectionId);check(c&&c.project===project&&!c.revoked,'CONNECTION_DENIED');check(!c.busy,'MCP_BUSY');check(!c.stale,'MCP_CATALOGUE_CHANGED');const spec=c.tools.find(t=>t.name===request.tool);check(spec,'MCP_UNKNOWN_TOOL');validateMCPValue(spec.inputSchema,request.args);
  const bound=snapshot(this.current,project),ac=new AbortController(),abort=()=>ac.abort();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)ac.abort();c.ac=ac;c.busy=true;
  const action=freeze({providerKind:'mcp',connectionId:c.id,configurationDigest:digest(c.config),protocolVersion:c.client.version,serverInfo:structuredClone(c.client.serverInfo),catalogueRevision:c.revision,projectId:project,runId,operationId:randomUUID(),tool:spec.name,args:structuredClone(request.args),...bound,effect:classification(spec.name).effect}),actionDigest=digest(action);let dispatched=false;
  const receipt=outcome=>this.journal(freeze({kind:'MCPReceipt',runId,projectId:project,connectionId:c.id,operationId:action.operationId,actionDigest,outcome}));
  const guard=()=>{const decision=policyModule.effectivePermission({projectId:project,tool:'mcp_call',resource:project,policy:this.policy(project)});fresh(this.current,project,bound,ac.signal);check(!c.revoked&&!c.stale&&this.#connections.get(c.id)===c,'CONNECTION_DENIED');check(catalogueRevision===undefined||catalogueRevision===c.revision,'MCP_CATALOGUE_CHANGED');check(decision!=='deny','POLICY_DENIED')};
  try{
   guard();await this.journal({kind:'MCPInvocation',runId,projectId:project,action,actionDigest});await receipt('prepared');guard();const expires=Date.now()+30000;
   // Server hints do not grant rights. Core policy alone determines action consent;
   // transport/credential trust remains an independent prerequisite.
   const permission=()=>policyModule.effectivePermission({projectId:project,tool:'mcp_call',resource:project,policy:this.policy(project)});
   const permitted=permission();if(permitted==='ask')check(await wait(()=>this.approve(freeze({action,actionDigest})),ac.signal,30000)===true,'APPROVAL_DENIED');guard();check(permitted==='ask'||permission()==='allow','APPROVAL_REQUIRED');check(Date.now()<expires,'GRANT_EXPIRED');await receipt('dispatched');guard();check(Date.now()<expires,'GRANT_EXPIRED');
   const pending=c.client.request('tools/call',{name:spec.name,arguments:action.args},{signal:ac.signal,guard:()=>{guard();check(Date.now()<expires,'GRANT_EXPIRED')},onDispatch:()=>{dispatched=true}});const result=await pending;guard();
   check(Array.isArray(result.content)&&result.content.length<=100&&result.content.every(v=>object(v)&&v.type==='text'&&typeof v.text==='string'),'MCP_UNSUPPORTED_CONTENT');check(result.isError===undefined||typeof result.isError==='boolean','MCP_INVALID_RESULT');
   if(spec.outputSchema&&result.isError!==true)validateMCPValue(spec.outputSchema,result.structuredContent,'MCP_INVALID_OUTPUT');if('structuredContent'in result)check(object(result.structuredContent),'MCP_INVALID_OUTPUT');
   const output={content:result.content.map(v=>({type:'text',text:v.text})),...(result.structuredContent?{structuredContent:result.structuredContent}:{}),isError:result.isError===true};bounded(output);await receipt(output.isError?'tool_error':'succeeded');guard();return output;
  }catch(error){const outcome=!dispatched?'cancelled_before_dispatch':error.code==='MCP_RPC_ERROR'?'protocol_error':'unknown';try{await receipt(outcome)}catch{}if(dispatched&&error.code!=='MCP_RPC_ERROR')throw Object.assign(fail('EFFECT_UNKNOWN'),{cause:error,operationId:action.operationId});throw error;
  }finally{signal?.removeEventListener('abort',abort);c.busy=false;c.ac=null;}
 }
 async close(){this.#closed=true;const all=[...this.#connections.values()];for(const c of all){c.revoked=true;c.ac?.abort()}this.#connections.clear();await Promise.all([...this.#closing,...all.map(c=>c.client.close())])}
}
