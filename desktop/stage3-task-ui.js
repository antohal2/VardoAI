/* S05 project Tasks: renderer-only presentation over the existing Core contract.
 *
 * window.stage3Tasks.create({mount, getState, refresh, navigate, api=window.vardo,
 *   onInspectorOpen?, onContextChange?})
 *   => {render(state), select(taskId), createFromDraft(text, options={}),
 *       setInspectorVisible(boolean), capture(), restore(bookmark, {state?})}
 * capture/restore retain UI-only selection, filters and nested scroll across shell
 * history/redraws. Restoring never writes Core or replaces an unsaved editor.
 * onInspectorOpen asks the shell to reveal its actual S05 inspector. Visibility
 * only hides presentation; editor values and task selection remain in memory.
 * onContextChange reports the selected definition/form's exact connection and
 * current matching recipient (or null), NEVER the dialog/project default.
 *
 * mount: dedicated DOM element; this component appends one owned section.
 * getState: () => state | Promise<state>, a FRESH trusted vardo.state() snapshot.
 * refresh: async () => state | void; host refresh hook after a command or reload.
 *   Regardless of its return value, getState is read again for authoritative data.
 * navigate: async ({route:'runs',projectId,taskId,runId,checkpointId?}) => void;
 *   host opens that exact Run/checkpoint, never approves or dispatches on arrival.
 * api: taskCreate(project, {title,prompt,sourceIds,connectionId,priority,dueDate}),
 *   taskUpdate(project, {id,revision,patch}),
 *   taskStart(project, {id,revision,previousRunId}),
 *   taskCancel(project, {id,runId}), taskReview(project, {id,digest}).
 *   Review is the EXISTING native review handler. Renderer never sends accept.
 *
 * render(state): synchronous, read-only. Uses folder, tasks (Core Task views from
 * project-tasks.mjs), project.{roots,sources}, dialogState.connections; optional
 * core.available=false disables commands. No taskList/Run/model calls on render.
 * Tasks and attempts MUST carry matching projectId; attempts also match taskId.
 * select(taskId): boolean, opens the current project's inspector; no IPC/write.
 * createFromDraft(text, {projectId?,title?,sourceIds?,connectionId?,priority?,
 *   dueDate?}): boolean, opens an UNSAVED form; it never creates or starts a Task.
 *   Default project is current folder. An existing editor is never overwritten.
 *   The caller retains its original chat draft. Returns false if offline, wrong
 *   project, invalid text, busy or editing; caller must resolve that explicitly.
 *   An explicit form Save creates metadata ONLY. Start and Retry are separate.
 *
 * Start's previousRunId is pinned before dispatch (null for the first attempt).
 * Duplicate clicks are single-flight. Re-sending an ambiguous Start uses Core's
 * cursor idempotency; a new Retry is always an explicit gesture. taskCreate has
 * NO durable idempotency key in Core: an ambiguous create is locked, not retried.
 * Nothing is optimistically patched into Core state; results are read back.
 * Dates/board moves are metadata, NOT schedules or execution success. Unknown
 * external outcomes block retry; no automatic recovery/replay. No persistence,
 * provider access, OS prompts, secret access, HTML injection or GUI ownership.
 * CSS extends ui.css tokens. Named PNG references were unavailable on this Mac
 * (Resource deadlock avoided); this module does not claim visual acceptance.
 */
