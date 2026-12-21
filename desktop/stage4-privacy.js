// Presentation only; no model, file, clipboard, HTML interpolation or ambient project selection.
(function(root){
 'use strict';const mounts=new WeakMap();
 const names={all:'Все получатели',lmstudio:'LM Studio','codex-subscription':'Подписочный Codex'};
 const errors={STALE_SCOPE:'Область изменилась. Обновите журнал.',STALE_PREVIEW:'Состав или правило изменились. Нужен новый предпросмотр.',EXPIRED:'Срок подтверждения истёк.',DENIED:'Действие отклонено.',FILE_EXISTS:'Файл уже существует и не был перезаписан.',EXPORT_UNAVAILABLE:'Не удалось создать файл.',NO_PREVIEW:'Предпросмотр уже закрыт или использован.',DATABASE_ERROR:'Ошибка локальной базы.'};
 const key=s=>JSON.stringify([s?.folder,s?.artifactEpochs??s?.epochs,s?.core?.available,s?.coreAvailable]);
 function mount(container,state,helpers){
  const old=mounts.get(container);if(old){old.update(state,helpers);return old}
  const doc=container.ownerDocument,el=(tag,text)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;return n};
  let current=state,h=helpers,scope='all',data=null,pageAfter=null,preview=null,gen=0,busy=false,dead=false,notice='';
  const section=el('section');section.className='stage4-privacy';section.setAttribute('aria-label','Конфиденциальность');container.replaceChildren(section);
  const title=el('h2','Конфиденциальность'),description=el('p','История содержит только подтверждённые Core ответы модели: запрос инструмента или завершение. Это не число отправок и не копия запроса. Для попытки без ответа факт передачи неизвестен.'),policyArea=el('div'),tools=el('div'),history=el('ol'),review=el('div'),status=el('p'),limits=el('p'),summary=el('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  function button(label,fn){const n=el('button',label);n.type='button';n.onclick=()=>{if(!dead&&!busy&&n.isConnected&&!n.disabled)fn()};return n}
  function dropdown(label,entries){const wrap=el('label',label+' '),s=el('select');s.setAttribute('aria-label',label);for(const [v,t] of entries){const opt=el('option',t);opt.value=v;s.append(opt)}wrap.append(s);return [wrap,s]}
  const localLabel=el('label'),local=el('input');local.type='checkbox';local.setAttribute('aria-label','Только локально');localLabel.append(local,el('span',' Только локально'));
  const [dayLabel,days]=dropdown('Хранить журнал',[['0','До явного удаления'],['7','7 дней'],['30','30 дней'],['90','90 дней']]);
  const [scopeLabel,scopeSelect]=dropdown('Получатель',Object.entries(names));scopeSelect.value=scope;
  const reload=button('Обновить журнал',()=>load()),exp=button('Предпросмотр экспорта',()=>act({operation:'previewExport',scope,view:data.view})),del=button('Предпросмотр удаления',()=>act({operation:'previewDelete',scope,view:data.view}));
  local.onchange=()=>{if(data&&!busy&&!dead)act({operation:'policy',view:data.view,revision:data.policy.revision,localOnly:local.checked,days:data.policy.days})};
  days.onchange=()=>{if(data&&!busy&&!dead)act({operation:'policy',view:data.view,revision:data.policy.revision,localOnly:data.policy.localOnly,days:Number(days.value)})};
  scopeSelect.onchange=()=>{if(dead||busy)return;scope=scopeSelect.value;preview=null;notice='';cancel();load()};
  const older=button('Показать более ранние факты',()=>load(data.next));
  policyArea.append(localLabel,dayLabel);tools.append(scopeLabel,reload,exp,del);section.append(title,description,policyArea,tools,summary,history,older,limits,review,status);
  function available(){return current?.folder&&current?.core?.available!==false&&current?.coreAvailable!==false&&typeof h?.privacy==='function'}
  function cancel(){try{Promise.resolve(h?.privacy?.({operation:'cancel'})).catch(()=>{})}catch{}}
  function paint(){const disabled=busy||!data||!available();for(const n of [local,days,exp,del])n.disabled=disabled;reload.disabled=busy||!available();scopeSelect.disabled=busy||!available();
   older.hidden=!data?.next;older.disabled=disabled||!data?.next||!!preview;local.checked=data?.policy?.localOnly===true;days.value=String(data?.policy?.days??0);limits.textContent=data?.limitations??'';history.replaceChildren();review.replaceChildren();
   summary.textContent=data?(data.total?'Показано '+data.rows.length+' из '+data.total+' фактов.':'Для этой области подтверждённых фактов нет.'):'Журнал не загружен.';
   for(const r of data?.rows??[]){history.append(el('li',new Date(r.at).toLocaleString('ru-RU')+' · '+names[r.recipient]+' · '+(r.fact==='provider_completed'?'Завершение модели':'Запрос инструмента')+' · запуск '+r.run+' / '+r.seq))}
   if(preview){const isExport=preview.operation==='previewExport',item=preview,t=el('h3',isExport?'Состав экспорта':'Состав удаления');review.append(t);
    for(const m of item.members)review.append(el('p',m.label+': '+m.count+' · '+m.fields.join(', ')));
    for(const [recipient,count] of Object.entries(item.recipients??{}))review.append(el('p',names[recipient]+': '+count));
    review.append(el('p','Область: '+names[item.scope]+'. '+(isExport?'Новый локальный файл: '+item.destination:'Удаляются только строки в текущем проекте.')),el('p',item.limitations));
    const go=button(isExport?'Сохранить экспорт':'Подтвердить точное удаление',()=>{if(preview===item)act({operation:'execute',ticket:item.ticket})});go.disabled=disabled||(!isExport&&!item.count);
    const back=button('Закрыть предпросмотр',()=>{preview=null;notice='Операция не выполнена.';cancel();load().then(()=>{if(!dead)(isExport?exp:del).focus()})});review.append(go,back)
   }status.textContent=busy?'Обработка…':notice;
  }
  async function load(after=null){const g=++gen;busy=true;paint();if(!available()){busy=false;data=null;preview=null;notice=current?.folder?'Core недоступен.':'Выберите проект.';paint();return}
   try{const a=await h.privacy(after&&data?{operation:'older',scope,view:data.view,after}:{operation:'list',scope});if(dead||g!==gen)return;if(!a?.ok||a.result?.projectId!==current.folder)throw Error();data=a.result;pageAfter=after}
   catch{if(dead||g!==gen)return;data=null;preview=null;notice='Не удалось проверить журнал. Предыдущий снимок скрыт.'}finally{if(!dead&&g===gen){busy=false;paint()}}
  }
  async function act(req){if(dead||busy||!data)return;const g=++gen,source=preview?.operation;busy=true;preview=null;paint();try{const a=await h.privacy(req);if(dead||g!==gen)return;
   if(!a?.ok){notice=a?.outcome==='unknown'?'Результат записи неизвестен. Проверьте файл, не повторяйте автоматически: '+a.destination:(a?.code==='PRIVACY_CLOSE_ACTIVE_CONSUMERS'?'Сначала завершите внешние поручения и отключите их потребителей. Режим не изменён.':errors[a?.code]??'Действие не выполнено.')+(a?.removed===0?' Удалено: 0.':'');}
   else if(req.operation.startsWith('preview')){preview=a.result;notice='Предпросмотр готов. Ничего не записано и не удалено.';busy=false;paint();review.querySelector('button')?.focus();return}
   else if(req.operation==='policy')notice='Правило сохранено. Удалено по сроку: '+a.result.removed+'.';
   else notice=source==='previewExport'?'Записано строк: '+a.result.exported+' · '+a.result.bytes+' байт · '+a.result.destination:'Удалено строк: '+a.result.removed+'. Осталось в области: '+a.result.remaining+'.';
   await load();if(!dead&&req.operation==='execute')(source==='previewExport'?exp:del).focus();
   }catch{if(dead||g!==gen)return;data=null;preview=null;busy=false;notice='Нет ответа Core. Исход действия неизвестен. Обновите журнал, не повторяйте автоматически.';paint()}}
  const api={update(next,opts){if(dead)return;const changed=key(next)!==key(current);current=next;h=opts??h;if(changed){cancel();data=null;pageAfter=null;preview=null;notice='';scope='all';scopeSelect.value=scope;load()}else if(!busy&&!preview)load(pageAfter)},dispose(){if(dead)return;dead=true;++gen;cancel();data=null;preview=null;container.replaceChildren();mounts.delete(container)}};
  mounts.set(container,api);load();return api;
 }
 root.Stage4Privacy={mount,dispose(container){mounts.get(container)?.dispose()}};
})(window);
