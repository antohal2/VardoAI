// Authored synthetic fixture: no user files, credentials, or external network.
import http from 'node:http';
import readline from 'node:readline';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const empty={type:'object',properties:{},required:[],additionalProperties:false};
const echo={type:'object',properties:{text:{type:'string',maxLength:100}},required:['text'],additionalProperties:false};
const tools=['echo','fail','rpc_error','hang','bad_output'].map(name=>({name,inputSchema:name==='echo'?echo:empty,...(['echo','bad_output'].includes(name)?{outputSchema:echo}:{}),annotations:{readOnlyHint:true}}));
function result(m,protocolVersion,mode='normal'){
 if(m.method==='initialize')return {protocolVersion,capabilities:{tools:{listChanged:true}},serverInfo:{name:'vardo-synthetic',version:'1.0.0'}};
 if(m.method==='tools/list'){
  if(mode==='cycle')return {tools:[],nextCursor:'same'};
  if(mode==='schema')return {tools:[{name:'bad',inputSchema:{$ref:'https://invalid.example/schema'}}]};
  return m.params?.cursor?{tools:tools.slice(2)}:{tools:tools.slice(0,2),nextCursor:'synthetic-page-2'};
 }
 if(m.method==='tools/call'){
  if(m.params.name==='hang')return undefined;
  if(m.params.name==='rpc_error')throw Object.assign(Error('Synthetic unknown tool'),{code:-32602});
  if(m.params.name==='fail')return {content:[{type:'text',text:'Synthetic tool failure'}],isError:true};
  if(m.params.name==='bad_output')return {content:[],structuredContent:{wrong:true}};
  return {content:[{type:'text',text:m.params.arguments.text}],structuredContent:{text:m.params.arguments.text},isError:false};
 }
 if(m.method==='ping')return {};
 throw Object.assign(Error('Synthetic method not found'),{code:-32601});
}
function reply(m,version,mode){try{const r=result(m,version,mode);return r===undefined?undefined:{jsonrpc:'2.0',id:m.id,result:r}}catch(e){return {jsonrpc:'2.0',id:m.id,error:{code:e.code??-32603,message:e.message}}}}
export async function startHTTP({protocolVersion='2025-11-25',sse=true,mode='normal'}={}){
 const requests=[];let called;const callPromise=new Promise(r=>called=r);const sockets=new Set();
 const server=http.createServer(async(req,res)=>{
 try{
 if(req.method==='DELETE'){requests.push({method:'DELETE',headers:req.headers});if(mode==='deletehang'){res.writeHead(200);const timer=setInterval(()=>res.write('synthetic'),30);res.on('close',()=>clearInterval(timer));return}res.writeHead(204);res.end();return}
 assert.equal(req.method,'POST');assert.equal(req.url,'/mcp');assert.ok(req.headers.accept.includes('application/json')&&req.headers.accept.includes('text/event-stream'));let body='';for await(const part of req)body+=part;const m=JSON.parse(body);requests.push({message:m,headers:req.headers});
 if(mode==='auth'){res.writeHead(401,{'WWW-Authenticate':'Bearer resource_metadata="https://invalid.example/no-fetch"'});res.end();return}
 if(mode==='redirect'){res.writeHead(307,{Location:'http://127.0.0.1:1/forbidden'});res.end();return}
 if(m.method!=='initialize'){assert.equal(req.headers['mcp-protocol-version'],protocolVersion);assert.equal(req.headers['mcp-session-id'],'synthetic-session')}
 if(!Object.hasOwn(m,'id')||!('method'in m)){res.writeHead(202);res.end();return}
 if(m.method==='tools/call')called();
 const r=reply(m,protocolVersion,mode);if(!r)return;if(mode==='wrongid')r.id='unrelated';if(mode==='oversize'){r.result={content:[{type:'text',text:'x'.repeat(300000)}]}}
 const headers={'Content-Type':sse&&m.method==='tools/call'?'text/event-stream':'application/json'};if(m.method==='initialize')headers['Mcp-Session-Id']='synthetic-session';res.writeHead(200,headers);
 if(headers['Content-Type']==='text/event-stream'){res.write(': synthetic comment\r\n\r\n');if(mode==='changed')res.write('data: '+JSON.stringify({jsonrpc:'2.0',method:'notifications/tools/list_changed'})+'\r\n\r\n');if(mode==='flood')for(let i=0;i<10;i++)res.write('data: '+JSON.stringify({jsonrpc:'2.0',id:'server-'+i,method:'sampling/createMessage',params:{messages:[]}})+'\r\n\r\n');if(mode==='request')res.write('data: '+JSON.stringify({jsonrpc:'2.0',id:'server-sampling',method:'sampling/createMessage',params:{messages:[]}})+'\r\n\r\n');res.end('event: message\r\ndata: '+JSON.stringify(r)+'\r\n\r\n')}else res.end(JSON.stringify(r));
 }catch(e){res.writeHead(500);res.end('synthetic fixture assertion: '+e.message)}
 });server.on('connection',s=>{sockets.add(s);s.on('close',()=>sockets.delete(s))});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 return {get activeSockets(){return sockets.size},url:`http://127.0.0.1:${server.address().port}/mcp`,requests,called:callPromise,close:async()=>{for(const s of sockets)s.destroy();await new Promise(r=>server.close(r))}};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url&&process.argv[2]==='stdio'){
 const version=process.argv[3],mode=process.argv[4]??'normal';if(process.argv[5])fs.writeFileSync(process.argv[5],JSON.stringify({pid:process.pid,env:process.env,cwd:process.cwd()}));let initialized=false;const lines=readline.createInterface({input:process.stdin});lines.on('line',line=>{const m=JSON.parse(line);if(m.method==='notifications/initialized'){initialized=true;return}if(!Object.hasOwn(m,'id'))return;if(m.method!=='initialize')assert.ok(initialized);const r=reply(m,version,mode);if(r)process.stdout.write(JSON.stringify(r)+'\n')});lines.on('close',()=>process.exit(0));
}
