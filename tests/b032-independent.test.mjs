// Verifier regression fixtures are synthetic; never counted as packaged lifecycle evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {verify} from './b032-independent.mjs';
function fixture(){
 const out=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/b032-verifier-'));
 const write=(n,v)=>fs.writeFileSync(path.join(out,n),JSON.stringify(v));
 const exe=path.join(out,'dummy-executable'),archive=path.join(out,'dummy-archive');fs.writeFileSync(exe,'synthetic');fs.writeFileSync(archive,'synthetic');const digest=createHash('sha256').update('synthetic').digest('hex');
 const due='2026-01-01T00:00:00.000Z';write('ready.json',{appPid:12345,profile:out,exe,archive,due,schedule:{id:'s'},identityBefore:{archive:digest,executable:digest}});
 const payload={version:3,preview:{tool:'files_read'},readConsent:null,runId:'r'};
 const db=new DatabaseSync(path.join(out,'final.sqlite'));for(const [table,cols]of Object.entries({runs:'id text',events:'run text',schedule_occurrences:'id text, runId text, scheduleId text, scheduledForUTC text',background_approvals:'id text, state text, payload text, occurrenceId text',background_lifecycle_bindings:'id text',schedules:'id text'}))db.exec('create table '+table+'('+cols+')');
 db.exec("insert into runs values('r');insert into background_lifecycle_bindings values('b');insert into schedule_occurrences values('o','r','s','"+due+"')");db.prepare('insert into background_approvals values(?,?,?,?)').run('a','waiting_approval',JSON.stringify(payload),'o');db.close();
 const state={enableReviews:1,opens:0,helpers:0,posts:0,consent:0,ticks:0},sample={state,life:{},files:['source.txt'],queue:{locks:0,jobs:[]},approvals:[{state:'waiting_approval'}]};
 const events=[{kind:'windows-destroyed'},{kind:'all-windows-closed'},{kind:'durable-action',runId:'r'},{kind:'sample',...sample},{kind:'product-tick',...sample},{kind:'product-tick',...sample}].map((e,i)=>({seq:i+1,pid:12345,at:i*30000,...e,...(e.state?{state:{...e.state,ticks:i},life:{lastEvent:{origin:'timer'}}}:{})}));
 const log=()=>fs.writeFileSync(path.join(out,'main.jsonl'),events.map(JSON.stringify).join('\n')+'\n');log();write('renderer-disconnected.json',{actualSessionDetached:true,failedRead:'Session detached'});write('collector-fault.json',{appPid:12345,killedPid:1,restartedPid:2,beforeFault:{mainRecords:1},afterFault:{mainRecords:2,appAlive:true}});
 return {out,events,log,cleanup:()=>fs.rmSync(out,{recursive:true,force:true})};
}
for(const [name,mutate,pattern]of [
 ['continuous sequence gaps',f=>f.events[2].seq=9,/continuous sequence/],
 ['wrong app PID',f=>f.events[2].pid=9,/strictly equal/],
 ['protected reads',f=>f.events.at(-1).state.opens=1,/opens/],
 ['fewer than two observed subsequent product ticks',f=>f.events.pop(),/two subsequent/],
 ['duplicate product tick identities',f=>f.events.at(-1).state.ticks=f.events.at(-2).state.ticks,/distinct numbered product ticks/],
 ['non-product timer origin',f=>f.events.at(-1).life.lastEvent.origin='synthetic',/actual lifecycle timer origin/],
 ['implicit application quit',f=>f.events.push({seq:7,pid:12345,at:200000,kind:'before-quit'}),/no implicit quit/],
 ['observer snapshot errors',f=>f.events.push({seq:7,pid:12345,at:200000,kind:'snapshot-error'}),/no silent observer gaps/]
])test('B032 verifier rejects '+name,()=>{const f=fixture();try{mutate(f);f.log();assert.throws(()=>verify(f.out),pattern)}finally{f.cleanup()}});
test('B032 verifier accepts explicitly synthetic complete fixture but never upgrades it to real sleep',()=>{const f=fixture();try{assert.equal(verify(f.out).realSleepClaim,false);assert.throws(()=>verify(f.out,'real-sleep'),/real OS suspend/)}finally{f.cleanup()}});
