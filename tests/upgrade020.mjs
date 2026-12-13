import {Store} from '../desktop/store.cjs';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import assert from 'node:assert/strict';
import {_electron} from 'playwright-core';
const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'upgrade020-')));
execFileSync('tar',['-xf','-','-C',dir],{input:execFileSync('git',['archive','1369eba061de9587dadde1d8a7d811fd653e8f3b','desktop','core'],{maxBuffer:64*1024*1024})});
const Old=createRequire(import.meta.url)(path.join(dir,'desktop/store.cjs')).Store;
const old=new Old(path.join(dir,'old.sqlite')),user=path.join(dir,'copy');fs.mkdirSync(user);
for(const name of ['Лаборатория','Дизайн приложения']){
 const p=path.join(dir,name);fs.mkdirSync(p);old.createProject(p);old.setConnection(p,'local');
 const dialogId=old.dialogState(p).activeDialogId;
 const id=old.beginDialogRun(p,{dialogId,model:'local',prompt:'Проверить сборку · '+name,file:''});old.update(id,'Завершено','fixture');
 old.setPolicy(p,{project:p,scope:'project',resource:'',tool:'files_read',decision:'deny'});
 old.saveSchedule(p,{id:null,definitionRevision:null,definition:{recurrence:'once',date:'2035-09-01',time:'12:00',timezone:'UTC',weekdays:[],enabled:true,prompt:'Обзор недели',connection:'lmstudio',model:'local',tools:['files_read','files_create_markdown'],missedPolicy:'coalesce_latest',maxLateness:14400000}});
}
function snapshot(store){return Object.fromEntries(['projects','project_roots','local_connections','project_dialog_defaults','dialogs','dialog_selection','run_dialog_bindings','runs','events','tool_policies','epochs','schedules','schedule_revisions'].map(t=>[t,store.db.prepare('select * from '+t+' order by rowid').all()]))}
const expected=snapshot(old),backup=old.snapshot(path.join(dir,'backup')),file=path.join(user,'vardo.sqlite');old.db.close();
fs.copyFileSync(path.join(dir,'old.sqlite'),file,fs.constants.COPYFILE_EXCL);
if(process.env.VARDO_APP_PATH){
 const app=await _electron.launch({executablePath:process.env.VARDO_APP_PATH,args:['--user-data-dir='+user]});
 try{await app.firstWindow();await app.evaluate(({app})=>app.whenReady());
 const win=app.windows().find(p=>p.url().endsWith('index.html'));await win.locator('#surface020 textarea').waitFor({timeout:8000});
 assert.equal((await win.evaluate(()=>window.vardo.personal({action:'state'}))).connections.length,0);
 console.log('packaged migration');
 }finally{await app.close()}
}
const restored=path.join(dir,'restored.sqlite');Store.restore(backup,restored);
for(const f of [file,restored]){const db=new Store(f);assert.deepEqual(snapshot(db),expected);assert.deepEqual(db.db.prepare('pragma foreign_key_check').all(),[]);db.db.close()}
console.log('B060 copy and backup restore OK',Object.keys(expected).length);
