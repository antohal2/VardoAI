/* Renderer-only S01 / first-run surface. No direct IPC or execution.
 *
 * window.vardoStage3Home.create({
 *   mount,                         // dedicated main-area DOM element
 *   storage,                       // isolated renderer-profile Storage; optional
 *   getSnapshot: async () => state, // fresh trusted vardo.state() / host UI hook
 *   navigate: async target => {},  // opens existing controls, NEVER approves/runs
 *   setTheme: async theme => ({theme}), // trusted host persists + reads back,
 *                                     // applies nativeTheme and broadcasts BOTH
 *                                     // windows BEFORE resolving; required to finish
 *   profileReady                   // optional boolean; otherwise infer existing data
 * }) => {render(state), refresh(), openWizard(), resumeWizard(), showHome(), destroy()}
 *
 * render() takes the ordinary desktop state, never persisted JSON. Optional host
 * metadata: appearance:{theme:system|light|dark,effectiveTheme:light|dark},
 * core:{available,version,dataState,reason,code,checkedAt},
 * aiStatus:{state,model,origin,reason,code,checkedAt,projectId?,connectionId?},
 * memoryStatus:{mode,scope}, resources:{text,source,period},
 * briefing:{projectId,text,updatedAt,stale}, tasks:[{id,projectId,title,status}]. Missing
 * metadata is 'Нет данных', never evidence of a completed check/inference.
 * aiStatus.state: ready | checking | no_model | auth_required | no_adapter |
 * unavailable | not_configured. Configured dialog connections are not readiness.
 * reason is safe user-facing host text, never raw errors/credentials. checkedAt
 * is an actual check time, not renderer draw time. A ready connection does not
 * prove completed inference. Host checks remain read-only and never auto-load
 * models, sign in, execute tools or switch providers.
 *
 * Navigation target: {route,projectId?,runId?,checkpointId?,taskId?,draftText?,
 * focus?}. Routes: chat, projects, runs, tasks, provider, security, memory,
 * modules, settings. Quick input opens the real composer; parent must preserve
 * its existing draft / resolve conflict, and must not implicitly send it.
 * Request targets contain exact Core IDs; navigation is not an approval.
 * Only mode, step, deferred steps, completion and enumerated visual preferences
 * are stored. No snapshot, draft text, model config, rights, credentials or IDs.
 * navigate(target, {returnTo:{route:'home',view:'wizard',step}}) is pure UI
 * context when leaving the wizard. On settings close call resumeWizard(); it
 * keeps the step and refreshes health without replaying navigation or grants.
 * setTheme accepts only the mode (never effectiveTheme). In system mode the
 * host MUST use nativeTheme.themeSource='system', following macOS updates.
 */
