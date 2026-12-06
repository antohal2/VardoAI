import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Deliberately a component DOM fixture, not a GUI/layout or native IPC test.
class Node {
 constructor(tag, document) { this.tagName = tag.toUpperCase(); this.ownerDocument = document; this.children = []; this.parentElement = null; this.dataset = {}; this.attributes = {}; this._text = ''; this.disabled = false; }
 append(...nodes) { for (const n of nodes) { n.parentElement = this; this.children.push(n); } }
 replaceChildren(...nodes) { for (const n of this.children) n.parentElement = null; this.children = []; this._text = ''; this.append(...nodes); }
 set textContent(value) { this.replaceChildren(); this._text = String(value); }
 get textContent() { return this._text + this.children.map(n => n.textContent).join(''); }
 setAttribute(key, value) { this.attributes[key] = String(value); }
 getAttribute(key) { return this.attributes[key] ?? null; }
 contains(node) { return this === node || this.children.some(n => n.contains(node)); }
 focus() { this.ownerDocument.activeElement = this; }
 querySelectorAll(selector) {
  const match = node => selector.startsWith('[role="') ? node.getAttribute('role') === selector.slice(7, -2) : node.tagName.toLowerCase() === selector;
  return this.children.flatMap(n => [...(match(n) ? [n] : []), ...n.querySelectorAll(selector)]);
 }
}
const clone = value => JSON.parse(JSON.stringify(value));
const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => { resolve = a; reject = b; }); return {promise,resolve,reject}; };
const settle = async () => { for (let n = 0; n < 6; n++) await new Promise(resolve => setImmediate(resolve)); };
const A = '/synthetic/security-A', B = '/synthetic/security-B';
const checkpoint = (overrides = {}) => ({id:'checkpoint-A', projectId:A, runId:'run-A', digest:'synthetic-digest-A', state:'waiting_approval', epochs:{contextEpoch:1, capabilityEpoch:1}, deadline:1234, preview:{tool:'files_create_markdown', resource:A + '/result.md', markdown:'PRIVATE_DOCUMENT'}, ...overrides});
function snapshot(folder = A, epoch = 1) {
 const request = checkpoint({projectId:folder, epochs:{contextEpoch:epoch,capabilityEpoch:1}});
 return {folder, projects:[A,B], core:{available:true}, artifactEpochs:{contextEpoch:epoch,capabilityEpoch:1},
  policy:{mode:'rules', rules:[{id:'rule-A',project:folder,scope:'resource',resource:folder + '/notes.md',tool:'files_read',decision:'deny'}]},
  project:{roots:[{folder,enabled:true}],sources:[{id:'source-A',root:folder,file:'notes.md',enabled:true}]},
  securitySources:[{sourceId:'source-A',file:'notes.md',tool:'files_read',decision:'deny'}],
  securityGate:{paused:false,revision:1,scope:'all-projects'},
  queue:{running:2,jobs:[{id:'run-A',projectId:folder,state:'running'},{id:'run-private',projectId:'/other-project',state:'running'}]},
  runs:[{id:'run-A',folder,status:'Ожидает подтверждения',prompt:'PRIVATE_PROMPT',events:'v1:Run\nv1:Receipt',waitingApproval:request,
   technicalEvidence:[{kind:'Receipt',projectId:folder,runId:'run-A',receiptId:'receipt-A',outcome:'unknown',detail:{text:'PRIVATE_RESULT'}}]}],
  backgroundOpen:{projectId:folder,runId:'run-A',checkpointId:request.id},backgroundRequest:request};
}
function fixture(state = snapshot(), custom = {}) {
 const document = {createElement(tag) { return new Node(tag,this); }};
 document.body = document.createElement('body'); const container = document.createElement('main'); document.body.append(container);
 const window = {};
 vm.runInNewContext(fs.readFileSync(new URL('../desktop/stage4-shell-security.js',import.meta.url),'utf8'),{window},{filename:'stage4-shell-security.js'});
 const f = {document,container,api:window.Stage4ShellSecurity,state,calls:[],...custom};
 f.helpers = {api:{securityPause:async request => {
  f.calls.push(['securityPause',clone(request)]);
  f.state = {...f.state,securityGate:{...f.state.securityGate,paused:request.paused,revision:request.revision + 1}};
  return clone(f.state.securityGate);
 }},getState:() => f.state,refresh:async () => { f.calls.push(['refresh']); },openLegacy:id => { f.calls.push(['legacy',id]); },navigate:async target => { f.calls.push(['navigate',clone(target)]); },...custom.helpers};
 f.view = f.api.mount(container,f.state,f.helpers);
 f.buttons = () => container.querySelectorAll('button');
 f.button = key => f.buttons().find(b => b.dataset.securityAction === key);
 f.click = async key => { const b = f.button(key); assert.ok(b,'Missing action: ' + key); assert.equal(b.disabled,false,'Disabled action: ' + key); await b.onclick({preventDefault(){}}); };
 f.tab = key => f.click('tab-' + key);
 f.copy = () => container.textContent;
 f.update = next => { f.state = next; f.view.update(next); };
 return f;
}

