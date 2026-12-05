import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture, storage, cleanState, populatedState, deferred, tick} from './stage3-home-fixture.mjs';

const KEY='vardo.stage3.home.v1';
async function personalization(ui) {await ui.home.refresh();ui.home.openWizard();for(let i=0;i<4;i++)await ui.click('next');}
async function summary(ui) {await personalization(ui);await ui.click('next');}

// Contract boundary only: the native host must persist/read back and broadcast
// to both windows before resolving setTheme. These tests never launch Electron.
test('finish sends the explicit theme once and waits for durable host acknowledgement',async()=>{
  const held=deferred(),writes=[],saved=storage();
  const ui=fixture({saved,setTheme:async theme=>{writes.push(theme);return held.promise;}});
  await personalization(ui);ui.key('theme').value='dark';ui.key('theme').onchange();
  assert.deepEqual(writes,[],'selection is a local preview until finish');
  await ui.click('next');const finishing=ui.click('finish');await tick();
  assert.deepEqual(writes,['dark']);assert.equal(JSON.parse(saved.getItem(KEY)).wizard.completed,false);
  await ui.click('finish');assert.deepEqual(writes,['dark'],'pending completion cannot double-write');
  held.resolve({theme:'dark'});await finishing;
  assert.equal(JSON.parse(saved.getItem(KEY)).wizard.completed,true);assert.ok(ui.key('home-title'));
  assert.equal(ui.mount.children[0].getAttribute('data-theme'),'dark');
});
test('failure, wrong acknowledgement and missing host hook cannot claim theme completion',async()=>{
  for(const setTheme of [undefined,async()=>{throw Error('SECRET');},async()=>({theme:'light'})]){
    const ui=fixture({setTheme});await personalization(ui);ui.key('theme').value='dark';ui.key('theme').onchange();await ui.click('next');await ui.click('finish');
    assert.equal(JSON.parse(ui.saved.getItem(KEY)).wizard.completed,false);
    assert.ok(ui.key('finish'));assert.match(ui.text(),/Не удалось сохранить тему/);assert.doesNotMatch(ui.text(),/SECRET/);
  }
});
test('theme persistence failure can open settings and return to the same summary',async()=>{
  const ui=fixture({setTheme:async()=>{throw Error('unavailable');}});await summary(ui);await ui.click('finish');await ui.click('fix-settings');
  assert.deepEqual(ui.calls,[{route:'settings'}]);assert.deepEqual(ui.navigationContexts.at(-1),{returnTo:{route:'home',view:'wizard',step:8}});
  ui.home.showHome();await ui.home.resumeWizard();assert.match(ui.text(),/Шаг 6 из 6/);assert.ok(ui.key('finish'));
});
test('populated profile authoritative theme beats stale local preview without an explicit pending edit',async()=>{
  const saved=storage({[KEY]:JSON.stringify({version:1,wizard:{completed:true},preferences:{theme:'system'}})});
  const state=populatedState();state.appearance={theme:'dark',effectiveTheme:'dark'};const writes=[];
  const ui=fixture({snapshot:state,saved,setTheme:async theme=>{writes.push(theme);return {theme};}});await personalization(ui);
  assert.equal(ui.key('theme').value,'dark');await ui.click('next');
  const changed=structuredClone(state);changed.appearance={theme:'light',effectiveTheme:'light'};ui.setState(changed);await ui.click('finish');
  assert.deepEqual(writes,['light'],'untouched wizard rebases on the latest other-window choice');
});
test('pending explicit choice survives restart and is not overwritten by an appearance refresh',async()=>{
  const state=populatedState();state.appearance={theme:'light',effectiveTheme:'light'};const saved=storage();
  const first=fixture({snapshot:state,saved});await personalization(first);first.key('theme').value='dark';first.key('theme').onchange();first.home.destroy();
  const writes=[],second=fixture({snapshot:state,saved,setTheme:async theme=>{writes.push(theme);return {theme};}});await second.home.refresh();
  assert.equal(second.key('theme').value,'dark');await second.click('next');await second.click('finish');assert.deepEqual(writes,['dark']);
});
test('system persists the mode, not the current effective macOS color',async()=>{
  const state=populatedState();state.appearance={theme:'dark',effectiveTheme:'dark'};const writes=[];
  const ui=fixture({snapshot:state,setTheme:async theme=>{writes.push(theme);return {theme};}});await personalization(ui);
  ui.key('theme').value='system';ui.key('theme').onchange();await ui.click('next');await ui.click('finish');assert.deepEqual(writes,['system']);
  state.appearance={theme:'system',effectiveTheme:'light'};ui.home.render(state);
  assert.equal(ui.mount.children[0].getAttribute('data-theme'),'system');
  assert.equal(ui.mount.children[0].getAttribute('data-effective-theme'),'light');
  state.appearance.effectiveTheme='dark';ui.home.render(state);
  assert.equal(ui.mount.children[0].getAttribute('data-effective-theme'),'dark');assert.deepEqual(writes,['system']);
});
test('Core and AI show actual sanitized failure reasons and the AI check time',async()=>{
  const state=cleanState();state.core={available:false,version:'0.1.0',dataState:'migration_failed',reason:'Миграция локальной базы не завершена',code:'MIGRATION_FAILED'};
  const ui=fixture({snapshot:state});await ui.home.refresh();await ui.click('next');
  assert.match(ui.text(),/Миграция локальной базы не завершена/);assert.match(ui.text(),/MIGRATION_FAILED/);
  state.core.available=true;state.aiStatus={state:'no_model',reason:'Выбранная модель выгружена',code:'MODEL_NOT_LOADED',checkedAt:'2026-12-05T12:00:00Z'};ui.home.render(state);await ui.click('next');
  assert.match(ui.text(),/Выбранная модель выгружена/);assert.match(ui.text(),/MODEL_NOT_LOADED/);assert.match(ui.text(),/2026-12-05T12:00:00Z/);
  assert.doesNotMatch([...ui.saved.data.values()].join(''),/MIGRATION_FAILED|MODEL_NOT_LOADED|checkedAt/);
});
test('transport errors expose known diagnostic code without printing arbitrary exception text',async()=>{
  const ui=fixture();ui.setRead(async()=>{throw Object.assign(Error('Bearer SECRET'),{code:'ECONNREFUSED'});});await ui.home.refresh();await ui.click('next');
  assert.match(ui.text(),/ECONNREFUSED/);assert.doesNotMatch(ui.text(),/Bearer|SECRET/);
});
test('settings navigation carries a return contract and resumes the same step with fresh health',async()=>{
  const state=cleanState();state.aiStatus={state:'no_model',reason:'Нужна модель'};const ui=fixture({snapshot:state});
  await ui.home.refresh();await ui.click('next');await ui.click('next');await ui.click('setup-ai');
  assert.deepEqual(ui.calls,[{route:'provider'}]);assert.deepEqual(ui.navigationContexts,[{returnTo:{route:'home',view:'wizard',step:3}}]);
  ui.home.showHome();state.aiStatus={state:'ready',reason:'Список моделей получен',checkedAt:'2026-12-05T12:10:00Z'};ui.setState(state);await ui.home.resumeWizard();
  assert.match(ui.text(),/Шаг 3 из 6/);assert.match(ui.text(),/Список моделей получен/);assert.equal(ui.calls.length,1);
});
test('health from a different connection never marks the current AI ready',async()=>{
  const state=populatedState();state.aiStatus={state:'ready',connectionId:'foreign',projectId:state.folder,reason:'FOREIGN HEALTH'};
  const ui=fixture({snapshot:state});await ui.home.refresh();assert.doesNotMatch(ui.text(),/AI готов|FOREIGN HEALTH/);assert.match(ui.text(),/Соединение не проверено/);
});
test('failed refresh hides retained Core metadata and stale AI reason on return',async()=>{
  const state=populatedState();state.core={available:true,version:'RETAINED VERSION',dataState:'RETAINED DATA'};state.aiStatus={state:'ready',reason:'RETAINED HEALTH'};
  const ui=fixture({snapshot:state});await ui.home.refresh();ui.home.openWizard();await ui.click('next');
  ui.setRead(async()=>{throw Error('offline');});await ui.home.refresh();assert.doesNotMatch(ui.text(),/RETAINED VERSION|RETAINED DATA/);
  await ui.click('next');assert.doesNotMatch(ui.text(),/RETAINED HEALTH|AI готов/);
});
test('destroy during theme persistence cannot complete or restore the removed surface',async()=>{
  const held=deferred(),ui=fixture({setTheme:()=>held.promise});await summary(ui);const finishing=ui.click('finish');await tick();ui.home.destroy();held.resolve({theme:'system'});await finishing;
  assert.equal(ui.mount.children.length,0);assert.equal(JSON.parse(ui.saved.getItem(KEY)).wizard.completed,false);
});
test('a late finish state read cannot overwrite a newer other-window theme or project',async()=>{
  const state=populatedState();state.appearance={theme:'light',effectiveTheme:'light'};const writes=[];
  const ui=fixture({snapshot:state,setTheme:async theme=>{writes.push(theme);return {theme};}});await summary(ui);
  const held=deferred();ui.setRead(()=>held.promise);const finishing=ui.click('finish');
  const newer=populatedState();newer.folder='/synthetic/B';newer.runs=[];newer.appearance={theme:'dark',effectiveTheme:'dark'};ui.home.render(newer);
  held.resolve(state);await finishing;assert.deepEqual(writes,['dark']);assert.doesNotMatch(ui.text(),/Синтетическое поручение/);
});
test('missing authoritative appearance cannot reset a populated profile to a local default',async()=>{
  const writes=[],ui=fixture({snapshot:populatedState(),setTheme:async theme=>{writes.push(theme);return {theme};}});await summary(ui);await ui.click('finish');
  assert.deepEqual(writes,[]);assert.ok(ui.key('finish'));assert.match(ui.text(),/подтвердить.*тему/);
});
test('Core loss before finish does not overwrite an untouched populated profile preference',async()=>{
  const state=populatedState();state.appearance={theme:'dark',effectiveTheme:'dark'};const writes=[];
  const ui=fixture({snapshot:state,setTheme:async theme=>{writes.push(theme);return {theme};}});await summary(ui);
  ui.setRead(async()=>{throw Error('offline');});await ui.click('finish');assert.deepEqual(writes,[]);assert.ok(ui.key('finish'));
});
