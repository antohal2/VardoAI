import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {Store} from '../desktop/store.cjs';
const require=createRequire(import.meta.url);
const load=()=>require('../desktop/run-navigation.cjs').createRunNavigation;
function fixture(t){const root=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/run-nav-test-')),a=path.join(root,'A'),b=path.join(root,'B');fs.mkdirSync(a);fs.mkdirSync(b);const s=new Store(path.join(root,'vardo.sqlite'));for(const p of [a,b]){s.createProject(p);s.addLocalConnection(p,{model:'fixture',origin:'http://127.0.0.1:1234'});s.createDialog(p)}const selected=s.dialogState(b).activeDialogId,id=s.beginDialogRun(b,{dialogId:selected,model:'fixture',prompt:'original',file:'source.txt'});s.update(id,'Отклонено');s.createDialog(b);s.select(a);const file=path.join(root,'navigation.json');t.after(()=>{s.db.close();fs.rmSync(root,{recursive:true,force:true})});return {s,a,b,id,selected,file}}
test('trusted Run navigation switches exact project and bound dialog, persists selection without a Run or grant',t=>{const {s,a,b,id,selected,file}=fixture(t),count=s.db.prepare('select count(*) n from runs').get().n;const nav=load()({store:s,filename:file});const opened=nav.open({projectId:b,runId:id});assert.equal(s.state().folder,b);assert.equal(s.dialogState(b).activeDialogId,selected);assert.equal(opened.runId,id);assert.equal(load()({store:s,filename:file}).read().runId,id);assert.equal(s.db.prepare('select count(*) n from runs').get().n,count);assert.equal(s.policy(b).rules.length,0);s.select(a);assert.equal(nav.read(),null);assert.throws(()=>nav.open({projectId:a,runId:id}),/RUN_PROJECT_MISMATCH/);assert.equal(s.state().folder,a)});
test('navigation retains the exact Core checkpoint, including a stale outcome, and rejects another Run checkpoint',t=>{
 const {s,b,file,id}=fixture(t),nav=load()({store:s,filename:file});
 const schedule=s.saveSchedule(b,{id:null,definitionRevision:null,definition:{recurrence:'daily',date:null,time:'08:00',timezone:'UTC',weekdays:[],enabled:true,prompt:'Navigation fixture',connection:'lmstudio',model:'fixture',tools:['files_read','files_create_markdown'],missedPolicy:'coalesce_latest',maxLateness:14400000}},Date.parse('2026-12-01T07:00Z'));
 s.db.prepare('insert into schedule_occurrences(id,scheduleId,projectId,definitionRevision,scheduledForUTC,slot,state,runId) values(?,?,?,?,?,?,?,?)').run('occ',schedule.id,b,1,'2026-12-01T08:00:00.000Z','fixture','waiting_approval',id);
 // The navigation store only reads identities; the Core owns checkpoint payloads.
 s.db.prepare('insert into background_approvals(id,occurrenceId,projectId,digest,payload,state) values(?,?,?,?,?,?)').run('cp-exact','occ',b,'digest',JSON.stringify({runId:id}),'invalidated');
 const count=s.db.prepare('select count(*) n from runs').get().n;
 assert.equal(nav.open({projectId:b,runId:id,id:'cp-exact'}).checkpointId,'cp-exact');
 assert.equal(load()({store:s,filename:file}).read().checkpointId,'cp-exact');
 assert.throws(()=>nav.open({projectId:b,runId:s.begin('other','fixture','source.txt',b),id:'cp-exact'}),/CHECKPOINT_RUN_MISMATCH/);
 assert.equal(s.db.prepare('select state from background_approvals where id=?').get('cp-exact').state,'invalidated');
 assert.equal(s.db.prepare('select count(*) n from runs').get().n,count+1);
});
test('unbound background Run preserves the destination project dialog; malformed/stale saved targets are inert',t=>{const {s,b,file}=fixture(t);const dialog=s.dialogState(b).activeDialogId,id=s.begin('waiting','fixture','source.txt',b);const nav=load()({store:s,filename:file});nav.open({projectId:b,runId:id});assert.equal(s.dialogState(b).activeDialogId,dialog);assert.equal(nav.read().runId,id);fs.writeFileSync(file,JSON.stringify({projectId:b,runId:'missing'}));assert.equal(load()({store:s,filename:file}).read(),null);fs.writeFileSync(file,'not json');assert.equal(load()({store:s,filename:file}).read(),null)});
