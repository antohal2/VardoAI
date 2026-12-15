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
import {confirmPlanSource} from '../desktop/personal-codex.mjs';
test('Codex plan transfer is explicit, limited to filtered bytes and checked during virtual read',async()=>{
 const suffix='matched row only';
 let valid=true;const fresh=()=>{if(!valid)throw Error('revoked')};
 await assert.rejects(confirmPlanSource({suffix,fresh,confirm:async()=>false}),{code:'STEP_DECLINED'});
 await confirmPlanSource({suffix,fresh,confirm:async(title,detail)=>{assert.match(title,/Codex/);assert.equal(detail,suffix);return true}});
 const provider=personalCodex(()=>({available:()=>true,async run({lease}){
  valid=false;
  await lease.reply({kind:'callback',callId:'1',tool:'files_read',arguments:{path:'source.txt'}},assert.fail);
 }}));
 await assert.rejects(provider.complete({model:'gpt-6.2-sol',messages:[{role:'user',content:suffix}],fresh,signal:new AbortController().signal}),/revoked/);
});