test('S14 mount is passive, has five real ARIA tabs and a scoped inner root', async () => {
 const f = fixture();
 assert.equal(f.container.children[0].className,'stage4-shell-security');
 assert.deepEqual(f.container.querySelectorAll('[role="tab"]').map(b => b.textContent),['Обзор','Разрешения','Подтверждения','Аудит','Изоляция']);
 assert.equal(f.container.querySelectorAll('[role="tablist"]').length,1);
 for (const tab of ['overview','permissions','approvals','audit','isolation']) {
  await f.tab(tab);
  const selected = f.container.querySelectorAll('[role="tab"]').filter(n => n.getAttribute('aria-selected') === 'true');
  assert.equal(selected.length,1); assert.equal(selected[0].dataset.securityTab,tab);
  assert.equal(f.container.querySelectorAll('[role="tabpanel"]')[0].getAttribute('aria-labelledby'),selected[0].id);
 }
 assert.deepEqual(f.calls,[]); assert.equal(f.container.querySelectorAll('input').length,0);
});

test('S14 arrow/Home/End navigation moves the active tab and focus without dispatch', () => {
 const f = fixture(); let prevented = 0;
 f.button('tab-overview').onkeydown({key:'ArrowRight',preventDefault(){prevented++;}});
 assert.equal(f.document.activeElement.dataset.securityTab,'permissions');
 f.button('tab-permissions').onkeydown({key:'End',preventDefault(){prevented++;}});
 assert.equal(f.document.activeElement.dataset.securityTab,'isolation');
 f.button('tab-isolation').onkeydown({key:'Home',preventDefault(){prevented++;}});
 assert.equal(f.document.activeElement.dataset.securityTab,'overview');
 assert.equal(prevented,3); assert.deepEqual(f.calls,[]);
});

test('S14 IDs and state fields are grounded in the existing index/main/store, not invented controls', async () => {
 const html = fs.readFileSync(new URL('../desktop/index.html',import.meta.url),'utf8');
 const nativeIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
 const f = fixture(); await f.click('open-policyPanel'); await f.tab('permissions'); await f.click('open-contextPanel');
 for (const [,id] of f.calls.filter(([kind]) => kind === 'legacy')) assert.ok(nativeIds.has(id),'Non-native ID: ' + id);
 const main = fs.readFileSync(new URL('../desktop/main.cjs',import.meta.url),'utf8');
 const store = fs.readFileSync(new URL('../desktop/store.cjs',import.meta.url),'utf8');
 for (const field of ['backgroundOpen','backgroundRequest','artifactEpochs','technicalEvidence','waitingApproval']) assert.match(main,new RegExp('\\b' + field + '\\b'));
 assert.match(store,/as events from runs/); assert.match(main,/sandbox:true,contextIsolation:true,nodeIntegration:false/);
});

test('S14 overview distinguishes global new admission from running work and explicit tools', () => {
 const f = fixture();
 assert.match(f.copy(),/все проекты/); assert.match(f.copy(),/новые Chat, Task и запланированные AI Runs/);
 assert.match(f.copy(),/Уже начатые попытки, решения по запросам и явные вызовы инструментов/);
 assert.match(f.copy(),/Run run-A · выполняется/); assert.match(f.copy(),/Во всех проектах выполняются: 2/);
 assert.equal(f.copy().includes('run-private'),false); assert.equal(f.copy().includes('PRIVATE_PROMPT'),false);
});

