import test from 'node:test';
import assert from 'node:assert/strict';
import {realpath,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {updates} from '../desktop/update023.mjs';

for(const mode of ['success','corrupt','cancel','channel','stale','replace','signed']){
 test('manual DMG · '+mode,async t=>{
  const dir=await mkdtemp(join(await realpath(tmpdir()),'manual024-'));
  const db=new DatabaseSync(':memory:');
  t.after(async()=>{db.close();await rm(dir,{recursive:true,force:true})});
  db.exec('CREATE TABLE preferences(key TEXT PRIMARY KEY,value INTEGER)');
  const original='VardoAI-0.2.5-arm64.dmg',saved='VardoAI-0.2.5-arm64 (1).dmg';
  await writeFile(join(dir,original),'existing');
  const opened=[],downloads=[],started=Promise.withResolvers();
  let payload='abc';
  const transport=async(url,{signal,credentials})=>{
   assert.equal(credentials,'omit');
   if(url.startsWith('https://api.github.com/'))return Response.json([{
    tag_name:'v0.2.5',draft:false,prerelease:false,assets:[{name:original,size:3,
     digest:'sha256:'+createHash('sha256').update(payload).digest('hex'),
     browser_download_url:'https://example.org/ignore'}]}]);
   downloads.push(url);
   if(mode==='cancel'||mode==='channel'){
    started.resolve();
    await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
   }
   return new Response(mode==='corrupt'?'bad':payload);
  };
  const {request}=updates({app:{getVersion:()=> '0.2.4',getPath:k=>{assert.equal(k,'downloads');return dir}},
   db,transport,preflight:async()=>{if(mode!=='signed')throw Error('adhoc')},
   reveal:file=>opened.push(file)});
  const s=await request('check');
  assert.equal(s.available,'0.2.5');assert.equal(downloads.length,0);
  if(mode==='replace'){payload='def';await request('check')}
  const timeout=t.mock.method(AbortSignal,'timeout');
  const pending=request('manual',mode==='stale'?'old':s.manualId);
  if(mode==='cancel'||mode==='channel'){await started.promise;await request(mode==='channel'?'preview':'cancel')}
  const result=await pending;
  assert.equal(timeout.mock.calls[0].arguments[0],30*60*1000);
  assert.equal(result.ready,false);assert.equal(result.busy,false);
  assert.equal(await readFile(join(dir,original),'utf8'),'existing');
  if(['replace','stale','signed'].includes(mode))assert.equal(downloads.length,0);
  else assert.deepEqual(downloads,['https://github.com/antohal2/VardoAI/releases/download/v0.2.5/'+original]);
  if(mode==='success'){
   assert.deepEqual(opened,[join(dir,saved)]);
   assert.equal(await readFile(opened[0],'utf8'),'abc');
   assert.match(execFileSync('/usr/bin/xattr',['-p','com.apple.quarantine',opened[0]],{encoding:'utf8'}),/^0083;/);
   assert.match(result.message,/SHA-256/);
   assert.deepEqual((await readdir(dir)).sort(),[saved,original]);
  }else{
   assert.deepEqual(opened,[]);assert.deepEqual(await readdir(dir),[original]);
  }
 });
}
