import test from 'node:test';import assert from 'node:assert/strict';
import {overview} from '../desktop/overview020.mjs';
import {Store} from '../desktop/store.cjs';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
test('overview preserves active project and projects only navigation metadata, never result or approval payload',()=>{
 const store=new Store(':memory:'),folders=['A','B'].map(x=>fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),x))));
 for(const folder of folders)store.createProject(folder);
 const [a,b]=folders;store.db.prepare('INSERT INTO runs VALUES(?,?,?,?,?,?,?,?)').run('run',a,'Задание','local','file','Ожидает подтверждения','private',1);
 store.saveSchedule(a,{id:null,definitionRevision:null,definition:{recurrence:'once',date:'2035-09-01',time:'12:00',timezone:'UTC',weekdays:[],enabled:true,prompt:'Проверка',connection:'lmstudio',model:'local',tools:['files_read','files_create_markdown'],missedPolicy:'coalesce_latest',maxLateness:14400000}},Date.UTC(2034,1));
 const before=store.db.prepare('SELECT total_changes() n').get().n;
 const result=overview(store,[],p=>p===a?[{id:'secret-check',runId:'run',digest:'private'}]:[]);
 assert.equal(result.schedules[0].nextDue,Date.UTC(2035,8,1,12));
 assert.equal(result.requests[0].folder,a);assert.equal(result.requests[0].runId,'run');assert(!JSON.stringify(result).includes('"private"'));
 assert.equal(store.state().folder,b);assert.equal(store.db.prepare('SELECT total_changes() n').get().n,before);store.db.close();
});
