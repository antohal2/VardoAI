import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,mkdirSync,copyFileSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {bundled,encode} from '../desktop/components026.mjs';
import {updates} from '../desktop/update023.mjs';
import {payload} from '../desktop/release-proof026.mjs';
import {pinPublisher} from '../scripts/pin-publisher026.mjs';

const {publicKey,privateKey}=generateKeyPairSync('ed25519');
function fixture(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE preferences(key TEXT PRIMARY KEY,value INTEGER NOT NULL)');
 const dir=mkdtempSync(join(tmpdir(),'packs026-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const f={db,dir,urls:[],rows:[],files:new Map(),changes:0};
 f.start=(key=publicKey,version='0.2.6')=>{
  f.api=updates({db,app:{getVersion:()=>version,getPath:()=>dir},releaseKey:key,
   changed:()=>f.changes++,preflight:async()=>{throw Error('adhoc')},transport:async(url,opt)=>{
    assert.equal(opt.credentials,'omit');f.urls.push(url);
    if(url.startsWith('https://api.github.com/'))return Response.json(f.rows);
    if(f.delay)return f.delay(opt.signal);
    return new Response(f.files.get(url),{status:f.files.has(url)?200:404});
   }});
  f.call=f.api.request;
 };
 f.offer=(n,line='0.2',bytes=encode(n,line,{...bundled,planHint:'Plan '+n}),key=privateKey)=>{
  const name='components-'+line+'.json',tag='components-'+n,url='https://github.com/antohal2/VardoAI/releases/download/'+tag+'/'+name;
  f.rows.unshift({tag_name:tag,draft:false,prerelease:true,assets:[{name}]});
  f.files.set(url,bytes);f.files.set(url+'.sig',sign(null,bytes,key));return url;
 };
 f.start();return f;
}
test('signed components activate, reload, roll back once and never replay',async t=>{
 const f=fixture(t);
 for(const n of [1,2,3]){
  f.offer(n);const s=await f.call('check');assert.equal(s.components.current,n);assert.equal(s.components.previous,n-1);
  assert.equal(f.api.content().planHint,'Plan '+n);
 }
 assert.equal(f.db.prepare('select count(*) n from component_pack026').get().n,2);
 f.start();assert.equal(f.api.content().planHint,'Plan 3');
 assert.equal((await f.call('componentRollback',2)).components.current,3);
 const s=await f.call('componentRollback',3);assert.equal(s.components.current,2);assert(!s.components.automatic);
 assert.equal((await f.call('componentCheck')).components.current,2);
 f.offer(4);assert.equal((await f.call('check')).components.current,2);
 assert.equal((await f.call('componentCheck')).components.current,4);
 assert.equal((await f.call('componentClear',4)).components.previous,null);
 assert.equal(f.db.prepare('select count(*) n from component_pack026').get().n,1);
});
test('tampering, unknown fields, wrong line, oversized data, forged signature and tag mismatch fail closed',async t=>{
 const f=fixture(t);f.offer(1);await f.call('check');
 for(const bad of [{...bundled,permissions:['read']},{...bundled,templates:[{title:'x',text:'<script>'}]},{...bundled,templates:[]}]){
  assert.throws(()=>encode(2,'0.2',bad));
 }
 for(const bytes of [encode(3,'0.2',bundled),encode(2,'0.3',bundled),Buffer.alloc(65537),Buffer.from('{}'),Buffer.from(encode(2,'0.2',bundled).toString().replace('sha256','digest'))]){
  f.offer(2,'0.2',bytes);assert.equal((await f.call('check')).components.current,1);
 }
 const url=f.offer(2,'0.2',undefined,generateKeyPairSync('ed25519').privateKey);
 assert.equal((await f.call('check')).components.current,1);
 f.files.set(url+'.sig',Buffer.alloc(65));assert.equal((await f.call('check')).components.current,1);
 f.offer(2);f.files.get(url)[9]^=1;assert.equal((await f.call('check')).components.current,1);
 f.start(null);assert.equal((await f.call('check')).components.current,0);assert.equal(f.api.content(),bundled);
});
test('startup checks both slots and recovers from corrupt storage',async t=>{
 const f=fixture(t);f.offer(1);await f.call('check');f.offer(2);await f.call('check');
 f.db.exec("UPDATE component_pack026 SET bytes=x'01' WHERE seq=2");f.start();
 assert.equal(f.api.content().planHint,'Plan 1');assert(!(await f.call('state')).components.automatic);
 f.db.exec("UPDATE component_pack026 SET sig=x'00'");f.start();
 assert.equal(f.api.content(),bundled);assert.equal((await f.call('componentCheck')).components.current,0);
});
test('SQLite failure leaves active pack and high-water mark unchanged',async t=>{
 const f=fixture(t);f.offer(1);await f.call('check');f.offer(2);
 f.db.exec("CREATE TRIGGER fail BEFORE UPDATE ON component_state026 BEGIN SELECT RAISE(ABORT,'no space'); END");
 assert.equal((await f.call('check')).components.current,1);assert.equal(f.api.content().planHint,'Plan 1');
 f.db.exec('DROP TRIGGER fail');assert.equal((await f.call('check')).components.current,2);
});
test('cancel during transfer and incompatible releases leave built-in components intact',async t=>{
 const f=fixture(t);f.offer(1,'0.3');await f.call('check');assert.equal(f.urls.length,1);
 f.offer(2);const start=Promise.withResolvers();
 f.delay=signal=>new Promise((_,reject)=>{signal.addEventListener('abort',()=>reject(signal.reason));start.resolve()});
 const work=f.call('check');await start.promise;await f.call('cancel');
 assert.equal((await work).components.current,0);assert.equal(f.changes,0);
});
test('offline CLI signing and staged public-key bootstrap round trip',async t=>{
 const f=fixture(t),d=f.dir;
 mkdirSync(join(d,'desktop'));copyFileSync('desktop/release-proof026.mjs',join(d,'desktop/release-proof026.mjs'));
 writeFileSync(join(d,'key'),privateKey.export({format:'pem',type:'pkcs8',cipher:'aes-256-cbc',passphrase:'fixture'}));
 writeFileSync(join(d,'pub'),publicKey.export({format:'pem',type:'spki'}));
 await assert.rejects(pinPublisher(d,join(d,'key')));
 await pinPublisher(d,join(d,'pub'));
 const mod=await import(pathToFileURL(join(d,'desktop/release-proof026.mjs')));
 f.start(mod.publisherKey);
 execFileSync(process.execPath,['scripts/sign-components026.mjs','1','0.2','-',join(d,'key'),d],{input:'fixture\n'});
 const url=f.offer(1);for(const ext of ['','.sig'])f.files.set(url+ext,readFileSync(join(d,'components-0.2.json'+ext)));
 assert.equal((await f.call('check')).components.current,1);
});
test('signed DMG prefetch is opt-in and deduplicated, installation stays manual',async t=>{
 const f=fixture(t),bytes=Buffer.from('abc'),version='0.2.7',name='VardoAI-0.2.7-arm64.dmg';
 const asset={name,size:3,digest:'sha256:'+createHash('sha256').update(bytes).digest('hex')};
 const url='https://github.com/antohal2/VardoAI/releases/download/v0.2.7/'+name;
 f.rows=[{tag_name:'v0.2.7',draft:false,prerelease:false,assets:[asset]}];
 f.files.set(url,bytes);f.files.set(url+'.sig',sign(null,payload({...asset,version}),privateKey));
 await f.call('check');assert.deepEqual(readdirSync(f.dir),[]);
 await f.call('imageAuto');const s=await f.call('check');assert(!s.ready);assert(s.restriction);
 await f.call('check');assert.deepEqual(readdirSync(f.dir),[name],s.message);
 assert.equal(f.urls.filter(x=>x===url).length,1);
});