test('S14 gate pause/resume uses only exact host payload and trusted synchronous readback', async () => {
 const f = fixture(); await f.click('pause');
 assert.deepEqual(f.calls,[['securityPause',{paused:true,revision:1}],['refresh']]);
 assert.match(f.copy(),/Core подтвердил паузу/); assert.equal(f.button('pause').textContent,'Возобновить новые поручения…');
 await f.click('pause'); assert.deepEqual(f.calls[2],['securityPause',{paused:false,revision:2}]);
 assert.match(f.copy(),/Core подтвердил возобновление/);
 assert.equal(Object.keys(f.calls[0][1]).join(','),'paused,revision');
});

test('S14 cancelled native resume returns unchanged paused gate without success claim', async () => {
 const state = snapshot(); state.securityGate.paused = true;
 const f = fixture(state); f.helpers.api.securityPause = async request => { f.calls.push(['securityPause',clone(request)]); return clone(f.state.securityGate); };
 await f.click('pause'); assert.match(f.copy(),/Состояние не изменено/); assert.match(f.copy(),/отменено в системном/);
 assert.equal(f.button('pause').textContent,'Возобновить новые поручения…'); assert.equal(f.copy().includes('Core подтвердил возобновление'),false);
});

test('S14 never adopts API or refresh response as trusted state or claims optimistic success', async () => {
 const f = fixture(), waiting = deferred(); f.helpers.api.securityPause = () => waiting.promise;
 f.helpers.refresh = async () => ({...snapshot(B),securityGate:{paused:true,revision:999,scope:'all-projects'}});
 const pending = f.click('pause'); assert.equal(f.button('pause').disabled,true);
 assert.equal(f.button('pause').textContent,'Приостановить новые поручения');
 waiting.resolve({paused:true,revision:2,scope:'all-projects',secret:'PRIVATE_SECRET'}); await pending;
 assert.match(f.copy(),/не подтверждён текущим состоянием Core/); assert.equal(f.copy().includes('PRIVATE_SECRET'),false);
 assert.equal(f.button('pause').textContent,'Приостановить новые поручения');
});

test('S14 blocks stale gate revisions, unavailable scopes, invalid shape and async getState', async () => {
 const f = fixture(); f.state = {...f.state,securityGate:{paused:true,revision:2,scope:'all-projects'}};
 await f.click('pause'); assert.deepEqual(f.calls,[]); assert.match(f.copy(),/изменена в другом окне/);
 for (const securityGate of [null,{paused:false,revision:-1,scope:'all-projects'},{paused:false,revision:1,scope:'project'}]) {
  f.update({...snapshot(),securityGate}); assert.equal(f.button('pause').disabled,true);
 }
 f.update(snapshot()); f.helpers.getState = async () => snapshot(); await f.click('pause');
 assert.deepEqual(f.calls,[]); assert.match(f.copy(),/Core недоступен/); assert.equal(f.copy().includes('rule-A'),false);
 f.update({...snapshot(),core:{available:false}}); assert.equal(f.button('pause'),undefined);
 f.update({...snapshot(),artifactEpochs:null}); assert.equal(f.button('pause'),undefined);
});

test('S14 gate change or epoch drift between render/click is not silently retargeted', async () => {
 for (const change of [s => ({...s,folder:B}), s => ({...s,artifactEpochs:{contextEpoch:2,capabilityEpoch:1}}), s => ({...s,artifactEpochs:{contextEpoch:1,capabilityEpoch:2}}), s => ({...s,backgroundOpen:{...s.backgroundOpen,checkpointId:'checkpoint-new'}})]) {
  const f = fixture(); f.state = change(f.state); await f.click('pause');
  assert.deepEqual(f.calls,[]); assert.match(f.copy(),/Контекст проекта, права или текущий запрос изменились/);
 }
});

