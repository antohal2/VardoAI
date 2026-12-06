import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require=createRequire(import.meta.url);
const load=()=>require('../core/schedule-rules.cjs');
const definition=(extra={})=>({recurrence:'daily',timezone:'Asia/Novosibirsk',date:null,time:'08:00',weekdays:[],enabled:true,prompt:'Synthetic definition only',connection:'lmstudio',model:'synthetic-model',tools:[],missedPolicy:'coalesce_latest',maxLateness:14400000,...extra});
const next=(d,after)=>load().nextDue(d,Date.parse(after));
test('all four rules use explicit zone and strictly future boundaries',()=>{
 assert.equal(next(definition(),'2026-12-01T00:00:00Z').scheduledForUTC,'2026-12-01T01:00:00.000Z');
 assert.equal(next(definition(),'2026-12-01T01:00:00Z').scheduledForUTC,'2026-12-02T01:00:00.000Z');
 assert.equal(next(definition({recurrence:'weekdays'}),'2026-12-04T01:00:00Z').scheduledForUTC,'2026-12-07T01:00:00.000Z');
 assert.equal(next(definition({recurrence:'selected_weekdays',weekdays:[7,2]}),'2026-12-01T01:00:00Z').scheduledForUTC,'2026-12-06T01:00:00.000Z');
 const once=definition({recurrence:'once',date:'2026-12-01'});
 assert.equal(next(once,'2026-11-30T00:00:00Z').offsetMinutes,420);
 assert.equal(next(once,'2026-12-01T01:00:00Z'),null);
 assert.equal(next(definition({enabled:false}),'2026-12-01T00:00:00Z'),null);
});
test('DST gaps skip, folds choose first even between the two instants',()=>{
 const gap=definition({timezone:'America/New_York',time:'02:30'});
 assert.equal(next(gap,'2026-03-08T00:00:00Z').scheduledForUTC,'2026-03-09T06:30:00.000Z');
 assert.equal(next({...gap,recurrence:'once',date:'2026-03-08'},'2026-03-08T00:00:00Z'),null);
 const fold=definition({timezone:'America/New_York',time:'01:30'});
 assert.deepEqual(next(fold,'2026-11-01T00:00:00Z'),{scheduledForUTC:'2026-11-01T05:30:00.000Z',localDate:'2026-11-01',localTime:'01:30',timezone:'America/New_York',offsetMinutes:-240});
 assert.equal(next(fold,'2026-11-01T05:45:00Z').scheduledForUTC,'2026-11-02T06:30:00.000Z');
 assert.equal(next(definition({timezone:'Australia/Lord_Howe',time:'02:15'}),'2026-10-03T00:00:00Z').localDate,'2026-10-05');
 assert.equal(next(definition({timezone:'Pacific/Apia',time:'08:00'}),'2011-12-30T00:00:00Z').localDate,'2011-12-31');
});
test('invalid definitions and forged authority are rejected',()=>{
 for(const extra of [{timezone:'+07:00'},{timezone:'Mars/Base'},{time:'24:00'},{date:'2026-02-30',recurrence:'once'},{recurrence:'weekly'},{recurrence:'selected_weekdays',weekdays:[]},{weekdays:[1]},{recurrence:'selected_weekdays',weekdays:[1,1]},{approved:true},{maxLateness:-1},{enabled:1}])assert.throws(()=>load().validateDefinition(definition(extra)));
 assert.throws(()=>next(definition(),'invalid'));
});
test('calendar rollover, fractional offsets and leap date stay civil-time based',()=>{
 assert.equal(next(definition({timezone:'Asia/Kathmandu',time:'00:00'}),'2026-12-31T18:14:59Z').scheduledForUTC,'2026-12-31T18:15:00.000Z');
 assert.equal(next(definition({timezone:'Asia/Kathmandu',time:'00:00'}),'2026-12-31T18:15:00Z').localDate,'2027-01-02');
 assert.equal(next(definition({recurrence:'once',date:'2028-02-29',timezone:'UTC',time:'00:00'}),'2028-02-28T23:59:59Z').scheduledForUTC,'2028-02-29T00:00:00.000Z');
});
test('v7 migration preserves existing state and failed revision insert rolls back definition',()=>{
 const {Store}=require('../desktop/store.cjs');const root=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/b029-migration-')),file=path.join(root,'store.sqlite');
 let s=new Store(file);s.createProject(root);s.setPreference('parallelLimit',4);s.setConnection(root,'old-model');
 const currentVersion=s.db.prepare('pragma user_version').get().user_version;
 // Reconstruct a real v7 fixture, removing every later ledger row and the
 // current post-v7 tables, rather than leaving a v9 row in a declared v7 DB.
 s.db.exec('DROP TRIGGER privacy_observe; DROP INDEX privacy_header; DROP TABLE privacy_facts; DROP TABLE privacy_policy; DROP TABLE task_route_bindings; DROP TABLE task_checkpoints; DROP TABLE task_dispatches; DROP TABLE task_attempts; DROP TABLE project_tasks; DROP TABLE installed_settings; DROP TABLE IF EXISTS memory_tombstones; DROP TABLE IF EXISTS background_lifecycle_bindings; DROP TABLE IF EXISTS background_approvals; DROP TABLE IF EXISTS schedule_occurrences; DROP TABLE IF EXISTS schedule_cursors; DROP TABLE IF EXISTS policy_action_scopes; DROP TABLE schedule_revisions; DROP TABLE schedules; DELETE FROM migrations WHERE version>7; PRAGMA user_version=7');s.db.close();s=new Store(file);
 try{
 assert.equal(s.preference('parallelLimit'),4);assert.equal(s.project(root).connection.id,'old-model');assert.equal(s.db.prepare('pragma user_version').get().user_version,currentVersion);
 const row=s.saveSchedule(root,{id:null,definitionRevision:null,definition:definition()},Date.parse('2026-12-01T00:00Z'));
 s.db.exec("CREATE TRIGGER reject_schedule_revision BEFORE INSERT ON schedule_revisions BEGIN SELECT RAISE(ABORT,'synthetic storage failure'); END");
 assert.throws(()=>s.saveSchedule(root,{id:row.id,definitionRevision:1,definition:definition({time:'10:00'})},Date.parse('2026-12-02T00:00Z')),/synthetic storage failure/);
 assert.deepEqual(s.schedules(root),[row]);assert.equal(s.db.prepare('select count(*) n from schedule_revisions').get().n,1);
 assert.ok(fs.readdirSync(root).some(n=>n.includes('.pre-migration-')));
 }finally{s.db.close()}
});
test('SQLite scoped definitions, optimistic edits, immutable revisions and restart',()=>{
 const {Store}=require('../desktop/store.cjs');
 const root=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/b029-unit-'));
 const a=path.join(root,'A'),b=path.join(root,'B');fs.mkdirSync(a);fs.mkdirSync(b);
 const file=path.join(root,'store.sqlite');let s=new Store(file);
 try{
 s.createProject(a);s.createProject(b);
 const saved=s.saveSchedule(a,{id:null,definitionRevision:null,definition:definition()},Date.parse('2026-12-01T00:00:00Z'));
 assert.equal(saved.definitionRevision,1);assert.equal(saved.projectId,a);assert.equal(s.schedules(b).length,0);
 assert.throws(()=>s.saveSchedule(b,{id:saved.id,definitionRevision:1,definition:definition()},Date.parse('2026-12-01T00:00:00Z')));
 const edit=s.saveSchedule(a,{id:saved.id,definitionRevision:1,definition:definition({time:'09:00'})},Date.parse('2026-12-05T05:00:00Z'));
 assert.equal(edit.definitionRevision,2);assert.equal(edit.nextDue.scheduledForUTC,'2026-12-06T02:00:00.000Z');
 assert.throws(()=>s.saveSchedule(a,{id:saved.id,definitionRevision:1,definition:definition()}));
 assert.throws(()=>s.saveSchedule(a,{id:null,definitionRevision:null,definition:definition(),now:0}));
 assert.equal(s.db.prepare('select count(*) n from schedule_revisions').get().n,2);
 s.db.close();s=new Store(file);assert.deepEqual(s.schedules(a)[0],edit);
 assert.equal(s.db.prepare('select count(*) n from runs').get().n,0);
 const disabled=s.saveSchedule(a,{id:saved.id,definitionRevision:2,definition:definition({enabled:false})},Date.parse('2026-12-06T03:00:00Z'));assert.equal(disabled.nextDue,null);
 assert.equal(s.schedules(a).length,1);assert.equal(s.db.prepare('pragma quick_check').get().quick_check,'ok');
 }finally{s.db.close()}
});
