import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,state} from './stage4-doc-ui-fixture.mjs';
import {safeCode,recovery} from '../desktop/chat-recovery.mjs';
import {verifiedAnswer} from '../desktop/codex-host.mjs';
for(const [ok,answer,code] of [[false,'untrusted','CODEX_CONTEXT_UNCONFIRMED'],[true,undefined,'CODEX_NO_ANSWER'],[true,'  ','CODEX_EMPTY_ANSWER'],[true,42,'CODEX_STATE']]){
 test('Codex reports '+code,()=>{
  assert.throws(()=>verifiedAnswer(ok,answer),{code});
  assert.equal(safeCode(code),code);assert.equal(recovery(code).action,'retry');
  assert.doesNotMatch(recovery(code).message,/untrusted/);
 });
}
test('Codex accepts only verified text and separates interruptions',()=>{
 assert.equal(verifiedAnswer(true,'OK'),'OK');
 assert.notEqual(recovery('CODEX_ABORTED').category,recovery('CANCELLED').category);
 assert.equal(recovery('CODEX_DNS').category,'offline');
 assert.equal(safeCode('secret-provider-detail'),'PERSONAL_PROVIDER_ERROR');
});
for(const root of ['/Users/example/Documents/test','/Users/example/Documents-old/test']){
 const docs=root.includes('/Documents/');
 const create=()=>fixture(state({project:{roots:[{folder:root,enabled:1}],sources:[]}}),{route:'files'});
 test('file access notice on list and recovery '+root,async()=>{
  const f=create();f.handlers.files=async()=>({ok:false,code:'FILE_ACCESS_DENIED'});
  await f.click('list');
  assert.match(f.text(),/отказала в доступе/);
  assert.equal(f.text().includes('Файлы и папки'),docs);
  f.handlers.files=async()=>({ok:true,items:[],warnings:[],truncated:false,completeness:'complete'});
  await f.click('list');assert.match(f.text(),/Папка пуста/);assert.doesNotMatch(f.text(),/отказала в доступе/);
 });
 test('partial text search retains matches and reports failed traversal '+root,async()=>{
  const f=create();f.handlers.files=async()=>({ok:true,items:[{path:'found.txt'}],warnings:[{path:'',code:'FILE_IO'}],completeness:'partial'});
  await f.input('query','needle');await f.click('search-text');
  assert.match(f.key('notice').textContent,/не полностью/);
  assert.equal(f.key('notice').textContent.includes('Файлы и папки'),docs);
  assert.match(f.text(),/found.txt/);assert.doesNotMatch(f.text(),/отказала в доступе/);
 });
}
