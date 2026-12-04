import {_electron} from 'playwright-core';
import net from 'node:net';import path from 'node:path';import assert from 'node:assert/strict';
import {installReturnObserver} from './b038-return-observer.mjs';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
export async function launchReturnObserved(bundle,profile,evidence,protectedPath){
 const l=net.createServer();await new Promise(r=>l.listen(0,'127.0.0.1',r));const port=l.address().port;await new Promise(r=>l.close(r));
 const launching=_electron.launch({executablePath:path.join(bundle,'Contents/MacOS/VardoAI'),args:['--inspect-brk='+port,'--user-data-dir='+profile],timeout:40000});launching.catch(()=>{});
 let ws,app;try{
 const deadline=Date.now()+30000;let targets;
 while(Date.now()<deadline){try{targets=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();if(targets.length)break}catch{}await delay(40)}assert.ok(targets?.length,'inspector unavailable');
 ws=new WebSocket(targets[0].webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
 let seq=0,pause;const pending=new Map(),events=[];
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(Error(m.error.message)):p?.resolve(m.result)}else{events.push(m);if(m.method==='Debugger.paused')pause?.(m.params)}});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;const timeout=setTimeout(()=>{pending.delete(id);reject(Error('Inspector RPC timeout: '+method))},15000);pending.set(id,{resolve:x=>{clearTimeout(timeout);resolve(x)},reject:e=>{clearTimeout(timeout);reject(e)}});ws.send(JSON.stringify({id,method,params}))});
 const paused=()=>new Promise((r,j)=>{const t=setTimeout(()=>j(Error('No entry pause')),15000);pause=x=>{clearTimeout(t);r(x)}});
 await send('Debugger.enable');let waiting=paused();await send('Runtime.runIfWaitingForDebugger');let p=await waiting;
 const url=events.find(e=>e.method==='Debugger.scriptParsed'&&e.params.scriptId===p.callFrames[0].location.scriptId)?.params.url;
 if(!url?.endsWith('/desktop/main.cjs')){await send('Debugger.setBreakpointByUrl',{urlRegex:'desktop/main\\.cjs$',lineNumber:0});waiting=paused();await send('Debugger.resume');p=await waiting}
 const expression=`(()=>{const require=process.getBuiltinModule('node:module').createRequire(${JSON.stringify(path.join(bundle,'Contents/Resources/app.asar/package.json'))});const electron=require('electron');if(electron.app.isReady())throw Error('Observer too late');(${installReturnObserver.toString()})(electron,{fs:process.getBuiltinModule('node:fs'),cp:process.getBuiltinModule('node:child_process'),module:process.getBuiltinModule('node:module')},${JSON.stringify({evidence,protectedPath})});return true})()`;
 const result=await send('Debugger.evaluateOnCallFrame',{callFrameId:p.callFrames[0].callFrameId,expression,returnByValue:true});assert.equal(result.result?.value,true,JSON.stringify(result));await send('Debugger.resume');ws.close();ws=null;app=await launching;return app;
 }catch(error){ws?.close();try{app??=await launching;await app.close()}catch{}throw error}
}
