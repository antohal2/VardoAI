import {createServer} from 'node:http';
import {once} from 'node:events';
export async function fixture(){
 const inputSchema={type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false};
 const tool=name=>({name,inputSchema}),bad={name:'write',inputSchema:{...inputSchema,additionalProperties:true}};
 const state={invocations:[],methods:[],auth:false,pages:[[{...tool('async'),execution:{taskSupport:'required'}},bad,tool('echo')],[tool('count')]]};
 const server=createServer(async(req,res)=>{
  let body='';for await(const chunk of req)body+=chunk;
  const {id,method,params}=JSON.parse(body);state.methods.push(method);state.auth||=!!(req.headers.authorization||req.headers.cookie);
  if(!id){res.writeHead(202);res.end();return}
  if(method==='tools/call')state.invocations.push(params);
  state.onRequest?.(method,params);
  const page=Number(params.cursor||0);
  const result=method==='initialize'?{protocolVersion:params.protocolVersion,serverInfo:{name:'fixture',version:'1'},capabilities:{tools:{}}}:method==='tools/list'?{tools:state.pages[page],nextCursor:state.loop?'1':state.pages[page+1]?String(page+1):undefined}:{content:[{type:'text',text:params.name+': '+params.arguments.text}]};
  res.setHeader('content-type','application/json');res.end(JSON.stringify({jsonrpc:'2.0',id,result}));
 });server.listen(0,'127.0.0.1');await once(server,'listening');
 return Object.assign(state,{url:'http://127.0.0.1:'+server.address().port+'/mcp',close:()=>server.close(),calls:()=>state.methods.filter(m=>m==='tools/call').length});
}
