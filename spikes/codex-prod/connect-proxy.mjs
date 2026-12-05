// Closed loopback CONNECT + kernel PID/start-time binding + matching clear SNI.
// No TLS termination, payload logging, configurable origin, or direct fallback.
import net from 'node:net';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync,execFile} from 'node:child_process';
import {inspectClientHello,TLSRecordGate} from './tls-gate.mjs';
const APPROVED=new Set(['chatgpt.com:443','auth.openai.com:443']);
const publicV4=ip=>{if(net.isIP(ip)!==4)return false;const [a,b]=ip.split('.').map(Number);return a>0&&a<224&&a!==10&&a!==127&&!(a===169&&b===254)&&!(a===172&&b>=16&&b<=31)&&!(a===192&&b===168)&&!(a===100&&b>=64&&b<=127)&&!(a===198&&(b===18||b===19));};
export function buildPeerChecker(directory){const target=path.join(directory,'peer-check');if(fs.existsSync(target))throw Error('Fresh peer checker output required');execFileSync('/usr/bin/clang',[fileURLToPath(new URL('./peer-check.c',import.meta.url)),'-lproc','-o',target],{stdio:['ignore','pipe','pipe']});return target;}
export async function createClosedConnectProxy({port=54235,peerChecker,initialMs=10000,idleMs=120000}={}){
 if(!Number.isInteger(port)||port<0||port>65535||!path.isAbsolute(peerChecker||''))throw Error('Explicit peer checker and loopback port required');
 if(!Number.isInteger(initialMs)||initialMs<100||initialMs>10000||!Number.isInteger(idleMs)||idleMs<100||idleMs>600000)throw Error('Bounded relay timeouts required');
 let owner=null,closing=false;
 const counts={accepted:0,connected:0,denied:0,resolutionAttempts:0,peerDenied:0,tlsDenied:0,timeouts:0},sockets=new Set();
 const peerOK=client=>new Promise(resolve=>{if(!owner||closing){resolve(false);return}const captured=owner;execFile(peerChecker,['match',String(captured.pid),...captured.started,String(client.remotePort),String(server.address().port)],{timeout:3000},error=>resolve(!error&&owner===captured&&!closing))});
 const server=net.createServer(client=>{
  sockets.add(client);client.on('error',()=>{});client.once('close',()=>sockets.delete(client));
  let header=Buffer.alloc(0),phase='header',hello=Buffer.alloc(0),upstream;
  const close=()=>{phase='closed';client.destroy();upstream?.destroy()};
  const expire=()=>{if(client.destroyed)return;counts.timeouts++;close()};const deadline=setTimeout(expire,initialMs);client.once('close',()=>clearTimeout(deadline));
  const deny=(status=403)=>{counts.denied++;phase='closed';client.end(`HTTP/1.1 ${status} Denied\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)};
  client.setTimeout(initialMs,()=>{counts.timeouts++;close()});
  const readHello=async chunk=>{
   if(phase!=='hello')return;hello=Buffer.concat([hello,chunk]);
   let checked;try{if(hello.length>131072)throw Error('Bounded hello');checked=inspectClientHello(hello,client._approvedHost)}catch{counts.tlsDenied++;close();return}
   if(!checked)return;phase='resolving';client.pause();client.removeListener('data',readHello);counts.resolutionAttempts++;
   try{
    const addresses=await dns.lookup(client._approvedHost,{all:true,family:4}),selected=addresses.find(x=>publicV4(x.address));if(!selected||client.destroyed||closing||!await peerOK(client))throw Error('No approved peer/address');
    upstream=net.connect({host:selected.address,port:443});sockets.add(upstream);upstream.on('error',close);upstream.once('close',()=>{sockets.delete(upstream);client.destroy()});client.once('close',()=>upstream.destroy());upstream.setTimeout(initialMs,()=>{counts.timeouts++;close()});
    upstream.once('connect',()=>{if(client.destroyed||closing){close();return}clearTimeout(deadline);counts.connected++;phase='tunnel';client.setTimeout(idleMs,()=>{counts.timeouts++;close()});upstream.setTimeout(idleMs,()=>{counts.timeouts++;close()});const outgoing=new TLSRecordGate(),incoming=new TLSRecordGate();outgoing.on('error',()=>{counts.tlsDenied++;close()});incoming.on('error',()=>{counts.tlsDenied++;close()});client.pipe(outgoing).pipe(upstream);upstream.pipe(incoming).pipe(client);outgoing.write(hello);hello=Buffer.alloc(0);client.resume()});
   }catch{close()}
  };
  const read=async chunk=>{
   if(phase!=='header')return;header=Buffer.concat([header,chunk]);if(header.length>8192){deny(431);return}
   const end=header.indexOf('\r\n\r\n');if(end<0)return;phase='checking';client.pause();client.removeListener('data',read);
   const raw=header.subarray(0,end);if(raw.some(b=>b>127||b===0)){deny(400);return}
   const lines=raw.toString('ascii').split('\r\n'),match=/^CONNECT ([a-z0-9.]+:443) HTTP\/1\.[01]$/.exec(lines.shift()||'');
   if(!match||!APPROVED.has(match[1])){deny();return}
   if(lines.some(line=>!/^[-A-Za-z0-9]+: [\x20-\x7e]*$/.test(line)||/^(proxy-authorization|content-length|transfer-encoding):/i.test(line)||(/^host:/i.test(line)&&line.slice(line.indexOf(':')+1).trim()!==match[1]))){deny(400);return}
   if(!await peerOK(client)){counts.peerDenied++;deny();return}if(client.destroyed||closing)return;
   const remaining=header.subarray(end+4);header=Buffer.alloc(0);counts.accepted++;client._approvedHost=match[1].slice(0,-4);phase='hello';client.write('HTTP/1.1 200 Connection Established\r\n\r\n');client.on('data',readHello);if(remaining.length)await readHello(remaining);if(phase==='hello')client.resume();
  };
  client.on('data',read);
 });
 await new Promise((ok,no)=>{server.once('error',no);server.listen({host:'127.0.0.1',port,exclusive:true},ok)});
 return Object.freeze({port:server.address().port,bindClient(pid){if(owner||!Number.isInteger(pid)||pid<=0)throw Error('One pinned process required');const started=execFileSync(peerChecker,['identity',String(pid)],{encoding:'utf8'}).trim().split(':');if(started.length!==2||!started.every(x=>/^\d+$/.test(x)))throw Error('Process generation unavailable');owner={pid,started};},stats:()=>({...counts,activeSockets:sockets.size}),async close(){closing=true;owner=null;const closed=[...sockets].map(socket=>new Promise(ok=>{socket.once('close',ok);socket.destroy()}));await Promise.all([...closed,new Promise(ok=>server.close(ok))])}});
}
