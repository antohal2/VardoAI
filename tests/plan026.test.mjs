import test from 'node:test';
import assert from 'node:assert/strict';
import plan from '../desktop/plan026.cjs';
import {projectWindow} from '../desktop/chat-window.mjs';
const request={profile026:'plan',file:'',modelFamily:'builtin',mode:'result',prompt:'Составить бюджет',folder:'folder',model:'Qwen',dialogId:'d'};
test('only an explicit text plan is admitted, legacy chat stays unchanged',()=>{
 assert.equal(plan.planning(request,[]),true);
 assert.equal(plan.planning({file:'src'},[]),false);
 assert.throws(()=>plan.planning(request,[{file:'sheet'}]));
 for(const change of [{profile026:null},{profile026:'work'},{file:'report.txt'},{mode:'proposal'},{modelFamily:'mcp'},
 ...['attachmentText','skillSelection','source','mcpSelection','skillResource','memory','moduleSelection','destination','tool'].map(k=>({[k]:null}))]){
  assert.throws(()=>plan.planning({...request,...change},[]),/планирования/);
 }
});
for(const provider of ['lm','codex'])test('plan uses existing '+provider+' bound and role',()=>{
 const text=plan.planPrompt(request.prompt);
 const fit=text=>projectWindow({provider,model:'Qwen',system:'Project',text},[]);
 assert.deepEqual(fit(text).messages,[{role:'system',content:'Project'},{role:'user',content:text}]);
 assert(text.endsWith(request.prompt));
 assert.throws(()=>fit(plan.planPrompt('Я'.repeat(70000))),/Сократите/);
});