(function(root) {
  'use strict';
  const BOARDS={todo:'К выполнению',in_progress:'В работе',done:'Готово'};
  const PRIORITIES={low:'Низкий',normal:'Обычный',high:'Высокий',urgent:'Срочный'};
  const VIEWS={table:'Таблица',board:'Канбан',calendar:'Календарь'};
  const ACTIVE=new Set(['В очереди','Ожидает ресурс','Выполняется','Ожидает подтверждения','Останавливается']);
  const TERMINAL=new Set(['Завершено','Ошибка','Отклонено','Остановлено']);
  const array=v=>Array.isArray(v)?v:[];
  const text=v=>typeof v==='string'?v:'';
  const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
  const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
  const json=value=>JSON.stringify(value,null,2);
  const fail=code=>Object.assign(Error(code),{code});
  function localMonth(){const d=new Date();return String(d.getFullYear()).padStart(4,'0')+'-'+String(d.getMonth()+1).padStart(2,'0');}
  function create({mount,getState,refresh,navigate,api=root.vardo,onInspectorOpen=()=>{},onContextChange=()=>{}}={}) {
    if(!mount?.ownerDocument||typeof getState!=='function'||typeof refresh!=='function'||typeof navigate!=='function')throw Error('stage3Tasks requires mount, getState, refresh and navigate');
    const doc=mount.ownerDocument,host=doc.createElement('section');host.className='stage3-tasks';host.setAttribute('aria-label','Задачи проекта');mount.append(host);
    let snapshot=null,selected=null,selectedRun=null,editor=null,view='table',query='',filter='all',month=localMonth(),busy=false,offline=false,notice='',epoch=0,renderVersion=0,inspectorVisible=true;
    function el(tag,copy,className){const n=doc.createElement(tag);if(copy!==undefined)n.textContent=copy;if(className)n.className=className;return n;}
    function key(n,value){n.setAttribute('data-task-key',value);return n;}
    function available(){return !!snapshot?.folder&&Array.isArray(snapshot.tasks)&&snapshot.core?.available!==false&&!offline;}
    function tasks(){return array(snapshot?.tasks).filter(t=>t.projectId===snapshot.folder&&uuid(t.id));}
    function find(id){return tasks().find(t=>t.id===id);}
    function connection(id){return typeof id==='string'?array(snapshot?.dialogState?.connections).find(c=>c.connectionId===id&&c.enabled!==false):null;}
    function enabledSources(){return array(snapshot?.project?.sources).filter(s=>s.enabled&&array(snapshot?.project?.roots).some(r=>r.enabled&&r.folder===s.root));}
    function selectionError(v,starting=false){
      if(v.connectionId!==null&&!connection(v.connectionId)||starting&&!connection(v.connectionId))return 'TASK_CONNECTION_REQUIRED';
      if(array(v.sourceIds).some(id=>!enabledSources().some(s=>s.id===id))||starting&&(!array(v.sourceIds).length||enabledSources().find(s=>s.id===v.sourceIds[0])?.root!==snapshot.folder))return 'TASK_SOURCE_REQUIRED';
      return '';
    }
    function contextChanged(){const row=editor?.values??find(selected),route=connection(row?.connectionId);onContextChange({projectId:snapshot?.folder??null,taskId:editor?.id??selected,editing:!!editor,connectionId:row?.connectionId??null,recipient:route?{connectionId:route.connectionId,model:route.model,origin:route.origin}:null});}
    function revealInspector(){if(!inspectorVisible){inspectorVisible=true;onInspectorOpen();}}
    function setInspectorVisible(value){const visible=value===true;if(inspectorVisible===visible)return;const aside=host.querySelector('aside'),focused=aside?.contains(doc.activeElement);inspectorVisible=visible;host.dataset.inspectorVisible=String(visible);if(aside)aside.hidden=!visible;if(!visible&&focused)focus('search');}
    function attempts(t){return array(t?.attempts).filter(a=>uuid(a.runId)&&a.projectId===t.projectId&&a.taskId===t.id);}
    function latest(t){return attempts(t).at(-1);}
    function pending(t,a){const c=a?.checkpoint;return c?.state==='waiting_approval'&&c.projectId===t.projectId&&c.taskId===t.id&&c.runId===a.runId&&uuid(c.id)&&/^[a-f0-9]{64}$/.test(c.digest)&&c.preview&&typeof c.preview==='object'?c:null;}
    function blocked(t){const rows=attempts(t);return rows.some(a=>a.status==='Нужна проверка результата')?'Неизвестный исход: сначала проверьте результат запуска.':rows.some(a=>ACTIVE.has(a.status))?'У задачи уже есть активный запуск.':rows.some(a=>!TERMINAL.has(a.status))?'Исход предыдущего запуска ещё не подтверждён Core.':'';}
    function button(copy,id,fn,{disabled=false,primary=false}={}) {
      const n=key(el('button',copy,primary?'stage3-tasks-primary':''),id);n.type='button';n.disabled=disabled;
      n.onclick=async()=>{if(n.disabled||busy)return;try{return await fn();}catch{notice='Действие не выполнено. Обновите состояние Core.';draw();}};return n;
    }
    function paragraph(parent,copy,className){const n=el('p',copy,className);parent.append(n);return n;}
    function control(parent,label,id,value,{type='text',options,onChange,onInput}={}) {
      const wrap=el('label',label),n=key(el(options?'select':type==='textarea'?'textarea':'input'),id);
      if(options)for(const [v,copy] of Object.entries(options)){const option=el('option',copy);option.value=v;n.append(option);}
      else if(type!=='textarea')n.type=type;
      n.value=value??'';n.disabled=busy;wrap.append(n);parent.append(wrap);
      if(onInput)n.oninput=()=>onInput(n.value);if(onChange)n.onchange=()=>onChange(n.value);return n;
    }
    function accept(next) {
      if(!next||typeof next!=='object'||Array.isArray(next))throw fail('INVALID_STATE');
      if((snapshot?.folder??null)!==(next.folder??null)){++epoch;selected=null;selectedRun=null;editor=null;query='';filter='all';notice='';}
      snapshot=next;offline=next.core?.available===false;
      if(selected&&!find(selected)){selected=null;selectedRun=null;}
    }
    function capture(){
      return {projectId:snapshot?.folder,selected,selectedRun,view,query,filter,month,disclosures:Array.from(host.querySelectorAll('[data-task-disclosure]')).map(n=>({key:n.getAttribute('data-task-disclosure'),open:n.open===true})),scroll:[{top:host.scrollTop,left:host.scrollLeft},...Array.from(host.querySelectorAll('[data-task-scroll]')).map(n=>({key:n.getAttribute('data-task-scroll'),top:n.scrollTop,left:n.scrollLeft}))]};
    }
    function restore(b,{state=false}={}){
      if(!b||b.projectId!==snapshot?.folder)return;
      if(state&&!editor&&!busy){
        const row=find(b.selected),run=attempts(row).find(a=>a.runId===b.selectedRun)?.runId??latest(row)?.runId??null;
        const next={selected:row?.id??null,selectedRun:run,view:Object.hasOwn(VIEWS,b.view)?b.view:view,query:text(b.query),filter:b.filter==='all'||Object.hasOwn(BOARDS,b.filter)?b.filter:filter,month:/^\d{4}-(0[1-9]|1[0-2])$/.test(b.month)?b.month:month};
        const changed=Object.entries(next).some(([k,v])=>({selected,selectedRun,view,query,filter,month})[k]!==v);
        ({selected,selectedRun,view,query,filter,month}=next);if(changed)draw();
      }
      for(const disclosure of array(b.disclosures)){const n=Array.from(host.querySelectorAll('[data-task-disclosure]')).find(n=>n.getAttribute('data-task-disclosure')===disclosure.key);if(n)n.open=disclosure.open===true;}
      for(const position of array(b.scroll)){const n=position.key===undefined?host:Array.from(host.querySelectorAll('[data-task-scroll]')).find(n=>n.getAttribute('data-task-scroll')===position.key);if(n){n.scrollTop=position.top;n.scrollLeft=position.left;}}
    }
    function render(state){++renderVersion;accept(state);draw();}
    function select(id){const row=find(id);if(!row||editor||busy)return false;selected=id;selectedRun=latest(row)?.runId??null;notice='';revealInspector();draw();focus('inspector-title');return true;}
    // Explicit selection/editing must reveal its target. Passive redraw/history
    // restoration below still preserves the reader's existing scroll position.
    function focus(id){Array.from(host.querySelectorAll('[data-task-key]')).find(n=>n.dataset.taskKey===id)?.focus?.();}
    function createFromDraft(draft,options={}) {
      if(typeof draft!=='string'||!options||typeof options!=='object'||Array.isArray(options)||!available()||editor||busy||(options.projectId??snapshot.folder)!==snapshot.folder)return false;
      selected=null;selectedRun=null;editor={projectId:snapshot.folder,id:null,revision:null,unknown:false,values:{title:options.title??draft.split('\n')[0].slice(0,200),prompt:draft,sourceIds:[...array(options.sourceIds)],connectionId:options.connectionId??null,priority:options.priority??'normal',dueDate:options.dueDate??null,boardStatus:'todo'}};
      notice='';revealInspector();draw();focus('title');return true;
    }
    function edit(row){if(busy||editor||!available())return;editor={projectId:row.projectId,id:row.id,revision:row.revision,unknown:false,values:Object.fromEntries(['title','prompt','sourceIds','connectionId','priority','dueDate','boardStatus'].map(k=>[k,k==='sourceIds'?[...array(row[k])]:row[k]]))};notice='';draw();focus('title');}
    async function fresh(project,ticket) {
      const version=renderVersion,next=await getState();if(ticket!==epoch)throw fail('CONTEXT_CHANGED');
      if(version!==renderVersion)throw fail('STALE_TASK_REVISION');
      accept(next);if(next.folder!==project)throw fail('CONTEXT_CHANGED');if(!available())throw fail('CORE_UNAVAILABLE');return next;
    }
    async function syncAfter(project,ticket) {
      try{await refresh();}catch{/* Still independently read Core; refresh may be a host render hook. */}
      if(ticket!==epoch)return false;
      await fresh(project,ticket);return true;
    }
    const readable={TASK_CONNECTION_REQUIRED:'Получатель задачи не выбран или подключение недоступно. Выберите актуальное подключение явно.',TASK_SOURCE_REQUIRED:'Источник задачи не выбран или недоступен. Выберите разрешённый источник явно.',CONTEXT_CHANGED:'Контекст проекта изменился. Действие не отправлено в другой проект.',STALE_TASK_REVISION:'Задача изменена в Core. Обновите форму, прежде чем сохранять или запускать.',TASK_NOT_FOUND:'Задача больше недоступна в этом проекте.',CHECKPOINT_CHANGED:'Точный запрос уже изменён или закрыт. Решение не отправлено.',ATTEMPT_CHANGED:'Список попыток изменился. Выберите актуальный запуск и повторите действие явно.',CORE_UNAVAILABLE:'Core недоступен. Команды заблокированы до обновления состояния.'};
    // One lock covers revalidation AND dispatch, including stale DOM handlers.
    async function command({projectId,id,revision,method,request,check,verify}) {
      if(busy||!available())return null;
      const ticket=epoch;busy=true;notice='';draw();let dispatched=false,result;
      try {
        await fresh(projectId,ticket);
        const row=id?find(id):null;if(id&&!row)throw fail('TASK_NOT_FOUND');
        if(revision!==undefined&&row.revision!==revision)throw fail('STALE_TASK_REVISION');
        check?.(row);if(typeof api?.[method]!=='function')throw fail('CORE_UNAVAILABLE');
        dispatched=true;result=await api[method](projectId,request);
        if(ticket!==epoch)return null;
        if(!await syncAfter(projectId,ticket))return null;
        if(verify&&!verify(result))throw fail('READBACK_UNCONFIRMED');
        notice=method==='taskCreate'?'Задача создана. Запуск — только отдельной кнопкой.':method==='taskUpdate'?'Изменения сохранены. Агент не запускался.':method==='taskStart'?'Команда запуска принята. Фактический статус показан из Core.':method==='taskReview'?'Проверка завершена. Текущее состояние запроса — из Core.':'Команда остановки принята; уже совершённые действия не отменяются.';
        return result;
      } catch(error) {
        if(ticket!==epoch)return null;
        const code=error?.code??'';
        // A failed create transport/readback may have committed. Core has no
        // create request key: never silently resend or match by title/content.
        if(dispatched&&method==='taskCreate'&&editor&&!/^(INVALID_TASK|TASK_CONNECTION_REQUIRED|TASK_SOURCE_REQUIRED|TASK_SOURCE_UNSUPPORTED|TASK_CODEX_SELECTED_SOURCE_ONLY)/.test(code))editor.unknown=true;
        notice=readable[code]??(method==='taskCreate'&&editor?.unknown?'Исход создания неизвестен. Повтор заблокирован: обновите список и найдите созданную задачу; закрытие формы не повторяет запрос.':dispatched?'Ответ команды не подтверждён. Обновите Core; автоматического повтора нет.':'Не удалось проверить актуальное состояние Core. Команда не отправлена.');
        if(!code||code==='CORE_UNAVAILABLE')offline=true;
        if(dispatched){try{await syncAfter(projectId,ticket);}catch{/* Stale UI remains read-only. */}}
        return null;
      } finally {busy=false;draw();}
    }
    async function reload() {
      if(busy)return;const ticket=epoch,projectId=snapshot?.folder;busy=true;notice='';draw();
      try{await refresh();if(ticket!==epoch)return;const version=renderVersion,next=await getState();if(ticket!==epoch||version!==renderVersion)return;accept(next);if(next.folder===projectId&&!available())throw fail('CORE_UNAVAILABLE');notice=editor?.unknown?'Список обновлён. Исход прошлого создания не подтверждён; повтор формы остаётся заблокирован.':'';}
      catch{offline=true;notice='Core недоступен. Последний снимок не является подтверждением результата.';}finally{busy=false;draw();}
    }
    function validDefinition(v) {
      if(typeof v.title!=='string'||!v.title.trim()||v.title.length>200||v.title.includes('\0')||typeof v.prompt!=='string'||!v.prompt.trim()||v.prompt.length>16000||v.prompt.includes('\0'))return 'Название (до 200 символов) и поручение (до 16000 символов) обязательны.';
      if(!Object.hasOwn(PRIORITIES,v.priority)||!Object.hasOwn(BOARDS,v.boardStatus)||v.dueDate!==null&&!date(v.dueDate)||!Array.isArray(v.sourceIds)||v.sourceIds.length>100||!v.sourceIds.every(uuid)||new Set(v.sourceIds).size!==v.sourceIds.length||v.connectionId!==null&&typeof v.connectionId!=='string')return 'Проверьте приоритет, дату, подключение и источники.';
      return '';
    }
    async function save() {
      const form=editor;if(!form||form.unknown)return;
      const invalid=validDefinition(form.values);if(invalid){notice=invalid;draw();return;}
      const values=structuredClone(form.values),creating=!form.id;
      if(creating)delete values.boardStatus;
      const result=await command({projectId:form.projectId,id:form.id??undefined,revision:creating?undefined:form.revision,method:creating?'taskCreate':'taskUpdate',request:creating?values:{id:form.id,revision:form.revision,patch:values},check:()=>{const error=selectionError(values);if(error)throw fail(error);},verify:r=>{
        const saved=r&&find(r.id);
        return !!saved&&r.projectId===form.projectId&&(creating||saved.revision>form.revision)&&Object.entries(values).every(([field,value])=>json(saved[field])===json(value));
      }});
      if(result&&editor===form&&snapshot.folder===form.projectId){editor=null;selected=result.id;selectedRun=latest(find(selected))?.runId??null;draw();focus('inspector-title');}
    }
    async function move(row,status) {
      if(!Object.hasOwn(BOARDS,status)||status===row.boardStatus)return;
      await command({projectId:row.projectId,id:row.id,revision:row.revision,method:'taskUpdate',request:{id:row.id,revision:row.revision,patch:{boardStatus:status}},verify:()=>find(row.id)?.boardStatus===status});
    }
    async function start(row) {
      const previousRunId=latest(row)?.runId??null;
      await command({projectId:row.projectId,id:row.id,revision:row.revision,method:'taskStart',request:{id:row.id,revision:row.revision,previousRunId},check:live=>{if((latest(live)?.runId??null)!==previousRunId)throw fail('ATTEMPT_CHANGED');if(blocked(live))throw fail('ATTEMPT_CHANGED');const error=selectionError(live,true);if(error)throw fail(error);},verify:result=>{
        const live=find(row.id),a=live&&attempts(live).find(a=>a.runId===result?.runId);
        return result?.taskId===row.id&&!!a&&a.previousRunId===previousRunId&&a.taskRevision===row.revision;
      }});
    }
    async function cancel(row,a) {
      await command({projectId:row.projectId,id:row.id,method:'taskCancel',request:{id:row.id,runId:a.runId},check:live=>{if(!attempts(live).some(r=>r.runId===a.runId&&ACTIVE.has(r.status)))throw fail('ATTEMPT_CHANGED');}});
    }
    async function review(row,a,c) {
      await command({projectId:row.projectId,id:row.id,method:'taskReview',request:{id:c.id,digest:c.digest},check:live=>{const current=pending(live,attempts(live).find(r=>r.runId===a.runId));if(!current||current.id!==c.id||current.digest!==c.digest)throw fail('CHECKPOINT_CHANGED');}});
    }
    async function openRun(row,a,c) {
      if(busy||!available())return;const ticket=epoch;busy=true;draw();
      try {
        await fresh(row.projectId,ticket);const live=find(row.id),run=live&&attempts(live).find(r=>r.runId===a.runId);if(!run)throw fail('TASK_NOT_FOUND');
        if(c){const current=pending(live,run);if(!current||current.id!==c.id||current.digest!==c.digest)throw fail('CHECKPOINT_CHANGED');}
        await navigate({route:'runs',projectId:row.projectId,taskId:row.id,runId:a.runId,...(c?{checkpointId:c.id}:{})});
      } catch(error){if(ticket===epoch)notice=readable[error?.code]??'Не удалось открыть актуальный запуск. Обновите Core.';}finally{busy=false;draw();}
    }
    function visibleTasks(){return tasks().filter(t=>(filter==='all'||t.boardStatus===filter)&&(!query||text(t.title).toLocaleLowerCase().includes(query.toLocaleLowerCase())));}
    function taskLink(row){const n=button(row.title,'select-'+row.id,()=>select(row.id));n.className='stage3-tasks-link';n.setAttribute('aria-current',String(selected===row.id));n.setAttribute('data-task-id',row.id);return n;}
    const displayDue=value=>value?new Date(value+'T00:00:00Z').toLocaleDateString('ru-RU',{timeZone:'UTC'}):'Без срока';
    function metadata(parent,row){paragraph(parent,(PRIORITIES[row.priority]??'Приоритет неизвестен')+' · '+(displayDue(row.dueDate)),'stage3-tasks-meta');paragraph(parent,latest(row)?.status??'Ещё не запускалась','stage3-tasks-meta');}
    function table(parent,rows) {
      const scroll=el('div',undefined,'stage3-tasks-table-scroll'),t=el('table');scroll.setAttribute('data-task-scroll','table');t.append(el('caption','Задачи текущего проекта · статус доски не равен результату запуска'));
      const head=el('thead'),tr=el('tr');for(const name of ['Задача','На доске','Приоритет','Срок','Выполнение']){const th=el('th',name);th.setAttribute('scope','col');tr.append(th);}head.append(tr);t.append(head);
      const body=el('tbody');for(const row of rows){const r=el('tr');r.setAttribute('aria-selected',String(selected===row.id));const title=el('td');title.append(taskLink(row));r.append(title);for(const copy of [BOARDS[row.boardStatus]??'Нет данных',PRIORITIES[row.priority]??'Нет данных',displayDue(row.dueDate),latest(row)?.status??'Ещё не запускалась'])r.append(el('td',copy));body.append(r);}t.append(body);scroll.append(t);parent.append(scroll);
    }
    function board(parent,rows) {
      const grid=el('div',undefined,'stage3-tasks-board');grid.setAttribute('data-task-scroll','board');
      for(const [status,label] of Object.entries(BOARDS)){const column=key(el('section',undefined,'stage3-tasks-column'),'column-'+status);const group=rows.filter(t=>t.boardStatus===status);column.append(el('h2',label+' · '+group.length));
        if(!group.length)paragraph(column,'Нет задач','stage3-tasks-muted');
        for(const row of group){const card=el('div',undefined,'stage3-tasks-card');card.setAttribute('data-board-status',status);card.append(taskLink(row));metadata(card,row);const moveControl=control(card,'Переместить на доске','move-'+row.id,row.boardStatus,{options:BOARDS,onChange:value=>move(row,value)});moveControl.disabled=busy||!available()||!!editor;column.append(card);}grid.append(column);
      }parent.append(grid);
    }
    function calendar(parent,rows) {
      const toolbar=el('div',undefined,'stage3-tasks-calendar-toolbar');control(toolbar,'Месяц','calendar-month',month,{type:'month',onChange:value=>{if(/^\d{4}-(0[1-9]|1[0-2])$/.test(value)){month=value;draw();}}});
      function shift(delta){const d=new Date(month+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+delta);month=d.toISOString().slice(0,7);draw();}
      toolbar.append(button('Предыдущий месяц','month-back',()=>shift(-1)),button('Следующий месяц','month-next',()=>shift(1)));parent.append(toolbar);
      paragraph(parent,'Срок — дата задачи, а не расписание. Перенос даты не запускает агента.','stage3-tasks-muted');
      const grid=el('div',undefined,'stage3-tasks-calendar');grid.setAttribute('data-task-scroll','calendar');grid.setAttribute('aria-label','Сроки задач · '+month);
      for(const name of ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'])grid.append(el('div',name,'stage3-tasks-weekday'));
      const first=new Date(month+'-01T12:00:00Z');first.setUTCDate(1-(first.getUTCDay()+6)%7);
      for(let i=0;i<42;i++){const d=new Date(first);d.setUTCDate(first.getUTCDate()+i);const iso=d.toISOString().slice(0,10),day=key(el('section',undefined,'stage3-tasks-day'),'day-'+iso);day.setAttribute('data-other-month',String(!iso.startsWith(month)));day.setAttribute('aria-label',iso);const time=el('time',String(d.getUTCDate()));time.setAttribute('datetime',iso);day.append(time);for(const row of rows.filter(t=>t.dueDate===iso))day.append(taskLink(row));grid.append(day);}parent.append(grid);
      const undated=key(el('section',undefined,'stage3-tasks-undated'),'undated');undated.append(el('h2','Без срока'));for(const row of rows.filter(t=>!t.dueDate))undated.append(taskLink(row));parent.append(undated);
    }
    function form(parent) {
      const f=editor,v=f.values;parent.append(el('h2',f.id?'Изменить задачу':'Новая задача'));
      paragraph(parent,'Сохранение меняет только задачу. Доступы и запуск подтверждаются отдельно.','stage3-tasks-muted');
      control(parent,'Название','title',v.title,{onInput:value=>{v.title=value;}}).maxLength=200;
      const prompt=control(parent,'Поручение агенту','prompt',v.prompt,{type:'textarea',onInput:value=>{v.prompt=value;}});prompt.rows=7;prompt.maxLength=16000;
      control(parent,'Приоритет','priority',v.priority,{options:PRIORITIES,onChange:value=>{v.priority=value;}});
      control(parent,'Срок (не расписание)','dueDate',v.dueDate,{type:'date',onInput:value=>{v.dueDate=value||null;},onChange:value=>{v.dueDate=value||null;}});
      if(f.id)control(parent,'На доске','boardStatus',v.boardStatus,{options:BOARDS,onChange:value=>{v.boardStatus=value;}});
      const connections={'':'Не выбрано'};for(const c of array(snapshot.dialogState?.connections).filter(c=>c.enabled!==false))connections[c.connectionId]=(c.model??'Модель не указана')+' · '+(c.origin??'Origin не указан')+' · '+c.connectionId;
      if(v.connectionId&&!Object.hasOwn(connections,v.connectionId))connections[v.connectionId]='Недоступное подключение · '+v.connectionId;
      control(parent,'Получатель задачи · подключение','connectionId',v.connectionId??'',{options:connections,onChange:value=>{v.connectionId=value||null;contextChanged();}});
      const sources=el('fieldset');sources.append(el('legend','Разрешённые источники'));
      const enabled=enabledSources();
      for(const source of enabled){const label=el('label'),checkbox=key(el('input'),'source-'+source.id);checkbox.type='checkbox';checkbox.checked=v.sourceIds.includes(source.id);checkbox.disabled=busy;checkbox.onchange=()=>{v.sourceIds=checkbox.checked?[...new Set([...v.sourceIds,source.id])]:v.sourceIds.filter(id=>id!==source.id);};label.append(checkbox,el('span',source.file));sources.append(label);}
      if(!enabled.length)paragraph(sources,'Нет разрешённых источников. Задачу можно сохранить, но запуску нужны актуальные источник и подключение.');
      for(const id of v.sourceIds.filter(id=>!enabled.some(s=>s.id===id)))paragraph(sources,'Источник недоступен');
      parent.append(sources);
      if(f.id&&find(f.id)?.revision!==f.revision)paragraph(parent,'Редакция задачи изменилась в Core. Закройте форму и откройте актуальную версию.','stage3-tasks-warning');
      if(f.unknown)paragraph(parent,'Исход создания неизвестен. Проверьте список задач; эта форма больше не отправляется.','stage3-tasks-warning');
      const actions=el('div',undefined,'stage3-tasks-actions');actions.append(button(f.id?'Сохранить изменения':'Создать задачу','save',save,{primary:true,disabled:busy||!available()||f.unknown||!!f.id&&find(f.id)?.revision!==f.revision}),button(f.unknown?'Закрыть без повтора':'Отменить редактирование','discard',()=>{editor=null;notice='';draw();},{disabled:busy}));parent.append(actions);
    }
    function inspector(parent) {
      const aside=el('aside',undefined,'stage3-tasks-inspector');aside.id='stage3TaskInspector';aside.setAttribute('data-task-scroll','inspector');aside.hidden=!inspectorVisible;aside.setAttribute('aria-label','Инспектор задачи');parent.append(aside);
      if(editor){form(aside);return;}
      const row=find(selected);if(!row){aside.append(el('h2','Инспектор задачи'));paragraph(aside,'Выберите задачу, чтобы увидеть попытки, результат и точный запрос Core.','stage3-tasks-muted');return;}
      const heading=key(el('h2',row.title),'inspector-title');heading.tabIndex=-1;aside.append(heading);const exact=el('details');exact.setAttribute('data-task-disclosure','exact-'+row.id);exact.append(el('summary','Точная запись'));aside.append(exact);
      paragraph(exact,'Задача · '+row.id,'stage3-tasks-id');paragraph(exact,'Проект · '+row.projectId,'stage3-tasks-id');
      if(row.dueDate)paragraph(exact,'Срок · '+row.dueDate);if(row.connectionId)paragraph(exact,'Подключение · '+row.connectionId);
      metadata(aside,row);paragraph(aside,'На доске: '+(BOARDS[row.boardStatus]??'Нет данных')+' · редакция '+row.revision,'stage3-tasks-meta');
      aside.append(el('h3','Получатель задачи'));const recipient=connection(row.connectionId);
      aside.append(key(el('p',recipient?[recipient.model,recipient.origin].join(' · '):row.connectionId?'Подключение недоступно':'Подключение не выбрано'),'recipient'));
      aside.append(el('h3','Выбранные источники'));const selectedSources=key(el('ul'),'selected-sources');
      for(const id of array(row.sourceIds)){const source=array(snapshot.project?.sources).find(s=>s.id===id);paragraph(exact,'Источник · '+id);selectedSources.append(el('li',source?source.file+' · '+source.root+(enabledSources().some(s=>s.id===id)?'':' · недоступен'):'Источник недоступен'));}
      if(!array(row.sourceIds).length)selectedSources.append(el('li','Источники не выбраны'));aside.append(selectedSources);
      const actions=el('div',undefined,'stage3-tasks-actions'),last=latest(row),reason=blocked(row)||readable[selectionError(row,true)]||'';
      actions.append(button('Изменить','edit',()=>edit(row),{disabled:busy||!available()}),button(last?'Повторить · новый запуск':'Запустить',''+(last?'retry':'start'),()=>start(row),{primary:true,disabled:busy||!available()||!!reason}));aside.append(actions);if(reason)paragraph(aside,reason,'stage3-tasks-warning');
      aside.append(el('h3','Поручение'));paragraph(aside,row.prompt,'stage3-tasks-prompt');
      aside.append(el('h3','Попытки'));const rows=attempts(row);if(!rows.length){paragraph(aside,'Ещё не запускалась. На доске можно менять состояние независимо от выполнения.','stage3-tasks-muted');return;}
      const nav=el('div',undefined,'stage3-tasks-attempts');for(const [i,a] of rows.entries()){const b=button('Попытка '+(i+1)+' · '+a.status,'attempt-'+a.runId,()=>{selectedRun=a.runId;draw();});b.setAttribute('aria-pressed',String((selectedRun??last.runId)===a.runId));nav.append(b);}aside.append(nav);
      const a=rows.find(a=>a.runId===selectedRun)??last,c=pending(row,a);paragraph(exact,'Запуск · '+a.runId,'stage3-tasks-id');paragraph(aside,'Статус запуска: '+a.status);paragraph(aside,'Редакция задачи при запуске: '+a.taskRevision,'stage3-tasks-meta');
      aside.append(button('Открыть запуск','open-run-'+a.runId,()=>openRun(row,a,c),{disabled:busy||!available()}));
      if(ACTIVE.has(a.status))aside.append(button('Остановить запуск','cancel-'+a.runId,()=>cancel(row,a),{disabled:busy||!available()}));
      // Reading state contains no cached text. Identity includes the project,
      // Task and attempt; a request also includes its exact ID AND digest.
      const readingId=json([row.projectId,row.id,a.runId,a.taskRevision]);
      const snapshotDetails=el('details');snapshotDetails.setAttribute('data-task-disclosure','snapshot-'+readingId);
      const snapshotText=key(el('pre',json(a.snapshot??{})),'snapshot-text-'+readingId);snapshotText.tabIndex=0;snapshotText.setAttribute('aria-label','Полный снимок входа и маршрута попытки');snapshotText.setAttribute('data-task-scroll','snapshot-'+readingId);
      snapshotDetails.append(key(el('summary','Снимок входа и маршрута этой попытки'),'snapshot-toggle-'+readingId),snapshotText);aside.append(snapshotDetails);
      aside.append(el('h3','Результат попытки'));paragraph(aside,a.result||'Результат пока не зарегистрирован.','stage3-tasks-prompt');
      for(const artifact of array(a.artifacts)){const item=el('div',undefined,'stage3-tasks-artifact');paragraph(item,artifact.path??artifact.name??artifact.id??'Артефакт');if(artifact.basis)paragraph(item,artifact.basis,'stage3-tasks-meta');paragraph(item,'Открытие и проверка результата — в связанном запуске.','stage3-tasks-muted');aside.append(item);}
      if(a.status==='Нужна проверка результата')paragraph(aside,'Неизвестный исход внешнего действия — не ошибка для автоматического повтора. Сверьте результат в журнале запуска.','stage3-tasks-warning');
      if(c){const request=el('section',undefined,'stage3-tasks-checkpoint');request.setAttribute('data-checkpoint-id',c.id);request.append(el('h3','Нужно ваше решение'));paragraph(request,'Просмотр не разрешает действие. Решение относится только к этому точному запросу.');const requestId=json([row.projectId,row.id,a.runId,c.id,c.digest]),requestText=key(el('pre',json(c)),'request-text-'+requestId);requestText.tabIndex=0;requestText.setAttribute('aria-label','Полные параметры точного запроса');requestText.setAttribute('data-task-scroll','request-'+requestId);request.append(requestText);request.append(button('Проверить точное действие…','review-'+c.id,()=>review(row,a,c),{disabled:busy||!available()}));aside.append(request);}
    }
    function draw() {
      const bookmark=capture(),focused=host.contains(doc.activeElement)?doc.activeElement:null,focusedKey=focused?.getAttribute('data-task-key'),selection=focused&&typeof focused.selectionStart==='number'?[focused.selectionStart,focused.selectionEnd]:null;
      host.dataset.inspectorVisible=String(inspectorVisible);host.replaceChildren();const toolbar=el('div',undefined,'stage3-tasks-toolbar');toolbar.append(el('h1','Задачи'));const actions=el('div',undefined,'stage3-tasks-actions');actions.append(button('Обновить','refresh',reload,{disabled:busy}),button('Новая задача','new',()=>createFromDraft(''),{primary:true,disabled:busy||!available()||!!editor}));toolbar.append(actions);host.append(toolbar);
      paragraph(host,snapshot?.folder?'Проект · '+(snapshot.projectName||snapshot.folder):'Выберите проект для работы с задачами.','stage3-tasks-project');
      const status=el('p',busy?'Проверяется актуальное состояние Core…':notice,'stage3-tasks-notice');status.setAttribute('role','status');status.setAttribute('aria-live','polite');host.append(status);
      if(!available())paragraph(host,'Core или список задач недоступен. Последний снимок — только для просмотра; обновите состояние.','stage3-tasks-warning');
      const filters=el('div',undefined,'stage3-tasks-filters'),views=el('div',undefined,'stage3-tasks-views');views.setAttribute('role','group');views.setAttribute('aria-label','Вид задач');for(const [id,label] of Object.entries(VIEWS)){const b=button(label,'view-'+id,()=>{view=id;draw();});b.setAttribute('aria-pressed',String(id===view));views.append(b);}filters.append(views);
      control(filters,'Поиск по названию','search',query,{type:'search',onInput:value=>{query=value;draw();}});control(filters,'Состояние на доске','filter',filter,{options:{all:'Все задачи',...BOARDS},onChange:value=>{filter=value;draw();}});host.append(filters);
      const layout=el('div',undefined,'stage3-tasks-layout'),content=el('div',undefined,'stage3-tasks-content'),rows=visibleTasks();
      if(available()&&!tasks().length)paragraph(content,'Задач пока нет. Создайте задачу или перенесите черновик из диалога — без автоматического запуска.','stage3-tasks-empty');
      else if(!rows.length)paragraph(content,'Нет задач по выбранному фильтру.','stage3-tasks-empty');
      if(view==='table')table(content,rows);else if(view==='board')board(content,rows);else calendar(content,rows);layout.append(content);inspector(layout);host.append(layout);
      contextChanged();restore(bookmark);
      if(focusedKey){const next=Array.from(host.querySelectorAll('[data-task-key]')).find(n=>n.dataset.taskKey===focusedKey);if(next&&!next.disabled&&!next.closest?.('[hidden]')){next.focus?.({preventScroll:true});if(selection&&typeof next.setSelectionRange==='function'&&['text','search'].includes(next.type)||selection&&next?.tagName==='TEXTAREA')next.setSelectionRange?.(...selection);}}
    }
    draw();return Object.freeze({render,select,createFromDraft,setInspectorVisible,capture,restore});
  }
  root.stage3Tasks=Object.freeze({create});
})(window);
