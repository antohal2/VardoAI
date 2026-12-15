// Local signing and offline end-to-end verification for the first 0.2 component release.
import {createPublicKey,createHash,verify} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {join,basename} from 'node:path';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {extractFile} from '@electron/asar';
import {payload,verifyPublisher} from '../desktop/release-proof026.mjs';
import {bundled,encode} from '../desktop/components026.mjs';
import {updates} from '../desktop/update023.mjs';

export const content={...bundled,templates:[...bundled.templates,
 {title:'Проверка результата',text:'Сопоставь результат с исходной задачей. Что подтверждено, какие вопросы остались и что проверить следующим шагом?'}]};
export async function artifacts(image){
 const hash=createHash('sha256');let size=0;
 for await(const b of createReadStream(image)){hash.update(b);size+=b.length}
 const version=basename(image).match(/^VardoAI-(0\.2\.6-rc\.1)-arm64\.dmg$/)?.[1];
 const asset={version,size,digest:'sha256:'+hash.digest('hex')};
 return {asset,imageProof:payload(asset),pack:encode(1,'0.2',content)};
}
export async function checkDelivery(key,asset,imageSig,pack,sig){
 await verifyPublisher(asset,key,async()=>[imageSig]);
 const db=new DatabaseSync(':memory:');
 try{
  db.exec('CREATE TABLE preferences(key TEXT PRIMARY KEY,value INTEGER NOT NULL)');
  const transport=async(url,opt)=>{
   assert.equal(opt.credentials,'omit');
   const root='https://github.com/antohal2/VardoAI/releases/download/';
   if(url.startsWith('https://api.github.com/repos/antohal2/VardoAI/releases?'))return Response.json([
    {draft:false,prerelease:true,tag_name:'components-1',assets:[{name:'components-0.2.json'}]},
    {draft:false,prerelease:true,tag_name:'v'+asset.version,assets:[{...asset,name:'VardoAI-'+asset.version+'-arm64.dmg'}]}]);
   if(url===root+'components-1/components-0.2.json')return new Response(pack);
   if(url===root+'components-1/components-0.2.json.sig')return new Response(sig);
   if(url===root+'v'+asset.version+'/VardoAI-'+asset.version+'-arm64.dmg.sig')return new Response(imageSig);
   throw Error('Unexpected artifact request');
  };
  const make=version=>updates({app:{getVersion:()=>version},db,transport,releaseKey:key,preflight:async()=>{throw Error('ad hoc')}});
  const old=make('0.2.5');
  assert.equal((await old.request('check')).available,undefined);
  await old.request('preview');assert.equal((await old.request('check')).available,asset.version);
  const current=make(asset.version);
  assert.equal((await current.request('check')).available,undefined);
  assert.deepEqual(current.content(),content);
  await current.request('componentRollback',1);
  assert.deepEqual(current.content(),bundled);
  assert.equal((await current.request('componentCheck')).components.current,0);
 }finally{db.close()}
}
export async function finalize(image,archive,pem,signer,out){
 const key=createPublicKey(await readFile(pem));
 const der=key.export({format:'der',type:'spki'});
 const packaged=extractFile(archive,'desktop/release-proof026.mjs').toString();
 assert(packaged.includes("Buffer.from('"+der.toString('base64')+"','base64')"));
 assert.equal(JSON.parse(extractFile(archive,'package.json')).version,'0.2.6-rc.1');
 assert(extractFile(archive,'desktop/components026.mjs').length);
 const {asset,imageProof,pack}=await artifacts(image);
 const sign=data=>{
  console.log('Подтвердите подпись на Mac ·',createHash('sha256').update(data).digest('hex').slice(0,16));
  const sig=execFileSync(signer,['sign'],{input:data});
  assert.equal(sig.length,64);assert(verify(null,data,key,sig));return sig;
 };
 const imageSig=sign(imageProof),sig=sign(pack);
 await checkDelivery(key,asset,imageSig,pack,sig);
 const manifest='components-0.2.json';
 const files=[[basename(image)+'.sig',imageSig],[manifest,pack],[manifest+'.sig',sig],['publisher.pem',await readFile(pem)]];
 let sums=asset.digest.slice(7)+'  '+basename(image)+'\n';
 for(const [name,bytes] of files){
  await writeFile(join(out,name),bytes,{flag:'wx'});
  sums+=createHash('sha256').update(bytes).digest('hex')+'  '+name+'\n';
 }
 await writeFile(join(out,'SHA256SUMS.txt'),sums,{flag:'wx'});
 console.log('Verified publisher fingerprint (SPKI SHA256)',createHash('sha256').update(der).digest('hex'));
 console.log('DMG',asset.size,asset.digest);
}
