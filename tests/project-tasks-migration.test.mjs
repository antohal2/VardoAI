import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {Store} from '../desktop/store.cjs';
const require=createRequire(import.meta.url),repo=path.resolve(import.meta.dirname,'..');
// Execute the actual frozen source, not a forged user_version or a weakened
// copy of today's migrator. All data and snapshots are synthetic scratch files.
function oldStore(){
 const source=name=>execFileSync('git',['show','0df4e5b:desktop/'+name],{cwd:repo,encoding:'utf8'});
 const load=(name,overrides={})=>{const module={exports:{}};vm.runInThisContext('(function(require,module,exports){'+source(name)+'\n})',{filename:'historical-0df4e5b/'+name})(id=>overrides[id]??require(id.startsWith('.')?path.resolve(repo,'desktop',id):id),module,module.exports);return module.exports};
 return load('store.cjs',{'./storage-schema.cjs':load('storage-schema.cjs')}).Store;
}
const tables=db=>db.prepare("select name from sqlite_schema where type='table' and name not like 'sqlite_%' order by name").all().map(r=>r.name);
const content=(db,names)=>Object.fromEntries(names.map(name=>[name,db.prepare('select * from "'+name+'"').all().map(row=>JSON.stringify(row)).sort()]));
test('real schema15 → schema17 migration preserves populated history, chats, policies, schedules/settings; rollback uses verified pre-migration snapshot',t=>{
 const dir=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/stage3-task-migration-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const file=path.join(dir,'store.sqlite'),project=path.join(dir,'A');fs.mkdirSync(project);fs.writeFileSync(path.join(project,'source.txt'),'SYNTHETIC_OLD_SOURCE');const Old=oldStore();let s=new Old(file);s.createProject(project);const source=s.addSource(project,project,'source.txt');s.setConnection(project,'fixture');s.setPreference('parallelLimit',3);s.setPolicy(project,{project,scope:'project',resource:'',tool:'files_read',decision:'ask'});const d=s.dialogState(project),dialogId=d.activeDialogId,route=s.dialogRoute(project,dialogId),run=s.beginDialogRun(project,{dialogId,model:'fixture',prompt:'Synthetic historical request',file:'source.txt'});s.record(run,'historic:canary','SYNTHETIC_HISTORY');s.update(run,'Завершено','Synthetic prior result');
 const definition={recurrence:'daily',date:null,time:'08:00',timezone:'Asia/Novosibirsk',weekdays:[],enabled:false,prompt:'Synthetic schedule',connection:'lmstudio',model:'fixture',tools:['files_read','files_create_markdown'],missedPolicy:'coalesce_latest',maxLateness:14400000};s.saveSchedule(project,{id:null,definitionRevision:null,definition},Date.parse('2026-12-01T00:00:00Z'));s.db.prepare('insert into installed_settings values(?,?,?,?)').run(project,'fixture-install','synthetic-rev','{"uppercase":true}');
 const names=tables(s.db),original=content(s.db,names);assert.equal(s.db.prepare('pragma user_version').get().user_version,15);s.close();
 s=new Store(file);assert.equal(s.db.prepare('pragma user_version').get().user_version,17);assert.deepEqual(content(s.db,names.filter(n=>n!=='migrations')),Object.fromEntries(Object.entries(original).filter(([n])=>n!=='migrations')));assert.deepEqual(s.db.prepare('select * from migrations where version<=15').all().map(r=>JSON.stringify(r)).sort(),original.migrations);
 assert.deepEqual(tables(s.db).filter(n=>!names.includes(n)),['privacy_facts','privacy_policy','project_tasks','task_attempts','task_checkpoints','task_dispatches','task_route_bindings']);assert.deepEqual(s.taskDefinitions(project),[]);assert.equal(s.taskAttempts===undefined,false);assert.equal(s.dialogState(project).activeDialogId,dialogId);
 const task=s.createTask(project,{title:'New synthetic task',prompt:'Not yet started',connectionId:route.connectionId,sourceIds:[source.id],priority:'normal',dueDate:null,boardStatus:'todo'});assert.equal(s.db.prepare('select count(*) n from runs').get().n,1);const snapshot16=s.snapshot(path.join(dir,'snapshot16'));s.close();
 assert.throws(()=>new Old(file),/Unsupported SQLite schema version/);assert.throws(()=>Old.restore(snapshot16,path.join(dir,'invalid-downgrade')),/Unsupported SQLite schema version/);assert.equal(fs.existsSync(path.join(dir,'invalid-downgrade')),false);
 s=new Store(file);assert.equal(s.task(project,task.id).prompt,'Not yet started');assert.equal(s.db.prepare('pragma quick_check').get().quick_check,'ok');assert.deepEqual(s.db.prepare('pragma foreign_key_check').all(),[]);s.close();
 const snapshots=fs.readdirSync(dir).filter(n=>n.startsWith('store.sqlite.pre-migration-'));assert.equal(snapshots.length,1);const restored=path.join(dir,'rollback15.sqlite');Old.restore(path.join(dir,snapshots[0],'store.sqlite'),restored);const old=new Old(restored);try{assert.equal(old.db.prepare('pragma user_version').get().user_version,15);assert.deepEqual(content(old.db,names),original)}finally{old.close()}
});
test('Task/Run claim is one atomic durable transaction, including idempotency cursor',t=>{
 const dir=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/stage3-task-atomic-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const s=new Store(path.join(dir,'db'));t.after(()=>s.close());s.createProject(dir);fs.writeFileSync(path.join(dir,'source.txt'),'SYNTHETIC_ATOMIC');const source=s.addSource(dir,dir,'source.txt'),route=s.addLocalConnection(dir,{model:'fixture',origin:'http://127.0.0.1:1234'}),task=s.createTask(dir,{title:'Atomic',prompt:'Synthetic',connectionId:route.connectionId,sourceIds:[source.id],priority:'normal',dueDate:null,boardStatus:'todo'}),p=s.project(dir),snapshot={version:1,projectId:dir,taskId:task.id,taskRevision:1,prompt:task.prompt,sourceIds:[source.id],route,sources:[source],roots:p.roots,epochs:{...s.epochs(dir)}};
 s.db.exec("create trigger reject_task_dispatch before insert on task_dispatches begin select raise(abort,'synthetic Task binding fault'); end");assert.throws(()=>s.claimTaskRun(dir,{id:task.id,revision:1,previousRunId:null},snapshot),/synthetic Task binding fault/);assert.equal(s.db.prepare('select count(*) n from runs').get().n,0);assert.equal(s.db.prepare('select count(*) n from task_attempts').get().n,0);assert.equal(s.db.prepare('select count(*) n from events').get().n,0);s.db.exec('drop trigger reject_task_dispatch');const a=s.claimTaskRun(dir,{id:task.id,revision:1,previousRunId:null},snapshot),b=s.claimTaskRun(dir,{id:task.id,revision:1,previousRunId:null},snapshot);assert.equal(a.runId,b.runId);assert.equal(b.reused,true);assert.equal(s.db.prepare('select count(*) n from runs').get().n,1);
});
