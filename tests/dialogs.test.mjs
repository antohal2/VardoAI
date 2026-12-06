import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Store} from '../desktop/store.cjs';
import dialogSchema from '../desktop/dialogs-schema.cjs';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
test('pre-QA05 migration preserves inert history without inventing endpoint authority',t=>{
 const root=mkdtempSync(join(tmpdir(),'qa05-migration-')),file=join(root,'db');t.after(()=>rmSync(root,{recursive:true,force:true}));let s=new Store(file);s.select('/old');const id=s.begin('historic','historic-model','x');const version=s.db.prepare('select version from migrations where checksum=?').get(createHash('sha256').update(dialogSchema).digest('hex')).version;s.close();
 const db=new DatabaseSync(file);db.exec(`DROP TRIGGER privacy_observe; DROP INDEX privacy_header; DROP TABLE privacy_facts; DROP TABLE privacy_policy; DROP TABLE task_route_bindings; DROP TABLE task_checkpoints; DROP TABLE task_dispatches; DROP TABLE task_attempts; DROP TABLE project_tasks; DROP TABLE installed_settings; DROP TABLE run_dialog_bindings; DROP TABLE dialog_selection; DROP TABLE dialogs; DROP TABLE project_dialog_defaults; DROP TABLE local_connections; DELETE FROM migrations WHERE version>=${version}; PRAGMA user_version=${version-1}`);db.prepare('insert into project_connections values(?,?)').run('/old','default-model');db.close();
 s=new Store(file);try{const ds=s.dialogState('/old');assert.equal(ds.dialogs.length,1);assert.equal(ds.dialogs[0].legacy,1);assert.throws(()=>s.dialogRoute('/old',ds.dialogs[0].id),/INERT/);assert.throws(()=>s.runRoute(id),/INERT/);assert.equal(s.state().runs[0].model,'historic-model');const d=s.createDialog('/old');assert.equal(s.dialogRoute('/old',d.id).model,'default-model');assert.throws(()=>s.runRoute(id),/INERT/)}finally{s.close()}
});
function fixture(t){const root=mkdtempSync(join(tmpdir(),'qa05-'));const file=join(root,'db');const s=new Store(file);s.select('/A');s.select('/B');s.select('/A');t.after(()=>{s.close();rmSync(root,{recursive:true,force:true})});return {s,file};}
test('dialog bindings persist, defaults only affect new dialogs, equal model IDs do not merge origins',t=>{
 const {s,file}=fixture(t);const a=s.addLocalConnection('/A',{model:'same',origin:'http://127.0.0.1:1234'});const d=s.createDialog('/A');
 const b=s.addLocalConnection('/A',{model:'same',origin:'http://127.0.0.1:1235'});const e=s.createDialog('/A');
 assert.notEqual(a.connectionId,b.connectionId);assert.deepEqual(s.dialogRoute('/A',d.id),a);assert.deepEqual(s.dialogRoute('/A',e.id),b);
 assert.equal(s.dialogState('/A').activeDialogId,e.id);s.selectDialog('/A',d.id);assert.equal(s.dialogState('/A').activeDialogId,d.id);
 const other=new Store(file);try{assert.deepEqual(other.dialogRoute('/A',d.id),a);assert.equal(other.dialogState('/A').activeDialogId,d.id)}finally{other.close()}
 assert.throws(()=>s.selectDialog('/B',d.id),/DIALOG/);assert.throws(()=>s.db.prepare('update local_connections set origin=? where id=?').run('http://127.0.0.1:1236',a.connectionId),/IMMUTABLE/);
});
test('Run route and dialog are frozen atomically; stale selection and spoofed model fail closed',t=>{
 const {s}=fixture(t);const route=s.addLocalConnection('/A',{model:'same',origin:'http://127.0.0.1:1234'});const d=s.createDialog('/A');
 const id=s.beginDialogRun('/A',{dialogId:d.id,model:'same',prompt:'hello',file:'x'});assert.deepEqual(s.runRoute(id),{dialogId:d.id,...route});
 s.addLocalConnection('/A',{model:'other',origin:'http://127.0.0.1:1235'});s.createDialog('/A');
 assert.throws(()=>s.beginDialogRun('/A',{dialogId:d.id,model:'same',prompt:'bad',file:'x'}),/STALE_DIALOG/);
 assert.deepEqual(s.runRoute(id),{dialogId:d.id,...route});assert.throws(()=>s.db.prepare('delete from run_dialog_bindings where run=?').run(id),/IMMUTABLE/);
 const active=s.dialogState('/A').activeDialogId;assert.throws(()=>s.beginDialogRun('/A',{dialogId:active,model:'spoof',prompt:'bad',file:'x'}),/MODEL/);
 const count=s.db.prepare('select count(*) n from runs').get().n;s.db.exec("create trigger reject_binding before insert on run_dialog_bindings begin select raise(abort,'fixture failure'); end");
 assert.throws(()=>s.beginDialogRun('/A',{dialogId:active,model:'other',prompt:'rollback',file:'x'}),/fixture failure/);assert.equal(s.db.prepare('select count(*) n from runs').get().n,count);
});
test('dialog history reads the exact dialog independently of project history limits',t=>{
 const {s}=fixture(t);s.setPreference('historyLimit',1);s.addLocalConnection('/A',{model:'x',origin:'http://127.0.0.1:1234'});const d=s.createDialog('/A');const id=s.beginDialogRun('/A',{dialogId:d.id,model:'x',prompt:'only D',file:'x'});s.createDialog('/A');for(let i=0;i<3;i++)s.begin('unrelated','tool','x');
 assert.deepEqual(s.dialogRuns('/A',d.id).map(r=>r.id),[id]);assert.equal(s.dialogRuns('/A',d.id)[0].dialogId,d.id);assert.throws(()=>s.dialogRuns('/B',d.id),/DIALOG/);
});
test('only canonical numeric loopback origins are admitted; legacy setup remains available',t=>{
 const {s}=fixture(t);for(const origin of ['https://127.0.0.1:1234','http://localhost:1234','http://127.1:1234','http://127.0.0.1:1234/v1','http://127.0.0.1:1234/','http://127.0.0.1:0','http://127.0.0.1:1234?x','http://example.org:1234'])assert.throws(()=>s.addLocalConnection('/A',{model:'x',origin}),/ORIGIN/);
 s.setConnection('/A','legacy');assert.equal(s.project('/A').connection.id,'legacy');assert.equal(s.dialogState('/A').connections[0].origin,'http://127.0.0.1:1234');
});