test('S14 project/review/epoch change suppresses pending gate replies, errors and refresh dispatch', async () => {
 for (const change of [() => snapshot(B), () => snapshot(A,2), () => ({...snapshot(),backgroundRequest:checkpoint({state:'denied'})})]) {
  for (const reject of [false,true]) {
   const f = fixture(), waiting = deferred(); f.helpers.api.securityPause = () => { f.calls.push(['securityPause']); return waiting.promise; };
   const pending = f.click('pause'); f.update(change());
   if (reject) waiting.reject(Error('PRIVATE_LATE_ERROR')); else waiting.resolve({paused:true,revision:2,scope:'all-projects'});
   await pending;
   assert.deepEqual(f.calls,[['securityPause']]); assert.equal(f.copy().includes('подтвердил паузу'),false); assert.equal(f.copy().includes('PRIVATE_LATE_ERROR'),false);
   assert.equal(f.button('pause').disabled,false);
  }
 }
});

test('S14 a pending old operation cannot clear the new scope busy flag or overwrite its result', async () => {
 const f = fixture(), old = deferred(), newer = deferred(); let n = 0;
 f.helpers.api.securityPause = () => (++n === 1 ? old.promise : newer.promise);
 const first = f.click('pause'); f.update(snapshot(B)); const second = f.click('pause');
 old.resolve({paused:true,revision:2,scope:'all-projects'}); await first; assert.equal(f.button('pause').disabled,true);
 f.state = {...f.state,securityGate:{paused:true,revision:2,scope:'all-projects'}}; newer.resolve(clone(f.state.securityGate)); await second;
 assert.match(f.copy(),/Core подтвердил паузу/); assert.equal(f.button('pause').disabled,false); assert.deepEqual(f.calls,[['refresh']]);
});

test('S14 gate errors hide raw errors, hide sensitive scope, and recover only from trusted refresh', async () => {
 const f = fixture(); f.helpers.api.securityPause = async () => { throw Error('PRIVATE_TOKEN'); };
 await f.click('pause'); assert.match(f.copy(),/Не удалось подтвердить результат/); assert.equal(f.button('pause'),undefined);
 assert.equal(f.copy().includes('PRIVATE_TOKEN'),false);
 f.helpers.refresh = async () => { f.calls.push(['refresh']); return {securityGate:{paused:true,revision:99,scope:'all-projects'}}; };
 await f.click('refresh'); assert.equal(f.button('pause').textContent,'Приостановить новые поручения');
 assert.equal(f.copy().includes('подтвердил паузу'),false);
});

test('S14 permissions use Core decisions, exclude revoked sources and do not infer allow', async () => {
 const s = snapshot(); s.policy.mode = 'autonomous';
 s.project.sources.push({id:'revoked',root:A,file:'revoked.md',enabled:false},{id:'root-revoked',root:'/revoked',file:'root-revoked.md',enabled:true});
 s.securitySources.push({sourceId:'revoked',file:'revoked.md',tool:'files_read',decision:'allow'},{sourceId:'root-revoked',file:'root-revoked.md',tool:'files_read',decision:'allow'},{sourceId:'foreign',file:'foreign.md',tool:'files_read',decision:'allow'});
 s.policy.rules.push({id:'foreign-rule',project:B,scope:'resource',resource:'PRIVATE_FOREIGN_RESOURCE',tool:'files_read',decision:'allow'});
 const f = fixture(s); await f.tab('permissions');
 assert.match(f.copy(),/notes.md/); assert.match(f.copy(),/Заблокировано/); assert.match(f.copy(),/запрет эффективных прав Core/);
 for (const forbidden of ['revoked.md','root-revoked.md','foreign.md','PRIVATE_FOREIGN_RESOURCE']) assert.equal(f.copy().includes(forbidden),false);
 assert.equal(f.copy().includes('Разрешено'),false);
 f.update({...s,securitySources:undefined}); assert.match(f.copy(),/не предоставил эффективные решения/); assert.equal(f.copy().includes('Разрешено'),false);
});

