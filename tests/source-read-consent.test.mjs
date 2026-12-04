import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Exercise the actual interactive app callback, not a duplicate implementation.
const source=fs.readFileSync(new URL('../desktop/main.cjs',import.meta.url),'utf8');
const line=source.split('\n').find(l=>l.includes('approve:async({name,markdown,text,summary,tool,resource,purpose,actionDigest})'));
assert.ok(line);
function fixture(answer={response:0},during=()=>{}) {
 const ac=new AbortController(),calls=[],events=[],parent={id:71};
 const approve=vm.runInNewContext('('+line.trim().slice('approve:'.length)+')',{
  composerReturn:{denied(){}},focusTicket:{},nativeAnswers:{get:()=>1},
  ac,id:'synthetic-run',mode:'read',e:{sender:{}},path:{basename:()=> 'synthetic.txt'},
  store:{update(){},record:(...args)=>events.push(args)},refresh(){},
  BrowserWindow:{fromWebContents:()=>parent},
  approval:async(w,o)=>{calls.push({w,o});during(ac);if(answer instanceof Error)throw answer;return answer;}
 });
 return {ac,calls,events,parent,approve};
}
const preview={resource:'/synthetic/source.txt',purpose:'context',actionDigest:'synthetic-digest'};
for(const tool of ['files_read','files_extract_document'])test(`${tool}: distinct safe cancel preserves native default deny`,async()=>{
 const f=fixture();assert.equal(await f.approve({...preview,tool}),false);
 assert.equal(f.calls[0].w,f.parent);const o=f.calls[0].o;
 assert.equal(o.message,'Прочитать файл для AI?');assert.deepEqual(Array.from(o.buttons),['Отклонить','Разрешить один раз','Отмена']);
 assert.equal(o.defaultId,0);assert.equal(o.cancelId,2);assert.equal(o.signal,f.ac.signal);
});
test('unrelated interactive write keeps its existing dialog configuration',async()=>{
 const f=fixture();await f.approve({...preview,tool:'files_write_text'});const o=f.calls[0].o;
 assert.deepEqual(Array.from(o.buttons),['Отклонить','Разрешить один раз']);assert.equal(o.defaultId,0);assert.equal(o.cancelId,0);
});
for(const response of [0,2,-1,3,undefined,null,'1',true,1.5])test(`response ${typeof response}:${String(response)} never grants`,async()=>{
 const f=fixture({response});assert.equal(await f.approve({...preview,tool:'files_read'}),false);assert.equal(f.events[0][1],'denied');
});
test('only explicit numeric response 1 allows once',async()=>{
 const f=fixture({response:1});assert.equal(await f.approve({...preview,tool:'files_read'}),true);assert.equal(f.events[0][1],'approved_once');
});
test('abort followed by a late explicit allow never grants',async()=>{
 const f=fixture({response:1},ac=>ac.abort());assert.equal(await f.approve({...preview,tool:'files_read'}),false);assert.equal(f.events[0][1],'denied');
});
test('already aborted never opens consent',async()=>{
 const f=fixture({response:1});f.ac.abort();assert.equal(await f.approve({...preview,tool:'files_read'}),false);assert.equal(f.calls.length,0);
});
test('native rejection does not record approval',async()=>{
 const f=fixture(new Error('native closed'));await assert.rejects(f.approve({...preview,tool:'files_read'}),/native closed/);assert.equal(f.events.length,0);
});
