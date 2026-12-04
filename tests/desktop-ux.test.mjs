import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const load=()=>require('../desktop/draft-session.cjs').createDraftSession();
test('draft sessions isolate projects and dialogs and reject stale cross-window edits',()=>{
 const s=load();const a=s.read('/a','d');assert.equal(a.prompt,'');
 const edited=s.update('/a','d',{revision:a.revision,patch:{prompt:'unsent',file:'brief.txt'}});
 assert.equal(edited.ok,true);assert.equal(s.read('/a','d').prompt,'unsent');
 assert.equal(s.update('/a','d',{revision:a.revision,patch:{prompt:'stale'}}).code,'DRAFT_CONFLICT');
 assert.equal(s.read('/a','d').prompt,'unsent');assert.equal(s.read('/b','d').prompt,'');assert.equal(s.read('/a','other').file,'');
 assert.throws(()=>s.update('/a','d',{revision:1,patch:{origin:'http://evil'}}),/INVALID_DRAFT/);
});
test('submission prevents simultaneous sends, consumes only submitted prompt, retains edits made during run',async()=>{
 const s=load();s.update('/a','d',{revision:0,patch:{prompt:'first'}});let finish;const held=new Promise(r=>finish=r);
 const first=s.submit('/a','d','first',()=>held);assert.equal(s.read('/a','d').sending,true);
 await assert.rejects(s.submit('/a','d','first',async()=>{}),/DRAFT_ALREADY_SENT/);
 s.consume('/a','d','first');assert.equal(s.read('/a','d').prompt,'');
 s.update('/a','d',{revision:s.read('/a','d').revision,patch:{prompt:'next'}});finish();await first;
 assert.equal(s.read('/a','d').prompt,'next');assert.equal(s.read('/a','d').sending,false);
});
test('initial setup adopts an unbound draft once without moving another dialog draft',()=>{
 const s=load();s.update('/a',null,{revision:0,patch:{prompt:'typed before setup',file:'brief.txt'}});
 s.adopt('/a','first');assert.equal(s.read('/a','first').prompt,'typed before setup');assert.equal(s.read('/a',null).prompt,'');
 s.adopt('/a','second');assert.equal(s.read('/a','second').prompt,'');assert.equal(s.read('/a','first').prompt,'typed before setup');
});
test('failed pre-dispatch preserves draft and permits explicit retry',async()=>{
 const s=load();s.update('/a','d',{revision:0,patch:{prompt:'retry'}});
 await assert.rejects(s.submit('/a','d','retry',async()=>{throw Error('invalid')}),/invalid/);
 assert.equal(s.read('/a','d').prompt,'retry');await s.submit('/a','d','retry',async()=>{});
});
test('result summary uses human mailbox names and explicit outcomes without treating a partial tool result as success',()=>{
 const {summarizeRun}=require('../desktop/result-summary.js');
 const result={tool:'list_mailboxes',structuredContent:{ok:true,data:{accounts:[{id:'a',name:'Personal'}],mailboxes:[{account_id:'a',mailbox:'INBOX',message_count:2,unread_count:1}]}}};
 const view=summarizeRun({status:'Завершено',validatedMCPResults:[result]});assert.match(view.summary,/Personal.*INBOX.*2.*1/);assert.equal(view.outcome,'complete');
 assert.ok(summarizeRun({status:'Завершено',validatedMCPResults:[{structuredContent:{text:'x'.repeat(5000)}}]}).summary.length<2000);
 for(const [status,outcome] of [['Отклонено','denied'],['Прервано','incomplete'],['Неизвестный исход','unknown'],['Ошибка','error'],['Нужна проверка результата','unknown'],['Остановлено','incomplete']])assert.equal(summarizeRun({status,validatedMCPResults:[result]}).outcome,outcome);
 assert.equal(summarizeRun({status:'Завершено',partial:'only half'}).outcome,'incomplete');
 assert.equal(summarizeRun({status:'Завершено',validatedMCPResults:[{tool:'echo',structuredContent:{text:'hello'}}]}).summary,'text: hello');
});
