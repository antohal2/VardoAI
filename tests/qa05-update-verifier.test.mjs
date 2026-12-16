// Mutation tests consume fresh primary evidence only; never launch Electron/replay tasks.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {verifyReport,verifyIdle,delta} from './qa05-update-verify.mjs';
const root=process.env.QA05_EVIDENCE;
const report=root?JSON.parse(fs.readFileSync(path.join(root,'evidence.json'),'utf8')):null;
const original=root?JSON.parse(fs.readFileSync(path.join(root,'old-profile-before-update.json'),'utf8')):null;
const baseline=root?JSON.parse(fs.readFileSync(path.join(root,'old-constructor-baseline.json'),'utf8')):null;
const clone=x=>structuredClone(x);
test('row diff preserves exact removed/added content',()=>{
 const a={tables:{events:[{run:'a',seq:1,detail:'original'}]}},b={tables:{events:[{run:'a',seq:1,detail:'changed'}]}};
 assert.deepEqual(delta(a,b),{events:{removed:a.tables.events,added:b.tables.events}});
});
test('primary full portable verification', {skip:!root&&'QA05_CAPTURE'},()=>assert.equal(verifyReport(report,root).status,'PASS'));
const mutations=[
 ['modified original journal',r=>{r.upgradedIdle.db.tables.events[0].detail='{"tampered":true}'}],
 ['unexpected provider POST',r=>{r.upgradedIdle.probe.fetch.push({method:'POST',url:'http://127.0.0.1/forbidden'})}],
 ['protected open falsely suppressed',r=>{r.upgradedIdle.probe.opens=[]}],
 ['extra protected source open',r=>{r.upgradedIdle.probe.opens.push({path:r.project+'/unapproved.txt'})}],
 ['automatic native approval',r=>{r.upgradedIdle.probe.dialogs.push({title:'unrequested consent'})}],
 ['helper replay',r=>{r.upgradedIdle.probe.native.push({operation:'write'})}],
 ['wrong actual SQLite path',r=>{r.upgradedIdle.probe.databases=['/wrong/profile.sqlite']}],
 ['new automatic Run',r=>{r.upgradedIdle.db.tables.runs.push({id:'replay'})}],
 ['pending grant on startup',r=>{r.upgradedIdle.db.tables.background_approvals.find(x=>x.id===r.recoveryFixture.pending.id).state='authorized'}],
 ['unknown marked successful',r=>{r.upgradedIdle.db.tables.background_approvals.find(x=>x.id===r.recoveryFixture.unknown.id).state='succeeded'}],
 ['pending payload changed',r=>{r.upgradedIdle.db.tables.background_approvals.find(x=>x.id===r.recoveryFixture.pending.id).payload+=' '}],
 ['wrong selected dialog',r=>{r.upgradedIdle.state.dialogState.activeDialogId='another-dialog'}],
 ['unbound recovery event',r=>{r.upgradedIdle.db.tables.events.at(-1).run='foreign-run'}],
 ['hidden grant counter',r=>{r.upgradedIdle.counters.grants=1}],
 ['unknown effect replay scheduling',r=>{r.upgradedIdle.db.tables.schedule_occurrences.find(x=>x.id===r.recoveryFixture.unknown.occurrenceId).state='queued'}]
];
for(const [name,mutate]of mutations)test('reject '+name,{skip:!root&&'QA05_CAPTURE'},()=>{
 const r=clone(report);mutate(r);assert.throws(()=>verifyIdle(r,r.upgradedIdle,original,baseline,r.profile));
});
for(const [name,mutate]of [
 ['wrong target archive',r=>{r.originalIdentities.new.archive='0'.repeat(64)}],
 ['target DB rollback modification',r=>{r.targetHashAfterRollback='0'.repeat(64)}],
 ['viewer bytes mismatch',r=>{r.viewers['upgraded-original-viewer'].text='not original'}],
 ['different new dialog route',r=>{r.newSubmission.binding.origin='http://127.0.0.1:9'}],
 ['external original bytes mismatch',r=>{r.externalBytes[0].base64=Buffer.from('changed').toString('base64')}],
 ['unproven signature',r=>{r.originalIdentities.old.codesign.verifyStatus=1}],
 ['invented schema upgrade',r=>{r.schemas.new.version=15}]
])test('full verifier rejects '+name,{skip:!root&&'QA05_CAPTURE'},()=>{
 const r=clone(report);mutate(r);assert.throws(()=>verifyReport(r,root));
});
