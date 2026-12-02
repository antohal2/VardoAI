// Main-process-only adapter. Private parent port; never transferred to renderer.
import {utilityProcess} from 'electron';
import {EventEmitter} from 'node:events';
export function forkUtility(entry,args,{cwd,env,execArgv}) {
 const utility=utilityProcess.fork(entry,args,{cwd,env,execArgv,stdio:'ignore',serviceName:'VardoAI text module',allowLoadingUnsignedLibraries:false});
 const child=new EventEmitter();child.connected=true;child.exitCode=null;child.signalCode=null;
 Object.defineProperty(child,'pid',{get:()=>utility.pid});
 // postMessage only queues bytes. Completion comes solely from a correlated
 // worker result; this compatibility hook reports synchronous enqueue errors.
 child.send=(value,onError)=>{try{if(!child.connected)throw Error('Disconnected');utility.postMessage(value)}catch(error){onError?.(error)}};
 child.kill=(signal)=>{if(!child.connected)return false;if(signal==='SIGKILL'&&utility.pid){try{process.kill(utility.pid,'SIGKILL');return true}catch{return false}}return utility.kill()};
 utility.on('message',value=>child.emit('message',value));
 utility.on('error',error=>child.emit('error',error));
 utility.on('exit',code=>{child.connected=false;child.exitCode=code;child.emit('exit',code)});
 return child;
}
