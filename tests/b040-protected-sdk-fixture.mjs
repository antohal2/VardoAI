// Authored synthetic data only. Unchanged installed official SDK transport/server.
import http from 'node:http';
import {randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import fs from 'node:fs/promises';
import {McpServer} from '/Users/apetrenko/dev/mail-mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/server/mcp.js';
import {StreamableHTTPServerTransport} from '/Users/apetrenko/dev/mail-mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/server/streamableHttp.js';
import {z} from '/Users/apetrenko/dev/mail-mcp/node_modules/zod/index.js';
export const sdkRoot='/Users/apetrenko/dev/mail-mcp/node_modules/@modelcontextprotocol/sdk';
export async function protectedSDK(){
 const token=randomBytes(32).toString('base64url'),requests=[],deliveries=[],sessions=new Map();let expected=token,reflect=false;
 const endpoint=http.createServer(async(req,res)=>{try{
  let raw='';for await(const b of req){raw+=b;if(raw.length>262144){res.destroy();return}}
  const body=raw?JSON.parse(raw):undefined,a=Buffer.from(req.headers.authorization??''),b=Buffer.from('Bearer '+expected),authenticated=a.length===b.length&&timingSafeEqual(a,b);
  const row={method:req.method,body,authenticated,session:req.headers['mcp-session-id']??null,revision:req.headers['mcp-protocol-version']??null};requests.push(row);
  res.on('finish',()=>{row.status=res.statusCode;row.contentType=res.getHeader('content-type')??null});
  if(!authenticated){res.writeHead(401,{'WWW-Authenticate':'Bearer realm="synthetic"'});res.end();return}
  let pair=sessions.get(req.headers['mcp-session-id']);
  if(!pair&&body?.method==='initialize'){
   const server=new McpServer({name:'b040-protected-official-sdk-synthetic',version:'1.0.0'});
   server.registerTool('echo',{inputSchema:z.object({text:z.string().max(100)}),outputSchema:z.object({text:z.string()})},async args=>{
    const text=reflect?token:args.text;deliveries.push({name:'echo',arguments:args,secretReflectionInjected:reflect,...(!reflect?{output:{text}}:{})});
    return {content:[{type:'text',text:JSON.stringify({text})}],structuredContent:{text}};
   });
   const transport=new StreamableHTTPServerTransport({sessionIdGenerator:()=>randomUUID(),enableJsonResponse:true});pair={server,transport};await server.connect(transport);await transport.handleRequest(req,res,body);if(transport.sessionId)sessions.set(transport.sessionId,pair);return;
  }
  if(!pair){res.writeHead(404);res.end();return}await pair.transport.handleRequest(req,res,body);
 }catch{if(!res.headersSent)res.writeHead(500);res.end('synthetic server error')}});
 await new Promise(r=>endpoint.listen(0,'127.0.0.1',r));
 return {url:`http://127.0.0.1:${endpoint.address().port}/mcp`,requests,deliveries,writeCredential:p=>fs.writeFile(p,token,{mode:0o600,flag:'wx'}),
  scan:bytes=>{const b=Buffer.isBuffer(bytes)?bytes:Buffer.from(String(bytes));return ['utf8','utf16le','base64','hex'].filter(enc=>b.includes(enc==='utf8'||enc==='utf16le'?Buffer.from(token,enc):Buffer.from(Buffer.from(token).toString(enc))))},
  rotate(){expected=randomBytes(32).toString('base64url')},restore(){expected=token;reflect=false},reflect(){reflect=true},
  close:async()=>{for(const p of sessions.values())await p.server.close();endpoint.closeAllConnections();await new Promise(r=>endpoint.close(r))}};
}
