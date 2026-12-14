import test from 'node:test';
import assert from 'node:assert/strict';
import {choose,download,anonymous,verifyApp} from '../desktop/update023.mjs';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
const item=(v,extra={})=>({tag_name:'v'+v,draft:false,prerelease:false,assets:[{name:`VardoAI-${v}-arm64.dmg`,size:3,digest:'sha256:'+createHash('sha256').update('abc').digest('hex')}],...extra});
test('stable, explicit prerelease, semver order and incompatible assets',()=>{
 const releases=[item('1.0.0',{draft:true}),item('0.2.9'),item('0.2.10'),item('0.3.0-beta.2'),item('0.3.0-beta.10'),item('0.5.0',{assets:[]})];
 assert.equal(choose(releases,'0.2.3',false).version,'0.2.10');assert.equal(choose(releases,'0.2.3',true).version,'0.3.0-beta.10');assert.equal(choose(releases,'0.3.0',true),null);
});
test('anonymous redirect boundary, rate limits, interrupted and corrupt bodies, retry',async()=>{
 const dir=await mkdtemp(tmpdir()+'/update-'),asset=choose([item('1.0.0')],'0.2.3',false);
 for(const body of ['ab','abd','abcd'])await assert.rejects(download(asset,dir,null,async()=>new Response(body)));
 const file=await download(asset,dir,null,async()=>new Response('abc'));assert.equal(await readFile(file,'utf8'),'abc');
 await assert.rejects(anonymous(asset.url,null,async()=>Response.redirect('https://example.org')),/адрес/);
 await assert.rejects(anonymous(asset.url,null,async()=>new Response('',{status:429})),/Лимит/);
 const ac=new AbortController();ac.abort();await assert.rejects(download(asset,dir,ac.signal,async()=>new Response('abc')));
 await assert.rejects(verifyApp(dir,'1.0.0'),/подпис/);
});
test('loopback feed serves exactly staged bytes to an injected updater, not a live install',async()=>{
 const {EventEmitter}=await import('node:events'),{stage}=await import('../desktop/update023.mjs');
 const dest=await mkdtemp(tmpdir()+'/update-'),zip=await download(choose([item('1.0.0')],'0.2.3',false),dest,null,async()=>new Response('abc'));
 const updater=new EventEmitter();updater.setFeedURL=({url})=>updater.url=url;
 updater.checkForUpdates=async()=>{try{const info=await (await fetch(updater.url)).json();assert.equal(info.name,'1.0.0');assert.equal(await (await fetch(info.url)).text(),'abc');updater.emit('update-downloaded')}catch(e){updater.emit('error',e)}};
 await stage(updater,zip,'1.0.0');
});