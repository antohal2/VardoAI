// Authored loopback only. Never retain/log Authorization or secret values.
import http from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
export async function protectedFixture({protocolVersion='2025-11-25',mode='normal',sse=false,recordAuthStatus=false}={}){
 const token=randomBytes(32).toString('base64url'),requests=[],sockets=new Set();let call,accepted=token,effects=0;
 const called=new Promise(r=>call=r);
 const server=http.createServer(async(req,res)=>{
  const expected=Buffer.from('Bearer '+accepted),actual=Buffer.from(req.headers.authorization??'');
  const authenticated=actual.length===expected.length&&timingSafeEqual(actual,expected);
  let body='';for await(const b of req){body+=b;if(body.length>262144){res.destroy();return}}
  let m;try{m=body?JSON.parse(body):null}catch{res.writeHead(400);res.end();return}
  requests.push({method:req.method,rpc:m?.method,authenticated,url:req.url,...(recordAuthStatus?{authStatus:!authenticated||mode==='reject'?(mode==='reject'?403:401):'accepted'}:{})});
  if(!authenticated||mode==='reject'){res.writeHead(mode==='reject'?403:401,{'WWW-Authenticate':'Bearer resource_metadata="https://invalid.example/never-fetch"'});res.end();return}
  if(mode==='redirect'){res.writeHead(307,{Location:'http://127.0.0.1:1/forbidden'});res.end();return}
  if(req.method==='DELETE'){res.writeHead(204);res.end();return}
  if(!m?.id||!m.method){res.writeHead(202);res.end();return}
  let result;
  if(m.method==='initialize')result={protocolVersion,capabilities:{tools:{}},serverInfo:{name:'protected-authored-fixture',version:'1'}};
  else if(m.method==='tools/list')result={tools:[{name:'echo',inputSchema:{type:'object',properties:{text:{type:'string',maxLength:100}},required:['text'],additionalProperties:false}}]};
  else {call();if(mode==='hang')return;effects++;result={content:[{type:'text',text:mode==='reflect'?token:m.params.arguments.text}]}}
  const message=JSON.stringify({jsonrpc:'2.0',id:m.id,result});
  if(sse&&m.method==='tools/call'){
   res.writeHead(200,{'Content-Type':'text/event-stream'});
   if(mode==='flood')for(let i=0;i<10;i++)res.write('data: '+JSON.stringify({jsonrpc:'2.0',id:'server-'+i,method:'sampling/createMessage',params:{}})+'\n\n');
   res.end('data: '+message+'\n\n');
  }else{res.writeHead(200,{'Content-Type':'application/json','Mcp-Session-Id':'synthetic-session'});res.end(message)}
 });
 server.on('connection',s=>{sockets.add(s);s.on('close',()=>sockets.delete(s))});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 return {url:`http://127.0.0.1:${server.address().port}/mcp`,token,requests,called,get effects(){return effects},rotate(){accepted=randomBytes(32).toString('base64url')},restore(){accepted=token},close:async()=>{for(const s of sockets)s.destroy();await new Promise(r=>server.close(r))}};
}
