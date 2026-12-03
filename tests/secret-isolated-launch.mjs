// Pre-main inspector bootstrap: unmodified final executable, synthetic namespace.
import path from 'node:path';
import net from 'node:net';
import {spawnSync} from 'node:child_process';
import {_electron} from 'playwright-core';
export async function launchSecretIsolated({executablePath,root,namespace,timeout=30000}){
 if(!/^VardoAI (Secret|Protected) Diagnostic Synthetic [a-f0-9-]+$/.test(namespace))throw Error('Synthetic namespace required');
 const server=net.createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;await new Promise(r=>server.close(r));
 let ws;
 const bounded=work=>{let timer;return Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Pre-main inspector deadline')),timeout)})]).finally(()=>clearTimeout(timer))};
 const launching=_electron.launch({executablePath,args:['--inspect-brk='+port,'--user-data-dir='+path.join(root,'profile')],timeout});launching.catch(()=>{});
 try{
  let targets;const end=Date.now()+timeout;while(Date.now()<end){try{targets=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();if(targets.length)break}catch{}await new Promise(r=>setTimeout(r,25))}
  if(!targets?.length)throw Error('No pre-main inspector target');
  ws=new WebSocket(targets[0].webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
  let id=0;const pending=new Map(),events=[];let onPause;
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(Error(m.error.message)):p?.resolve(m.result)}else{events.push(m);if(m.method==='Debugger.paused')onPause?.(m.params)}});
  const send=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}))});
  await send('Debugger.enable');let paused=new Promise(r=>onPause=r);await send('Runtime.runIfWaitingForDebugger');let pause=await bounded(paused);
  const firstScript=events.find(e=>e.method==='Debugger.scriptParsed'&&e.params.scriptId===pause.callFrames[0].location.scriptId)?.params.url;
  if(!firstScript?.endsWith('/desktop/main.cjs')){await send('Debugger.setBreakpointByUrl',{urlRegex:'desktop/main\\.cjs$',lineNumber:0});paused=new Promise(r=>onPause=r);await send('Debugger.resume');pause=await bounded(paused);}
  const expression=`(()=>{const app=process._linkedBinding('electron_browser_app').app;if(app.isReady())throw Error('Secret isolation too late');app.setName(${JSON.stringify(namespace)});globalThis.__secretIsolation={beforeReady:true,namespace:app.getName()};return globalThis.__secretIsolation})()`;
  const result=await send('Debugger.evaluateOnCallFrame',{callFrameId:pause.callFrames[0].callFrameId,expression,returnByValue:true});
  if(result.exceptionDetails||!result.result?.value?.beforeReady)throw Error('Pre-ready namespace setup failed: '+JSON.stringify(result.exceptionDetails??result));
  await send('Debugger.resume');ws.close();ws=null;
  const application=await launching;const isolation=await application.evaluate(({app})=>({...globalThis.__secretIsolation,actualName:app.getName()}));
  if(!isolation?.beforeReady||isolation.namespace!==namespace||isolation.actualName!==namespace){await application.close();throw Error('PRE_READY_SECRET_NAMESPACE_NOT_ESTABLISHED; no secret operation attempted')}
  return application;
 }catch(error){ws?.close();const app=await launching.catch(()=>null);await app?.close();throw error}
}
export function cleanupSyntheticSecret(namespace){
 if(!/^VardoAI (Secret|Protected) Diagnostic Synthetic [a-f0-9-]+$/.test(namespace))throw Error('Synthetic namespace required');
 const args=['-s',namespace+' Safe Storage','-a',namespace+' Key'];
 const before=spawnSync('/usr/bin/security',['find-generic-password',...args],{stdio:'ignore'}).status;
 const deletion=before===0?spawnSync('/usr/bin/security',['delete-generic-password',...args],{stdio:'ignore'}).status:null;
 const after=spawnSync('/usr/bin/security',['find-generic-password',...args],{stdio:'ignore'}).status;
 return {service:namespace+' Safe Storage',account:namespace+' Key',before,deletion,after,status:after===44?'ABSENT_VERIFIED':'UNKNOWN'};
}
