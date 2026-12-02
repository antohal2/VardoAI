// Opt-in synthetic native Keychain probe. Builds full desktop source, never dist.
import {packager} from '@electron/packager';
import {_electron} from 'playwright-core';
import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';import {execFileSync,spawnSync} from 'node:child_process';import {randomUUID,createHash} from 'node:crypto';
import os from 'node:os';
const scratch=path.join(os.homedir(),'.hermes/cache/scratch');await fs.mkdir(scratch,{recursive:true});
const root=await fs.mkdtemp(path.join(scratch,'vardo-async-'));
const evidence=path.resolve('probes/secrets-async/evidence');await fs.mkdir(evidence,{recursive:true});
const manifest=JSON.parse(await fs.readFile('package.json','utf8')),namespace='VardoAI B005 Async '+randomUUID(),profile=path.join(root,'profile');
const report={root,namespace,profile,kind:'FULL_DESKTOP_SYNTHETIC_NAMESPACE',originalTimeoutCause:'UNKNOWN',phases:[],sourceHashes:{}};for(const dir of ['desktop','core'])for(const name of await fs.readdir(dir)){const source=path.join(dir,name);if((await fs.stat(source)).isFile())report.sourceHashes[source]=createHash('sha256').update(await fs.readFile(source)).digest('hex')}let running;
const hash=b=>createHash('sha256').update(b).digest('hex');
async function build(label){
 const stage=path.join(root,'stage-'+label);await fs.mkdir(stage);await fs.cp('desktop',path.join(stage,'desktop'),{recursive:true});await fs.cp('core',path.join(stage,'core'),{recursive:true});
 await fs.writeFile(path.join(stage,'entry.cjs'),`require('electron').app.setName(${JSON.stringify(namespace)});require('./desktop/main.cjs');\n// Independent build ${label}\n`);
 await fs.writeFile(path.join(stage,'package.json'),JSON.stringify({name:manifest.name,productName:namespace,version:manifest.version,main:'entry.cjs'}));
 const [out]=await packager({dir:stage,out:path.join(root,label),platform:'darwin',arch:'arm64',name:'VardoAI',appBundleId:'local.vardoai.desktop',electronVersion:manifest.devDependencies.electron,prune:false});
 const bundle=path.join(out,'VardoAI.app');execFileSync('codesign',['--force','--deep','--sign','-',bundle]);execFileSync('codesign',['--verify','--deep','--strict',bundle]);
 return {bundle,executablePath:path.join(bundle,'Contents/MacOS/VardoAI'),signature:spawnSync('codesign',['-d','-r-','--verbose=4',bundle],{encoding:'utf8'}).stderr};
}
async function phase(build,label,create){
 running=await _electron.launch({executablePath:build.executablePath,args:['--user-data-dir='+profile],timeout:30000});const w=await running.firstWindow();await w.locator('#choose').waitFor();
 const identity=await running.evaluate(({app})=>({name:app.getName(),version:process.versions.electron,packaged:app.isPackaged,appPath:app.getAppPath(),profile:app.getPath('userData')}));assert.equal(identity.name,namespace);assert.equal(identity.packaged,true);assert.equal(identity.version,'45.6.0');
 const ciphertext=create?null:(await fs.readFile(path.join(root,'synthetic.ciphertext'))).toString('base64');
 await running.evaluate(({app},{ciphertext,create})=>{
  const require=process.getBuiltinModule('node:module').createRequire(app.getAppPath()+'/package.json');const s=require('./desktop/secrets.cjs').getSecretService();
  globalThis.b005={pending:true,ticks:0};const timer=setInterval(()=>globalThis.b005.ticks++,10);
  globalThis.b005.promise=(async()=>{const ready=await s.ready();const operation=ready.status==='PASS'?await (create?s.encrypt('vardo-async-synthetic-only'):s.decrypt(Buffer.from(ciphertext,'base64'))):null;return {ready,operation:operation?{...operation,value:undefined,ciphertext:create&&operation.value?operation.value.toString('base64'):undefined,matches:!create&&operation.value?.result==='vardo-async-synthetic-only',shouldReEncrypt:operation.value?.shouldReEncrypt}:null};})().finally(()=>{globalThis.b005.pending=false;clearInterval(timer)});
 },{ciphertext,create});
 const samples=[];for(let i=0;i<60;i++){const t=performance.now();const state=await w.evaluate(async()=>{const s=await window.vardo.state();return {readiness:s.secrets.readiness,api:Object.keys(window.vardo)}});const main=await running.evaluate(()=>({pending:globalThis.b005.pending,ticks:globalThis.b005.ticks}));samples.push({latencyMs:performance.now()-t,...main,...state});if(!main.pending)break;await new Promise(r=>setTimeout(r,25));}
 const result=await running.evaluate(()=>globalThis.b005.promise);assert.equal(result.ready.status,'PASS');assert.equal(result.operation.status,'PASS');
 if(create)await fs.writeFile(path.join(root,'synthetic.ciphertext'),Buffer.from(result.operation.ciphertext,'base64'),{mode:0o600});else assert.equal(result.operation.matches,true);
 assert.ok(samples.every(x=>!x.api.some(k=>/secret|encrypt|decrypt/i.test(k))));
 // Controlled wait is a fixture, not evidence that native Keychain was delayed.
 const fixture=await running.evaluate(async({app})=>{const require=process.getBuiltinModule('node:module').createRequire(app.getAppPath()+'/package.json');const {SecretService}=require('./desktop/secrets.cjs');let release;const gate=new Promise(r=>release=r);const service=new SecretService({isAsyncEncryptionAvailable:()=>gate,encryptStringAsync:async()=>Buffer.from('fixture'),decryptStringAsync:async()=>({result:'fixture',shouldReEncrypt:false})});globalThis.b005Fixture={service,release,pending:true};service.ready().then(()=>globalThis.b005Fixture.pending=false);return service.status()});assert.equal(fixture.readiness,'PENDING');
 const fixtureSamples=[];for(let i=0;i<5;i++){const t=performance.now();await w.evaluate(()=>window.vardo.state());const pending=await running.evaluate(()=>globalThis.b005Fixture.pending);assert.equal(pending,true);fixtureSamples.push(performance.now()-t);}
 await running.evaluate(()=>globalThis.b005Fixture.release(true));
 const digest=hash(await fs.readFile(path.join(root,'synthetic.ciphertext')));
 report.phases.push({label,identity,result,samples,fixture:{label:'INJECTED_PENDING_BACKEND',ipcLatencyMs:fixtureSamples},ciphertextSha256:digest});await fs.writeFile(path.join(evidence,'result.json'),JSON.stringify(report,null,2));await running.close();running=null;
}
try{report.A=await build('A');await phase(report.A,'A-create',true);await phase(report.A,'A-restart',false);report.B=await build('B');await phase(report.B,'B-rebuild',false);assert.equal(new Set(report.phases.map(p=>p.ciphertextSha256)).size,1);report.status='PASS';await fs.copyFile(path.join(root,'synthetic.ciphertext'),path.join(evidence,'synthetic.ciphertext'));}catch(error){report.status='FAIL';report.error=String(error);throw error;}finally{await running?.close();await fs.writeFile(path.join(evidence,'result.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
