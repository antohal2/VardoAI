// B058 S09: inert editing and explicit native-reviewed activation. No emit/tick API.
(()=>{
 'use strict';
 const labels={managed_created:'Создан управляемый документ',managed_version:'Опубликована следующая версия управляемого документа'};
 const reasons={RULE_DISABLED:'Правило выключено',DEADLINE_EXPIRED:'Срок истёк',TASK_ALREADY_ACTIVE:'Сценарий уже выполняется',STALE_EVENT_CONFIGURATION:'Настройки изменились — сохраните правило заново',STALE_TASK_REVISION:'Сценарий изменился — сохраните правило заново',STALE_SCOPE:'Разрешения или контекст изменились',SOURCE_REVOKED:'Доступ к источнику отозван',TASK_SOURCE_REQUIRED:'Источник недоступен',POLICY_DENIED:'Действие запрещено политикой',APPROVAL_DENIED:'Действие отклонено',USER_DENIED:'Пользователь отклонил действие',USER_CANCELLED:'Остановлено пользователем',CORE_RESTART_NO_REPLAY:'Приложение перезапущено — автоматический повтор запрещён',RESTART_NO_REPLAY:'Нужна проверка результата после перезапуска',CODEX_AUTH_REQUIRED:'Подписочный Codex недоступен — требуется вход',NEW_WORK_PAUSED:'Приём новых поручений приостановлен',TASK_CONNECTION_REQUIRED:'Подключение недоступно',TASK_ROUTE_CHANGED:'Подключение изменилось',EVENT_CONCURRENT_TASK_SKIP:'Сценарий уже запущен другим событием'};
 const states={pending:'Ожидает обработки',claimed:'Поручение создано',queued:'В очереди',running:'Выполняется',waiting_approval:'Ожидает отдельного согласия',succeeded:'Завершено',skipped:'Пропущено',blocked_stale:'Не выполнено: условия изменились',skipped_expired:'Пропущено: срок истёк',denied:'Отклонено',failed:'Не выполнено',cancelled:'Остановлено',needs_reconciliation:'Нужна проверка результата'};
 const reason=x=>reasons[x]||(x?'Причина указана в технических подробностях':'');
 function mount(container,initial,helpers={}){
  const doc=container.ownerDocument,api=helpers.api||window.vardo;let state=initial,project=null,view=null,history=[],draft=null,dead=false,generation=0,busy=false,message='';
  const el=(tag,text,key)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;if(key)n.dataset.eventKey=key;return n};
  const button=(text,key,fn,disabled=false)=>{const n=el('button',text,key);n.type='button';n.disabled=disabled;n.onclick=()=>{if(!dead&&container.contains(n))return fn()};return n};
  const select=(label,key,options,value,change)=>{const wrap=el('label',label),n=el('select',undefined,key);n.setAttribute('aria-label',label);for(const [id,title,disabled]of options){const o=el('option',title);o.value=id;o.disabled=!!disabled;n.append(o)}n.value=value;n.disabled=busy;n.onchange=()=>{change(n.value);draw()};wrap.append(n);return wrap};
  const sources=()=>state?.project?.sources?.filter(s=>s.enabled&&s.root===project&&state.project.roots.some(r=>r.enabled&&r.folder===s.root))??[];
  const taskOptions=()=>view?.tasks.filter(t=>t.sourceIds.length===1&&t.sourceIds[0]===draft?.sourceId&&t.connectionId===draft?.connectionId)??[];
  const blank=()=>({id:crypto.randomUUID(),revision:0,type:'managed_created',taskId:'',taskRevision:0,sourceId:'',connectionId:'',enabled:true});
  async function load(){const own=++generation,p=project;if(!p)return;try{const [s,h]=await Promise.all([api.eventStatus(p),api.eventHistory(p)]);if(dead||own!==generation||project!==p)return;view=s;history=h;draw()}catch(e){if(!dead&&own===generation){view=null;history=[];message=e.message;draw()}}}
  async function save(r){if(busy)return;const p=project;busy=true;message='';draw();try{const result=await api.eventConfigure(p,{...r});if(dead||project!==p)return;message=result.cancelled?'Включение отменено':r.enabled?'Правило сохранено и включено. Старые события не запускаются.':'Правило отключено.';if(!result.cancelled)draft=null;await load()}catch(e){if(project===p&&!dead)message=e.message}finally{if(project===p&&!dead){busy=false;draw()}}}
  function edit(r){draft={id:r.id,revision:r.revision,type:r.type,taskId:r.taskId,taskRevision:r.taskRevision,sourceId:r.pin.source.id,connectionId:r.pin.route.connectionId,enabled:true};draw()}
  function draw(){
   if(dead)return;const focused=container.contains(doc.activeElement)?doc.activeElement.dataset.eventKey:null;
   container.replaceChildren();container.className='managed-events';container.append(el('h2','События управляемых документов'),el('p','После подтверждённого создания документа или публикации следующей версии. Сохранение черновика и изменение обычного файла не запускают сценарий. События не проверяются таймером.'));
   if(!project){container.append(el('p','Выберите проект'));return}
   container.append(el('p','Проект: '+project),el('p','Сценарий S05: один разрешённый UTF-8 источник → закреплённый LM Studio (127.0.0.1) или подписочный Codex → отдельный Markdown. Документ-событие, его черновик и история не добавляются в контекст. Чтение/передача и запись требуют собственных разрешений.'));
   container.append(el('p','Срок: 4 часа от события, включая ожидание согласия. Приложение должно работать. При перезапуске не начатая доставка пропускается; существующий запуск не повторяется. Нет автоматической замены подключения.'));
   const alert=el('p',message,'message');alert.setAttribute('role','status');container.append(alert,button('Новое событийное правило','new',()=>{draft=blank();draw()},busy||!view),button('Обновить события','refresh',load,busy));
   if(draft){const form=el('section',undefined,'form');form.className='stage4-automation-card';form.append(el('h3',draft.revision?'Редактирование правила · rev '+draft.revision:'Новое правило · ещё не включено'));
    form.append(select('Тип события','type',Object.entries(labels),draft.type,v=>draft.type=v));
    form.append(select('Источник сценария','source',[['','Выберите источник'],...sources().map(s=>[s.id,s.file])],draft.sourceId,v=>{draft.sourceId=v;draft.taskId='';draft.taskRevision=0}));
    form.append(select('Подключение / получатель','connection',[['','Выберите подключение'],...(view?.connections??[]).map(c=>[c.connectionId,c.origin+' · '+c.model+(c.available?'':' · недоступно'),!c.available])],draft.connectionId,v=>{draft.connectionId=v;draft.taskId='';draft.taskRevision=0}));
    form.append(select('Сценарий S05','task',[['','Выберите сценарий'],...taskOptions().map(t=>[t.id,t.title+' · rev '+t.revision])],draft.taskId,v=>{draft.taskId=v;draft.taskRevision=taskOptions().find(t=>t.id===v)?.revision??0}));
    const task=view?.tasks.find(t=>t.id===draft.taskId),route=view?.connections.find(c=>c.connectionId===draft.connectionId);
    if(task)form.append(el('pre','Условия: '+labels[draft.type]+' в этом проекте после включения\nПоручение: '+task.prompt+'\nПолучатель: '+route?.origin+' / '+route?.model+'\nПоследствия: новый запуск, разрешённое чтение только выбранного источника, отдельная запись Markdown. Не изменяет документ-событие.'));
    else form.append(el('p','Создайте задачу в S05 с выбранным подключением и ровно этим источником. Дата задачи здесь не является таймером.'));
    const actions=el('div');actions.className='managed-event-actions';actions.append(button('Сохранить и включить…','save',()=>save(draft),busy||!task||!route?.available),button('Отменить редактирование','cancel-edit',()=>{draft=null;draw()},busy));form.append(actions);container.append(form);
   }
   for(const r of view?.rules??[]){const card=el('section');card.className='stage4-automation-card';card.dataset.eventRule=r.id;
    card.append(el('h3',labels[r.type]),el('p',(r.enabled?'Включено':'Выключено')+' · '+(reason(r.reason)||'Ожидает новое событие')),el('pre','Источник: '+r.pin.source.file+'\nПолучатель: '+r.pin.route.origin+' / '+r.pin.route.model+'\nПоручение: '+r.pin.prompt));
    const details=el('details');details.append(el('summary','Идентификаторы и ревизии'),el('pre','Правило: '+r.id+' · rev '+r.revision+'\nСценарий: '+r.taskId+' · rev '+r.taskRevision+'\nКод: '+r.reason));card.append(details);
    card.append(button('Изменить правило','edit:'+r.id,()=>edit(r),busy),button('Отключить правило','disable:'+r.id,()=>save({id:r.id,revision:r.revision,type:r.type,taskId:r.taskId,taskRevision:r.taskRevision,sourceId:r.pin.source.id,connectionId:r.pin.route.connectionId,enabled:false}),busy||!r.enabled));container.append(card);
   }
   container.append(el('h3','История событийных правил'));
   if(!history.length)container.append(el('p','Новых подходящих событий нет. Просмотр и включение не запускают работу.'));
   for(const r of history){const card=el('article');card.className='stage4-automation-card';card.dataset.eventDelivery=r.id;
    card.append(el('h4',labels[r.type]),el('p',(states[r.state]||'Состояние требует проверки')+(r.reason?' · '+reason(r.reason):'')),el('p','Событие: '+new Date(r.created).toLocaleString('ru-RU')+' · срок до '+new Date(r.created+14400000).toLocaleString('ru-RU')),el('p',r.runId?'Связанное поручение сохранено в истории.':'Поручение не создано.'));
    const details=el('details');details.append(el('summary','Квитанция и технические подробности'),el('pre','Квитанция: '+r.receiptId+'\nДокумент: '+r.documentId+' · версия '+r.versionId+'\nПравило: '+r.ruleId+' · rev '+r.ruleRevision+'\nСостояние: '+r.state+' · '+(r.reason||'—')+'\nЗапуск: '+(r.runId||'не создан')+'\nРезультат: '+(r.result||'—')));card.append(details);
    if(r.runId)card.append(button('Открыть запуск','run:'+r.id,async()=>{const p=project;try{await helpers.openRun?.({projectId:p,runId:r.runId})}catch(e){if(project===p){message=e.message;draw()}}},!helpers.openRun));container.append(card);
   }
   if(focused)container.querySelector('[data-event-key="'+focused.replace(/"/g,'')+'"]')?.focus();
  }
  function update(s){state=s;if(project!==s?.folder){project=s?.folder??null;++generation;view=null;history=[];draft=null;busy=false;message=''}draw();void load()}
  update(initial);return {update,destroy(){dead=true;++generation;container.replaceChildren()}};
 }
 window.ManagedEvents=Object.freeze({mount});
})();
