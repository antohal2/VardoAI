import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,load,state,task,attempt,checkpoint,ids,project,deferred,tick} from './stage3-task-ui-fixture.mjs';

// Each assertion drives the shipped component; doubles are only IPC/host state.
test('exports isolated mount factory',()=>{assert.equal(typeof load().api?.create,'function');});
test('table, Kanban and calendar show the same Core identities without launching',async()=>{
 const f=fixture(state([task(),task({id:ids.other,title:'Без срока',dueDate:null,boardStatus:'done',priority:'high'})]));
 assert.ok(f.key('select-'+ids.task));await f.click('view-board');assert.ok(f.key('column-todo'));assert.ok(f.key('column-done'));assert.ok(f.key('select-'+ids.other));
 await f.click('view-calendar');await f.change('calendar-month','2026-12');assert.ok(f.key('day-2026-12-06').contains(f.key('select-'+ids.task)));assert.ok(f.key('undated').contains(f.key('select-'+ids.other)));assert.equal(f.calls.length,0);
});
test('inspector preserves task, attempt, result and exact pending checkpoint, viewing is inert',async()=>{
 const a=attempt({status:'Ожидает подтверждения',result:'',checkpoint:checkpoint()});const f=fixture(state([task({attempts:[a],latestRunId:ids.run,executionStatus:a.status})]));
 assert.equal(f.ui.select(ids.task),true);assert.match(f.text(),/Изначальное поручение/);assert.match(f.text(),/files_read/);assert.match(f.text(),new RegExp(ids.checkpoint));assert.match(f.text(),/a{64}/);assert.match(f.text(),/fixture-model/);assert.equal(f.calls.length,0);
 await f.click('open-run-'+ids.run);assert.deepEqual(f.calls,[{name:'navigate',target:{route:'runs',projectId:project,taskId:ids.task,runId:ids.run,checkpointId:ids.checkpoint}}]);
});
test('metadata edits save exact revision without starting a Run or treating board done as execution success',async()=>{
 const f=fixture();f.ui.select(ids.task);await f.click('edit');f.input('title','Новое название');await f.change('priority','urgent');f.input('dueDate','2026-12-15');await f.change('boardStatus','done');await f.click('save');
 assert.deepEqual(f.calls[0],{name:'taskUpdate',args:[project,{id:ids.task,revision:1,patch:{title:'Новое название',prompt:'Составить синтетический отчёт',sourceIds:[ids.source],connectionId:'fixture-local',priority:'urgent',dueDate:'2026-12-15',boardStatus:'done'}}]});
 assert.equal(f.calls.length,1);assert.match(f.text(),/Ещё не запускалась/);assert.match(f.text(),/Новое название/);
});
test('Kanban keyboard move updates board metadata only',async()=>{
 const f=fixture();await f.click('view-board');await f.change('move-'+ids.task,'in_progress');assert.deepEqual(f.calls,[{name:'taskUpdate',args:[project,{id:ids.task,revision:1,patch:{boardStatus:'in_progress'}}]}]);
});
test('draft transfer opens editor, preserves multiline text and requires explicit create; double submit is single-flight',async()=>{
 const f=fixture(state([]));const draft='Первая строка\n\nВторая строка';assert.equal(f.ui.createFromDraft(draft,{projectId:project,title:'Новая задача',sourceIds:[ids.source],connectionId:'fixture-local'}),true);assert.equal(f.key('prompt').value,draft);assert.equal(f.calls.length,0);
 const wait=deferred();f.handlers.taskCreate=async(...args)=>{await wait.promise;const row=task({id:ids.other,...args[1]});f.setState(state([row]));return row;};
 const first=f.click('save');await tick();await f.click('save');assert.equal(f.calls.length,1);wait.resolve();await first;
 assert.deepEqual(f.calls[0],{name:'taskCreate',args:[project,{title:'Новая задача',prompt:draft,sourceIds:[ids.source],connectionId:'fixture-local',priority:'normal',dueDate:null}]});assert.equal(f.calls.length,1);assert.match(f.text(),/Ещё не запускалась/);
});
test('createFromDraft never overwrites an open draft and rejects foreign project transfer',()=>{
 const f=fixture();assert.equal(f.ui.createFromDraft('мой черновик',{projectId:project}),true);assert.equal(f.ui.createFromDraft('replacement',{projectId:project}),false);assert.equal(f.key('prompt').value,'мой черновик');assert.equal(f.ui.createFromDraft('foreign',{projectId:'/synthetic/task-B'}),false);assert.equal(f.calls.length,0);
});
test('Start is explicit and duplicate clicks preserve a null previousRunId cursor',async()=>{
 const f=fixture();f.ui.select(ids.task);const wait=deferred();f.handlers.taskStart=async()=>{await wait.promise;return {taskId:ids.task,runId:ids.run,reused:false};};const first=f.click('start');await tick();await f.click('start');assert.equal(f.calls.length,1);wait.resolve();await first;
 assert.deepEqual(f.calls[0],{name:'taskStart',args:[project,{id:ids.task,revision:1,previousRunId:null}]});
});
test('Retry uses previous Run identity, never replays automatically after render',async()=>{
 const f=fixture(state([task({attempts:[attempt()],latestRunId:ids.run,executionStatus:'Ошибка'})]));f.ui.select(ids.task);assert.equal(f.calls.length,0);await f.click('retry');assert.deepEqual(f.calls[0],{name:'taskStart',args:[project,{id:ids.task,revision:1,previousRunId:ids.run}]});
});
test('unknown external result and active attempts forbid retry even if board status is done',()=>{
 for(const status of ['Нужна проверка результата','Выполняется','Ожидает подтверждения','Останавливается']){const f=fixture(state([task({boardStatus:'done',attempts:[attempt({status})],latestRunId:ids.run,executionStatus:status})]));f.ui.select(ids.task);assert.equal(f.key('retry')?.disabled,true,status);assert.equal(f.calls.length,0);}
});
test('historical attempts retain their result and immutable source/route snapshot',async()=>{
 const old=attempt({result:'Первый результат',artifacts:[{id:'artifact-fixture',path:'/synthetic/task-A/result.md',basis:'synthetic verified fixture'}]});const newer=attempt({runId:ids.next,previousRunId:ids.run,status:'Выполняется',result:''});const f=fixture(state([task({attempts:[old,newer],latestRunId:ids.next,executionStatus:newer.status})]));f.ui.select(ids.task);await f.click('attempt-'+ids.run);assert.match(f.text(),/Первый результат/);assert.match(f.text(),/result.md/);assert.match(f.text(),/fixture-model/);assert.equal(f.calls.length,0);
});
test('stale revision, removed task and switched project are revalidated before dispatch',async()=>{
 for(const next of [state([task({revision:2})]),state([]),{...state(),folder:'/synthetic/task-B'}]){const f=fixture();f.ui.select(ids.task);f.setState(next);await f.click('start');assert.equal(f.calls.length,0);}
});
test('approval is native exact id/digest only; stale preview is not sent',async()=>{
 const pending=()=>state([task({attempts:[attempt({status:'Ожидает подтверждения',checkpoint:checkpoint()})],latestRunId:ids.run,executionStatus:'Ожидает подтверждения'})]);const f=fixture(pending());f.ui.select(ids.task);await f.click('review-'+ids.checkpoint);assert.deepEqual(f.calls,[{name:'taskReview',args:[project,{id:ids.checkpoint,digest:'a'.repeat(64)}]}]);
 const g=fixture(pending());g.ui.select(ids.task);const next=pending();next.tasks[0].attempts[0].checkpoint.digest='b'.repeat(64);g.setState(next);await g.click('review-'+ids.checkpoint);assert.equal(g.calls.length,0);
});
test('explicit cancellation names only its exact active Task and Run and refuses stale terminal state',async()=>{
 const running=state([task({attempts:[attempt({status:'Выполняется'})],latestRunId:ids.run,executionStatus:'Выполняется'})]);const f=fixture(running);f.ui.select(ids.task);await f.click('cancel-'+ids.run);assert.deepEqual(f.calls,[{name:'taskCancel',args:[project,{id:ids.task,runId:ids.run}]}]);
 const g=fixture(running);g.ui.select(ids.task);g.setState(state([task({attempts:[attempt({status:'Завершено'})],latestRunId:ids.run,executionStatus:'Завершено'})]));await g.click('cancel-'+ids.run);assert.equal(g.calls.length,0);
});
test('foreign tasks, attempts and mismatched checkpoint identities never leak or receive controls',()=>{
 const own=task({attempts:[attempt({projectId:'/synthetic/task-B',result:'FOREIGN_ATTEMPT'})]});const f=fixture(state([own,task({id:ids.other,projectId:'/synthetic/task-B',title:'FOREIGN_TASK'})]));f.ui.select(ids.task);assert.doesNotMatch(f.text(),/FOREIGN_TASK|FOREIGN_ATTEMPT/);assert.equal(f.ui.select(ids.other),false);
 for(const cp of [checkpoint({taskId:ids.other}),checkpoint({runId:ids.next}),checkpoint({projectId:'/synthetic/task-B'}),checkpoint({state:'succeeded'})]){const g=fixture(state([task({attempts:[attempt({checkpoint:cp})]})]));g.ui.select(ids.task);assert.equal(g.key('review-'+ids.checkpoint),undefined);}
});
test('project render change clears inspector, unsaved draft and pending identities',()=>{
 const f=fixture();f.ui.select(ids.task);f.ui.createFromDraft('SECRET_DRAFT',{projectId:project});f.ui.render({...state([]),folder:'/synthetic/task-B'});assert.doesNotMatch(f.text(),/SECRET_DRAFT|Синтетическая задача/);assert.equal(f.key('prompt'),undefined);
});
test('Core unavailable and refresh failure fail closed instead of dispatching from stale UI',async()=>{
 const f=fixture();f.ui.select(ids.task);f.setRead(async()=>{throw Error('offline');});await f.click('start');assert.equal(f.calls.length,0);assert.match(f.text(),/Core/);
 const g=fixture({...state(),core:{available:false}});assert.equal(g.ui.createFromDraft('draft'),false);assert.equal(g.key('new')?.disabled,true);
});
test('ambiguous create failure locks resubmit rather than creating duplicate metadata',async()=>{
 const f=fixture(state([]));f.ui.createFromDraft('draft',{title:'Новая задача'});f.handlers.taskCreate=async()=>{throw Error('transport disconnected after write');};await f.click('save');assert.equal(f.calls.length,1);assert.equal(f.key('save').disabled,true);await f.click('save');assert.equal(f.calls.length,1);assert.match(f.text(),/неизвест|не подтверждён/i);
});
test('refresh after dispatch never patches optimistic Core result or repeats ambiguous start',async()=>{
 const f=fixture();f.ui.select(ids.task);f.handlers.taskStart=async()=>{throw Error('IPC lost');};await f.click('start');assert.equal(f.calls.length,1);await f.click('start');assert.equal(f.calls.length,2);assert.deepEqual(f.calls[0],f.calls[1]);assert.match(f.text(),/Ещё не запускалась/);
});
test('late async callbacks cannot resurrect a previous project editor or inspector',async()=>{
 const f=fixture();f.ui.select(ids.task);const wait=deferred();f.setRead(()=>wait.promise);const start=f.click('start');f.ui.render({...state([]),folder:'/synthetic/task-B'});wait.resolve(state());await start;assert.equal(f.calls.length,0);assert.doesNotMatch(f.text(),/Синтетическая задача/);
});
test('newer trusted render wins over an older same-project state read before dispatch',async()=>{
 const f=fixture();f.ui.select(ids.task);const wait=deferred();f.setRead(()=>wait.promise);const start=f.click('start');f.ui.render(state([task({revision:2,title:'Актуальная редакция'})]));wait.resolve(state());await start;assert.equal(f.calls.length,0);assert.match(f.text(),/Актуальная редакция/);assert.doesNotMatch(f.text(),/Синтетическая задача/);
});
test('newer trusted render also outranks an in-flight manual refresh',async()=>{
 const f=fixture();const wait=deferred();f.setRead(()=>wait.promise);const refresh=f.click('refresh');await tick();f.ui.render(state([task({revision:2,title:'Актуальная редакция'})]));wait.resolve(state());await refresh;assert.match(f.text(),/Актуальная редакция/);assert.doesNotMatch(f.text(),/Синтетическая задача/);assert.equal(f.calls.length,0);
});
test('successful IPC without matching authoritative readback never claims a created, edited or started task',async()=>{
 const create=fixture(state([]));create.ui.createFromDraft('Новый текст',{title:'Новое название'});create.handlers.taskCreate=async()=>{const wrong=task({id:ids.other,title:'Другое название',prompt:'Чужой текст'});create.setState(state([wrong]));return wrong;};await create.click('save');assert.ok(create.key('prompt'),'unverified creation must not close the editor');assert.equal(create.key('save').disabled,true);
 const edit=fixture();edit.ui.select(ids.task);await edit.click('edit');edit.input('title','Точное новое название');edit.handlers.taskUpdate=async()=>{const wrong=task({revision:2});edit.setState(state([wrong]));return wrong;};await edit.click('save');assert.ok(edit.key('prompt'),'revision increment alone does not confirm the requested title');
 const start=fixture();start.ui.select(ids.task);start.handlers.taskStart=async()=>({taskId:ids.task,runId:ids.run,reused:false});await start.click('start');assert.match(start.text(),/не подтверждён/);assert.doesNotMatch(start.text(),/Команда запуска принята/);
});
test('literal hostile strings render as text and search narrows all views',async()=>{
 const f=fixture(state([task({title:'<img src=x onerror=alert(1)>'}),task({id:ids.other,title:'Другая задача'})]));assert.equal(f.mount.querySelectorAll('img').length,0);assert.match(f.text(),/<img/);f.input('search','Другая');await f.click('view-board');assert.equal(f.key('select-'+ids.task),undefined);assert.ok(f.key('select-'+ids.other));assert.equal(f.calls.length,0);
});
