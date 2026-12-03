// Synthetic-only diagnostic of an unmodified specified final executable.
import {launchSecretIsolated,cleanupSyntheticSecret} from './secret-isolated-launch.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
if(!process.argv[2])throw Error('Usage: node tests/mcp-secret-readiness-packaged.mjs final.app-or-executable [evidence.json]');
const input=path.resolve(process.argv[2]),executablePath=input.endsWith('.app')?path.join(input,'Contents/MacOS/VardoAI'):input;
const root=await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/mcp-secret-readiness-')),namespace='VardoAI Secret Diagnostic Synthetic '+randomUUID();
const archive=path.resolve(path.dirname(executablePath),'../Resources/app.asar'),sha=x=>createHash('sha256').update(x).digest('hex'),before=sha(await fs.readFile(archive));
const output=path.resolve(process.argv[3]??path.join(root,'evidence.json'));
let app,evidence;
try{
 app=await launchSecretIsolated({executablePath,root,namespace});
 evidence=await app.evaluate(async({app,safeStorage},p)=>{
  app.setName(p.namespace);
  const require=process.getBuiltinModule('node:module').createRequire(app.getAppPath()+'/package.json'),secrets=require('./desktop/secrets.cjs'),service=secrets.getSecretService(),events=[];
  const now=()=>performance.now();
  const cleanError=e=>({name:typeof e?.name==='string'?e.name:null,message:typeof e?.message==='string'?e.message:null,code:typeof e?.code==='string'||typeof e?.code==='number'?e.code:null,isTemporarilyUnavailable:e?.isTemporarilyUnavailable??null});
  for(const key of ['isAsyncEncryptionAvailable','encryptStringAsync','decryptStringAsync']){
   const original=safeStorage[key];if(typeof original!=='function')continue;
   safeStorage[key]=async function(...args){const start=now(),event={stage:key,startedMs:start};events.push(event);try{const result=await original.apply(this,args);Object.assign(event,{durationMs:now()-start,resultType:Buffer.isBuffer(result)?'Buffer':typeof result,bytes:Buffer.isBuffer(result)?result.length:undefined,available:typeof result==='boolean'?result:undefined,nativeError:null});return result}catch(error){Object.assign(event,{durationMs:now()-start,nativeError:cleanError(error)});throw error}};
  }
  const initial=service.status(),start=now(),encrypted=await service.encrypt('SYNTHETIC_DIAGNOSTIC_ONLY_NO_USER_CREDENTIAL');
  const summarize=r=>({status:r.status,code:r.code??null,readinessMs:r.readinessMs??null,operationMs:r.operationMs??null,valueType:Buffer.isBuffer(r.value)?'Buffer':typeof r.value});
  const result={electron:process.versions.electron,appReady:app.isReady(),appName:app.getName(),profile:app.getPath('userData'),namespace:p.namespace,initial,encrypt:summarize(encrypted),elapsedMs:now()-start,status:service.status(),events};
  if(encrypted.status==='PASS'&&Buffer.isBuffer(encrypted.value)){const decrypted=await service.decrypt(encrypted.value);result.decrypt=summarize(decrypted);result.roundtrip=decrypted.value?.result==='SYNTHETIC_DIAGNOSTIC_ONLY_NO_USER_CREDENTIAL';encrypted.value.fill(0)}
  return result;
 },{namespace});
}finally{
 if(app)await app.close();
 assert.equal(sha(await fs.readFile(archive)),before);
 const result={executablePath,archiveHash:before,finalAppUnchanged:true,root,observedAt:new Date().toISOString(),...evidence,syntheticCleanup:evidence?cleanupSyntheticSecret(namespace):'NOT_ATTEMPTED'};
 await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(result,null,2));console.log(JSON.stringify({output,...result}));
}