test('S14 approvals navigation binds the exact active project/run/checkpoint and never decides', async () => {
 const f = fixture();
 f.helpers.api.backgroundReview = () => { throw Error('MUST_NOT_CALL'); }; f.helpers.api.taskReview = () => { throw Error('MUST_NOT_CALL'); };
 await f.tab('approvals'); assert.match(f.copy(),/synthetic-digest-A/); assert.match(f.copy(),/позднее решение из другого окна/);
 await f.click('request-checkpoint-A');
 assert.deepEqual(f.calls,[['navigate',{route:'runs',projectId:A,runId:'run-A',checkpointId:'checkpoint-A'}]]);
 assert.equal(f.buttons().some(b => /^(Разрешить|Отклонить)/.test(b.textContent)),false);
});

test('S14 pending approval click rechecks revocation/expiry/digest/epochs even without a render update', async () => {
 for (const change of [r => ({...r,digest:'new-arguments-digest'}),r => ({...r,state:'denied'}),r => ({...r,state:'invalidated',reason:'DEADLINE_EXPIRED'}),r => ({...r,epochs:{contextEpoch:2,capabilityEpoch:1}}),() => null]) {
  const f = fixture(); await f.tab('approvals');
  f.state = {...f.state,backgroundOpen:null,backgroundRequest:null};
  // First render a non-current waiting row, then change its identity only.
  f.view.update(f.state); const updated = clone(f.state); updated.runs[0].waitingApproval = change(updated.runs[0].waitingApproval); f.state = updated;
  await f.click('request-checkpoint-A'); assert.equal(f.calls.length,0); assert.match(f.copy(),/Запрос изменён, отозван или уже решён/);
 }
});

test('S14 malformed and foreign requests are not promoted to approval targets; terminal review remains read-only navigation', async () => {
 const s = snapshot(); s.runs.push({id:'foreign-run',folder:B,waitingApproval:checkpoint({id:'foreign-checkpoint',projectId:B,runId:'foreign-run'})});
 s.runs.push({id:'run-invalid',folder:A,waitingApproval:checkpoint({id:'invalid-checkpoint',runId:'not-run-invalid'})});
 const f = fixture(s); await f.tab('approvals'); assert.equal(f.button('request-foreign-checkpoint'),undefined); assert.equal(f.button('request-invalid-checkpoint'),undefined);
 const done = {...f.state,backgroundRequest:checkpoint({state:'invalidated',reason:'DEADLINE_EXPIRED'})}; done.runs = [{...done.runs[0],waitingApproval:null}];
 f.update(done); assert.match(f.copy(),/срок запроса истёк/); await f.click('request-checkpoint-A');
 assert.equal(f.calls[0][0],'navigate'); assert.equal(f.calls[0][1].checkpointId,'checkpoint-A');
});

test('S14 audit distinguishes receipt unknown/success from events and filters cross-project evidence', async () => {
 const s = snapshot();
 s.runs[0].technicalEvidence.push({kind:'MCPReceipt',projectId:A,runId:'run-A',operationId:'mcp-operation-A',outcome:'succeeded'},
  {kind:'Receipt',projectId:B,runId:'run-A',receiptId:'FOREIGN_RECEIPT',outcome:'succeeded'},
  {kind:'Receipt',projectId:A,runId:'other-run',receiptId:'WRONG_RUN_RECEIPT',outcome:'succeeded'},
  {kind:'ModelToolResult',projectId:A,runId:'run-A',text:'PRIVATE_MODEL_RESULT'});
 const f = fixture(s); await f.tab('audit');
 assert.match(f.copy(),/Событие Core · v1:Receipt/); assert.match(f.copy(),/receipt-A · Исход неизвестен/); assert.match(f.copy(),/mcp-operation-A · Подтверждён успех/);
 for (const hidden of ['FOREIGN_RECEIPT','WRONG_RUN_RECEIPT','PRIVATE_MODEL_RESULT','PRIVATE_RESULT']) assert.equal(f.copy().includes(hidden),false);
 await f.click('audit-run-A'); assert.deepEqual(f.calls,[['navigate',{route:'runs',projectId:A,runId:'run-A'}]]);
 f.update({...s,runs:[{...s.runs[0],technicalEvidence:[]}]}); assert.match(f.copy(),/События не доказывают исполнение/);
});

