import test from 'node:test';
import assert from 'node:assert/strict';
import {projectWindow,personalWindow,personalInstruction} from '../desktop/chat-window.mjs';
import {personalCodex} from '../desktop/personal-codex.mjs';
import {complete,connection} from '../core/lmstudio.mjs';

const run=(prompt,result)=>({prompt,result,file:'',status:'Завершено'});
const model='gpt-6.2-sol',system='Инструкция «ёж»\n"\\',text='🚀\t\n"\\';
const bytes=v=>Buffer.byteLength(JSON.stringify(v));
for(const provider of ['lm','codex']){
 const limit=provider==='codex'?58000:131072;
 const size=messages=>bytes(provider==='codex'?messages:{model,messages,stream:false,temperature:0,max_tokens:2048,tools:[],tool_choice:'none'});
 const opts={provider,model,system,text};
 test(provider+': exact UTF-8/JSON boundary includes instruction, final turn, and whole newest pairs',()=>{
  const base=[{role:'system',content:system},{role:'user',content:text}];
  const room=limit-size(base);
  assert.equal(size(projectWindow({...opts,text:text+'x'.repeat(room)},[]).messages),limit);
  assert.throws(()=>projectWindow({...opts,text:text+'x'.repeat(room+1)},[]),{code:'CHAT_INPUT_TOO_LARGE'});
  const newest=run('1','😀'),prior=run('2','\\"\n');
  prior.result+='x'.repeat(limit-size(projectWindow(opts,[newest,prior]).messages));
  const full=projectWindow(opts,[newest,prior]);assert.equal(size(full.messages),limit);assert(!full.limited);
  prior.result+='a';
  const cut=projectWindow(opts,[newest,prior,run('3','small')]);assert(cut.limited);
  assert.deepEqual(cut.messages.map(x=>x.content),[system,'1','😀',text]);
 });
 test(provider+': project cap counts eligible pairs only and does not mutate local history',()=>{
  const rows=Array.from({length:9},(_,i)=>run('q'+i,'a'+i));
  rows.unshift({...run('x','x'),file:'note.txt'},...['Ошибка','Прервано','Остановлено','Выполняется'].map(status=>({...run('x','x'),status})),run('empty',''));
  const before=structuredClone(rows),out=projectWindow(opts,rows);
  assert(out.limited);assert.equal(out.messages.length,18);assert.equal(out.messages[1].content,'q7');assert.equal(out.messages.at(-2).content,'a0');
  assert.deepEqual(rows,before);assert(!projectWindow(opts,rows.slice(0,-1)).limited);
 });
}

test('LM planning instruction counted once at the real fetch boundary',async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original});let count=0;
 global.fetch=async(_,options)=>{
  count++;assert(Buffer.byteLength(options.body)<=131072);
  const {messages}=JSON.parse(options.body);assert.equal(messages.length,2);
  assert.equal(messages[0].content,personalInstruction('plan'));assert.equal(messages[1].content,text);
  return Response.json({model,choices:[{finish_reason:'stop',message:{role:'assistant',content:'ok'}}]});
 };
 const result=personalWindow({provider:'lm',model},'plan',[{role:'user',content:'old'},{role:'assistant',content:'я'.repeat(65400)},{role:'user',content:text}]);
 assert(result.limited);await complete(connection(model),[{role:'system',content:personalInstruction('plan')},...result.messages],[]);assert.equal(count,1);
});

test('Codex lease contains only the bounded projection and oversized input never reaches host',async()=>{
 let calls=0;
 const adapter=personalCodex(()=>({available:()=>true,async run({lease,prompt}){
  calls++;assert(!prompt.includes(text));assert(!prompt.includes(system));
  await lease.reply({kind:'callback',callId:'1',tool:'files_read',arguments:{path:'source.txt'}},frame=>{
   assert(Buffer.byteLength(frame.result.text)<=58000);
   assert.deepEqual(JSON.parse(frame.result.text).map(m=>m.content),[system,'recent','answer',text]);
  });return 'ok';
 }}));
 const signal=new AbortController().signal;
 const {messages}=projectWindow({provider:'codex',model,system,text},[run('recent','answer'),run('old','界'.repeat(20000))]);
 await adapter.complete({model,messages,signal});
 await assert.rejects(adapter.complete({model,signal,messages:[{role:'user',content:'界'.repeat(20000)}]}),{code:'CHAT_INPUT_TOO_LARGE'});
 assert.equal(calls,1);
});

for(const provider of ['lm','codex'])test(provider+': missing facts hint never expands the history window or displaces a full request',()=>{
 const opts={provider,model,text,system,warnOnMissingFacts:true};
 const rows=Array.from({length:8},(_,i)=>run('q'+i,'a'+i));
 const full=projectWindow(opts,rows);
 assert.equal(full.messages[0].content,system);
 const limited=projectWindow(opts,[...rows,run('secret','25 января')]);
 assert.match(limited.messages[0].content,/Не угадывай/);
 assert.deepEqual(limited.messages.slice(1),full.messages.slice(1));
 const size=m=>bytes(provider==='codex'?m:{model,messages:m,stream:false,temperature:0,max_tokens:2048,tools:[],tool_choice:'none'});
 const boundary=text+'x'.repeat((provider==='codex'?58000:131072)-size(projectWindow(opts,[]).messages));
 const tight=projectWindow({...opts,text:boundary},rows);
 assert(tight.limited);assert.deepEqual(tight.messages.map(m=>m.content),[system,boundary]);
});
