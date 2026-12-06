import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {fixture,renderer} from './stage4-extensions-fixture.mjs';
import {loadBuiltinTerminal} from '../modules/terminal/index.mjs';
import {createTerminalBroker} from '../core/terminal.mjs';

// Native form handlers retain their Core path. These tests invoke handlers with
// synthetic values, not Electron/window/dialog code. No GUI is launched.
test('S11 Terminal handoff preserves exact six fields, submit/cancel IDs and handlers; changed command demands a new exact review',async t=>{
 const f=await fixture(t),ui=renderer(),worker=await loadBuiltinTerminal();await worker.start();t.after(()=>worker.shutdown());let approvals=0;const reviews=[],journal=[];
 const broker=createTerminalBroker({worker,installationId:randomUUID(),snapshot:{runId:randomUUID(),projectId:f.a,...f.store.epochs(f.a)},current:()=>({active:f.store.state().folder===f.a,...f.store.epochs(f.a)}),policy:()=>({mode:'rules',rules:[]}),signal:new AbortController().signal,journal:r=>journal.push(r),projectContext:()=>f.store.project(f.a),approve:async preview=>{approvals++;reviews.push(preview);return true}});
 const values={terminalExecutable:fs.realpathSync('/usr/bin/printf'),terminalArgv:'["%s\\n","synthetic first"]',terminalCwd:f.a,terminalEnv:'{"LANG":"C"}',terminalTimeout:'1000',terminalOutputLimit:'4096'};
 for(const [id,value]of Object.entries(values))ui.native(id).value=value;
 const submit=ui.native('terminalRun'),cancel=ui.native('terminalCancel');let cancelled=0;cancel.onclick=()=>cancelled++;
 submit.onclick=()=>broker.invoke({executable:ui.native('terminalExecutable').value,argv:JSON.parse(ui.native('terminalArgv').value),cwd:ui.native('terminalCwd').value,env:JSON.parse(ui.native('terminalEnv').value),timeoutMs:Number(ui.native('terminalTimeout').value),maxOutputBytes:Number(ui.native('terminalOutputLimit').value)});
 const handler=submit.onclick,stop=cancel.onclick;ui.mount(await f.snapshot(),{inspect:f.api.inspect});await ui.click('terminal');
 assert.deepEqual(ui.opened,['terminalPanel']);for(const [id,value]of Object.entries(values))assert.equal(ui.native(id).value,value);assert.equal(ui.native('terminalRun'),submit);assert.equal(ui.native('terminalRun').onclick,handler);assert.equal(ui.native('terminalCancel').onclick,stop);assert.equal(approvals,0);assert.equal(cancelled,0);
 const one=await submit.onclick();assert.equal(one.output.stdout,'synthetic first\n');assert.equal(one.output.stderr,'');assert.equal(one.output.exitCode,0);assert.equal(approvals,1);
 ui.native('terminalArgv').value='["%s\\n","synthetic changed"]';const two=await submit.onclick();assert.equal(two.output.stdout,'synthetic changed\n');assert.equal(approvals,2);assert.notEqual(reviews[0].actionDigest,reviews[1].actionDigest);assert.deepEqual(reviews[1].args.argv,['%s\n','synthetic changed']);assert.equal(journal.filter(r=>r.kind==='TerminalObservation').length,2);
});

test('S11 AC11 missing skill dependency returns exit 127/stderr through real managed Terminal; revoke stops next script, renderer remains usable',async t=>{
 const f=await fixture(t);f.skills.activate(f.a,f.skill.id);const ui=renderer(),s=await f.snapshot();ui.mount(s,{route:'skills',inspect:f.api.inspect});await ui.click('inspect-'+f.skill.id);ui.change('resource','scripts/diagnostic.sh');await ui.click('transfer-skill');
 const worker=await loadBuiltinTerminal();await worker.start();t.after(()=>worker.shutdown());let reviews=0;const journal=[];
 const options={current:()=>f.store.state().folder===f.a,approve:async()=>true};
 const submit=async()=>{
  const pinned=await f.skills.authorizeScript(f.a,{id:ui.native('skillsChoice').value,path:ui.native('skillsPath').value,argv:[],cwd:f.a},options);
  return createTerminalBroker({worker,installationId:randomUUID(),snapshot:{runId:randomUUID(),projectId:f.a,...f.store.epochs(f.a)},current:()=>({active:true,...f.store.epochs(f.a)}),policy:()=>({mode:'rules',rules:[]}),signal:new AbortController().signal,journal:r=>journal.push(r),projectContext:()=>f.store.project(f.a),skillScope:{handle:pinned.source.handle,revision:pinned.source.revision,sha256:pinned.source.sha256},validateResources:pinned.fresh,approve:async()=>{reviews++;return true}}).invoke(pinned.command);
 };
 ui.native('skillsRun').onclick=submit;const result=await ui.native('skillsRun').onclick();assert.equal(result.output.exitCode,127);assert.match(result.output.stderr,/vardo_synthetic_missing_command_94c13.*not found/);assert.equal(reviews,1);assert.equal(journal.filter(r=>r.kind==='TerminalObservation').length,1);assert.ok(ui.key('manage'));assert.match(ui.container.textContent,/скрипт|Скрипт/);
 f.skills.revoke(f.a,f.skill.id);await assert.rejects(ui.native('skillsRun').onclick(),{code:'SKILL_INACTIVE'});assert.equal(reviews,1);assert.equal(journal.filter(r=>r.kind==='TerminalObservation').length,1);
});
