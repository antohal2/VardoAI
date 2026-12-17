import {settleFixtures} from './fixture-stability028.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {Store} from '../desktop/store.cjs';
import {createProjectTasks,registerProjectTasks} from '../desktop/project-tasks.mjs';
import {RunQueue} from '../core/queue.mjs';
import {load,tick} from './stage3-task-ui-fixture.mjs';

// Real Core/SQLite/handler/renderer path. The native dialog is a synthetic DENY
// adapter. No actual provider, authentication, user profile or OS prompt.
test('S05 real Task create → one Start → exact parked input → native deny → explicit new Retry, no provider or chat',async t=>{
 const dir=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/stage3-task-ui-core-'));const project=path.join(dir,'A');fs.mkdirSync(project);fs.writeFileSync(path.join(project,'fixture.txt'),'SYNTHETIC_TASK_UI_ONLY');
 await settleFixtures([path.join(project,'fixture.txt')]);
 const store=new Store(path.join(dir,'core.sqlite'));let tasks;
 t.after(async()=>{await tasks?.stop();store.close();fs.rmSync(dir,{recursive:true,force:true});});store.createProject(project);const source=store.addSource(project,project,'fixture.txt'),route=store.addLocalConnection(project,{model:'fixture-model',origin:'http://127.0.0.1:1234'});
 const queue=new RunQueue({limit:2});store.setPolicy(project,{project,scope:'project',resource:'',tool:'files_read',decision:'ask'});tasks=createProjectTasks({store,queue});
 let providerRequests=0;const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{providerRequests++;throw Error('Unexpected provider request in isolated UI test');};t.after(()=>{globalThis.fetch=originalFetch;});
 let nativeDialogs=0;const handlers={};registerProjectTasks({service:tasks,bind:(name,fn)=>{handlers[name]=fn;},selected:p=>{assert.equal(p,project);},currentProject:()=>project,refresh:()=>{},dialog:{showMessageBox:async(_owner,options)=>{nativeDialogs++;assert.equal(options.defaultId,0);assert.equal(options.cancelId,0);assert.match(options.detail,/files_read/);return {response:0};}},windowFor:()=>({synthetic:true})});
 const calls=[],errors=[],api=Object.fromEntries(['taskCreate','taskUpdate','taskStart','taskCancel','taskReview'].map(name=>[name,async(...args)=>{calls.push({name,args:structuredClone(args)});try{return await handlers[name]({},...args);}catch(error){errors.push({method:name,code:error.code,message:error.message});throw error;}}]));
 const snapshot=()=>({...store.state(),tasks:tasks.list(project),project:store.project(project),dialogState:store.dialogState(project)});
 const {api:surface,document}=load(),mount=document.createElement('main');document.body.append(mount);const ui=surface.create({mount,getState:async()=>snapshot(),refresh:async()=>{},navigate:async()=>{},api});ui.render(snapshot());
 const key=id=>mount.querySelectorAll('[data-task-key]').find(el=>el.dataset.taskKey===id);const click=async id=>{const n=key(id);assert.ok(n,id);if(!n.disabled)return n.onclick({preventDefault(){}});};
 const beforeDialog=store.dialogState(project).activeDialogId;
 assert.equal(ui.createFromDraft('Синтетическое поручение\nс точными строками',{title:'Синтетическая задача',sourceIds:[source.id],connectionId:route.connectionId}),true);assert.equal(calls.length,0);await click('save');
 const definition=tasks.list(project)[0];assert.equal(definition.prompt,'Синтетическое поручение\nс точными строками');assert.equal(definition.attempts.length,0);assert.equal(store.db.prepare('select count(*) n from runs').get().n,0);
 const start=click('start');await click('start');await start;await tasks.settled();ui.render(snapshot());assert.equal(calls.filter(c=>c.name==='taskStart').length,1);const first=tasks.list(project)[0].attempts[0],cp=first.checkpoint;
 assert.equal(store.db.prepare('select count(*) n from runs').get().n,1);assert.equal(first.status,'Ожидает подтверждения');assert.equal(cp.state,'waiting_approval');assert.equal(cp.taskId,definition.id);assert.equal(nativeDialogs,0);assert.match(mount.textContent,new RegExp(cp.id));assert.match(mount.textContent,new RegExp(cp.digest));
 assert.equal(store.db.prepare('select count(*) n from run_dialog_bindings').get().n,0);assert.equal(store.dialogState(project).activeDialogId,beforeDialog);assert.equal(first.events.some(e=>/provider/.test(e.type)),false);
 // Switching views and inspecting the exact Task is not native consent.
 await click('view-board');await click('view-calendar');await click('view-table');assert.equal(nativeDialogs,0);assert.equal(calls.length,2);
 await click('review-'+cp.id);await tasks.settled();assert.deepEqual(errors,[]);assert.equal(nativeDialogs,1);const denied=tasks.list(project)[0];assert.equal(denied.attempts[0].status,'Отклонено');assert.equal(denied.attempts[0].checkpoint.state,'denied');assert.equal(store.db.prepare('select count(*) n from runs').get().n,1);
 ui.render(snapshot());await click('retry');await tasks.settled();ui.render(snapshot());const final=tasks.list(project)[0];assert.equal(final.attempts.length,2);assert.notEqual(final.attempts[1].runId,first.runId);assert.equal(final.attempts[1].previousRunId,first.runId);assert.equal(final.attempts[1].checkpoint.state,'waiting_approval');assert.equal(nativeDialogs,1);
 const startPackets=calls.filter(c=>c.name==='taskStart').map(c=>c.args[1]);assert.deepEqual(startPackets,[{id:definition.id,revision:1,previousRunId:null},{id:definition.id,revision:1,previousRunId:first.runId}]);assert.equal(store.schedules(project).length,0);assert.equal(providerRequests,0);assert.equal(store.db.prepare('select count(*) n from run_dialog_bindings').get().n,0);await tick();
});
