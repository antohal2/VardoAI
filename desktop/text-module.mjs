// Fixed builtin registry, no caller-selected path or external installer.
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
export function createTextModuleService({packaged,resourcesPath,appPath}) {
 const entry=packaged?path.join(resourcesPath,'modules/text/index.mjs'):path.join(appPath,'modules/text/index.mjs');
 const installationId=randomUUID();let worker,pending,stopping=false,lastError=null,lastHealth=null;
 async function ready(){
  if(stopping)throw Object.assign(Error('Host shutting down'),{code:'CANCELLED'});
  if(pending)return pending;
  if(worker?.state==='ready')return worker;
  if(!pending)pending=(async()=>{await worker?.shutdown();lastHealth=null;const {loadBuiltinText}=await import(pathToFileURL(entry).href);worker=await loadBuiltinText({transport:'electron'});await worker.start();await worker.describe();lastHealth=await worker.health();if(!lastHealth.ok)throw Object.assign(Error('Builtin unhealthy'),{code:'MODULE_UNHEALTHY'});lastError=null;return worker})().catch(error=>{lastError=error.code??'MODULE_FAILED';throw error}).finally(()=>pending=null);
  return pending;
 }
 return Object.freeze({installationId,ready,status:()=>({id:'dev.vardo.text',state:pending?'starting':worker?.state??'installed_disabled',revision:worker?.revision??null,error:lastError,health:worker?.state==='ready'?lastHealth:null}),async shutdown(){stopping=true;try{await pending}catch{}await worker?.shutdown()}});
}
