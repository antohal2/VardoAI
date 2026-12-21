/* Integrated renderer shell. It owns navigation/visual state, never Core policy.
 * window.vardoStage3Shell.create({document,api,getState,refresh,beforeNavigate,
 *   openSettings,openArtifact,readDraft,transferDraft,storage?}) returns
 * {render(snapshot),unavailable(),navigate(target,context?),back(),capture(),restore(bookmark),
 *  settingsOpened(),settingsClosed(),openPalette(),closePalette(),createTaskFromMessage()}.
 * getState is a fresh trusted vardo.state; refresh is the existing draw/settledDraw.
 * beforeNavigate flushes (does not send) the shared draft. openArtifact delegates
 * to the existing registered Artifact viewer; no file path is opened by shell.
 * transferDraft resolves conflicts in the real composer; readDraft is local text.
 * Targets: {route,projectId?,taskId?,runId?,checkpointId?,artifactId?,sourceId?,
 * dialogId?,draftText?,focus?}; context.returnTo is UI-only wizard return context.
 * Navigation revalidates exact IDs on fresh Core state, then delegates select,
 * dialogSelect and focusRun. It never grants access, starts work or reviews.
 * Home and S05 use the SAME trusted snapshots and existing Core IPC. No provider
 * calls on shell render/navigation. api.stage3Theme(mode) is explicit commit only;
 * host must persist/read back and apply nativeTheme + broadcast both windows.
 * Stored shell preferences are two booleans only. History/bookmarks/drafts remain
 * in this renderer's memory. #panel never instantiates this shell.
 */
