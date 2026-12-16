import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const api=()=>require('../desktop/native-review.cjs');
const p={projectId:'/QA',runId:'R',digest:'abc',model:'test',preview:{tool:'files_read',resource:'/QA/a',sources:[{rootId:'/QA',path:'a'},{rootId:'/QA',path:'b'}]}};
test('inspection sees the same complete snapshot; returning from details cannot authorize',async()=>{
 const raw=JSON.stringify({...p,tail:'LAST'.repeat(5000)}), opt=api().backgroundOptions(p,raw,'Проверка','http://127.0.0.1:1234/v1');let calls=0,seen;
 const result=await api().present(opt,async o=>{assert.equal(o.defaultId,0);assert.notEqual(o.cancelId,1);assert.ok(o.detail.length<510);assert.match(o.detail,/2/);assert.match(o.detail,/LM Studio/);assert.match(o.detail,/Проверка/);return {response:++calls===1?o.buttons.indexOf('Все параметры…'):o.cancelId}},async s=>{seen=s;return true});
 assert.ok(seen.includes(raw));assert.notEqual(result.response,1);assert.equal(calls,2);
});
test('large arbitrary previews have a bounded sheet and exact inert disclosure; abort while inspecting denies',async()=>{
 const ac=new AbortController(), detail='\n'.repeat(4000)+'<script>hidden suffix</script>',message='x'.repeat(9000);let calls=0;
 const a=await api().present({title:'Настройка',message,detail,buttons:['Нет','Да'],defaultId:0,cancelId:0,signal:ac.signal},async o=>{calls++;assert.ok(o.message.length+o.detail.length<600);return {response:o.buttons.indexOf('Все параметры…')}},async s=>{assert.ok(s.includes(message)&&s.endsWith(detail));ac.abort();return true});assert.equal(calls,1);assert.notEqual(a.response,1);
});
test('unsupported checkpoint has no approval path',()=>assert.throws(()=>api().backgroundOptions({...p,preview:{tool:'unknown'}},'{}','x','loopback'),/UNSUPPORTED/));
test('no affirmative choice before hidden effect is displayed, and a new request starts unreviewed',async()=>{
 const o={message:'Команда',detail:'A'.repeat(500)+'B',buttons:['Нет','Выполнить'],defaultId:0,cancelId:0};
 for(const finish of [true,false]){let inspected=false,calls=0;const a=await api().present(o,async s=>{calls++;assert.equal(s.buttons.includes('Выполнить'),inspected);return {response:1}},async text=>{assert.ok(text.endsWith(o.detail));inspected=finish;return finish});assert.equal(a.response,finish?1:0);assert.equal(calls,finish?2:1)}
});
test('folder summary preserves scope and details do not grant permission',async()=>{
 const opt=api().folderOptions({resource:'/QA/x\ny',actionDigest:'abc',tool:'files_list'});
 assert.ok(!opt.detail.includes('files_list')&&opt.detail.includes('x\\ny'));
 const answers=[2,0];let shown;
 const result=await api().present(opt,async()=>({response:answers.shift()}),async s=>{shown=s;return true});
 assert.match(shown,/abc/);assert.equal(result.response,0);
});
test('cloud review preserves exact projection and requires a distinct native decision',async()=>{
 const detail=JSON.stringify([{role:'user',content:'x\n</pre> привет'}]);
 assert.match(api().cloudText(detail),/x\n<\/pre> привет/);
 for(const [decision,abort,expected] of [[false,false,0],[true,false,0],['approved',true,0],['approved',false,1]]){
  const ac=new AbortController();
  const result=await api().present({cloud:{model:'qa'},detail,buttons:['Нет','Да'],cancelId:0,defaultId:0,signal:ac.signal},()=>assert.fail(),async s=>{assert.equal(s,detail);if(abort)ac.abort();return decision});
  assert.equal(result.response,expected);
 }
});
test('cloud review leads with the latest request and keeps the complete ordered transcript',()=>{
 const raw=JSON.stringify([{role:'system',content:'policy'},{role:'user',content:'first'},{role:'assistant',content:'reply'},{role:'user',content:'last'}]);
 const review=api().cloudText(raw);
 assert.ok(review.indexOf('last')<review.indexOf('policy'));
 assert.match(review,/policy.*first.*reply.*last/s);
 assert.equal(api().cloudText('{"unknown":true}'),'{"unknown":true}');
});
