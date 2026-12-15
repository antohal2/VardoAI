import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {payload,verifyPublisher} from '../desktop/release-proof026.mjs';
import {updates} from '../desktop/update023.mjs';
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
const asset={version:'0.2.6',size:3,digest:'sha256:'+createHash('sha256').update('abc').digest('hex'),url:'https://github.com/antohal2/VardoAI/releases/download/v0.2.6/VardoAI-0.2.6-arm64.dmg'};
const sig=sign(null,payload(asset),privateKey);
test('publisher proof binds version, size and digest to the pinned key',async()=>{
 const load=()=>[sig.subarray(0,20),sig.subarray(20)];
 await verifyPublisher(asset,publicKey,load);
 for(const change of [{size:4},{version:'0.2.7'},{digest:'sha256:'+'1'.repeat(64)}])
  await assert.rejects(verifyPublisher({...asset,...change},publicKey,load));
 for(const key of [generateKeyPairSync('ed25519').publicKey,null,privateKey])
  await assert.rejects(verifyPublisher(asset,key,load));
 for(const body of [[],[sig.subarray(1)],[sig,Buffer.alloc(1)],[Buffer.alloc(2048)]])
  await assert.rejects(verifyPublisher(asset,publicKey,()=>body));
});
test('offline signing tool produces a compatible detached signature',async t=>{
 const d=mkdtempSync(join(tmpdir(),'proof026-'));t.after(()=>rmSync(d,{recursive:true,force:true}));
 const file=join(d,'VardoAI-0.2.6-arm64.dmg'),key=join(d,'test.pem');
 writeFileSync(file,'abc');writeFileSync(key,privateKey.export({format:'pem',type:'pkcs8',cipher:'aes-256-cbc',passphrase:'fixture'}),{mode:0o600});
 execFileSync(process.execPath,['scripts/sign-release026.mjs',file,key],{input:'fixture\n'});
 await verifyPublisher(asset,publicKey,()=>[readFileSync(file+'.sig')]);
});
test('pinned channel rejects missing or invalid proof without retaining an earlier download',async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE preferences(key TEXT PRIMARY KEY,value INTEGER)');
 let proof=new Response(sig),downloads=0;
 const {request}=updates({db,app:{getVersion:()=> '0.2.5'},releaseKey:publicKey,
  preflight:async()=>{throw Error('ad hoc')},transport:async(url,opts)=>{
   assert.equal(opts.credentials,'omit');
   if(url===asset.url+'.sig')return proof;
   if(url===asset.url)downloads++;
   return Response.json([{tag_name:'v0.2.6',draft:false,prerelease:false,assets:[{name:'VardoAI-0.2.6-arm64.dmg',size:asset.size,digest:asset.digest}]}]);
  }});
 const first=await request('check');assert.equal(first.available,asset.version);
 for(proof of [new Response(null,{status:404}),new Response(Buffer.alloc(64))]){
  const failed=await request('check');assert.match(failed.message,/подпись выпуска/);
  assert(!failed.available&&!failed.ready&&!failed.manualId);
  await request('manual',first.manualId);await request('fetch');assert.equal(downloads,0);
 }
});