(function(root){
 'use strict';
 const array=v=>Array.isArray(v)?v:[],text=v=>typeof v==='string'?v:'',name=v=>text(v).split('/').filter(Boolean).at(-1)||text(v);
 const GROUPS=[['Рабочее пространство',[['home','Главная','⌂'],['chat','Чат','◌'],['projects','Проекты','▱'],['tasks','Задачи','☑'],['runs','Запуски','▷'],['files','Файлы','▤'],['docs','Документы','▧'],['automation','Автоматизация','◷']]],['AI и расширения',[['provider','Подключения AI','⇆'],['modules','Модули','◇'],['mcp','MCP','⇄'],['skills','Навыки','✧'],['memory','Память','◈'],['knowledge','Знания','▦'],['terminal','Terminal','›_']]],['Система',[['security','Безопасность','♧'],['privacy','Конфиденциальность','◎'],['secrets','Секреты','⚿'],['improve','Саморазвитие','△'],['resources','Ресурсы','▥'],['journal','Журнал','≡'],['settings','Настройки','⚙']]]];
 const LABELS=Object.fromEntries(GROUPS.flatMap(([,rows])=>rows.map(([id,label])=>[id,label])));
 LABELS.schedules='Расписания';LABELS.recovery='Резервные копии и восстановление';
 const CONTROLS={projects:'choose',provider:'localModel',security:'autonomy',memory:'memoryQuery',modules:'installPanel',files:'filesPath',terminal:'terminalExecutable',skills:'skillsChoice',mcp:'mcpConfig',schedules:'schedulePanel',resources:'queueLimit',settings:'closeSettings'};
 function runs(s){return array(s.runs).filter(r=>r.folder===s.folder&&typeof r.id==='string');}
 function runReturn(s,{projectId,runId}){
  const row=runs(s).find(r=>r.id===runId);
  if(!projectId||s.folder!==projectId||!row)throw Error('Запуск больше недоступен.');
  const dialogId=row.dialogId;
  if(!dialogId)return null;
  if(!array(s.dialogState?.dialogs).some(d=>d.id===dialogId&&d.projectId===projectId&&!d.legacy))throw Error('Исходный диалог недоступен.');
  return {route:'chat',dialogId,projectId};
 }
 function tasks(s){return array(s.tasks).filter(t=>t.projectId===s.folder&&typeof t.id==='string');}
 function sources(s){return array(s.project?.sources).filter(row=>row.enabled&&array(s.project?.roots).some(r=>r.enabled&&r.folder===row.root));}
 function attempt(s,id){for(const t of tasks(s)){const a=array(t.attempts).find(a=>a.runId===id&&a.projectId===s.folder&&a.taskId===t.id);if(a)return {task:t,run:a};}return null;}
 function registered(r,p){return array(r?.artifacts).filter(a=>a.kind==='Artifact'&&typeof a.id==='string'&&a.projectId===p&&a.creatorRunId===r.id);}
 function validateTarget(s,t){
  if(!s||!t||!Object.hasOwn(LABELS,t.route))return false;
  if(t.projectId!==undefined&&(typeof t.projectId!=='string'||!array(s.projects).includes(t.projectId)))return false;
  const object=['runId','taskId','sourceId','dialogId','artifactId','checkpointId'].some(k=>t[k]!==undefined)||Object.hasOwn(t,'draftText');
  if(object&&(s.core?.available===false||!s.folder||(t.projectId??s.folder)!==s.folder))return false;
  if(t.taskId&&!tasks(s).some(row=>row.id===t.taskId))return false;
  if(t.runId){
   const row=runs(s).find(r=>r.id===t.runId),a=attempt(s,t.runId);if(!row&&!a)return false;
   if(t.taskId&&a?.task.id!==t.taskId)return false;
   if(t.checkpointId){const c=a?.run.checkpoint,p=row?.waitingApproval,b=s.backgroundRequest;const matches=c?.id===t.checkpointId&&c.runId===t.runId&&c.taskId===a.task.id&&c.projectId===s.folder||p?.id===t.checkpointId||b?.id===t.checkpointId&&b.runId===t.runId&&s.backgroundOpen?.projectId===s.folder;if(!matches)return false;}
   if(t.artifactId&&!registered(row,s.folder).some(a=>a.id===t.artifactId))return false;
  }else if(t.artifactId||t.checkpointId)return false;
  if(t.sourceId&&!sources(s).some(row=>row.id===t.sourceId))return false;
  if(t.dialogId&&!array(s.dialogState?.dialogs).some(row=>row.id===t.dialogId))return false;
  return !Object.hasOwn(t,'draftText')||typeof t.draftText==='string'&&t.draftText.length<=16000&&!t.draftText.includes('\0');
 }
 function searchIndex(s={}){
  const rows=[];const add=(label,kind,target,detail='')=>rows.push({label,kind,target,detail,search:[label,kind,detail,...Object.values(target)].join(' ').toLocaleLowerCase()});
  for(const [route,label] of Object.entries(LABELS))add(label,'Раздел',{route});
  for(const projectId of array(s.projects).filter(p=>typeof p==='string'))add(s.projectLabels?.[projectId]||name(projectId),'Проект',{route:'projects',projectId},projectId);
  if(s.core?.available===false||!s.folder)return rows;
  for(const t of tasks(s))add(t.title||t.id,'Задача',{route:'tasks',projectId:s.folder,taskId:t.id},t.id);
  for(const r of runs(s)){
   add(r.prompt||r.id,'Run',{route:'runs',projectId:s.folder,runId:r.id},r.id);
   for(const a of registered(r,s.folder))add(name(a.path)||a.id,'Результат',{route:'runs',projectId:s.folder,runId:r.id,artifactId:a.id},a.id);
  }
  for(const s2 of sources(s).filter(row=>typeof row.id==='string'))add(s2.file||s2.id,'Источник',{route:'files',projectId:s.folder,sourceId:s2.id},s2.id);
  for(const d of array(s.dialogState?.dialogs))add('Диалог · '+(array(s.dialogState?.connections).find(c=>c.connectionId===d.connectionId)?.model??d.id),'Диалог',{route:'chat',projectId:s.folder,dialogId:d.id},d.id);
  for(const m of array(s.modules))add(m.name||m.id,'Модуль',{route:'modules'},m.id);
  for(const m of array(s.skills).filter(x=>x.active))add(m.info?.name||m.id,'Навык',{route:'skills'},m.id);
  for(const m of array(s.mcp))add(m.id,'MCP',{route:'mcp'},m.state);
  return rows;
 }
 function filterSearch(rows,query){const q=text(query).trim().toLocaleLowerCase();return rows.filter(r=>!q||r.search.includes(q)).slice(0,60);}
 function applyAppearance(doc,s){
  const a=s?.appearance;if(!doc.documentElement||!a)return;
  if(['system','light','dark'].includes(a.theme))doc.documentElement.dataset.theme=a.theme;
  const effective=a.theme==='system'?a.effectiveTheme:a.theme;
  if(['light','dark'].includes(effective))doc.documentElement.dataset.effectiveTheme=effective;else delete doc.documentElement.dataset.effectiveTheme;
 }
 function create({document:doc=root.document,api=root.vardo,getState,refresh,beforeNavigate=async()=>{},openSettings,openArtifact,readDraft,transferDraft,storage}={}){
  if(!doc?.getElementById||typeof getState!=='function'||typeof refresh!=='function')throw Error('stage3-shell requires document, getState and refresh');
  const $=id=>doc.getElementById(id),main=$('mainCard'),workspace=$('workspace');
  let snapshot={},route='home',currentTarget={route:'home'},lastHost=null,initialized=false,navigating=false,returnWizard=false,settingsBookmark=null,themeDirty=false;
  let sidebarCollapsed=false,inspectorCollapsed=false,scopeSerial=0,drawerReturn=null;
  try{const p=JSON.parse(storage?.getItem('vardo.stage3.shell.v1')||'null');sidebarCollapsed=p?.sidebarCollapsed===true;inspectorCollapsed=p?.inspectorCollapsed===true;}catch{/* Visual defaults remain usable. */}
  const history=[],bookmarks=new Map(),routeButtons=new Map();let contentBookmark=null;
  function el(tag,copy,id){const n=doc.createElement(tag);if(copy!==undefined)n.textContent=copy;if(id)n.id=id;return n;}
  function button(label,fn,id){const n=el('button',label,id);n.type='button';n.onclick=()=>Promise.resolve(fn()).catch(error=>notice(error?.message||'Переход не выполнен.'));return n;}
  function notice(copy){$('shellNotice').textContent=copy;$('shellNotice').hidden=!copy;}
  doc.body.classList.add('stage3-shell');
  const conversation=el('section',undefined,'shellConversation');conversation.setAttribute('aria-label','Диалог и результаты');
  for(const child of [...main.children])if(child.id!=='contextBar')conversation.append(child);
  main.append(conversation);
  const homeMount=el('section',undefined,'shellHome'),tasksMount=el('section',undefined,'shellTasks'),hub=el('section',undefined,'shellHub');main.append(homeMount,tasksMount,hub);
  const metrics=el('div',undefined,'shellHomeMetrics');metrics.setAttribute('role','group');metrics.setAttribute('aria-label','Текущий снимок Core');homeMount.append(metrics);
  const status=el('p',undefined,'shellNotice');status.setAttribute('role','status');status.hidden=true;main.prepend(status);
  const sidebar=el('aside',undefined,'shellSidebar');sidebar.setAttribute('aria-label','Разделы VardoAI');
  const sideHeading=el('div','Рабочая среда');sideHeading.className='shell-side-heading';sidebar.append(sideHeading);
  for(const [group,rows]of GROUPS){const section=el('section'),title=el('h2',group),nav=el('nav');nav.setAttribute('aria-label',group);section.append(title,nav);for(const [id,label,icon]of rows){const b=button('',()=>navigate({route:id}));b.dataset.shellRoute=id;b.append(el('span',icon),el('span',label));b.firstChild.setAttribute('aria-hidden','true');nav.append(b);routeButtons.set(id,b);}sidebar.append(section);}
  workspace.prepend(sidebar);
  const header=doc.querySelector('body > header');header.id='shellHeader';
  const headerStart=el('div');headerStart.className='shell-header-start';const sidebarToggle=button('☰',()=>{sidebarCollapsed=!sidebarCollapsed;persist();layout();},'shellSidebarToggle');sidebarToggle.setAttribute('aria-label','Показать или скрыть боковую панель');sidebarToggle.setAttribute('aria-controls','shellSidebar');headerStart.append(sidebarToggle,header.querySelector('strong'));header.prepend(headerStart);
  const bar=el('div');bar.className='shell-header-center';
  const backButton=button('‹ Назад',back,'shellBack'),title=el('span','Главная','shellRouteTitle'),searchButton=button('Поиск и команды  ⌘K',openPalette,'shellSearchButton');searchButton.setAttribute('aria-haspopup','dialog');bar.append(backButton,title,searchButton);headerStart.after(bar);
  const core=button('Core · нет данных',()=>navigate({route:'settings',focus:'shellCoreInfo'}),'shellCoreStatus'),inspectorToggle=button('Инспектор',()=>{inspectorCollapsed=!inspectorCollapsed;persist();layout();},'shellInspectorToggle');inspectorToggle.setAttribute('aria-controls','taskInspector');header.querySelector('nav').prepend(core,inspectorToggle);
  const taskFromMessage=button('Создать задачу из сообщения',createTaskFromMessage,'createTaskFromMessage');$('composer').querySelector('.send-actions').prepend(taskFromMessage);
  const taskConnectionSummary=el('p',undefined,'shellTaskConnectionSummary');taskConnectionSummary.hidden=true;$('contextBar').append(taskConnectionSummary);
  const themeSection=el('section',undefined,'shellAppearance');themeSection.append(el('h3','Оформление'));
  const themeLabel=el('label','Тема приложения'),themeSelect=el('select',undefined,'shellTheme');for(const [id,label]of [['system','Системная'],['light','Светлая'],['dark','Тёмная']]){const n=el('option',label);n.value=id;themeSelect.append(n);}themeSelect.onchange=()=>{themeDirty=true;};themeLabel.append(themeSelect);
  const applyTheme=button('Применить тему',async()=>{if(!themeDirty)return;applyTheme.disabled=true;try{const theme=themeSelect.value;if(typeof api.stage3Theme!=='function')throw Error('Сохранение темы недоступно в приложении.');const receipt=await api.stage3Theme(theme);if(receipt?.theme!==theme)throw Error('Тема не подтверждена приложением.');await refresh();const fresh=await getState();if(fresh.appearance?.theme!==theme)throw Error('Сохранение темы не подтверждено Core.');themeDirty=false;applyAppearance(doc,fresh);notice('');}finally{applyTheme.disabled=false;}},'shellThemeApply');
  const coreInfo=el('pre',undefined,'shellCoreInfo');coreInfo.tabIndex=-1;themeSection.append(themeLabel,applyTheme,coreInfo);$('settingsDrawer').querySelector('.drawer-heading').after(themeSection);
  const destinations=['provider','modules','memory','knowledge','automation','security','privacy','secrets','improve','recovery'];
  const entrances=el('nav',undefined,'stage4SettingsLinks');entrances.setAttribute('aria-label','Разделы настроек');for(const id of destinations){const b=button(LABELS[id],()=>{const go=async()=>{const wasWizard=returnWizard;await navigate({route:id});$('settingsDrawer').hidden=true;returnWizard=false;settingsBookmark=null;if(wasWizard&&route==='home')await home.resumeWizard();};return root.scheduleEditor?.leave?root.scheduleEditor.leave(go):go()});b.dataset.settingsRoute=id;entrances.append(b)}themeSection.after(entrances);
  const knowledgeLinks=el('p',undefined,'stage4KnowledgeDraft');knowledgeLinks.hidden=true;$('composer').prepend(knowledgeLinks);
  function openSchedule(id){const editor=id===null?$('scheduleNew'):Array.from($('scheduleList').children).find(n=>n.dataset.scheduleId===id)?.querySelector('button:not([data-action])');if(!editor||editor.disabled)throw Error('Это расписание больше недоступно.');editor.click();openSettings('scheduleTime');}
  async function exactRun({projectId,runId}){if(!projectId||!runId||snapshot.folder!==projectId)throw Error('Контекст запуска изменился.');if(!runs(snapshot).some(x=>x.id===runId)&&!attempt(snapshot,runId)){await api.focusRun(runId);await refresh();if(snapshot.folder!==projectId||snapshot.backgroundOpen?.runId!==runId)throw Error('Выбранный запуск недоступен.');}await navigate({route:'runs',projectId,runId},{restore:true});const card=Array.from($('runs').children).find(n=>n.dataset.runId===runId);if(card){card.tabIndex=-1;card.focus({preventScroll:true});}}
  const stage4=root.Stage4Shell?.create({doc,api,getSnapshot:()=>snapshot,getState,refresh,navigate,flushDraft:beforeNavigate,openRun:exactRun,openSchedule,openLegacy:id=>{if(id==='dialogSelect'){return navigate({route:'chat',focus:id})}openSettings(id)}});
  let home,tasksUI;
  home=root.vardoStage3Home.create({mount:homeMount,storage,getSnapshot:getState,checkAI:revision=>api.checkAI(revision),generateBriefing:r=>api.briefingGenerate(r),cancelBriefing:id=>api.cancel(id),openBriefingRun:exactRun,navigate,setTheme:async theme=>{if(typeof api.stage3Theme!=='function')throw Error('THEME_HOST_UNAVAILABLE');const result=await api.stage3Theme(theme);await refresh();return result;}});
  tasksUI=root.stage3Tasks.create({mount:tasksMount,getState,refresh,navigate,api,onInspectorOpen:()=>{inspectorCollapsed=false;persist();layout();},onContextChange:context=>{
   const recipient=context.recipient;taskConnectionSummary.textContent='Получатель задачи'+(context.editing?' (форма)':'')+': '+(recipient?[recipient.model,recipient.origin,recipient.connectionId].join(' · '):context.connectionId?'Подключение недоступно · '+context.connectionId:'не выбран');taskConnectionSummary.title=taskConnectionSummary.textContent;
  }});
  function persist(){try{storage?.setItem('vardo.stage3.shell.v1',JSON.stringify({sidebarCollapsed,inspectorCollapsed}));}catch{notice('Раскладка доступна только в этом окне.');}}
  function capture(active=doc.activeElement){
   const scope=keyTarget(currentTarget),locator=active?.id?{id:active.id}:active?.dataset?.focusRun?{attr:'data-focus-run',value:active.dataset.focusRun}:active?.dataset?.artifactId?{attr:'data-artifact-id',value:active.dataset.artifactId}:active?.dataset?.taskKey?{attr:'data-task-key',value:active.dataset.taskKey}:active?.dataset?.homeKey?{attr:'data-home-key',value:active.dataset.homeKey}:active?.dataset?.shellKey?{attr:'data-shell-key',value:active.dataset.shellKey}:null;
   const field=root.Stage4Shell?.focusKey(active,hub);
   return {scope,serial:scopeSerial,active,locator:field&&field[0]!=='id'?{attr:field[0],value:field[1]}:locator,inspectorCollapsed,tasks:route==='tasks'?tasksUI?.capture():null,value:active?.value,start:active?.selectionStart,end:active?.selectionEnd,direction:active?.selectionDirection,main:main.scrollTop,conversation:$('conversation').scrollTop,viewer:$('artifactViewer').scrollTop,text:$('artifactText').scrollTop};
  }
  function restore(b,{focus=false,navigation=false}={}){
   if(!b||b.serial!==scopeSerial||b.scope!==keyTarget(currentTarget))return;
   if(navigation){inspectorCollapsed=b.inspectorCollapsed;tasksUI?.restore(b.tasks,{state:true});layout();}else tasksUI?.restore(b.tasks);
   main.scrollTop=b.main;$('conversation').scrollTop=b.conversation;$('artifactViewer').scrollTop=b.viewer;$('artifactText').scrollTop=b.text;
   if(!focus&&doc.activeElement!==doc.body&&doc.activeElement!==b.active)return;
   let active=b.active?.isConnected?b.active:b.locator?.id?$(b.locator.id):b.locator?Array.from(main.querySelectorAll('['+b.locator.attr+']')).find(n=>n.getAttribute(b.locator.attr)===b.locator.value):null;
   if(active&&!active.closest('[hidden]')){active.focus({preventScroll:true});if(typeof b.start==='number'&&active.value===b.value)active.setSelectionRange?.(b.start,b.end,b.direction);}
  }
  doc.addEventListener('focusout',event=>{if(main.contains(event.target)&&!event.target.closest('[hidden]'))contentBookmark=capture(event.target);},true);
  function layout(){
   sidebar.hidden=sidebarCollapsed;sidebarToggle.setAttribute('aria-expanded',String(!sidebarCollapsed));
   workspace.classList.toggle('shell-sidebar-collapsed',sidebarCollapsed);workspace.classList.toggle('shell-inspector-collapsed',inspectorCollapsed);
   $('taskInspector').hidden=inspectorCollapsed||!snapshot.backgroundOpen||!['chat','runs'].includes(route);
   const taskInspector=route==='tasks',runInspector=!!snapshot.backgroundOpen&&['chat','runs'].includes(route);
   tasksUI?.setInspectorVisible(!inspectorCollapsed);taskConnectionSummary.hidden=!taskInspector;
   inspectorToggle.disabled=!taskInspector&&!runInspector;inspectorToggle.setAttribute('aria-controls',taskInspector?'stage3TaskInspector':'taskInspector');inspectorToggle.setAttribute('aria-label',taskInspector?'Показать или скрыть инспектор задачи':'Показать или скрыть инспектор Run');inspectorToggle.setAttribute('aria-expanded',String((taskInspector||runInspector)&&!inspectorCollapsed));
   conversation.hidden=!['chat','runs'].includes(route);homeMount.hidden=route!=='home';tasksMount.hidden=route!=='tasks';hub.hidden=['home','chat','runs','tasks'].includes(route);
   metrics.hidden=!homeMount.querySelector('[data-home-key="home-title"]');
   title.textContent=LABELS[route];backButton.disabled=!history.length;
   for(const [id,b]of routeButtons){if(id===route)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}
   main.dataset.shellView=route;
  }
  function routeTarget(t){const out={route:t.route};if(typeof (t.projectId??snapshot.folder)==='string')out.projectId=t.projectId??snapshot.folder;for(const id of ['runId','checkpointId','sourceId','dialogId'])if(t[id]!==undefined)out[id]=t[id];if(t.route==='tasks'&&t.taskId!==undefined)out.taskId=t.taskId;return out;}
  function keyTarget(t){return JSON.stringify(routeTarget(t));}
  function setRoute(t,{remember=true,focus=false}={}){
   t=routeTarget(t);
   if(keyTarget(currentTarget)!==keyTarget(t)){
    const b=capture();
    // Header/sidebar focus may replace the invoking control, but a prior
    // focusout must not overwrite CURRENT filters, scroll or Inspector state.
    if(!main.contains(doc.activeElement)&&contentBookmark?.scope===b.scope)for(const k of ['active','locator','value','start','end','direction'])b[k]=contentBookmark[k];
    bookmarks.set(b.scope,b);if(remember)history.push(routeTarget(currentTarget));
   }
   currentTarget={...t};route=t.route;if(!root.Stage4Shell?.routes[route])stage4?.leave();layout();if(!hub.hidden)drawHub();
   const saved=bookmarks.get(keyTarget(currentTarget));if(saved)restore(saved,{focus:true,navigation:true});else if(focus){const heading=(route==='tasks'?tasksMount:route==='home'?homeMount:route==='chat'?$('prompt'):route==='runs'?conversation:hub).querySelector?.('h1')??(route==='chat'?$('prompt'):title);heading.tabIndex=-1;heading.focus({preventScroll:true});}
  }
  async function navigate(target,context){
   if(navigating)throw Error('Дождитесь завершения перехода.');
   if(!target||!Object.hasOwn(LABELS,target.route))throw Error('Неизвестный раздел.');
   navigating=true;notice('');
   try{
    const serial=scopeSerial;await stage4?.flush();await beforeNavigate();let fresh;
    try{fresh=await getState();}catch{if(Object.keys(target).some(k=>!['route','focus'].includes(k)))throw Error('Не удалось проверить актуальный доступ.');fresh={...snapshot,core:{available:false}};}
    if(serial!==scopeSerial)throw Error('Контекст изменился во время перехода. Откройте раздел заново.');
    if(root.Stage4Shell&&root.Stage4Shell.scope(fresh)!==root.Stage4Shell.scope(snapshot))render(fresh);
    if(context?.boundScope&&root.Stage4Shell.scope(fresh)!==context.boundScope)throw Error('Контекст изменился во время перехода. Откройте раздел заново.');
    if(target.projectId&&target.projectId!==fresh.folder){
     if(['runId','taskId','artifactId','source','sourceId','dialogId','checkpointId','draftText'].some(k=>Object.hasOwn(target,k)))throw Error('Сначала явно выберите нужный проект.');
     if(!array(fresh.projects).includes(target.projectId))throw Error('Проект больше недоступен.');await api.select(target.projectId);await refresh();fresh=await getState();if(fresh.folder!==target.projectId)throw Error('Выбор проекта не подтверждён Core.');
    }
    if(!validateTarget(fresh,target))throw Error('Объект изменился или больше недоступен. Обновите Core.');
    if(target.source){const expected=root.Stage4Shell.transferSource(fresh,target);if(snapshot.folder!==expected.project||snapshot.dialogState?.activeDialogId!==expected.dialog)throw Error('Диалог изменился. Источник не добавлен.');const saved=await api.draftUpdate(expected.project,expected.dialog,expected.request);if(!saved?.ok)throw Error('Черновик изменился. Его источник не заменён.');await refresh();fresh=await getState();root.Stage4Shell.transferSource(fresh,target);if(fresh.dialogState.activeDialogId!==expected.dialog||fresh.draft.file!==expected.request.patch.file||JSON.stringify(fresh.draft.source)!==JSON.stringify(expected.request.patch.source))throw Error('Источник не подтверждён в текущем диалоге.');}
    if(root.Stage4Shell&&root.Stage4Shell.scope(snapshot)!==root.Stage4Shell.scope(fresh))clearHistoryScope();snapshot=fresh;
    if(context?.returnTo?.view==='wizard'){returnWizard=true;openSettings(CONTROLS[target.route]||target.focus);return;}
    setRoute(target,{focus:true,remember:context?.remember!==false});
    if(target.route==='home'&&context?.summary&&target.projectId===fresh.folder){home.render(fresh);home.showSummary(target.projectId)}
    if(target.route==='chat'&&$('dialogHistory').value==='project'){$('dialogHistory').value='dialog';await refresh()}
    if(target.route==='chat'&&target.dialogId&&fresh.dialogState?.activeDialogId!==target.dialogId){await api.dialogSelect(fresh.folder,target.dialogId);await refresh();}
    if(target.route==='tasks'){tasksUI.render(fresh);if(target.taskId&&!tasksUI.select(target.taskId))throw Error('Завершите редактирование текущей задачи перед переходом к другой.');}
    if(target.route==='runs'){
     $('dialogHistory').value='project';
     if(target.runId&&!(context?.restore===true&&fresh.backgroundOpen?.runId===target.runId&&(fresh.backgroundOpen?.checkpointId??null)===(target.checkpointId??null)))await api.focusRun(target.runId,...(target.checkpointId?[target.checkpointId]:[]));
     await refresh();
     if(target.artifactId){const latest=await getState();if(!validateTarget(latest,target))throw Error('Доступ к результату изменился.');await openArtifact({operation:'open',runId:target.runId,artifactId:target.artifactId});}
    }
    if(Object.hasOwn(target,'draftText'))await transferDraft(target.draftText);
    if(target.sourceId){const source=array(fresh.project?.sources).find(s=>s.id===target.sourceId);$('filesRoot').value=source.root;$('filesPath').value=source.file;openSettings('filesPath');}
    else if(target.focus){const control=$(target.focus);if(control&&$('settingsDrawer').contains(control))openSettings(target.focus);else if(control&&!control.closest('[hidden]'))control.focus({preventScroll:true});}
    else if(target.route==='settings')openSettings(CONTROLS.settings);
    layout();
    // Task render/select and awaited host draws replace nodes AFTER setRoute.
    // Apply history state/focus last, never to the pre-redraw Inspector heading.
    if(context?.restore===true)restore(bookmarks.get(keyTarget(currentTarget)),{focus:true,navigation:true});
   }finally{navigating=false;}
  }
  async function returnFromRun(){
   if(route!=='runs'||!currentTarget.runId)return false;
   const visit=currentTarget,{runId,projectId}=visit,s=await getState();
   if(currentTarget!==visit||s.folder!==projectId)throw Error('Запуск больше недоступен.');
   if(history.at(-1)?.route==='automation'&&history.at(-1).projectId===projectId){await back();return true}
   const target=runReturn(s,visit);if(!target)return false;
   const {dialogId}=target;
   await navigate(target,{remember:false});
   if(snapshot.folder===projectId&&snapshot.dialogState.activeDialogId===dialogId){
    const answer=Array.from($('runs').children).find(n=>n.dataset.runId===runId);
    answer?.scrollIntoView({block:'nearest'});$('prompt').focus({preventScroll:true});
   }
   return true;
  }
  async function back(){
   if(!history.length)return;const previous=history.pop();try{await navigate(previous,{remember:false,restore:true});}catch(error){history.push(previous);throw error;}layout();
  }
  async function createTaskFromMessage(){
   const draft=readDraft();if(!text(draft).trim()){notice('Введите сообщение, чтобы создать задачу.');return false;}
   // The actual draft schema selects ONE project-root file, not all project
   // sources. A model label/default is not the active dialog's connection ID.
   const context={projectId:snapshot.folder,dialogId:snapshot.dialogState?.activeDialogId,file:$('file').value,modelFamily:$('modelFamily').value};
   if(snapshot.draft?.source)throw Error('Точная привязка файла остаётся в чате. Для задачи выберите источники в форме задачи явно.');
   const priorDialog=array(snapshot.dialogState?.dialogs).find(d=>d.id===context.dialogId),priorSources=sources(snapshot).filter(s=>s.root===context.projectId&&s.file===context.file);
   context.connectionId=priorDialog?.connectionId;context.sourceId=priorSources.length===1?priorSources[0].id:null;
   await beforeNavigate();const fresh=await getState();if(!validateTarget(fresh,{route:'tasks',projectId:context.projectId,draftText:draft})||!context.dialogId||fresh.dialogState?.activeDialogId!==context.dialogId||fresh.draft?.prompt!==draft||fresh.draft?.file!==context.file||$('prompt').value!==draft||$('file').value!==context.file)throw Error('Контекст сообщения или черновик изменился. Черновик чата сохранён.');
   const dialog=array(fresh.dialogState?.dialogs).find(d=>d.id===context.dialogId&&d.projectId===fresh.folder&&!d.legacy),connection=array(fresh.dialogState?.connections).find(c=>c.connectionId===dialog?.connectionId&&c.enabled!==false);
   if(!connection||connection.connectionId!==context.connectionId)throw Error('Подключение текущего диалога изменилось или недоступно. Выберите диалог с явным подключением.');
   if(context.modelFamily!=='builtin'||fresh.draft.modelFamily!=='builtin')throw Error('Для переноса выберите встроенный маршрут текущего диалога. Другие маршруты не подменяются.');
   const selectedSources=sources(fresh).filter(s=>s.root===fresh.folder&&s.file===context.file);
   if(selectedSources.length!==1||selectedSources[0].id!==context.sourceId)throw Error('Выбранный источник изменился, не найден, отозван или неоднозначен. Выберите разрешённый источник явно.');
   snapshot=fresh;tasksUI.render(fresh);if(!tasksUI.createFromDraft(draft,{projectId:fresh.folder,connectionId:connection.connectionId,sourceIds:[selectedSources[0].id]})){notice('В Задачах уже открыта несохранённая форма либо Core недоступен. Черновик чата сохранён.');return false;}
   setRoute({route:'tasks'});tasksMount.querySelector('[data-task-key="title"]')?.focus();return true;
  }
  function settingsOpened(){settingsBookmark=capture();drawerReturn=null;if(route==='home'&&homeMount.querySelector('[data-home-key="wizard-title"]'))returnWizard=true;}
  // The legacy drawer is also a real way into the conversation/history. Merely
  // opening or dismissing it still returns to the original wizard step/route.
  function rememberDrawerRoute(target){drawerReturn={route:target,project:snapshot.folder,dialog:snapshot.dialogState?.activeDialogId};}
  $('settingsDrawer').addEventListener('change',e=>{if(e.target.id==='dialogHistory')rememberDrawerRoute(e.target.value==='project'?'runs':'chat');});
  $('settingsDrawer').addEventListener('click',e=>{if(route==='home'&&e.target.id==='addSource'&&snapshot.dialogState?.activeDialogId)rememberDrawerRoute('chat');});
  function settingsClosed(){
   const target=drawerReturn;drawerReturn=null;
   if(target&&snapshot.core?.available!==false&&target.project===snapshot.folder&&target.dialog===snapshot.dialogState?.activeDialogId){settingsBookmark=null;returnWizard=false;navigate({route:target.route}).catch(e=>notice(e.message));return true;}
   if(returnWizard){returnWizard=false;setRoute({route:'home'},{remember:false});home.resumeWizard().catch(()=>notice('Не удалось обновить состояние Core.'));settingsBookmark=null;return true;}
   if(settingsBookmark){restore(settingsBookmark,{focus:true});settingsBookmark=null;return true;}return false;
  }
  function hubCard(title,copy,actions=[]){const card=el('section');card.className='shell-hub-card';card.append(el('h2',title),el('p',copy));for(const [label,fn]of actions){const action=button(label,fn);action.dataset.shellKey=JSON.stringify([route,title,copy,label]);card.append(action);}hub.append(card);}
  function drawHub(){
   if(stage4?.show(hub,route,snapshot))return;
   const old=hub.scrollTop;hub.replaceChildren(el('h1',LABELS[route]));
   if(route==='projects'){
    hubCard('Проекты','Контекст, источники и задачи принадлежат конкретному проекту.',[['Добавить проект…',async()=>{await beforeNavigate();await api.choose();await refresh();}]]);
    for(const p of array(snapshot.projects))hubCard(snapshot.projectLabels?.[p]||name(p),p+(p===snapshot.folder?' · текущий':''),[['Открыть чат',()=>navigate({route:'chat',projectId:p})],['Задачи',()=>navigate({route:'tasks',projectId:p})],['Папки и источники',async()=>{await navigate({route:'projects',projectId:p});openSettings('sourceFile');}]]);
   }else if(route==='journal'){
    hubCard('Запуски и квитанции','Журнал показывает фактические состояния Core, а не утверждения модели.',[['Все Run',()=>navigate({route:'runs'})]]);
    for(const r of runs(snapshot))hubCard(r.prompt||r.id,(r.status??'Нет данных')+' · '+r.id,[['Открыть запуск',()=>navigate({route:'runs',projectId:snapshot.folder,runId:r.id})]]);
   }else{
    const copy={files:'Работа только с явно разрешёнными папками и источниками. Открытие формы ничего не читает и не записывает.',terminal:'Точные executable, argv и cwd. Запуск — отдельное явное действие через Core; не OS sandbox.',modules:'Установка, настройки и экраны независимых модулей. Установка не предоставляет права инструментам.',mcp:'Явные соединения и общий Core policy. Просмотр не вызывает инструменты и не начинает авторизацию.',skills:'Локальные инструкции и ресурсы не выдают себе права.',memory:'Просмотр, поиск, правка и удаление через действующие разрешения Core.',security:'Режим самостоятельности, точные правила и разрешённые источники.',schedules:'Сохранение определения не запускает агента. Ручной запуск — отдельное действие.',resources:'Очередь и лимит параллельной работы из Core.',settings:'Настройки приложения, AI-подключений и возможностей Core.',provider:'Выбор явного подключения. Настройка не доказывает готовность модели или завершённую inference.'};
    hubCard(LABELS[route],copy[route]||'Нет данных.',[['Открыть управление…',()=>openSettings(CONTROLS[route])]]);
    if(route==='settings'){hubCard('Начальная настройка','Повторный вход в мастер настройки не изменяет права.',[['Открыть мастер',()=>{setRoute({route:'home'});home.openWizard();}]]);hubCard('AI-подключения','LM Studio и Codex с явной привязкой к диалогу.',[['Подключения',()=>navigate({route:'provider'})]]);}
    if(route==='security')hubCard('Источники и области',array(snapshot.project?.roots).filter(r=>r.enabled).length+' разрешённых папок; '+array(snapshot.project?.sources).filter(s=>s.enabled).length+' источников.',[['Управлять источниками',()=>openSettings('sourceFile')],['Точные фоновые запросы',()=>openSettings('backgroundApprovalsPanel')]]);
    if(route==='resources')hubCard('Очередь',snapshot.queue?'Выполняются: '+snapshot.queue.running+' / '+snapshot.queue.limit+' · ожидают: '+array(snapshot.queue.jobs).filter(j=>j.state!=='running').length:'Нет данных.');
    if(route==='files')for(const s of sources(snapshot))hubCard(s.file,s.root,[['Открыть форму Files',()=>navigate({route:'files',projectId:snapshot.folder,sourceId:s.id})]]);
    if(route==='modules')for(const m of array(snapshot.modules))hubCard(m.name||m.id,[m.version,m.state].filter(Boolean).join(' · '),[['Управление модулем',()=>openSettings('installedModules')]]);
    if(route==='skills')for(const s of array(snapshot.skills))hubCard(s.info?.name||s.id,s.active?'Активен в этом проекте':'Отключён',[['Управление навыками',()=>openSettings('skillsPanel')]]);
    if(route==='mcp')for(const m of array(snapshot.mcp))hubCard(m.id,m.state,[['Управление соединением',()=>openSettings('mcpConnections')]]);
   }
   hub.scrollTop=old;
  }
  const overlay=el('div',undefined,'shellPalette');overlay.hidden=true;overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-labelledby','shellPaletteTitle');
  const paletteBox=el('div');paletteBox.className='shell-palette-box';const paletteTitle=el('h2','Поиск и команды','shellPaletteTitle'),closeSearch=button('Закрыть · Esc',()=>closePalette(true),'shellPaletteClose'),search=el('input',undefined,'shellSearch');search.type='search';search.placeholder='Раздел, проект, задача, запуск или результат…';search.setAttribute('aria-label','Поиск по доступным объектам');search.setAttribute('role','combobox');search.setAttribute('aria-autocomplete','list');search.setAttribute('aria-controls','shellSearchResults');search.setAttribute('aria-expanded','false');
  const results=el('div',undefined,'shellSearchResults');results.setAttribute('role','listbox');results.setAttribute('aria-label','Результаты поиска');const count=el('p',undefined,'shellSearchCount');count.setAttribute('role','status');paletteBox.append(paletteTitle,closeSearch,search,count,results);overlay.append(paletteBox);doc.body.append(overlay);
  let paletteBookmark=null,paletteRows=[],selected=0,paletteBusy=false,backgroundInert=[];
  function drawSearch(){
   paletteRows=filterSearch(searchIndex(snapshot),search.value);selected=Math.max(0,Math.min(selected,paletteRows.length-1));results.replaceChildren();
   count.textContent=paletteRows.length?'Найдено: '+paletteRows.length+' · ↑↓ выбор · Enter открыть':'Ничего не найдено';
   paletteRows.forEach((row,i)=>{const option=el('div',undefined,'shellSearchOption'+i);option.setAttribute('role','option');option.setAttribute('aria-selected',String(i===selected));option.append(el('strong',row.label),el('span',row.kind+' · '+row.detail));option.onmousedown=e=>e.preventDefault();option.onclick=()=>chooseSearch(i);results.append(option);});
   if(paletteRows.length){search.setAttribute('aria-activedescendant','shellSearchOption'+selected);results.children[selected]?.scrollIntoView?.({block:'nearest'});}else search.removeAttribute('aria-activedescendant');
  }
  function openPalette(){
   if(!overlay.hidden)return;paletteBookmark=capture();backgroundInert=[...doc.body.children].filter(n=>n!==overlay).map(n=>[n,n.inert]);for(const [n]of backgroundInert)n.inert=true;
   overlay.hidden=false;search.value='';selected=0;search.setAttribute('aria-expanded','true');drawSearch();search.focus();
  }
  function closePalette(restoreFocus=true){
   if(overlay.hidden)return;overlay.hidden=true;search.setAttribute('aria-expanded','false');for(const [n,value]of backgroundInert)n.inert=value;backgroundInert=[];
   if(restoreFocus&&paletteBookmark)restore(paletteBookmark,{focus:true});paletteBookmark=null;
  }
  async function chooseSearch(i){if(paletteBusy||!paletteRows[i])return;paletteBusy=true;const target=paletteRows[i].target;closePalette(false);try{await navigate(target);}catch(error){notice(error.message);$('shellSearchButton').focus();}finally{paletteBusy=false;}}
  search.oninput=()=>{selected=0;drawSearch();};overlay.onclick=e=>{if(e.target===overlay)closePalette(true);};
  doc.addEventListener('keydown',event=>{
   if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'&&!event.isComposing){event.preventDefault();event.stopImmediatePropagation();if(overlay.hidden)openPalette();else closePalette(true);return;}
   if(overlay.hidden)return;
   if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();closePalette(true);}
   else if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();event.stopImmediatePropagation();selected=paletteRows.length?(selected+(event.key==='ArrowDown'?1:-1)+paletteRows.length)%paletteRows.length:0;drawSearch();}
   else if(event.key==='Enter'&&event.target===search&&!event.isComposing){event.preventDefault();event.stopImmediatePropagation();void chooseSearch(selected);}
   else if(event.key==='Tab'){event.preventDefault();(doc.activeElement===search?closeSearch:search).focus();}
  },true);
  function clearHistoryScope(){scopeSerial++;stage4?.invalidate();hub.replaceChildren();results.replaceChildren();paletteRows=[];selected=0;search.value='';bookmarks.clear();history.length=0;contentBookmark=null;settingsBookmark=null;paletteBookmark=null;currentTarget={route};}
  function render(next){
   if(!next||typeof next!=='object')return;if(initialized&&(snapshot.folder!==next.folder||root.Stage4Shell&&root.Stage4Shell.scope(snapshot)!==root.Stage4Shell.scope(next)))clearHistoryScope();snapshot=next;applyAppearance(doc,next);
   const refs=next.core?.available===false?[]:array(next.knowledgeDraft?.attachments);knowledgeLinks.hidden=!refs.length;knowledgeLinks.textContent=refs.length?'Ссылки из Знаний в текущем черновике: '+refs.length+'. Проверка и удаление — в разделе «Знания».':'';
   home.render(next);tasksUI.render(next);
   metrics.replaceChildren();const pending=runs(next).filter(r=>r.waitingApproval?.state==='waiting_approval').length;
   for(const [label,value,destination]of [['Проекты',array(next.projects).length,'projects'],['Запуски проекта',runs(next).length,'runs'],['Задачи',tasks(next).length,'tasks'],['Ожидают решения',pending,'runs']]){const n=button('',()=>navigate({route:destination})),count=next.core?.available===false?'—':String(value);n.dataset.shellKey='metric-'+label;n.setAttribute('aria-label',label+': '+count);n.append(el('span',label+': '),el('strong',count));metrics.append(n);}
   core.textContent=next.core?.available===true?'Core · доступен':next.core?.available===false?'Core · недоступен':'Core · нет данных';coreInfo.textContent=JSON.stringify(next.core??{available:null,reason:'Метаданные Core не переданы приложением.'},null,2);
   if(!themeDirty&&['system','light','dark'].includes(next.appearance?.theme))themeSelect.value=next.appearance.theme;
   const host=JSON.stringify(next.backgroundOpen??null);
   if(next.backgroundOpen&&host!==lastHost){
    const target={route:'runs',projectId:next.folder,runId:next.backgroundOpen.runId,...(next.backgroundOpen.checkpointId?{checkpointId:next.backgroundOpen.checkpointId}:{})};
    // state() can enrich our own focusRun acknowledgement with a closed Task
    // checkpoint. Canonicalize that visit, not a second history entry: otherwise
    // Back replays focusRun, receives the same enrichment and can never leave.
    const acknowledgement=navigating&&route==='runs'&&currentTarget.projectId===target.projectId&&currentTarget.runId===target.runId;
    setRoute(target,{remember:!acknowledgement});
    // A genuinely new host navigation reveals its Inspector even if the last
    // visit's bookmark was collapsed. Unchanged backgroundOpen never enters here.
    inspectorCollapsed=false;
   }
   lastHost=host;initialized=true;layout();if(!hub.hidden)drawHub();if(!overlay.hidden)drawSearch();
  }
  function unavailable(){render({...snapshot,core:{available:false,reason:'Нет связи с Core. Последний снимок не подтверждает текущий доступ.'}});}
  layout();return {render,unavailable,navigate,returnFromRun,back,capture,restore,settingsOpened,settingsClosed,openPalette,closePalette,createTaskFromMessage};
 }
 const api={runReturn,create,searchIndex,filterSearch,validateTarget,applyAppearance};if(typeof module!=='undefined')module.exports=api;root.vardoStage3Shell=api;
})(typeof window==='undefined'?globalThis:window);
