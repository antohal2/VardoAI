import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture, populatedState, deferred, storage} from './stage3-home-fixture.mjs';

test('offline recovery links remain usable without Core or replaying effects', async () => {
  const ui=fixture(); ui.setRead(async()=>{throw Error('offline');}); await ui.home.refresh();
  await ui.click('next'); await ui.click('setup-core');
  assert.deepEqual(ui.calls,[{route:'settings'}]);
});
test('choosing another quick-input project opens actual context controls, not a local authority', async () => {
  const ui=fixture({snapshot:populatedState()}); await ui.home.refresh();
  ui.key('quick-prompt').value='Only A';ui.key('quick-prompt').oninput();
  const select=ui.key('quick-project'); select.value='/synthetic/B'; await select.onchange();
  assert.deepEqual(ui.calls,[{route:'projects',projectId:'/synthetic/B'}]);
  assert.equal(ui.key('quick-prompt').value,'','hidden A input cannot enter B');
});
test('concurrent pending links are debounced without duplicate navigation', async () => {
  const ui=fixture({snapshot:populatedState()}); await ui.home.refresh();
  // Use two attempted clicks while the fresh state read is pending.
  const held=deferred();ui.setRead(()=>held.promise);
  const first=ui.click('request-run-A'); const second=ui.click('request-run-A');
  held.resolve(populatedState());await Promise.all([first,second]);
  assert.equal(ui.calls.length,1);
});
test('optional deferred steps remain visible in expanded summary without changing current settings', async () => {
  const original=populatedState();original.memoryStatus={mode:'automatic',scope:'existing-project'};
  const saved=storage(),ui=fixture({snapshot:original,saved}); await ui.home.refresh();ui.home.openWizard();
  await ui.click('mode-expanded'); for(let i=0;i<4;i++)await ui.click('next');
  await ui.click('later');await ui.click('later');await ui.click('next');
  assert.match(ui.text(),/Шаг 8 из 8/);assert.match(ui.text(),/Память и знания.*Позже.*Автоматически/);
  assert.equal(original.memoryStatus.mode,'automatic');assert.equal(ui.calls.length,0);
});
test('all repeated dashboard Run links have distinct focus keys',async()=>{
  const state=populatedState();state.queue.jobs=[{id:'run-A',projectId:state.folder,state:'queued'}];
  const ui=fixture({snapshot:state});await ui.home.refresh();ui.key('template').value='full';ui.key('template').onchange();
  const keys=Array.from(ui.mount.querySelectorAll('[data-home-key]')).map(el=>el.dataset.homeKey);
  assert.equal(new Set(keys).size,keys.length);
});
test('destroy rejects in-flight refresh and retained detached handlers', async()=>{
  const ui=fixture({snapshot:populatedState()});await ui.home.refresh();const old=ui.key('request-run-A');
  const held=deferred();ui.setRead(()=>held.promise);const pending=ui.home.refresh();ui.home.destroy();
  held.resolve(populatedState());await pending;await old.onclick();
  assert.equal(ui.mount.children.length,0);assert.equal(ui.calls.length,0);
});
