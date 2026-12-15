import test from 'node:test';
import {generateKeyPairSync,sign} from 'node:crypto';
import {writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {artifacts,checkDelivery} from '../scripts/rc026.mjs';
test('RC offer, component application and rollback with signed artifacts and simulated release feed',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'rc026-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const name=join(dir,'VardoAI-0.2.6-rc.1-arm64.dmg');
 await writeFile(name,'fixture');
 const {publicKey,privateKey}=generateKeyPairSync('ed25519');
 const {asset,imageProof,pack}=await artifacts(name);
 const imageSig=sign(null,imageProof,privateKey),sig=sign(null,pack,privateKey);
 await checkDelivery(publicKey,asset,imageSig,pack,sig);
 await assert.rejects(checkDelivery(publicKey,{...asset,size:10},imageSig,pack,sig));
 pack[4]^=1;await assert.rejects(checkDelivery(publicKey,asset,imageSig,pack,sig));
});
test('finalization checks the packaged pin, writes both proofs and a verifiable manifest',async t=>{
 const {createPackage}=await import('@electron/asar');
 const {mkdir,readFile}=await import('node:fs/promises');
 const {execFileSync}=await import('node:child_process');
 const {finalize}=await import('../scripts/rc026.mjs');
 const {pinPublisher}=await import('../scripts/pin-publisher026.mjs');
 const dir=await mkdtemp(join(tmpdir(),'fixture026-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const stage=join(dir,'src'),out=join(dir,'out'),image=join(out,'VardoAI-0.2.6-rc.1-arm64.dmg');
 await mkdir(join(stage,'desktop'),{recursive:true});await mkdir(out);
 await writeFile(image,'test image');
 await writeFile(join(stage,'package.json'),JSON.stringify({version:'0.2.6-rc.1'}));
 for(const name of ['components026.mjs','release-proof026.mjs']){
  await writeFile(join(stage,'desktop',name),await readFile('desktop/'+name));
 }
 const {publicKey,privateKey}=generateKeyPairSync('ed25519'),pub=join(dir,'public.pem');
 await writeFile(pub,publicKey.export({format:'pem',type:'spki'}));
 const signer=join(dir,'test.cjs'),archive=join(dir,'app.asar');
 await writeFile(signer,'#!'+process.execPath+'\nconst key='+JSON.stringify(privateKey.export({format:'pem',type:'pkcs8'}))+';process.stdout.write(require("node:crypto").sign(null,require("node:fs").readFileSync(0),key));',{mode:0o700});
 await pinPublisher(stage,pub);await createPackage(stage,archive);
 const wrong=join(dir,'wrong.pem');
 await writeFile(wrong,generateKeyPairSync('ed25519').publicKey.export({format:'pem',type:'spki'}));
 await assert.rejects(finalize(image,archive,wrong,signer,out));
 await finalize(image,archive,pub,signer,out);
 assert.equal((await readFile(image+'.sig')).length,64);
 assert.equal((await readFile(join(out,'components-0.2.json.sig'))).length,64);
 execFileSync('/usr/bin/shasum',['-a','256','-c','SHA256SUMS.txt'],{cwd:out});
});