test('S14 never serializes arbitrary values, tool arguments, stdout, previews or raw errors into its DOM', async () => {
 const s = snapshot(), secret = 'SYNTHETIC_SECRET_VALUE';
 s.policy.rules[0].action = {command:{argv:[secret],env:{TOKEN:secret}},skill:{value:secret}};
 s.runs[0].events += '\n' + secret; s.runs[0].technicalEvidence[0].detail = {stdout:secret};
 s.runs[0].technicalEvidence.push({kind:'ModelToolResult',text:secret}); s.backgroundRequest.preview.markdown = secret;
 s.project.sources[0].content = secret; s.secrets = {value:secret}; s.securityGate.value = secret;
 const f = fixture(s);
 for (const tab of ['overview','permissions','approvals','audit','isolation']) { await f.tab(tab); assert.equal(f.copy().includes(secret),false,tab); assert.equal(f.container.querySelectorAll('script').length,0); }
 await f.tab('permissions'); f.helpers.openLegacy = () => { throw Error(secret); }; await f.click('open-policyPanel');
 assert.equal(f.copy().includes(secret),false); assert.match(f.copy(),/Подробности ошибки скрыты/);
});

test('S14 isolation separates configured renderer flags from unverified OS sandbox and does not infer from readiness', async () => {
 const s = snapshot(); s.modules = [{id:'module-A',state:'ready',sandbox:true}]; const f = fixture(s); await f.tab('isolation');
 assert.match(f.copy(),/sandbox: true, contextIsolation: true, nodeIntegration: false/); assert.match(f.copy(),/не live-аттестация/);
 assert.match(f.copy(),/не являются OS sandbox/); assert.match(f.copy(),/Полная OS-изоляция здесь не подтверждена/); assert.match(f.copy(),/ready не доказывает OS sandbox/);
 assert.deepEqual(f.calls,[]);
});

test('S14 transport loss and scope change clear old permissions/review/audit immediately', async () => {
 const f = fixture(); await f.tab('approvals'); assert.match(f.copy(),/checkpoint-A/);
 f.update({...snapshot(),core:{available:false}}); assert.equal(f.copy().includes('checkpoint-A'),false); assert.equal(f.copy().includes('synthetic-digest-A'),false);
 f.update({...snapshot(B),runs:[],backgroundOpen:null,backgroundRequest:null}); assert.equal(f.copy().includes('checkpoint-A'),false);
 await f.tab('permissions'); assert.equal(f.copy().includes(A + '/notes.md'),false);
});

test('S14 disposed and detached controls cannot dispatch; late pause/refresh cannot resurrect DOM', async () => {
 for (const kind of ['pause','refresh']) {
  const f = fixture(), waiting = deferred();
  if (kind === 'pause') f.helpers.api.securityPause = () => waiting.promise; else f.helpers.refresh = () => waiting.promise;
  const pending = f.click(kind); f.view.dispose(); waiting.resolve({paused:true,revision:2,scope:'all-projects'}); await pending;
  assert.equal(f.container.children.length,0); assert.deepEqual(f.calls,[]);
 }
 const f = fixture(), retained = f.button('pause').onclick; f.view.dispose(); await retained(); assert.deepEqual(f.calls,[]);
});

test('S14 repeated mount updates rather than duplicates and does not keep detached handlers alive', async () => {
 const f = fixture(), retained = f.button('pause').onclick;
 assert.equal(f.api.mount(f.container,f.state,f.helpers),f.view); assert.equal(f.container.children.length,1);
 await retained(); assert.deepEqual(f.calls,[]);
 f.view.dispose(); const newView = f.api.mount(f.container,f.state,f.helpers); assert.notEqual(newView,f.view); assert.equal(f.container.children.length,1); newView.dispose();
});

test('S14 ordinary refresh ignores async return payload and suppresses late project response', async () => {
 const f = fixture(), waiting = deferred(); f.helpers.refresh = () => waiting.promise;
 const pending = f.click('refresh'); f.update({...snapshot(B),policy:{mode:'confirm',rules:[]}});
 waiting.resolve({...snapshot(),policy:{mode:'autonomous',rules:[]}}); await pending;
 assert.match(f.copy(),/С подтверждением/); assert.equal(f.copy().includes('Автономный'),false); assert.equal(f.copy().includes('Доверенное состояние Core обновлено'),false);
});

