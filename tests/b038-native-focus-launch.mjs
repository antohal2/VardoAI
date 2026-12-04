import {_electron} from 'playwright-core';
import net from 'node:net';
import assert from 'node:assert/strict';
export const delay=ms=>new Promise(r=>setTimeout(r,ms));
export async function wait(f,label,ms=30000){const end=Date.now()+ms;while(Date.now()<end){const v=await f();if(v)return v;await delay(40)}throw Error('TIMEOUT '+label)}
export async function launchNative({executablePath,args,expression,entry}){
 const l=net.createServer();await new Promise(r=>l.listen(0,'127.0.0.1',r));const port=l.address().port;await new Promise(r=>l.close(r));
 const launching=_electron.launch({executablePath,args:['--inspect-brk='+port,...args],timeout:40000});launching.catch(()=>{});
 let targets;await wait(async()=>{try{targets=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();return targets.length}catch{return false}},'inspector');
 const ws=new WebSocket(targets[0].webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
 let seq=0,pause;const pending=new Map(),events=[];
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(Error(m.error.message)):p?.resolve(m.result)}else{events.push(m);if(m.method==='Debugger.paused')pause?.(m.params)}});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});
 await send('Debugger.enable');let paused=new Promise(r=>pause=r);await send('Runtime.runIfWaitingForDebugger');let p=await paused;
 const url=events.find(e=>e.method==='Debugger.scriptParsed'&&e.params.scriptId===p.callFrames[0].location.scriptId)?.params.url;
 if(!url?.endsWith(entry)){await send('Debugger.setBreakpointByUrl',{urlRegex:entry.replaceAll('.','\\.')+'$',lineNumber:0});paused=new Promise(r=>pause=r);await send('Debugger.resume');p=await paused}
 const installed=await send('Debugger.evaluateOnCallFrame',{callFrameId:p.callFrames[0].callFrameId,expression,returnByValue:true});assert.equal(installed.result?.value,true,JSON.stringify(installed));await send('Debugger.resume');ws.close();return launching;
}
