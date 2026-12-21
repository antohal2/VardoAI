/* S14 is a read-only projection of trusted Core state, except the admission gate.
 * mount(container, state, {api:{securityPause}, getState, refresh, openLegacy,
 * navigate}) -> {update, dispose}. getState MUST be synchronous and trusted;
 * neither an IPC response nor refresh's return value is a replacement snapshot.
 * Decisions, revocation and rule editing stay in their existing native surfaces.
 */
(function (window) {
 'use strict';
 const mounts = new WeakMap();
 let instance = 0;
 const rows = value => Array.isArray(value) ? value : [];
 const text = value => typeof value === 'string' ? value : '';
 const MODES = {rules:'По правилам', confirm:'С подтверждением', autonomous:'Автономный'};
 const DECISIONS = {allow:'Разрешено', ask:'Нужно подтверждение', deny:'Заблокировано'};
 const SCOPES = {global:'Все проекты', project:'Проект', root:'Папка', resource:'Ресурс'};
 const TOOLS = new Set(['*','managed_document_read','managed_document_write','module_settings','module_model_invoke','memory_read','memory_write','skills_read','mcp_call','terminal_execute','text_summarize','files_read','files_create_markdown','files_read_text','files_extract_document','files_write_text','files_move','files_list','files_search_paths','files_search_text']);
 const TABS = [['overview','Обзор'],['permissions','Разрешения'],['approvals','Подтверждения'],['audit','Аудит'],['isolation','Изоляция']];
 const REQUESTS = {waiting_approval:'Ожидает решения', denied:'Отклонён', cancelled:'Отменён', invalidated:'Больше не действует', succeeded:'Действие завершено', responding:'Решение проверяется Core', dispatched:'Действие выполняется', unknown:'Исход неизвестен — нужна проверка'};
 const OUTCOMES = {prepared:'Подготовлено', dispatched:'Отправлено', succeeded:'Подтверждён успех', failed:'Ошибка', denied:'Отклонено', cancelled:'Отменено', cancelled_before_dispatch:'Отменено до отправки', unknown:'Исход неизвестен', tool_error:'Ошибка инструмента', protocol_error:'Ошибка протокола'};
 const EVENTS = new Set(['v1:Run','v1:ToolInvocation','v1:Receipt','v1:AdapterEvent','v1:ProposalReceipt','mcp:MCPInvocation','mcp:MCPReceipt','model-tool:ModelToolResult','sdk:Receipt','terminal:Receipt','artifact:Artifact','memory:Result','context_assembled','proposal_snapshot_read','proposal_partial']);
 const gate = s => {
  const g = s?.securityGate;
  return g && typeof g.paused === 'boolean' && Number.isSafeInteger(g.revision) && g.revision >= 0 && g.scope === 'all-projects' ? {paused:g.paused, revision:g.revision, scope:g.scope} : null;
 };
 const epochs = e => e && Number.isSafeInteger(e.contextEpoch) && e.contextEpoch >= 0 && Number.isSafeInteger(e.capabilityEpoch) && e.capabilityEpoch >= 0 ? [e.contextEpoch, e.capabilityEpoch] : null;
 const reviewKey = r => r ? [r.id,r.projectId,r.runId,r.digest,r.state,r.deadline,epochs(r.epochs)] : null;
 // A review change invalidates retained controls even when project epochs did not
 // change. Gate revision is checked separately, so a normal gate broadcast does
 // not invalidate its own in-flight operation.
 const scope = s => JSON.stringify([s?.folder, epochs(s?.artifactEpochs), s?.core?.available !== false,
  s?.backgroundOpen ? [s.backgroundOpen.projectId,s.backgroundOpen.runId,s.backgroundOpen.checkpointId] : null,
  reviewKey(s?.backgroundRequest)]);
 const available = s => !!text(s?.folder) && !!epochs(s?.artifactEpochs) && s?.core?.available !== false;
 const runs = s => rows(s?.runs).filter(r => r.folder === s.folder && text(r.id));
 function approvals(s) {
  const found = new Map();
  const add = (request, runId) => {
   if (!request || !text(request.id) || !text(request.digest) || request.projectId !== s.folder || request.runId !== runId || !runs(s).some(r => r.id === runId)) return;
   if (request.state === 'waiting_approval' && JSON.stringify(epochs(request.epochs)) !== JSON.stringify(epochs(s.artifactEpochs))) return;
   found.set(request.id, request);
  };
  for (const r of runs(s)) add(r.waitingApproval, r.id);
  const target = s.backgroundOpen;
  if (target?.projectId === s.folder && target.checkpointId === s.backgroundRequest?.id && target.runId === s.backgroundRequest?.runId) add(s.backgroundRequest, target.runId);
  return [...found.values()];
 }
 function mount(container, initial, initialHelpers = {}) {
  if (mounts.has(container)) { const view = mounts.get(container); view.update(initial, initialHelpers); return view; }
  const doc = container.ownerDocument, prefix = 'stage4-security-' + (++instance);
  let state = initial || {}, helpers = initialHelpers, tab = 'overview', disposed = false, operation = null, serial = 0, message = '', disconnected = false;
 if (TABS.some(([id]) => id === initialHelpers.initialTab)) tab = initialHelpers.initialTab;
  const root = doc.createElement('section'); root.className = 'stage4-shell-security';
  container.replaceChildren(root);
  let handlers = [];
  function el(tag, copy) { const n = doc.createElement(tag); if (copy !== undefined) n.textContent = copy; return n; }
  function clearHandlers() { for (const n of handlers) { n.onclick = null; n.onkeydown = null; } handlers = []; }
  function button(label, action, fn, disabled = false) {
   const n = el('button', label); n.type = 'button'; n.dataset.securityAction = action; n.disabled = disabled;
   const binding = scope(state);
   n.onclick = async () => {
    if (disposed || n.disabled || !root.contains(n)) return;
    try { await fn(binding); } catch {
     // Navigation/legacy promises may fail after disposal, a new tab or project.
     // Their errors have no authority over the replacement view either.
     if (!disposed && root.contains(n) && scope(state) === binding && scope(trusted()) === binding) {
      message = 'Переход не выполнен. Подробности ошибки скрыты.'; render();
     }
    }
   };
   handlers.push(n); return n;
  }
  function trusted() {
   try {
    const next = helpers.getState?.();
    return next && typeof next === 'object' && typeof next.then !== 'function' ? next : null;
   } catch { return null; }
  }
  function loseConnection() {
   disconnected = true; operation = null; serial++; message = 'Core недоступен. Обновите доверенное состояние перед действиями.'; render();
  }
  function current(binding, token) {
   if (disposed || token !== undefined && operation !== token) return null;
   const next = trusted();
   if (!next) { loseConnection(); return null; }
   if (!available(next) || scope(next) !== binding) {
    update(next); message = 'Контекст проекта, права или текущий запрос изменились. Старое действие не отправлено повторно.'; render(); return null;
   }
   if (disconnected) return null;
   return next;
  }
  function card(panel, title, copy) { const section = el('section'); section.append(el('h2', title)); if (copy) section.append(el('p', copy)); panel.append(section); return section; }
  function legacy(panel, label, id) {
   panel.append(button(label, 'open-' + id, binding => {
    if (current(binding)) return helpers.openLegacy(id);
   }, !usable() || typeof helpers.openLegacy !== 'function'));
  }
  function usable() { return !disconnected && available(state); }
  async function refreshState(binding) {
   if (!current(binding) || operation) return;
   const token = ++serial; operation = token; message = ''; render();
   try {
    await helpers.refresh();
    const next = current(binding, token); if (!next) return;
    state = next; message = 'Доверенное состояние Core обновлено.';
   } catch { if (!disposed && operation === token) loseConnection(); }
   finally { if (!disposed && operation === token) { operation = null; render(); } }
  }
  async function changeGate(binding, before) {
   if (operation) return;
   const next = current(binding); if (!next) return;
   const actual = gate(next);
   if (!before || !actual || JSON.stringify(before) !== JSON.stringify(actual)) {
    update(next); message = 'Глобальная пауза изменена в другом окне. Проверьте новое состояние.'; render(); return;
   }
   const token = ++serial, requested = !before.paused; operation = token; message = ''; render();
   try {
    // Resume confirmation belongs to main/native; this view never passes approved.
    const result = await helpers.api.securityPause({paused:requested, revision:before.revision});
    if (!current(binding, token)) return;
    await helpers.refresh();
    const fresh = current(binding, token); if (!fresh) return;
    state = fresh;
    const confirmed = gate(fresh), response = gate({securityGate:result});
    if (!response || !confirmed || JSON.stringify(confirmed) !== JSON.stringify(response)) message = 'Ответ операции не подтверждён текущим состоянием Core. Результат требует проверки; автоматического повтора нет.';
    else if (confirmed.paused === before.paused && confirmed.revision === before.revision) message = 'Состояние не изменено. Возобновление могло быть отменено в системном подтверждении.';
    else if (confirmed.paused === requested && confirmed.revision > before.revision) message = requested ? 'Core подтвердил паузу новых поручений.' : 'Core подтвердил возобновление новых поручений.';
    else message = 'Состояние изменилось в другом окне. Показан текущий снимок Core.';
   } catch {
    // An exception is not evidence that an external change did not occur.
    if (current(binding, token)) {
     message = 'Не удалось подтвердить результат изменения паузы. Обновите Core; автоматического повтора нет.';
     disconnected = true;
    }
   } finally { if (!disposed && operation === token) { operation = null; render(); } }
  }
  function navigateRequest(panel, request) {
   const pin = JSON.stringify(reviewKey(request));
   panel.append(button('Открыть точный запрос · ' + request.id, 'request-' + request.id, async binding => {
    const fresh = current(binding); if (!fresh) return;
    if (!approvals(fresh).some(r => JSON.stringify(reviewKey(r)) === pin)) {
     update(fresh); message = 'Запрос изменён, отозван или уже решён. Переход по старому запросу отменён.'; render(); return;
    }
    await helpers.navigate({route:'runs',projectId:fresh.folder,runId:request.runId,checkpointId:request.id});
    // Navigation may replace/dispose this view or change the current review.
    // No late response is allowed to write into that new context.
   }, !usable() || typeof helpers.navigate !== 'function'));
  }
  function renderOverview(panel) {
   const mode = card(panel, 'Режим Core', MODES[state.policy?.mode] || 'Режим не получен от Core.');
   legacy(mode, 'Открыть режим и правила…', 'policyPanel');
   const g = gate(state), admission = card(panel, 'Новые поручения · все проекты', g ? g.paused ? 'Новые поручения приостановлены Core.' : 'Приём новых поручений не приостановлен.' : 'Состояние глобальной паузы не получено от Core.');
   admission.append(el('p', 'Пауза закрывает только новые запросы чата, задачи и запланированные запуски ИИ во всех проектах. Уже начатые попытки, решения по запросам и явные вызовы инструментов она не останавливает.'));
   if (g) admission.append(el('p', 'Ревизия Core: ' + g.revision));
   admission.append(button(g?.paused ? 'Возобновить новые поручения…' : 'Приостановить новые поручения', 'pause', binding => changeGate(binding, g), !usable() || !g || !!operation || typeof helpers.api?.securityPause !== 'function' || typeof helpers.getState !== 'function' || typeof helpers.refresh !== 'function'));
   admission.append(el('p', 'Возобновление требует отдельного системного подтверждения. Отмена сохраняет паузу.'));
   const execution = card(panel, 'Что уже выполняется', 'Ниже — текущая очередь Core. Глобальная пауза не отменяет эти попытки.');
   const jobs = rows(state.queue?.jobs).filter(j => j.projectId === state.folder && j.state === 'running');
   for (const j of jobs) execution.append(el('p', 'Запуск ' + text(j.id) + ' · выполняется'));
   if (!jobs.length) execution.append(el('p', 'В текущем проекте нет выполняющихся попыток в снимке очереди.'));
   execution.append(el('p', Number.isSafeInteger(state.queue?.running) ? 'Во всех проектах выполняются: ' + state.queue.running + '. Другие проекты здесь не раскрываются.' : 'Общее число выполняющихся попыток не получено от Core.'));
  }
  function renderPermissions(panel) {
   const policy = card(panel, 'Правила Core', 'Правила ниже — сохранённые ограничения, не вычисленные здесь разрешения. Совпавший запрет имеет приоритет; права не расширяют разрешённые источники.');
   const rules = rows(state.policy?.rules).filter(r => r.project === null || r.project === state.folder);
   for (const r of rules) {
    const item = el('p', [text(r.id), SCOPES[r.scope] || 'Область неизвестна', TOOLS.has(r.tool) ? r.tool : 'Инструмент неизвестен', DECISIONS[r.decision] || 'Решение неизвестно', text(r.resource)].filter(Boolean).join(' · '));
    if (r.action) item.append(el('span', ' · Точная команда: параметры скрыты; открыть в штатной форме.'));
    policy.append(item);
   }
   if (!rules.length) policy.append(el('p', 'Сохранённых правил в снимке нет. Это не означает разрешение всех действий.'));
   legacy(policy, 'Управлять правилами…', 'policyPanel');
   const effective = card(panel, 'Эффективные решения для активных источников', 'Решения получены от Core. UI не выводит allow из режима, пути или отсутствия правила. Привязка к применённому правилу в этом контракте не предоставлена.');
   const roots = rows(state.project?.roots), sources = rows(state.project?.sources).filter(s => s.enabled && roots.some(r => r.enabled && r.folder === s.root));
   const decisions = rows(state.securitySources).filter(r => sources.some(s => s.id === r.sourceId && s.file === r.file));
   for (const r of decisions) effective.append(el('p', [text(r.file), text(r.sourceId), TOOLS.has(r.tool) ? r.tool : 'Инструмент неизвестен', DECISIONS[r.decision] || 'Решение не получено', r.decision === 'deny' ? 'Причина: запрет эффективных прав Core; просмотр не снимает блокировку.' : ''].filter(Boolean).join(' · ')));
   if (!decisions.length) effective.append(el('p', sources.length ? 'Core не предоставил эффективные решения для этих источников.' : 'Активных разрешённых источников в снимке нет.'));
   legacy(effective, 'Управлять папками и источниками…', 'contextPanel');
  }
  function renderApprovals(panel) {
   card(panel, 'Точные запросы и решения', 'Просмотр, переход, уведомление и закрытие окна не подтверждают действие. Разрешить один раз или отклонить можно только в штатном запросе. Core повторно проверяет digest, сроки, отзыв, отмену и версию перед исполнением; позднее решение из другого окна не применяется повторно.');
   const requests = approvals(state);
   for (const r of requests) {
    const section = card(panel, 'Запрос ' + r.id, 'Запуск ' + r.runId + ' · ' + (REQUESTS[r.state] || 'Состояние неизвестно'));
    section.append(el('p', 'Точный digest: ' + r.digest));
    section.append(el('p', 'Инструмент: ' + (TOOLS.has(r.preview?.tool) ? r.preview.tool : 'нет данных') + '. Параметры, содержимое и секреты здесь не копируются.'));
    if (r.reason === 'DEADLINE_EXPIRED') section.append(el('p', 'Причина: срок запроса истёк.'));
    else if (r.reason === 'APPROVAL_DENIED') section.append(el('p', 'Причина: запрос отклонён.'));
    else if (r.reason === 'USER_CANCELLED') section.append(el('p', 'Причина: запрос отменён.'));
    navigateRequest(section, r);
   }
   if (!requests.length) panel.append(el('p', 'Точных запросов для текущего проекта в снимке нет. Неизвестные или устаревшие привязки не используются.'));
  }
  function renderAudit(panel) {
   card(panel, 'События и квитанции Core', 'Событие, решение и квитанция — разные факты. Только соответствующая квитанция подтверждает исход отдельного вызова, не всего запуска. Неизвестный исход не считается успехом и не повторяется автоматически. Содержимое аргументов, ответов инструментов и секретов здесь не показывается.');
   const audited = runs(state).filter(r => text(r.events) || rows(r.technicalEvidence).length);
   for (const r of audited) {
    const section = card(panel, 'Запуск ' + r.id);
    const events = text(r.events).split('\n').filter(Boolean);
    for (const type of events.filter(type => EVENTS.has(type))) section.append(el('p', 'Событие Core · ' + type));
    const hidden = events.filter(type => !EVENTS.has(type)).length;
    if (hidden) section.append(el('p', 'Другие события Core: ' + hidden + ' (содержимое скрыто).'));
    const receipts = rows(r.technicalEvidence).filter(e => ['Receipt','MCPReceipt'].includes(e.kind) && e.projectId === state.folder && e.runId === r.id);
    for (const e of receipts) section.append(el('p', ['Квитанция Core', e.kind, text(e.receiptId) || text(e.operationId) || text(e.invocationId), OUTCOMES[e.outcome] || 'Исход не получен'].filter(Boolean).join(' · ')));
    if (!receipts.length) section.append(el('p', 'Квитанция для этого запуска в снимке не предоставлена. События не доказывают исполнение.'));
    section.append(button('Открыть запуск · ' + r.id, 'audit-' + r.id, binding => {
     const fresh = current(binding); if (!fresh) return;
     if (!runs(fresh).some(row => row.id === r.id)) { update(fresh); return; }
     return helpers.navigate({route:'runs',projectId:fresh.folder,runId:r.id});
    }, !usable() || typeof helpers.navigate !== 'function'));
   }
   if (!audited.length) panel.append(el('p', 'Событий и квитанций в текущем снимке нет. Журнал может быть ограничен загруженной историей; отсутствие записи не доказывает отсутствие эффекта.'));
  }
  function renderIsolation(panel) {
   card(panel, 'Renderer · проверенная конфигурация исходников', 'desktop/main.cjs задаёт sandbox: true, contextIsolation: true, nodeIntegration: false для основного окна и панели. Это факт конфигурации, не live-аттестация процесса и не доказательство изоляции workers.');
   card(panel, 'Исполняемый код · граница доверия', 'Workers модулей, MCP-процессы и скрипты не являются OS sandbox. Отдельный процесс, cwd, список инструментов и Core policy сами по себе не ограничивают ambient OS-права доверенного исполняемого кода. Полная OS-изоляция здесь не подтверждена.');
   card(panel, 'Core · полномочия', 'Проверка отправителя IPC, проекта, запуска, точных аргументов, версий, отзыва и отмены принадлежит Core. Файл, навык, страница, ответ инструмента и поля payload не могут выдать себе права. Статус расширения ready не доказывает OS sandbox.');
  }
  function selectTab(key) {
   tab = key; message = '';
  helpers.rememberTab?.(key);
   // A passive tab change must not disclose a retained, now revoked snapshot.
   // A local tab change is not a transport reconnection after an error.
   if (!disconnected && typeof helpers.getState === 'function') {
    const next = trusted();
    if (!next) { loseConnection(); return; }
    if (scope(next) !== scope(state)) { serial++; operation = null; }
    state = next;
   }
   render();
  }
  function render() {
   if (disposed) return;
   const focused = root.contains(doc.activeElement) && doc.activeElement.dataset?.securityAction;
  clearHandlers(); root.replaceChildren(el('h1', 'Безопасность'));
   const tablist = el('div'); tablist.setAttribute('role','tablist'); tablist.setAttribute('aria-label','Разделы безопасности');
   for (const [key,label] of TABS) {
    const b = button(label, 'tab-' + key, () => selectTab(key));
    b.id = prefix + '-tab-' + key; b.dataset.securityTab = key; b.setAttribute('role','tab'); b.setAttribute('aria-selected', String(tab === key)); b.setAttribute('aria-controls',prefix + '-panel'); b.tabIndex = tab === key ? 0 : -1;
    b.onkeydown = event => {
     if (disposed || !root.contains(b)) return;
     const index = TABS.findIndex(([id]) => id === key);
     const next = event.key === 'ArrowRight' ? (index + 1) % TABS.length : event.key === 'ArrowLeft' ? (index + TABS.length - 1) % TABS.length : event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : -1;
     if (next < 0) return; event.preventDefault(); selectTab(TABS[next][0]);
     [...tablistReplacement().children].find(n => n.dataset.securityTab === tab)?.focus();
    };
    tablist.append(b);
   }
   root.append(tablist);
   const status = el('p', message); status.setAttribute('role','status'); status.setAttribute('aria-live','polite'); root.append(status);
   const panel = el('section'); panel.id = prefix + '-panel'; panel.setAttribute('role','tabpanel'); panel.setAttribute('aria-labelledby',prefix + '-tab-' + tab); root.append(panel);
   if (!usable()) {
    panel.append(el('p','Core или область проекта недоступны. Старые правила, запросы и квитанции скрыты.'));
    // Refresh is explicitly allowed to recover a disconnected transport; it
    // must finish by reading getState, never by adopting its async return value.
    panel.append(button('Обновить состояние Core', 'refresh', async () => {
     if (operation || typeof helpers.refresh !== 'function') return;
     const binding = scope(state), token = ++serial; operation = token; render();
     try {
      await helpers.refresh();
      if (disposed || operation !== token) return;
      const next = trusted();
      if (!next) { loseConnection(); return; }
      if (scope(next) !== binding) { update(next); return; }
      update(next); message = available(next) ? 'Доверенное состояние Core обновлено.' : 'Core или проект недоступен.'; render();
     } catch { if (!disposed && operation === token) loseConnection(); }
     finally { if (!disposed && operation === token) { operation = null; render(); } }
    }, !!operation || typeof helpers.refresh !== 'function'));
    return;
   }
   ({overview:renderOverview, permissions:renderPermissions, approvals:renderApprovals, audit:renderAudit, isolation:renderIsolation})[tab](panel);
   panel.append(button(operation ? 'Ожидание Core…' : 'Обновить состояние Core', 'refresh', refreshState, !!operation || typeof helpers.refresh !== 'function' || typeof helpers.getState !== 'function'));
  if (focused && doc.activeElement === doc.body) handlers.find(b => b.dataset.securityAction === focused && !b.disabled)?.focus();
  }
  function tablistReplacement() { return root.children[1]; }
  function update(next, nextHelpers) {
   if (disposed) return;
   if (scope(next) !== scope(state)) { serial++; operation = null; message = ''; }
   state = next || {}; if (nextHelpers) helpers = nextHelpers;
   disconnected = false; render();
  }
  function dispose() {
   if (disposed) return;
   disposed = true; serial++; operation = null; clearHandlers();
   if (root.parentElement === container) container.replaceChildren();
   mounts.delete(container); state = {}; helpers = {};
  }
  const view = {update, dispose}; mounts.set(container, view); render(); return view;
 }
 window.Stage4ShellSecurity = {mount};
})(window);