test('S14 refresh failure is not an empty/successful snapshot and retains no obsolete evidence', async () => {
 const f = fixture(); await f.tab('audit'); assert.match(f.copy(),/receipt-A/);
 f.helpers.refresh = async () => { throw Error('PRIVATE_TRANSPORT_ERROR'); }; await f.click('refresh');
 assert.match(f.copy(),/Core недоступен/); assert.equal(f.copy().includes('receipt-A'),false); assert.equal(f.copy().includes('PRIVATE_TRANSPORT_ERROR'),false);
 f.helpers.refresh = async () => {}; await f.click('refresh'); assert.match(f.copy(),/receipt-A/);
});

test('S14 pause intent pins the rendered revision even if the snapshot object was mutated in place', async () => {
 const f = fixture(); f.state.securityGate.paused = true; f.state.securityGate.revision = 2;
 await f.click('pause'); assert.deepEqual(f.calls,[]); assert.match(f.copy(),/Глобальная пауза изменена в другом окне/);
 assert.equal(f.button('pause').textContent,'Возобновить новые поручения…');
});

test('S14 a tab switch reads current scope before exposing rules, approvals or audit', async () => {
 const f = fixture(); f.state = {...snapshot(B),runs:[],backgroundOpen:null,backgroundRequest:null};
 await f.tab('approvals'); assert.equal(f.copy().includes('checkpoint-A'),false);
 await f.tab('audit'); assert.equal(f.copy().includes('receipt-A'),false);
 await f.tab('permissions'); assert.equal(f.copy().includes(A + '/notes.md'),false); assert.match(f.copy(),/security-B\/notes.md/);
});

test('S14 late navigation and legacy errors cannot pollute a new project or tab', async () => {
 for (const kind of ['navigate','legacy']) {
  const f = fixture(), waiting = deferred(); let pending;
  if (kind === 'navigate') {
   await f.tab('approvals'); f.helpers.navigate = () => waiting.promise; pending = f.click('request-checkpoint-A');
  } else {
   f.helpers.openLegacy = () => waiting.promise; pending = f.click('open-policyPanel');
  }
  f.update(snapshot(B)); await f.tab('permissions'); waiting.reject(Error('PRIVATE_LATE_ERROR')); await pending;
  assert.equal(f.copy().includes('Переход не выполнен'),false); assert.equal(f.copy().includes('PRIVATE_LATE_ERROR'),false);
 }
});

test('S14 gate finalization rechecks project and current review after an awaited refresh', async () => {
 for (const change of [() => snapshot(B), () => ({...snapshot(),backgroundRequest:checkpoint({digest:'new-digest'})})]) {
  const f = fixture(), waiting = deferred(); f.helpers.refresh = () => waiting.promise;
  const pending = f.click('pause'); await settle(); f.state = change(); waiting.resolve(); await pending;
  assert.equal(f.copy().includes('Core подтвердил паузу'),false); assert.match(f.copy(),/Контекст проекта, права или текущий запрос изменились/);
  assert.equal(f.button('pause').disabled,false);
 }
});

test('S14 while pending, duplicate clicks do not send a second gate operation', async () => {
 const f = fixture(), waiting = deferred(), retained = f.button('pause').onclick;
 f.helpers.api.securityPause = request => { f.calls.push(['securityPause',clone(request)]); return waiting.promise; };
 const pending = retained(); await retained(); assert.equal(f.calls.length,1);
 waiting.resolve(clone(f.state.securityGate)); await pending; assert.equal(f.calls.filter(c => c[0] === 'securityPause').length,1);
});

test('S14 tab switching alone cannot reconnect or resurrect data after a gate transport error', async () => {
 const f = fixture(); f.helpers.api.securityPause = async () => { throw Error('PRIVATE_TRANSPORT_ERROR'); };
 await f.click('pause'); await f.tab('permissions'); assert.equal(f.copy().includes('rule-A'),false);
 await f.tab('approvals'); assert.equal(f.copy().includes('checkpoint-A'),false);
 await f.click('refresh'); assert.match(f.copy(),/Доверенное состояние Core обновлено/); assert.match(f.copy(),/checkpoint-A/);
});
