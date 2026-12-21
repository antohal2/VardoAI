/* Renderer projection. No transport, window.vardo, credentials or implicit probe. */
(function(root){
  'use strict';
  const views=new WeakMap();
  const labels={not_checked:'Не проверено',not_configured:'Не настроено',checking:'Проверяется…',no_model:'Нет модели',auth_required:'Нужен вход',unavailable:'Нет связи',no_adapter:'Нет адаптера',unverified:'Вход подтверждён; проверка входа не отправляет поручение',ready:'Готово'};
  const failures={STALE_PROJECT:'Проект изменился.',STALE_CONNECTION_VIEW:'Состояние изменилось. Проверьте текущий профиль.',DENIED:'Изменение отменено.',PRIVACY_LOCAL_ONLY:'Правило «Только локально» запрещает внешний маршрут.',INVALID_PROFILE_NAME:'Название не должно содержать управляющих символов.'};
  function dispose(container){views.get(container)?.dispose();}
  function mount(container,state,helpers={}){
    const prior=views.get(container);if(prior){prior.update(state,helpers);return prior;}
    const doc=container.ownerDocument;let s,h,dead=false,generation=0,pending=null,message='',viewKey=null;
    const checks=new Map(),names=new Map();
    const el=(tag,text)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
    function current(){if(dead||typeof h?.getState!=='function')return false;const live=h.getState();return s.folder&&s.core?.available!==false&&live?.core?.available!==false&&live?.folder===s.folder&&live?.connectionsHub?.key===viewKey;}
    function button(text,key,fn,disabled=false){const n=el('button',text),ticket=generation;n.type='button';n.id='stage4Connections-'+key;n.setAttribute('data-connection-key',key);n.disabled=disabled;if(pending)n.setAttribute('aria-disabled','true');n.onclick=async()=>{if(n.disabled||pending||ticket!==generation||!current())return;try{await fn();}catch(e){if(ticket===generation&&current()){message=Object.entries(failures).find(([code])=>String(e?.message).includes(code))?.[1]??'Действие не завершено. Проверьте состояние Core.';draw();}}};return n;}
    function nav(route){return h.navigate({route,projectId:s.folder});}
    async function act(operation,c,extra={}){
      if(!current()||pending)return;const ticket=generation,key=viewKey,projectId=s.folder,connectionId=c.connectionId;
      pending={operation,connectionId};message='';draw();
      try{
        if(operation==='dialog'){await h.flushDraft();if(!current()||generation!==ticket)return;}
        const out=await h.api.connectionsHub({operation,projectId,connectionId,key,...extra});
        if(!current()||ticket!==generation)return;
        if(operation==='probe'){
          if(out?.key!==key||out.connectionId!==connectionId||out.projectId!==projectId)throw Error('STALE_CONNECTION_VIEW');checks.set(connectionId,out);
        }else{if(out?.projectId!==projectId)throw Error('STALE_PROJECT');names.delete(connectionId);await h.refresh();}
      }catch(e){if(!dead&&ticket===generation&&current())message=Object.entries(failures).find(([code])=>String(e?.message).includes(code))?.[1]??'Действие не завершено. Проверьте профиль и состояние Core.';}
      finally{if(!dead&&generation===ticket){pending=null;if(current())draw();}}
    }
    function draw(){
      const focus=container.contains(doc.activeElement)?doc.activeElement:null,k=focus?.getAttribute('data-connection-key'),selection=focus?.selectionStart;
      const expanded=new Set([...container.querySelectorAll('details[data-ai-observation-details]')].filter(n=>n.open).map(n=>n.getAttribute('data-ai-observation-details')));
      const section=el('section');section.className='stage4-connections';section.setAttribute('aria-label','Подключения AI');
      section.append(el('h2','Подключения AI'));container.replaceChildren(section);
      if(!s?.folder||s?.core?.available===false){section.append(el('p',s?.folder?'Core недоступен.':'Выберите проект.'));return;}
      const v=s.connectionsHub;
      if(!v||v.projectId!==s.folder||!Array.isArray(v.profiles)||!v.key){section.append(el('p','Нет подтверждённого снимка подключений Core.'));return;}
      const ds=v.profiles,primary=ds.find(x=>x.connectionId===v.defaultId),reserve=ds.find(x=>x.connectionId===v.reserveId&&x.connectionId!==v.defaultId);
      const caption=c=>c?.name||c?.model||'не выбран';
      section.append(el('p',`Для новых диалогов: ${caption(primary)}. Резерв: ${caption(reserve)}. ${primary?.kind==='lmstudio'?'Приоритет у локальной модели. ':''}При ошибке смены адресата и повторной отправки нет.`));
      section.append(el('p','Только локально: '+(v.localOnly?'включено':'выключено')+'. Настройка профиля не даёт разрешения передавать файлы или память.'));
      section.append(el('p','Измерения ниже: только обычный диалог → выбранный UTF-8 файл → встроенные инструменты → новый Markdown. Без памяти, цитат, редакций, расширений, расписаний и событий. Последний финальный обмен, не весь запуск.'));
      if(h.navigate)section.append(button('Правила и история передач','privacy',()=>nav('privacy')),button('Перейти в чат','chat',()=>nav('chat')));
      const feedback=el('p',message);feedback.setAttribute('role','status');section.append(feedback);
      const actionable=typeof h.api?.connectionsHub==='function'&&typeof h.refresh==='function';
      for(const [kind,title,control] of [['lmstudio','LM Studio','localModel'],['codex-subscription','Codex по подписке','codexConnection']]){
        const group=el('section');group.append(el('h3',title));section.append(group);
        group.append(el('p',kind==='lmstudio'?'Обработка на этом Mac · локальный HTTP endpoint, без учётных данных renderer.':'Обработка у OpenAI · подписочный вход через штатное приложение. Не API-ключ.'));
        if(typeof h.openLegacy==='function')group.append(button('Открыть настройку '+title,'setup-'+kind,()=>h.openLegacy(control)));
        const items=ds.filter(c=>c.kind===kind);if(!items.length){group.append(el('p','Не настроено · нет сохранённого профиля.'));continue;}
        for(const c of items){
          const id=c.connectionId,card=el('article');group.append(card);const key=a=>a+'-'+id;
          card.setAttribute('data-ai-connection-id',id);card.setAttribute('data-ai-project-id',v.projectId);
          const r=checks.get(id),checking=pending?.operation==='probe'&&pending.connectionId===id;
          card.append(el('h4',caption(c)),el('p',[c.model,c.origin].join(' · ')));
          const info=el('details');info.append(el('summary','Подробности проверки и измерения'),el('p','Подключение: '+id));
          const active=id===v.activeConnectionId,byDefault=id===v.defaultId;
          card.append(el('p',[active&&'Текущий диалог',byDefault&&'По умолчанию',reserve?.connectionId===id&&'Резерв'].filter(Boolean).join(' · ')||'Сохранённый профиль'));
          const observed=s.aiStatus?.projectId===s.folder&&s.aiStatus.connectionId===id&&s.aiStatus.origin===c.origin&&s.aiStatus.model===c.model?s.aiStatus:null;
          const known=kind==='codex-subscription'&&s.codexStatus?(s.codexStatus.available!==true?'no_adapter':s.codexStatus.authenticated!==true?'auth_required':r?.state??'unverified'):r?.state??(kind==='lmstudio'?observed?.state:null)??'not_checked';
          const status=el('p',checking?'Состояние подключения: проверяется…':known==='ready'&&kind==='lmstudio'?(r?'Проверка каталога: модель найдена. Эта проверка не запускает генерацию.':'Состояние подключения: модель была найдена в каталоге. Проверка каталога не запускает генерацию.'):known==='ready'&&kind==='codex-subscription'?'Состояние подписочной сессии: подтверждена; есть ранее завершённое обращение. Это не проверка ответа сейчас.':'Состояние подключения: '+(labels[known]??'Не проверено'));status.setAttribute('role','status');card.append(status);
          if(r){card.append(el('p','Проверка: '+new Date(r.checkedAt).toLocaleString('ru-RU')));if(r.method==='catalogue'){card.append(el('p','Время проверки каталога: '+r.latencyMs+' мс'));if(r.models)card.append(el('p','Модели в ответе: '+(r.models.join(', ')||'нет')));}if(r.completed)card.append(el('p','Core зарегистрировал завершение модели · запуск '+r.completed.run));}
          else if(kind==='lmstudio'){card.append(el('p','Проверка каталога: '+(observed?.checkedAt?new Date(observed.checkedAt).toLocaleString('ru-RU'):'нет данных в этом контексте')));card.append(el('p','Время проверки каталога: '+(Number.isFinite(observed?.catalogueLatencyMs)?observed.catalogueLatencyMs+' мс':'нет данных')));}
          const observation=el('section');observation.setAttribute('data-ai-observation',id);card.append(observation);
          observation.append(el('h4','Последнее подтверждённое обращение'));
          const o=c.observation,valid=o&&o.projectId===v.projectId&&o.connectionId===id&&o.model===c.model&&o.origin===c.origin&&o.kind===kind&&Number.isFinite(o.durationMs)&&o.durationMs>=0;
          observation.setAttribute('data-observation-state',valid?'confirmed':'empty');
          if(valid){
            observation.setAttribute('data-observation-run-id',o.runId);
            const duration=el('p','Длительность финального обмена: '+o.durationMs.toLocaleString('ru-RU',{maximumFractionDigits:3})+' мс');duration.setAttribute('data-ai-duration-ms',String(o.durationMs));observation.append(duration);
            const when=el('p','Ответ получен: '+new Date(o.completedAt).toLocaleString('ru-RU'));when.setAttribute('data-ai-completed-at',String(o.completedAt));observation.append(when,el('p','Модель: '+o.model));
            const details=el('details'),summary=el('summary','Сопоставить с поручением'),identity=JSON.stringify([v.projectId,id,o.runId]);details.setAttribute('data-ai-observation-details',identity);details.open=expanded.has(identity);summary.setAttribute('data-connection-key',key('observation-'+o.runId));details.append(summary,el('p','Run: '+o.runId),el('p','Подключение: '+id));if(o.callbackId)details.append(el('p','Последний callback: '+o.callbackId));observation.append(details);
          }else observation.append(el('p','Нет завершённого измерения в этом запуске приложения.'));
          observation.append(info);info.append(el('p',kind==='lmstudio'?'Граница: отправка последнего POST без инструментов → полное чтение тела ответа HTTP. Локальные монотонные часы приложения.':'Граница Codex: начало ожидания после отправки последнего результата инструмента и регистрации доставки → чтение turn_complete. Локальные монотонные часы приложения; не весь подписочный turn.'));
          info.append(el('p','Только память этого запуска: очищается при выходе. Показан последний успешный результат, не текущая доступность. Ошибки его не обновляют. Очередь приложения, согласия, чтение/запись файлов и паузы инструментов не входят. Сеть и работа протокола входят; ожидание у провайдера отдельно не известно. Это не точное время инференса или процессора модели.'));
          const label=el('label','Название профиля '),input=el('input');input.type='text';input.maxLength=80;input.value=names.get(id)??c.name;input.setAttribute('data-connection-key',key('name'));input.oninput=()=>{if(current())names.set(id,input.value);};label.append(input);card.append(label);
          card.append(button('Сохранить название',key('rename'),()=>act('rename',c,{name:input.value}),!actionable),button(kind==='lmstudio'?'Проверить каталог':'Проверить подписочную сессию',key('probe'),()=>act('probe',c),!actionable));
          if(!byDefault)card.append(button(kind==='lmstudio'?'Предпочитать локально для новых диалогов…':'Назначить для новых диалогов…',key('default'),()=>act('default',c),!actionable||(v.localOnly&&kind==='codex-subscription')));
          if(!byDefault||v.reserveId===id){const isReserve=v.reserveId===id;card.append(button(isReserve?'Снять резерв':'Сохранить как ручной резерв',key('reserve'),()=>act(isReserve?'clearReserve':'reserve',c),!actionable));}
          card.append(button('Новый пустой диалог с этим адресатом…',key('dialog'),()=>act('dialog',c),!actionable||typeof h.flushDraft!=='function'||(v.localOnly&&kind==='codex-subscription')));
        }
      }
      if(ds.some(c=>c.kind==='unsupported'))section.append(el('p','Есть профиль с неподдерживаемым маршрутом. Отправка через него недоступна.'));
      if(k){const next=[...section.querySelectorAll('[data-connection-key]')].find(n=>n.getAttribute('data-connection-key')===k);if(next&&!next.disabled){next.focus();if(typeof selection==='number')next.setSelectionRange?.(selection,selection);}}
    }
    const view={update(next,newHelpers){if(dead)return;s=next??{};h=newHelpers??h;const key=s.core?.available!==false&&s.connectionsHub?.projectId===s.folder?s.connectionsHub?.key:null;if(key!==viewKey){generation++;pending=null;message='';names.clear();checks.clear();viewKey=key;}draw();},dispose(){if(dead)return;dead=true;generation++;checks.clear();names.clear();s={};h={};container.replaceChildren();views.delete(container);}};
    views.set(container,view);view.update(state,helpers);return view;
  }
  root.Stage4Connections=Object.freeze({mount,dispose});
})(window);
