import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const view=createRequire(import.meta.url)('../desktop/result-summary.js');
const pending=(id,tool='files_read',resource='/project/source.txt')=>({id,prompt:'Сводка по проекту '+id,status:'Ожидает подтверждения',waitingApproval:{id:'checkpoint-'+id,state:'waiting_approval',tool,resource}});
test('current Core decisions outrank running and completed Runs; notification and explicit selection remain exact',()=>{
 const a={id:'a',status:'Выполняется'},b=pending('b'),c=pending('c');
 const state={runs:[a,b,c],dialogRuns:[a],queue:{jobs:[{id:'a',state:'running'}]}};
 assert.equal(view.panelTask(state).active.id,'b');assert.equal(view.panelTask(state).pending.length,2);
 assert.equal(view.panelTask(state,'c').active.id,'c');state.backgroundOpen={runId:'b'};assert.equal(view.panelTask(state).active.id,'b');assert.equal(view.panelTask(state,'c').active.id,'c');
 a.status='Завершено';state.queue.jobs=[];assert.equal(view.panelTask(state).active.id,'b');
 b.waitingApproval=null;assert.equal(view.panelTask(state).active.id,'c');state.runs=[a];assert.equal(view.panelTask(state).pending.length,0);
});
test('waiting explanation derives actual action and available resource, never invents read or write semantics',()=>{
 assert.equal(view.waitingReason(pending('b')),'Нужно разрешение прочитать source.txt для этого поручения.');
 assert.match(view.waitingReason(pending('b','files_create_markdown','/project/result.md')),/создать result.md/);
 assert.match(view.waitingReason(pending('b','terminal_execute',null)),/terminal_execute/);
 assert.doesNotMatch(view.waitingReason(pending('b')),/настройки|checkpoint|\/project/);
});
test('queue and resource wait are distinct from approval and ordinary execution',()=>{
 const run={id:'a',status:'Выполняется'};assert.equal(view.taskLabel(run,{jobs:[{id:'a',state:'waiting_resource'}]}),'Ожидает освобождения ресурса');
 assert.equal(view.taskLabel(run,{jobs:[{id:'a',state:'queued'}]}),'В очереди');assert.equal(view.taskLabel(run,{jobs:[{id:'a',state:'running'}]}),'Выполняется');assert.equal(view.taskLabel(pending('b'),{}),'Нужно ваше решение');
});