(function(root) {
  'use strict';
  const KEY = 'vardo.stage3.home.v1';
  const STEPS = ['Приветствие', 'Core', 'AI', 'Безопасность', 'Память и знания', 'Расширения', 'Персонализация', 'Итог'];
  const WIDGETS = {activity:'Активность', queue:'Очередь', tasks:'Задачи', projects:'Проекты', results:'Последние результаты', briefing:'AI-брифинг', resources:'Ресурсы', connections:'Подключения', requests:'Запросы'};
  const ORDER = Object.keys(WIDGETS);
  const PRESETS = {
    minimal:['activity','projects','connections','requests'],
    development:['activity','queue','projects','results','resources','connections','requests'],
    management:['activity','tasks','projects','briefing','requests'],
    full:ORDER
  };
  const TEMPLATES = {minimal:'Минималистичный', development:'Разработка', management:'Управление', full:'Полный обзор'};
  const THEMES = {system:'Системная', light:'Светлая', dark:'Тёмная'};
  const list = value => Array.isArray(value) ? value : [];
  const text = value => typeof value === 'string' ? value : '';
  const unique = values => [...new Set(values)];
  function defaults() {
    return {version:1,wizard:{mode:'quick',step:1,started:false,completed:false,deferred:[]},preferences:{theme:'system',themePending:false,template:'minimal',order:[...ORDER],hidden:ORDER.filter(id=>!PRESETS.minimal.includes(id))}};
  }
  function sanitize(value) {
    const result=defaults();
    if (!value || value.version!==1) return result;
    const wizard=value.wizard??{}, prefs=value.preferences??{};
    result.wizard={mode:wizard.mode==='expanded'?'expanded':'quick',step:Number.isInteger(wizard.step)&&wizard.step>=1&&wizard.step<=8?wizard.step:1,started:wizard.started===true,completed:wizard.completed===true,deferred:unique(list(wizard.deferred).filter(n=>[3,4,5,6].includes(n)))};
    result.preferences.theme=Object.hasOwn(THEMES,prefs.theme)?prefs.theme:'system';
    result.preferences.themePending=prefs.themePending===true&&Object.hasOwn(THEMES,prefs.theme);
    result.preferences.template=Object.hasOwn(TEMPLATES,prefs.template)?prefs.template:'minimal';
    result.preferences.order=unique([...list(prefs.order).filter(id=>Object.hasOwn(WIDGETS,id)),...ORDER]);
    result.preferences.hidden=Array.isArray(prefs.hidden)?unique(prefs.hidden.filter(id=>Object.hasOwn(WIDGETS,id))):ORDER.filter(id=>!PRESETS[result.preferences.template].includes(id));
    if(result.wizard.mode==='quick'&&[5,6].includes(result.wizard.step))result.wizard.step=7;
    return result;
  }
  function create({mount,storage,getSnapshot,checkAI,generateBriefing,cancelBriefing,openBriefingRun,navigate,setTheme,profileReady}={}) {
    if(!mount?.ownerDocument || typeof getSnapshot!=='function' || typeof navigate!=='function') throw Error('stage3-home requires mount, getSnapshot and navigate');
    const doc=mount.ownerDocument;
    let saved=defaults(), saveError='', notice='', snapshot=null, failed=false, coreFailure='', checking=false, generation=0, dead=false, view=null, selectedProject=null, quickText='', actionBusy=false, returnStep=null;
    try {const raw=storage?.getItem(KEY); if(raw)saved=sanitize(JSON.parse(raw));} catch {saveError='Не удалось прочитать сохранённую раскладку. Настройка доступна без сохранения.';}
    const host=doc.createElement('section'); host.className='stage3-home'; host.setAttribute('aria-label','Главная и настройка VardoAI'); mount.append(host);
    function persist() {
      if(!storage)return;
      try {storage.setItem(KEY,JSON.stringify(saved)); saveError='';}
      catch {saveError='Не удалось сохранить настройку. Прогресс доступен только в этом окне.';}
    }
    function node(tag,copy,className) {const el=doc.createElement(tag); if(copy!==undefined)el.textContent=copy;if(className)el.className=className;return el;}
    function keyed(el,key) {el.setAttribute('data-home-key',key);return el;}
    function button(label,key,fn,{disabled=false,reason}={}) {
      const el=keyed(node('button',label),key);el.type='button';el.disabled=disabled||actionBusy;
      if(reason)el.setAttribute('title',reason);
      el.onclick=async()=>{
        if(dead||el.disabled||actionBusy)return;
        try {await fn();} catch {notice='Не удалось открыть выбранный раздел. Повторите переход.';draw();}
      };
      return el;
    }
    function paragraph(copy,parent=host) {const el=node('p',copy);parent.append(el);return el;}
    function select(label,key,values,current,changed) {
      const wrapper=node('label',label),input=keyed(node('select'),key);
      for(const [value,name] of Object.entries(values)){const option=node('option',name);option.value=value;input.append(option);}
      input.value=current;input.disabled=actionBusy;input.onchange=()=>{if(!dead&&!actionBusy)return changed(input.value);};wrapper.append(input);return wrapper;
    }
    function available() {return !!snapshot&&!failed&&snapshot.core?.available!==false;}
    function coreLabel() {return checking?'Проверка Core…':available()?'Core доступен':failed||snapshot?.core?.available===false?'Core недоступен':'Core ещё не проверен';}
    function connection() {
      const ds=snapshot?.dialogState, dialog=list(ds?.dialogs).find(d=>d.id===ds?.activeDialogId);
      return list(ds?.connections).find(c=>c.connectionId===(dialog?.connectionId??ds?.defaultConnectionId));
    }
    const transportReasons={ECONNREFUSED:'Локальный сервис не принимает соединение',ETIMEDOUT:'Сервис не ответил вовремя',SQLITE_CORRUPT:'Локальная база повреждена',SQLITE_BUSY:'Локальная база занята',IPC_UNAVAILABLE:'Нет связи с процессом Core'};
    function transportFailure(error) {coreFailure=Object.hasOwn(transportReasons,error?.code)?error.code:'';failed=true;}
    function diagnostic(meta) {
      const reason=text(meta?.reason).trim().slice(0,600),code=/^[A-Z][A-Z0-9_]{1,63}$/.test(meta?.code)?meta.code:'';
      return reason+(reason&&code?' · ':'')+code;
    }
    function coreDiagnostic(parent) {
      const meta=failed?{reason:transportReasons[coreFailure],code:coreFailure}:snapshot?.core;
      const reason=diagnostic(meta);
      if(reason)paragraph(reason,parent);
      else if(failed||snapshot?.core?.available===false)paragraph('Причина недоступности Core не сообщена.',parent);
      if(!failed&&text(meta?.checkedAt))paragraph('Проверено: '+meta.checkedAt,parent);
    }
    function aiHealth() {
      const status=available()?snapshot.aiStatus:null,conn=connection();
      if(!status||status.projectId!==undefined&&status.projectId!==snapshot.folder||status.connectionId!==undefined&&status.connectionId!==conn?.connectionId)return null;
      return status;
    }
    function aiDiagnostic(parent) {
      const health=aiHealth();if(!health)return;
      const reason=diagnostic(health);if(reason)paragraph(reason,parent);
      if(text(health.checkedAt))paragraph('Проверено: '+health.checkedAt,parent);
    }
    function aiLabel() {
      if(!available())return 'AI: доступность не подтверждена без Core';
      const health=aiHealth(),state=health?.state;
      const labels={ready:'AI готов',checking:'AI: проверяется соединение',no_model:'AI: модель не выбрана или не загружена',auth_required:'AI: нужен вход',no_adapter:'AI: адаптер недоступен',unavailable:'AI: нет связи',not_configured:'AI не настроен'};
      if(health?.stale===true)return 'AI: проверку нужно повторить';
      if(Object.hasOwn(labels,state))return labels[state]+(text(health.model)?' · '+health.model:'');
      const conn=connection();
      if(conn?.model==='codex:subscription')return !snapshot.codexStatus?.available?'Codex: адаптер недоступен':!snapshot.codexStatus?.authenticated?'Codex: нужен вход или проверка сессии':'Codex: сессия подтверждена; модель и inference не проверены';
      return conn?'Соединение не проверено · '+(conn.model??'модель не указана'):'AI не настроен';
    }
    function scopedRuns() {return available()&&snapshot.folder?list(snapshot.runs).filter(r=>r.folder===snapshot.folder&&typeof r.id==='string'):[];}
    function projects() {return available()?list(snapshot.projects).filter(p=>typeof p==='string'):[];}
    function rootsLabel() {return !available()?'Доступ к папкам не проверен':list(snapshot.project?.roots).some(r=>r.enabled)?'Есть явно разрешённые папки':'Доступ к папкам не предоставлен. Действия над файлами недоступны.';}
    function memoryLabel() {if(!available())return 'Текущий режим памяти: не проверен';const mode=snapshot?.memoryStatus?.mode;return mode?('Режим памяти: '+({manual:'Вручную',suggest:'Предлагать',automatic:'Автоматически'}[mode]??mode)):'Текущий режим памяти: Нет данных';}
    function existing() {return profileReady===true||(profileReady!==false&&!!(snapshot?.folder||list(snapshot?.projects).length||list(snapshot?.runs).length||list(snapshot?.dialogState?.dialogs).length));}
    function accept(next) {
      if(!next||typeof next!=='object'||Array.isArray(next))throw Error('INVALID_SNAPSHOT');
      const previous=snapshot?.folder??null;snapshot=next;failed=false;coreFailure='';
      // Only an explicit unfinished edit wins over the populated profile setting.
      if(!saved.preferences.themePending&&Object.hasOwn(THEMES,next.appearance?.theme))saved.preferences.theme=next.appearance.theme;
      if(previous!==(next.folder??null)){quickText='';selectedProject=next.folder??null;}
      if(selectedProject===null&&next.folder)selectedProject=next.folder;
      if(view===null)view=saved.wizard.started&&!saved.wizard.completed?'wizard':saved.wizard.completed||existing()?'home':'wizard';
    }
    function render(next) {if(dead)return;++generation;checking=false;accept(next);draw();}
    async function refresh() {
      if(dead)return false;const ticket=++generation;checking=true;draw();
      try {const next=await getSnapshot();if(dead||ticket!==generation)return false;checking=false;accept(next);notice='';draw();return true;}
      catch(error) {if(dead||ticket!==generation)return false;checking=false;transportFailure(error);if(view===null)view='wizard';notice='Core недоступен. Настройки и ограниченный просмотр доступны.';draw();return false;}
    }
    async function go(target,{run=false,request=false,project=false}={}) {
      if(actionBusy||dead)return;
      const context=view==='wizard'?{returnTo:{route:'home',view:'wizard',step:saved.wizard.step}}:undefined;
      async function openTarget() {await navigate({...target},context);if(!dead&&context)returnStep=context.returnTo.step;}
      const start=generation;actionBusy=true;draw();
      try {
        let next;
        try {next=await getSnapshot();}
        catch(error) {
          // Opening a settings form is pure navigation and remains a recovery
          // path offline. Object links and draft transfer always fail closed.
          if(target.projectId||target.runId||target.taskId||Object.hasOwn(target,'draftText'))throw Error('STATE_UNAVAILABLE');
          if(dead||generation!==start)return;
          transportFailure(error);
          try {await openTarget();notice='Core недоступен. Открыты настройки для восстановления.';}
          catch {notice='Не удалось открыть выбранный раздел. Повторите переход.';}
          return;
        }
        if(dead||generation!==start)return;
        accept(next);
        if(run||request){
          if(next.folder!==target.projectId){notice='Контекст проекта изменился. Вернитесь к нужному проекту явно.';return;}
          const row=scopedRuns().find(r=>r.id===target.runId);
          if(!row){notice='Поручение недоступно.';return;}
          if(request&&!(row.waitingApproval?.state==='waiting_approval'&&row.waitingApproval?.id===target.checkpointId)){notice='Запрос уже закрыт. Решение не отправлено.';return;}
        }
        if(target.taskId){
          if(next.folder!==target.projectId){notice='Контекст проекта изменился. Вернитесь к нужному проекту явно.';return;}
          if(!available()||!list(next.tasks).some(task=>task.id===target.taskId&&task.projectId===target.projectId)){notice='Задача недоступна.';return;}
        }
        if(project&&!projects().includes(target.projectId)){notice='Проект недоступен.';return;}
        if(target.route==='chat'&&target.projectId!==next.folder){notice='Контекст проекта изменился. Выберите проект и продолжите ввод явно.';return;}
        // Metadata-only links remain useful for recovery while Core is unavailable.
        if((run||request||target.draftText)&&!available()){notice='Core недоступен. Дождитесь восстановления.';return;}
        notice='';
        try {await openTarget();}
        catch {notice='Не удалось открыть выбранный раздел. Повторите переход.';}
      } catch(error) {transportFailure(error);notice='Не удалось подтвердить актуальное состояние Core. Переход не выполнен.';}
      finally {actionBusy=false;if(!dead)draw();}
    }
    function setup(label,key,route,parent=host) {parent.append(button(label,key,()=>go({route})));}
    function retry(parent=host) {parent.append(button(checking?'Проверяется…':'Повторить проверку состояния','retry',refresh,{disabled:checking}));}
    let pendingAI=null;
    async function retryAI(){
      const revision=aiHealth()?.scopeRevision;
      if(dead||mount.hidden||view!=='wizard'||saved.wizard.step!==3||!Number.isSafeInteger(revision)||pendingAI===revision)return;
      const ticket=++generation;pendingAI=revision;draw();
      const current=()=>!dead&&!mount.hidden&&view==='wizard'&&saved.wizard.step===3&&ticket===generation&&aiHealth()?.scopeRevision===revision;
      try {
        await checkAI(revision);
        if(current()){const next=await getSnapshot();if(current()&&next.aiStatus?.scopeRevision===revision){accept(next);notice='';}}
      }catch{if(current())notice='Не удалось подтвердить состояние выбранного подключения. Обновите состояние и повторите проверку.';}
      finally{if(pendingAI===revision){pendingAI=null;if(!dead)draw();}}
    }
    function steps() {return saved.wizard.mode==='quick'?[1,2,3,4,7,8]:[1,2,3,4,5,6,7,8];}
    function focus(key) {Array.from(host.querySelectorAll('[data-home-key]')).find(el=>el.dataset.homeKey===key)?.focus?.({preventScroll:true});}
    function changeStep(step) {++generation;checking=false;saved.wizard.step=step;saved.wizard.started=true;notice='';persist();draw();focus('wizard-title');}
    function moveStep(delta,defer=false) {
      const route=steps(),current=saved.wizard.step;
      if(defer&&!saved.wizard.deferred.includes(current))saved.wizard.deferred.push(current);
      if(!defer)saved.wizard.deferred=saved.wizard.deferred.filter(n=>n!==current);
      changeStep(route[Math.max(0,Math.min(route.length-1,route.indexOf(current)+delta))]);
    }
    function applyTemplate(template) {if(!Object.hasOwn(PRESETS,template))return;saved.preferences.template=template;saved.preferences.order=[...ORDER];saved.preferences.hidden=ORDER.filter(id=>!PRESETS[template].includes(id));persist();draw();}
    function personalization(parent=host) {
      parent.append(select('Тема приложения','theme',THEMES,saved.preferences.theme,value=>{if(!Object.hasOwn(THEMES,value))return;saved.preferences.theme=value;saved.preferences.themePending=true;persist();draw();}),select('Шаблон главной','template',TEMPLATES,saved.preferences.template,applyTemplate));
      paragraph('Сейчас — предпросмотр. При завершении тема сохранится для обоих окон. Системная следует macOS.',parent);
      setup('Меню, уведомления, ресурсы и автозапуск…','setup-settings','settings',parent);
      paragraph('Автозапуск и уведомления настраиваются отдельно. Права не меняются.',parent);
    }
    function summary() {
      const box=node('ul');
      const deferred=new Set([...saved.wizard.deferred,...(saved.wizard.mode==='quick'?[5,6]:[])]);
      for(const [step,label] of [[2,coreLabel()],[3,aiLabel()],[4,rootsLabel()],[5,memoryLabel()],[6,available()?'Пакеты: '+list(snapshot?.modules).length+' · выбор не активирует код':'Пакеты: Нет данных']]){
        const row=node('li',STEPS[step-1]+' · '+(deferred.has(step)?'Позже · ':'')+label);box.append(row);
      }
      box.append(node('li','Персонализация · '+THEMES[saved.preferences.theme]+' · '+TEMPLATES[saved.preferences.template]));host.append(box);
      paragraph('Готовность определяется текущими проверками, а не завершением мастера. Не проверенные подключения не становятся готовыми; память, индексирование, расширения и доступы не включаются.');
      for(const [label,key,route] of [['Настройки приложения…','fix-settings','settings'],['Исправить AI','fix-ai','provider'],['Проверить доступы','fix-security','security'],['Память и знания','fix-memory','memory'],['Проверить расширения','fix-modules','modules']])setup(label,key,route);
    }
    function wizard() {
      const route=steps(),step=saved.wizard.step;
      const progress=node('p','Шаг '+(route.indexOf(step)+1)+' из '+route.length,'stage3-home-progress');progress.setAttribute('role','status');progress.setAttribute('aria-live','polite');host.append(progress);
      const heading=keyed(node('h1',STEPS[step-1]),'wizard-title');heading.tabIndex=-1;host.append(heading);
      if(step===1){
        paragraph('Настройка VardoAI. Прогресс можно продолжить после закрытия. Данные и права существующего профиля сохраняются.');
        const modes=node('div',undefined,'stage3-home-actions');
        for(const [mode,label] of [['quick','Быстрый · 6 шагов'],['expanded','Расширенный · 8 шагов']]){
          const control=button(label,'mode-'+mode,()=>{saved.wizard.mode=mode;saved.wizard.started=true;persist();draw();});control.setAttribute('aria-pressed',String(saved.wizard.mode===mode));modes.append(control);
        }
        host.append(modes);paragraph('Быстрый путь откладывает память, знания и расширения. Скрытые параметры остаются видны в итоговой сводке.');
      }
      if(step===2){
        paragraph(coreLabel());coreDiagnostic(host);paragraph('Версия: '+(!failed&&text(snapshot?.core?.version)||'Нет данных')+' · Данные: '+(!failed&&text(snapshot?.core?.dataState)||'Нет данных'));
        paragraph('Проверка только читает состояние. Без Core доступны настройки и ограниченный просмотр.');retry();setup('Диагностика и восстановление…','setup-core','settings');
      }
      if(step===3){
        paragraph(aiLabel());aiDiagnostic(host);paragraph('LM Studio — выбранный сервер. Codex — внешняя обработка по подписке. Автопереключения нет.');
        const origin=available()?(aiHealth()?.origin??connection()?.origin):null;if(origin)paragraph('Подключение: '+origin);
        setup('Выбрать AI и проверить соединение…','setup-ai','provider');const revision=aiHealth()?.scopeRevision,busy=pendingAI!==null&&pendingAI===revision;
        host.append(button(busy?'Проверяется…':'Повторить проверку состояния','retry',retryAI,{disabled:busy||typeof checkAI!=='function'||!Number.isSafeInteger(revision)}));paragraph('Проверяется только выбранное подключение. Запрос на генерацию не отправляется. Можно продолжить без AI.');
      }
      if(step===4){
        paragraph('Режим правил: '+(available()?({rules:'По правилам',ask:'С подтверждением',autonomous:'Автономный'}[snapshot?.policy?.mode]??snapshot?.policy?.mode??'Нет данных'):'Нет данных'));
        paragraph(rootsLabel());paragraph('Настройки внешней передачи и точные права меняются отдельно. Без широких разрешений и без повторных системных запросов при возврате.');
        setup('Правила и разрешения…','setup-security','security');setup('Выбрать проект и добавить папку…','setup-folder','projects');
      }
      if(step===5){
        paragraph(memoryLabel());paragraph('Область памяти: '+(available()&&text(snapshot?.memoryStatus?.scope)||'Нет данных'));
        paragraph('Пропуск не включает автоматическое запоминание или индексирование и не меняет существующий режим. Источники и области выбираются в действующих настройках.');setup('Открыть память и источники…','setup-memory','memory');
      }
      if(step===6){
        const rows=[...list(snapshot?.modules).map(m=>({name:m.id,status:m.state})),...list(snapshot?.mcp).map(m=>({name:m.id,status:m.state})),...list(snapshot?.skills).map(s=>({name:s.info?.name??s.id,status:s.active?'активен в этом проекте':'неактивен'}))];
        if(!available())paragraph('Список расширений недоступен без Core.');else if(!rows.length)paragraph('Нет установленных расширений.');
        if(available())for(const row of rows)paragraph(row.name+' · '+(row.status??'Нет данных'));
        paragraph('Просмотр и выбор не активируют код. Совместимость, происхождение, доверие и права проверяются отдельно. Ошибка расширения не блокирует настройку.');setup('Проверить модули, MCP и навыки…','setup-modules','modules');
      }
      if(step===7)personalization();
      if(step===8)summary();
      const actions=node('div',undefined,'stage3-home-actions');
      if(route.indexOf(step)>0)actions.append(button('Назад','back',()=>moveStep(-1)));
      if([3,4,5,6].includes(step))actions.append(button('Позже','later',()=>moveStep(1,true)));
      if(step<8)actions.append(button(step===2&&!available()?'Ограниченный просмотр':step===3&&aiHealth()?.state!=='ready'?'Продолжить без AI':'Продолжить','next',()=>moveStep(1)));
      else actions.append(button(actionBusy?'Сохранение…':'Открыть VardoAI','finish',finish));
      actions.append(button('Закрыть настройку','close-wizard',showHome));host.append(actions);
    }
    function runLink(row,parent,{request=false}={}) {
      const target={route:'runs',projectId:snapshot.folder,runId:row.id};if(request)target.checkpointId=row.waitingApproval.id;
      const copy=node('div',undefined,'stage3-home-row');copy.setAttribute('data-run-id',row.id);if(request)copy.setAttribute('data-checkpoint-id',target.checkpointId);
      const label=button(text(row.prompt)||'Поручение', request?'request-'+row.id:'run-'+parent.dataset.widget+'-'+row.id,()=>go(target,{run:true,request}));
      label.setAttribute('aria-label',(request?'Посмотреть запрос: ':'Открыть поручение: ')+(text(row.prompt)||row.id));
      copy.append(label,node('p',request?'Нужно ваше решение · просмотр не разрешает действие':text(row.status)||'Нет данных'));
      paragraph('Проект: '+target.projectId,copy);parent.append(copy);
    }
    let pendingBriefing=null,cancellingBriefing=null,briefingNotice='',briefingNoticeProject=null;
    const briefingDetails=new Map();
    async function formBriefing(view) {
      if(dead||!available()||view.projectId!==snapshot.folder||!view.canGenerate||pendingBriefing?.projectId===view.projectId||typeof generateBriefing!=='function')return;
      const owner={projectId:view.projectId,key:view.key};pendingBriefing=owner;briefingNotice='';briefingNoticeProject=owner.projectId;draw();
      try {await generateBriefing(owner);}
      catch {if(snapshot?.folder===owner.projectId){briefingNotice='Не удалось сформировать брифинг. Обновите обзор: контекст мог измениться. Автоповтора нет.';briefingNoticeProject=owner.projectId;}}
      finally {if(pendingBriefing===owner)pendingBriefing=null;if(!dead&&snapshot?.folder===owner.projectId)await refresh();}
    }
    async function briefingRun(projectId,runId) {
      const next=await getSnapshot();if(dead||snapshot?.folder!==projectId||next.folder!==projectId)return;
      accept(next);if(typeof openBriefingRun==='function')await openBriefingRun({projectId,runId});
    }
    const localDate=value=>new Date(value).toLocaleString('ru-RU');
    const due=value=>value?new Date(value+'T00:00:00Z').toLocaleDateString('ru-RU',{timeZone:'UTC'}):'не задан';
    function briefingSource(f,parent,prefix) {
      const p=snapshot.folder;if(f.projectId!==p)return;
      const label=(f.kind==='task'?'Задача: ':'Поручение: ')+(f.localTitle||'Без названия');
      parent.append(button(label,prefix+f.factId,()=>f.kind==='task'?go({route:'tasks',projectId:p,taskId:f.id}):briefingRun(p,f.id)));
      const more=briefingDetail('Точная запись',prefix+'exact-'+f.factId,parent);
      paragraph([f.id,f.createdAt,f.dueDate,'Название показано только на этом Mac'].filter(Boolean).join(' · '),more);
    }
    function briefingDetail(label,key,parent) {
      const d=node('details'),summary=keyed(node('summary',label),key);d.open=briefingDetails.get(key)===true;d.ontoggle=()=>briefingDetails.set(key,d.open);d.append(summary);parent.append(d);return d;
    }
    function briefingBody(box) {
      const b=available()&&snapshot.briefing?.projectId===snapshot.folder?snapshot.briefing:null;
      if(!b){paragraph(available()?'Брифинг ещё не создан. Выберите проект.':'Брифинг недоступен без Core.',box);return;}
      // Historical read-only host input remains inert; it never acquires the
      // new generation contract or a fabricated current timestamp.
      if(!b.projection&&typeof b.text==='string'){
        if(b.text){paragraph(b.text,box);paragraph((b.stale?'Устаревший брифинг · ':'Брифинг · ')+(text(b.updatedAt)||'Время не указано'),box);}
        else paragraph('Брифинг ещё не создан. Генерация не запускается автоматически.',box);
        return;
      }
      const last=b.last?.projectId===snapshot.folder?b.last:null,working=!!b.busy||pendingBriefing?.projectId===snapshot.folder;
      box.setAttribute('aria-busy',String(working));
      if(!last)paragraph('Брифинг ещё не создан. Генерация не запускается автоматически.',box);
      if(b.hiddenReason)paragraph(b.hiddenReason,box);
      if(last){
        box.setAttribute('data-briefing-run',last.runId);
        paragraph((last.stale?'Устаревший брифинг · ':'Брифинг · ')+localDate(last.asOf),box);
        if(last.staleReason)paragraph(last.staleReason+'. Обновление — только вручную.',box);
        paragraph('Сформирован: '+localDate(last.generatedAt)+' · '+last.recipient.model+' · '+last.recipient.origin,box);
        paragraph('AI выбрал записи и их порядок. Формулировки проверены Core по метаданным; это не решения AI и не анализ содержимого.',box);
        const items=node('ol');for(const item of list(last.items)){const source=list(last.sources).find(f=>f.factId===item.factId&&f.projectId===snapshot.folder);if(!source)continue;const row=node('li');row.setAttribute('data-briefing-fact',item.factId);briefingSource(source,row,'briefing-result-');paragraph(source.createdAt?item.text.replace(source.createdAt,localDate(source.createdAt)):source.dueDate?item.text.replace(source.dueDate,due(source.dueDate)):item.text,row);items.append(row)}box.append(items);
        const evidence=briefingDetail('Происхождение и квитанция','briefing-evidence-'+last.runId,box);
        evidence.append(button('Открыть запуск брифинга','briefing-run-'+last.runId,()=>briefingRun(snapshot.folder,last.runId)));
        paragraph('Снимок: '+new Date(last.asOf).toISOString()+' · сформирован: '+new Date(last.generatedAt).toISOString(),evidence);
        paragraph('Квитанция: '+last.receiptId+'\nSHA-256 фактов: '+last.digest+'\nSHA-256 ответа AI: '+last.answerSHA,evidence);
        paragraph('Выбранные AI ссылки в исходном порядке: '+list(last.factIds).join(', '),evidence);
        paragraph('Физические файлы не читались и не создавались. Успех сохранён в локальном журнале Core.',evidence);
      }
      const recipient=b.recipient;paragraph('Получатель нового брифинга: '+(recipient?recipient.model+' · '+recipient.origin+' · '+(recipient.kind==='lmstudio'?'локально':'внешняя обработка Codex по подписке'):'AI не выбран'),box);
      paragraph('Передаются только ID, статусы, приоритеты, сроки и время записей этого проекта. Без названий, путей, содержимого файлов, истории чата, памяти, секретов и чужих проектов. Нет резервного маршрута.',box);
      if(recipient?.kind==='codex-subscription')paragraph('Codex получит проекцию из памяти через виртуальный callback files_read/source.txt. Это не чтение реального файла и не файловое разрешение.',box);
      if(b.projection){const preview=briefingDetail('Какие записи будут переданы ('+list(b.sources).length+')','briefing-preview-'+snapshot.folder,box);
        paragraph('Не включено в ограниченную выборку: задач '+b.projection.omitted.tasks+', поручений '+b.projection.omitted.runs+'. Максимум 12 записей каждого типа. Брифинг не охватывает весь проект.',preview);
        for(const f of list(b.sources)){const row=node('div',undefined,'stage3-home-row');briefingSource(f,row,'briefing-source-');paragraph(f.kind==='task'?'Статус: '+f.status+' · приоритет: '+f.priority+' · срок: '+due(f.dueDate):'Статус: '+f.status,row);preview.append(row)}
        const raw=briefingDetail('Точная передаваемая проекция (время фиксируется при запуске)','briefing-json-'+snapshot.folder,preview);paragraph(JSON.stringify(b.projection,null,2),raw);
      }
      const status=paragraph(working?(b.busy?.status??'Подготовка запроса…'):(b.reason||b.lastAttempt?.reason||'Запуск только по вашей команде. Затем — отдельное согласие на точный состав.'),box);status.setAttribute('role','status');status.setAttribute('aria-live','polite');
      if(briefingNoticeProject===snapshot.folder&&briefingNotice)paragraph(briefingNotice,box).setAttribute('role','alert');
      box.append(button(last?'Обновить':'Сформировать','briefing-generate',()=>formBriefing(b),{disabled:working||!b.canGenerate||typeof generateBriefing!=='function',reason:b.reason}));
      if(b.busy&&typeof cancelBriefing==='function'){const id=b.busy.runId;box.append(button('Отменить запрос','briefing-cancel',async()=>{if(cancellingBriefing===id)return;cancellingBriefing=id;draw();try{await cancelBriefing(id)}finally{cancellingBriefing=null;await refresh()}},{disabled:cancellingBriefing===id||b.busy.status==='Останавливается'}));}
      setup('Выбрать или проверить AI…','briefing-ai','provider',box);
    }
    function widgetBody(id,box) {
      const runs=scopedRuns();
      if(!available()&&!['briefing','resources'].includes(id)){paragraph('Не удалось загрузить: Core недоступен. Повторите проверку.',box);return;}
      if(id==='activity') {if(!runs.length)paragraph('Нет поручений. Создайте проект и продолжите в диалоге.',box);for(const row of runs)runLink(row,box);}
      if(id==='requests') {const pending=runs.filter(r=>r.waitingApproval?.state==='waiting_approval'&&text(r.waitingApproval.id));if(!pending.length)paragraph('Нет ожидающих запросов.',box);for(const row of pending)runLink(row,box,{request:true});}
      if(id==='queue') {
        const jobs=list(snapshot.queue?.jobs).filter(job=>job.projectId===snapshot.folder);
        if(!snapshot.queue)paragraph('Нет данных об очереди.',box);else if(!jobs.length)paragraph('Нет поручений в очереди этого проекта.',box);
        for(const job of jobs){const row=runs.find(r=>r.id===job.id);if(row){runLink({...row,status:({running:'Выполняется',waiting_resource:'Ожидает ресурса',waiting_resources:'Ожидает ресурсов',queued:'В очереди'}[job.state]??job.state)},box);}}
        paragraph('Источник: текущий снимок Core · лимит: '+(snapshot.queue?.limit??'Нет данных'),box);
      }
      if(id==='tasks') {
        const tasks=list(snapshot.tasks).filter(t=>t.projectId===snapshot.folder&&text(t.id));
        if(!Array.isArray(snapshot.tasks))paragraph('Нет данных о задачах. Поручения не подменяют отдельные задачи.',box);else if(!tasks.length)paragraph('Нет задач в этом проекте.',box);
        for(const task of tasks)box.append(button(task.title??task.id,'task-'+task.id,()=>go({route:'tasks',projectId:task.projectId,taskId:task.id})));
        setup('Открыть задачи','open-tasks','tasks',box);
      }
      if(id==='projects') {
        if(!projects().length)paragraph('Проектов пока нет.',box);
        for(const projectId of projects())box.append(button(snapshot.projectLabels?.[projectId]||projectId.split('/').filter(Boolean).at(-1)||projectId,'project-'+projectId,()=>go({route:'projects',projectId},{project:true})));
        setup('Создать проект / выбрать папку…','create-project','projects',box);
      }
      if(id==='results') {
        const results=runs.filter(r=>list(r.artifacts).some(a=>a.kind==='Artifact'&&a.creatorRunId===r.id&&a.projectId===snapshot.folder));
        if(!results.length)paragraph('Нет зарегистрированных результатов.',box);
        for(const row of results){runLink(row,box);paragraph('Открытие файла и проверка квитанции доступны в этом поручении.',box);}
      }
      if(id==='briefing') {
        briefingBody(box);
      }
      if(id==='resources') {
        const resource=available()?snapshot.resources:null;
        paragraph(resource?.text??'Нет данных о ресурсах.',box);
        paragraph('Источник: '+(text(resource?.source)||'Нет данных')+' · период: '+(text(resource?.period)||'Нет данных'),box);
      }
      if(id==='connections'){paragraph(aiLabel(),box);aiDiagnostic(box);setup('Подключить или проверить AI…','connect-ai','provider',box);}
    }
    function changeWidget(id,delta) {
      const order=saved.preferences.order, visible=order.filter(widget=>!saved.preferences.hidden.includes(widget)),at=visible.indexOf(id),other=visible[at+delta];
      if(!other)return;const from=order.indexOf(id),to=order.indexOf(other);[order[from],order[to]]=[order[to],order[from]];persist();draw();focus((delta<0?'move-up-':'move-down-')+id);
    }
    let summaryProject=null;
    function showSummary(project){summaryProject=project;showHome();mount.scrollTop=0;}
    function home() {
      const summary=summaryProject&&summaryProject===snapshot?.folder;
      const title=keyed(node('h1',summary?'Сводка · '+(snapshot.projectName||summaryProject):'Главная'),'home-title');title.tabIndex=-1;host.append(title);
      const status=node('p',coreLabel()+' · '+aiLabel(),'stage3-home-status');status.setAttribute('role','status');host.append(status);
      if(summary){
        const box=node('section',undefined,'stage3-home-widget');box.setAttribute('data-widget','briefing');
        box.append(node('h2','AI-брифинг'));briefingBody(box);host.append(box);
      }
      if(!available())coreDiagnostic(host);
      const bar=node('div',undefined,'stage3-home-actions');bar.append(button(saved.wizard.started&&!saved.wizard.completed?'Продолжить настройку':'Настроить VardoAI','open-wizard',openWizard));retry(bar);host.append(bar);
      if(!snapshot?.folder){paragraph('Следующий шаг: создайте проект или подключите AI. История и результаты появятся после реальных действий.');setup('Выбрать проект…','choose-project','projects');setup('Подключить AI…','empty-ai','provider');}
      const compose=node('section',undefined,'stage3-home-composer');compose.setAttribute('aria-label','Быстрый ввод · без запуска');
      const projectChoices=Object.fromEntries(projects().map(id=>[id,snapshot.projectLabels?.[id]||id]));if(!Object.keys(projectChoices).length)projectChoices['']='Нет проекта';
      compose.append(select('Проект','quick-project',projectChoices,selectedProject??'',async value=>{
        if(!value||value===snapshot?.folder)return;
        selectedProject=value;quickText='';
        await go({route:'projects',projectId:value},{project:true});
      }));
      const label=node('label','Что сделать?'),input=keyed(node('textarea'),'quick-prompt');input.rows=2;input.maxLength=16000;input.value=quickText;input.oninput=()=>{quickText=input.value;};label.append(input);compose.append(label);
      const continueButton=button('Продолжить в диалоге…','compose',()=>{
        // Capture user input only on explicit navigation, never persist or send it.
        quickText=input.value;
        if(!selectedProject){notice='Сначала выберите проект.';draw();return;}
        return go({route:'chat',projectId:selectedProject,draftText:quickText,focus:'prompt'});
      },{disabled:!available(),reason:!available()?'Core недоступен. Запуск и изменение черновика заблокированы.':undefined});
      compose.append(continueButton);paragraph('Откроется обычная форма. Запуск — только отдельной командой «Отправить»; существующий черновик не заменяется автоматически.',compose);host.append(compose);
      const layout=node('details');layout.open=layoutOpen;layout.ontoggle=()=>{layoutOpen=layout.open;};layout.append(node('summary','Раскладка главной'));
      layout.append(select('Шаблон','template',TEMPLATES,saved.preferences.template,applyTemplate));
      for(const id of saved.preferences.order.filter(id=>saved.preferences.hidden.includes(id)))layout.append(button('Показать: '+WIDGETS[id],'show-'+id,()=>{saved.preferences.hidden=saved.preferences.hidden.filter(item=>item!==id);layoutOpen=true;persist();draw();focus('hide-'+id);}));
      host.append(layout);
      const grid=node('div',undefined,'stage3-home-grid');
      for(const id of saved.preferences.order.filter(id=>!(summary&&id==='briefing')&&!saved.preferences.hidden.includes(id))){
        const box=node('section',undefined,'stage3-home-widget');box.setAttribute('data-widget',id);
        const header=node('div',undefined,'stage3-home-widget-heading');header.append(node('h2',WIDGETS[id]));
        const controls=node('div',undefined,'stage3-home-widget-controls');
        const up=button('↑','move-up-'+id,()=>changeWidget(id,-1)),down=button('↓','move-down-'+id,()=>changeWidget(id,1)),hide=button('Скрыть','hide-'+id,()=>{saved.preferences.hidden.push(id);layoutOpen=true;persist();draw();focus('show-'+id);});
        up.setAttribute('aria-label','Выше: '+WIDGETS[id]);down.setAttribute('aria-label','Ниже: '+WIDGETS[id]);hide.setAttribute('aria-label','Скрыть: '+WIDGETS[id]);
        controls.append(up,down,hide);header.append(controls);box.append(header);widgetBody(id,box);grid.append(box);
      }
      host.append(grid);
    }
    let layoutOpen=false;
    function draw() {
      if(dead)return;
      const active=doc.activeElement,focused=host.contains(active)?active:null;
      const bookmark=focused?{key:focused.dataset.homeKey,start:focused.selectionStart,end:focused.selectionEnd,direction:focused.selectionDirection}:null;
      const offset=mount.scrollTop;
      host.replaceChildren();host.setAttribute('data-theme',saved.preferences.theme);
      const effective=saved.preferences.theme==='system'?snapshot?.appearance?.effectiveTheme:saved.preferences.theme;
      if(effective==='light'||effective==='dark')host.setAttribute('data-effective-theme',effective);else host.removeAttribute('data-effective-theme');
      if(notice){const alert=node('p',notice,'stage3-home-notice');alert.setAttribute('role','status');host.append(alert);}
      if(saveError){const error=node('p',saveError,'stage3-home-notice');error.setAttribute('role','alert');host.append(error);}
      if(view==='home')home();else if(view==='wizard')wizard();else paragraph('Проверка состояния VardoAI…');
      if(bookmark?.key){const restored=Array.from(host.querySelectorAll('[data-home-key]')).find(el=>el.dataset.homeKey===bookmark.key);restored?.focus?.({preventScroll:true});if(restored?.tagName==='TEXTAREA'&&Number.isInteger(bookmark.start))restored.setSelectionRange?.(bookmark.start,bookmark.end,bookmark.direction);}
      if(offset!==undefined)mount.scrollTop=offset;
    }
    function openWizard() {if(dead)return;if(saved.wizard.completed)saved.wizard.step=1;saved.wizard.completed=false;saved.wizard.started=true;view='wizard';notice='';persist();draw();focus('wizard-title');}
    async function resumeWizard() {if(dead||actionBusy)return false;if(returnStep!==null)saved.wizard.step=returnStep;returnStep=null;view='wizard';saved.wizard.started=true;notice='';persist();await refresh();if(!dead)focus('wizard-title');return !dead;}
    async function finish() {
      if(dead||actionBusy)return;const ticket=++generation;actionBusy=true;checking=false;draw();
      try {
        // Rebase untouched defaults on the latest host choice, including edits
        // from the other window. Explicit pending edits remain the user's choice.
        try {const next=await getSnapshot();if(dead)return;if(ticket===generation)accept(next);}catch(error){if(ticket===generation)transportFailure(error);}
        if(dead)return;
        if(existing()&&!saved.preferences.themePending&&(failed||!Object.hasOwn(THEMES,snapshot?.appearance?.theme)))throw Error('THEME_PROFILE_UNKNOWN');
        if(typeof setTheme!=='function')throw Error('THEME_HOST_UNAVAILABLE');
        const theme=saved.preferences.theme,receipt=await setTheme(theme);
        if(dead)return;
        if(receipt?.theme!==theme)throw Error('THEME_NOT_CONFIRMED');
        saved.preferences.themePending=false;saved.wizard.completed=true;saved.wizard.started=true;view='home';notice='';persist();
      } catch(error) {if(!dead)notice=error?.message==='THEME_PROFILE_UNKNOWN'?'Не удалось подтвердить текущую тему профиля. Выберите тему явно или повторите проверку.':'Не удалось сохранить тему приложения. Повторите завершение или откройте настройки.';}
      finally {actionBusy=false;if(!dead){draw();focus(view==='home'?'home-title':'wizard-title');}}
    }
    function showHome() {if(dead)return;view='home';notice='';draw();focus('home-title');}
    function destroy() {dead=true;++generation;quickText='';snapshot=null;host.remove();}
    draw();
    return {render,refresh,openWizard,resumeWizard,showHome,showSummary,destroy};
  }
  const api={create};if(typeof module!=='undefined')module.exports=api;
  root.vardoStage3Home=api;
})(typeof window==='undefined'?globalThis:window);
