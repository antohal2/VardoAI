import test from 'node:test';
import assert from 'node:assert/strict';
import {load, fixture, storage, cleanState, populatedState, deferred} from './stage3-home-fixture.mjs';

// Contract/behavior tests, not packaged macOS or live-service acceptance.
test('ordinary script exports a mountable renderer', () => {assert.equal(typeof load().api?.create, 'function');});
test('quick and expanded paths report six/eight steps and preserve mode progress', async () => {
  const ui=fixture(); await ui.home.refresh();
  assert.match(ui.text(), /Шаг 1 из 6/);
  await ui.click('next'); assert.match(ui.text(), /Шаг 2 из 6/);
  await ui.click('back'); await ui.click('mode-expanded');
  assert.match(ui.text(), /Шаг 1 из 8/);
  for(let i=0;i<6;i++) await ui.click('next');
  assert.match(ui.text(), /Шаг 7 из 8/);
  await ui.click('back'); assert.match(ui.text(), /Расширения/);
  assert.equal(ui.calls.length,0,'steps never execute or request access');
});
test('quick path reaches personalization as step five and defers memory/extensions', async () => {
  const ui=fixture({setTheme:async theme=>({theme})}); await ui.home.refresh();
  for(let i=0;i<4;i++) await ui.click('next');
  assert.match(ui.text(), /Шаг 5 из 6/);
  const theme=ui.key('theme'); theme.value='dark'; theme.onchange();
  await ui.click('next'); assert.match(ui.text(), /Шаг 6 из 6/);
  assert.match(ui.text(), /Память и знания.*Позже/); assert.match(ui.text(), /Расширения.*Позже/);
  assert.match(ui.text(), /dark|Тёмная/);
  await ui.click('finish'); assert.match(ui.text(), /Главная/);
  assert.equal(ui.calls.length,0);
});
test('resume restores nonsecret UI values but freshly checks Core, AI and permissions', async () => {
  const saved=storage(); const first=fixture({saved}); await first.home.refresh();
  for(let i=0;i<4;i++) await first.click('next');
  first.key('theme').value='dark'; first.key('theme').onchange(); first.home.destroy();
  const second=fixture({saved}); await second.home.refresh();
  assert.match(second.text(), /Шаг 5 из 6/); assert.equal(second.key('theme').value,'dark');
  assert.equal(second.reads,1); assert.equal(second.calls.length,0);
  assert.doesNotMatch([...saved.data.values()].join(''), /credential|token|roots|authenticated|synthetic/i);
});
test('existing profile skips automatic wizard and rerunning it never mutates profile settings', async () => {
  const original=populatedState();original.appearance={theme:'dark',effectiveTheme:'dark'};const frozen=JSON.stringify(original);const ui=fixture({snapshot:original,setTheme:async theme=>({theme})}); await ui.home.refresh();
  assert.match(ui.text(), /Главная/); assert.doesNotMatch(ui.text(), /Шаг 1 из/);
  ui.home.openWizard(); for(let i=0;i<5;i++) await ui.click('next'); await ui.click('finish');
  assert.ok(ui.key('home-title'));assert.equal(JSON.stringify(original),frozen); assert.deepEqual(ui.calls,[]);
});
test('clean dashboard has no invented runs, tasks, results, metrics or briefing', async () => {
  const ui=fixture({profileReady:true}); await ui.home.refresh();
  assert.match(ui.text(), /Главная/); assert.match(ui.text(), /Создать проект|Выбрать проект/);
  ui.key('template').value='full'; ui.key('template').onchange();
  assert.match(ui.text(), /Нет данных/); assert.match(ui.text(), /Нет поручений/);
  assert.match(ui.text(), /Брифинг ещё не создан/); assert.equal(ui.mount.querySelectorAll('[data-run-id]').length,0);
  assert.doesNotMatch(ui.text(), /CPU.*\d+%|RAM.*\d+|успешность.*\d+/);
});
test('layout preset, hidden widgets and keyboard reorder survive recreation', async () => {
  const saved=storage(), ui=fixture({saved,profileReady:true}); await ui.home.refresh();
  ui.key('template').value='full'; ui.key('template').onchange();
  await ui.click('move-up-queue');
  assert.equal(ui.document.activeElement?.dataset.homeKey,'move-up-queue');
  await ui.click('hide-resources');
  const order=Array.from(ui.mount.querySelectorAll('[data-widget]')).map(n=>n.dataset.widget);
  assert.equal(order[0],'queue'); assert.equal(order.includes('resources'),false);
  assert.equal(ui.document.activeElement?.dataset.homeKey,'show-resources');
  ui.home.destroy(); const resumed=fixture({saved,profileReady:true}); await resumed.home.refresh();
  assert.deepEqual(Array.from(resumed.mount.querySelectorAll('[data-widget]')).map(n=>n.dataset.widget),order);
  await resumed.click('show-resources'); assert.ok(resumed.mount.querySelector('[data-widget="resources"]'));
});
test('pending link opens exact Run/project/checkpoint without deciding or starting', async () => {
  const ui=fixture({snapshot:populatedState()}); await ui.home.refresh(); await ui.click('request-run-A');
  assert.deepEqual(ui.calls,[{route:'runs',projectId:'/synthetic/A',runId:'run-A',checkpointId:'request-A'}]);
  assert.equal(ui.reads,2);
});
test('closed request and removed run never fall back to another pending Run', async () => {
  for(const removed of [false,true]) {
    const state=populatedState(), ui=fixture({snapshot:state}); await ui.home.refresh();
    const next=structuredClone(state); if(removed) next.runs=[]; else next.runs[0].waitingApproval=null;
    ui.setState(next); await ui.click('request-run-A'); assert.equal(ui.calls.length,0);
    assert.match(ui.text(), removed ? /Поручение недоступно/ : /Запрос уже закрыт/);
  }
});
test('foreign project runs are absent and stale clicks cannot change current context', async () => {
  const state=populatedState(); state.runs.push({...state.runs[0],folder:'/synthetic/B',id:'foreign',prompt:'FOREIGN PRIVATE'});
  const ui=fixture({snapshot:state}); await ui.home.refresh(); assert.doesNotMatch(ui.text(), /FOREIGN PRIVATE/);
  const changed=populatedState(); changed.folder='/synthetic/B'; changed.runs=[]; ui.setState(changed);
  await ui.click('request-run-A'); assert.equal(ui.calls.length,0); assert.match(ui.text(), /Контекст проекта изменился/);
});
test('Core failure is visible, retry recovers and no AI availability is invented from configuration', async () => {
  const ui=fixture(); ui.setRead(async()=>{throw Error('offline');}); await ui.home.refresh();
  assert.match(ui.text(), /Core недоступен/); await ui.click('next'); assert.match(ui.text(), /Core недоступен/);
  assert.ok(ui.key('retry')); ui.setRead(async()=>populatedState()); await ui.click('retry');
  assert.match(ui.text(), /Core доступен/); await ui.click('next'); assert.match(ui.text(), /Соединение не проверено/);
  assert.equal(ui.calls.length,0);
});
test('setup links use actual controls and can continue after missing AI or denied folders', async () => {
  const ui=fixture(); await ui.home.refresh(); await ui.click('next'); await ui.click('next');
  await ui.click('setup-ai'); assert.deepEqual(ui.calls.at(-1),{route:'provider'});
  await ui.click('next'); assert.match(ui.text(), /Доступ к папкам не предоставлен/);
  await ui.click('setup-security'); assert.deepEqual(ui.calls.at(-1),{route:'security'});
  await ui.click('later'); assert.match(ui.text(), /Шаг 5 из 6/);
});
test('quick composer only opens the real form; it never creates or starts a Run', async () => {
  const ui=fixture({snapshot:populatedState()}); await ui.home.refresh();
  ui.key('quick-prompt').value='Черновик 🦉'; ui.key('quick-prompt').oninput(); await ui.click('compose');
  assert.deepEqual(ui.calls,[{route:'chat',projectId:'/synthetic/A',draftText:'Черновик 🦉',focus:'prompt'}]);
  assert.doesNotMatch([...ui.saved.data.values()].join(''),/Черновик/);
});
test('refresh preserves focused text and selection; project switch never carries quick text', async () => {
  const ui=fixture({snapshot:populatedState()}); await ui.home.refresh(); const prompt=ui.key('quick-prompt');
  prompt.value='мой ввод'; prompt.oninput(); prompt.focus(); prompt.setSelectionRange(2,5,'backward');
  await ui.home.refresh(); assert.equal(ui.key('quick-prompt').value,'мой ввод');
  assert.equal(ui.document.activeElement,ui.key('quick-prompt')); assert.equal(ui.key('quick-prompt').selectionStart,2);
  const next=populatedState(); next.folder='/synthetic/B'; next.runs=[]; ui.home.render(next);
  assert.equal(ui.key('quick-prompt').value,'');
});
test('late refresh cannot overwrite newer trusted render or resurrect revoked rows', async () => {
  const ui=fixture({snapshot:populatedState()}); await ui.home.refresh(); const held=deferred(); ui.setRead(()=>held.promise);
  const pending=ui.home.refresh(); const next=populatedState(); next.folder='/synthetic/B'; next.runs=[]; ui.home.render(next);
  held.resolve(populatedState()); await pending; assert.doesNotMatch(ui.text(),/Синтетическое поручение/);
});
test('malformed/hostile stored preferences cannot persist authority or inject markup', async () => {
  const saved=storage({'vardo.stage3.home.v1':JSON.stringify({version:1,wizard:{mode:'expanded',step:99,completed:true,approved:true},preferences:{theme:'<img>',template:'full',hidden:['requests','not-widget'],order:['requests','requests','<script>']},token:'secret'})});
  const ui=fixture({saved,profileReady:true}); await ui.home.refresh();
  const state=populatedState(); state.runs[0].prompt='<img src=x onerror=alert(1)>'; ui.home.render(state);
  assert.match(ui.text(), /<img src=x/); assert.equal(ui.mount.querySelectorAll('img').length,0);
  await ui.click('show-requests'); assert.ok(ui.mount.querySelector('[data-widget="requests"]'));
  assert.doesNotMatch([...saved.data.values()].join(''),/secret|approved|<script>|<img>/);
});
test('storage errors do not claim persistence or discard usable in-memory progress', async () => {
  const saved={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
  const ui=fixture({saved}); await ui.home.refresh(); await ui.click('next');
  assert.match(ui.text(), /Не удалось сохранить/); assert.match(ui.text(), /Шаг 2 из 6/);
});
