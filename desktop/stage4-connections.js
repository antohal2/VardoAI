/* Renderer projection. No transport, window.vardo, credentials or implicit probe. */
(function(root){
  'use strict';
  const views=new WeakMap();
  const labels={not_checked:'Не проверено',not_configured:'Не настроено',checking:'Проверяется…',no_model:'Нет модели',auth_required:'Нужен вход',unavailable:'Нет связи',no_adapter:'Нет адаптера',unverified:'Сессия подтверждена; выполнение не проверено',ready:'Готово'};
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
      const section=el('section');section.className='stage4-connections';section.setAttribute('aria-label','Подключения AI');
      section.append(el('h2','Подключения AI'));container.replaceChildren(section);
      if(!s?.folder||s?.core?.available===false){section.append(el('p',s?.folder?'Core недоступен.':'Выберите проект.'));return;}
      const v=s.connectionsHub;
      if(!v||v.projectId!==s.folder||!Array.isArray(v.profiles)||!v.key){section.append(el('p','Нет подтверждённого снимка подключений Core.'));return;}
      const ds=v.profiles,primary=ds.find(x=>x.connectionId===v.defaultId),reserve=ds.find(x=>x.connectionId===v.reserveId&&x.connectionId!==v.defaultId);
      const caption=c=>c?.name||c?.model||'не выбран';
      section.append(el('p',`Для новых диалогов: ${caption(primary)}. Резерв: ${caption(reserve)}. ${primary?.kind==='lmstudio'?'Приоритет у локальной модели. ':''}При ошибке смены адресата и повторной отправки нет.`));
      section.append(el('p','Только локально: '+(v.localOnly?'включено':'выключено')+'. Настройка профиля не даёт разрешения передавать файлы или память.'));
      if(h.navigate)section.append(button('Правила и история передач','privacy',()=>nav('privacy')),button('Перейти в чат','chat',()=>nav('chat')));
      const feedback=el('p',message);feedback.setAttribute('role','status');section.append(feedback);
      const actionable=typeof h.api?.connectionsHub==='function'&&typeof h.refresh==='function';
      for(const [kind,title,control] of [['lmstudio','LM Studio','localModel'],['codex-subscription','Codex по подписке','codexConnection']]){
        const group=el('section');group.append(el('h3',title));section.append(group);
        group.append(el('p',kind==='lmstudio'?'Обработка на этом Mac · локальный HTTP endpoint, без учётных данных renderer.':'Обработка у OpenAI · подписочный вход через штатный host. Не API-ключ.'));
        if(typeof h.openLegacy==='function')group.append(button('Открыть настройку '+title,'setup-'+kind,()=>h.openLegacy(control)));
        const items=ds.filter(c=>c.kind===kind);if(!items.length){group.append(el('p','Не настроено · нет сохранённого профиля.'));continue;}
        for(const c of items){
          const id=c.connectionId,card=el('article');group.append(card);const key=a=>a+'-'+id;
          const r=checks.get(id),checking=pending?.operation==='probe'&&pending.connectionId===id;
          card.append(el('h4',caption(c)),el('p',[c.model,c.origin,id].join(' · ')));
          const active=id===v.activeConnectionId,byDefault=id===v.defaultId;
          card.append(el('p',[active&&'Текущий диалог',byDefault&&'По умолчанию',reserve?.connectionId===id&&'Резерв'].filter(Boolean).join(' · ')||'Сохранённый профиль'));
          const observed=s.aiStatus?.projectId===s.folder&&s.aiStatus.connectionId===id&&s.aiStatus.origin===c.origin&&s.aiStatus.model===c.model?s.aiStatus:null;
          const known=kind==='codex-subscription'&&s.codexStatus?(s.codexStatus.available!==true?'no_adapter':s.codexStatus.authenticated!==true?'auth_required':r?.state??'unverified'):r?.state??(kind==='lmstudio'?observed?.state:null)??'not_checked';
          const status=el('p',(labels[checking?'checking':known]??'Не проверено')+(known==='ready'&&kind==='lmstudio'?' · модель есть в каталоге; генерация ответа не проверялась':''));status.setAttribute('role','status');card.append(status);
          if(r){card.append(el('p','Проверка: '+new Date(r.checkedAt).toLocaleString('ru-RU')));if(r.method==='catalogue'){card.append(el('p','Время проверки каталога: '+r.latencyMs+' мс'));if(r.models)card.append(el('p','Модели в ответе: '+(r.models.join(', ')||'нет')));}if(r.completed)card.append(el('p','Core зарегистрировал завершение модели · Run '+r.completed.run));}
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
