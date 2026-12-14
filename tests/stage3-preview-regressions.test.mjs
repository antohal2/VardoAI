import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,state,task,ids,project} from './stage3-task-ui-fixture.mjs';

test('pre-Start inspector names saved exact recipient and selected sources, not project default',()=>{
 const s=state();s.dialogState.defaultConnectionId='unrelated';s.dialogState.connections.push({connectionId:'unrelated',model:'WRONG_DEFAULT',origin:'http://127.0.0.1:9999'});
 const f=fixture(s);f.ui.select(ids.task);
 assert.match(f.key('recipient').textContent,/fixture-model/);assert.match(f.text(),/Подключение · fixture-local/);assert.doesNotMatch(f.key('recipient').textContent,/fixture-local/);assert.match(f.key('recipient').textContent,/127\.0\.0\.1:1234/);
 assert.match(f.key('selected-sources').textContent,/fixture\.txt/);assert.doesNotMatch(f.key('recipient').textContent,/WRONG_DEFAULT/);assert.equal(f.calls.length,0);
});
test('missing or revoked saved recipient/source is explicit and Start is blocked',()=>{
 for(const mutate of [s=>{s.dialogState.connections=[];},s=>{s.project.sources[0].enabled=false;},s=>{s.project.roots[0].enabled=false;},s=>{s.tasks[0].connectionId=null;},s=>{s.tasks[0].sourceIds=[];}]){
  const s=state();mutate(s);const f=fixture(s);f.ui.select(ids.task);assert.equal(f.key('start').disabled,true);assert.match(f.text(),/недоступ|не выбран|Не выбран/i);assert.equal(f.calls.length,0);
 }
});
test('Start and metadata save revalidate selected identities after silent revocation',async()=>{
 for(const method of ['start','save']){
  const f=fixture();f.ui.select(ids.task);if(method==='save')await f.click('edit');const next=state();next.project.sources[0].enabled=false;f.setState(next);await f.click(method);assert.equal(f.calls.length,0);assert.match(f.text(),/источник|Источник/);
 }
});
test('S05 inspector visibility affects the actual aside without losing unsaved input',()=>{
 const f=fixture();assert.equal(typeof f.ui.setInspectorVisible,'function');assert.equal(f.ui.createFromDraft('Keep exact draft',{projectId:project,sourceIds:[ids.source],connectionId:'fixture-local'}),true);
 f.ui.setInspectorVisible(false);assert.equal(f.mount.querySelector('aside').hidden,true);f.ui.render(state());assert.equal(f.mount.querySelector('aside').hidden,true);
 f.ui.setInspectorVisible(true);assert.equal(f.mount.querySelector('aside').hidden,false);assert.equal(f.key('prompt').value,'Keep exact draft');assert.equal(f.calls.length,0);
});
test('select and new form reopen a collapsed S05 inspector without dispatch',()=>{
 const f=fixture();f.ui.setInspectorVisible(false);f.ui.select(ids.task);assert.equal(f.mount.querySelector('aside').hidden,false);f.ui.setInspectorVisible(false);assert.equal(f.ui.createFromDraft('New unsaved form'),true);assert.equal(f.mount.querySelector('aside').hidden,false);assert.equal(f.calls.length,0);
});
