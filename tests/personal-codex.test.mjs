import test from 'node:test';import assert from 'node:assert/strict';
import {personalCodex} from '../desktop/personal-codex.mjs';
test('subscription projection admits exactly one virtual transcript, never a project path',async()=>{
 const provider=personalCodex(()=>({available:()=>true,async run({lease,prompt}){
  const frame={kind:'callback',callId:'1',tool:'files_read',arguments:{path:'source.txt'}};
  await assert.rejects(lease.reply({...frame,arguments:{path:'notes.md'}},assert.fail));
  await lease.reply(frame,r=>assert.deepEqual(JSON.parse(r.result.text),[{role:'user',content:'Привет'}]));
  assert(lease.complete());await assert.rejects(lease.reply(frame,assert.fail));assert.doesNotMatch(prompt,/Привет/);assert.match(prompt,/vardo[.]files_read/);return 'OK';
 }}));assert.equal(await provider.complete({model:'gpt-6.2-sol',messages:[{role:'user',content:'Привет'}],mode:'plan',signal:new AbortController().signal}),'OK');
});
test('Codex verification refuses unauthenticated subscriptions without fallback',async()=>{
 let opened=false;
 const adapter=personalCodex(()=>({available:()=>true}),{authenticated:async()=>false,reveal:()=>{opened=true}});
 await assert.rejects(adapter.models(),/Войдите/);assert(!opened);await assert.rejects(adapter.login(),/настройках/);assert(!opened);
});
