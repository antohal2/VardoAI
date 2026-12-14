/* S16 presentation only. Values and file paths never cross this interface.
 * mount(container,state,{secrets: request => Promise}) -> {update,dispose}.
 * Call update on trusted state/epoch changes, dispose on route departure.
 */
(function(root){
 'use strict';
 const mounts=new WeakMap();
 const scope=s=>JSON.stringify([s?.folder,s?.artifactEpochs??s?.epochs,s?.core?.available,s?.coreAvailable]);
 const messages={CORE_UNAVAILABLE:'Core недоступен. Снимок скрыт; действия заблокированы до проверки связи.',APPROVAL_DENIED:'Сохранение не разрешено.',CANCELLED:'Операция отменена.',STALE_SCOPE:'Область изменилась. Старый результат скрыт.',SECRETS_BUSY:'Для проекта уже открыт импорт. Завершите или отмените его.',SECRETS_EXPIRED:'Подтверждение устарело. Повторите выбор файла.',SECRETS_STALE_REVISION:'Ссылка уже изменена в другом окне. Обновите список.',SECRETS_NOT_FOUND:'Ссылка недоступна или отозвана.',MCP_CREDENTIAL_LIMIT:'Достигнут лимит 8 активных ссылок на приложение. Для безопасной замены нужен свободный слот; старая ссылка сохранена.',MCP_SECRET_BACKEND_UNAVAILABLE:'Защищённое хранилище недоступно. Открытое хранение не используется.',MCP_INVALID_CREDENTIAL_FILE:'Нужен обычный приватный файл владельца с режимом 0600, не ссылка; размер 16–4096 байт.',MCP_INVALID_CREDENTIAL:'Файл не содержит поддерживаемый Bearer-токен.',INVALID_ENDPOINT:'Поддерживается только точный numeric-loopback HTTP endpoint без query, fragment и учётных данных.',INVALID_CONNECTION:'Не поддерживается такая привязка. Нужен Bearer numeric-loopback endpoint.',SECRETS_CLIPBOARD_UNAVAILABLE:'Системное копирование ссылки недоступно.',INVALID_INPUT:'Проверьте название и параметры привязки.'};
 function mount(container,state,helpers={}){
  const previous=mounts.get(container);if(previous){previous.update(state,helpers);return previous}
  const doc=container.ownerDocument;let current=state,options=helpers,key=scope(state),generation=0,dead=false,busy=false,coreLost=false,rows=[],backend=null,pendingMutation=null;
  const el=(tag,text)=>{const e=doc.createElement(tag);if(text!==undefined)e.textContent=text;return e};
  const section=el('section');section.className='stage4-secrets';section.setAttribute('aria-label','Секреты');
  const title=el('h2','Секреты'),explanation=el('p','Значения не передаются в интерфейс. Зашифрованные ссылки действуют только до выхода из приложения. Импорт не разрешает соединение MCP или вызов инструментов.');
  const status=el('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const backendInfo=el('p');backendInfo.className='stage4-secrets-muted';
  const toolbar=el('div');toolbar.className='stage4-secrets-actions';
  function button(label,action,fn){const b=el('button',label);b.type='button';b.dataset.secretsAction=action;b.onclick=()=>run(fn,b);return b}
  const refresh=button('Обновить список','refresh',load),cancel=button('Отменить операцию','cancel',async()=>{const result=await options.secrets({operation:'cancel'});if(!result?.ok)status.textContent='Не удалось отменить операцию.'});
  // Cancellation is deliberately allowed while the initiating request awaits OS.
  cancel.onclick=()=>{if(!dead&&available()){const mine=generation;void request({operation:'cancel'}).catch(error=>{if(!dead&&mine===generation){status.textContent=messages[error.code]??'Не удалось отменить операцию.';if(error.code==='CORE_UNAVAILABLE'){coreLost=true;rows=[];draw()}}})}};
  toolbar.append(refresh,cancel);
  const form=el('form');form.className='stage4-secrets-import';
  const legend=el('h3','Импорт Bearer для MCP');
  function input(label,value,type='text'){const l=el('label',label),i=el('input');i.type=type;i.value=value;i.setAttribute('aria-label',label);l.append(i);form.append(l);return i}
  form.append(legend,el('p','Название — несекретные метаданные. Не вводите токен здесь. После подтверждения выберите отдельный приватный файл средствами macOS. Файл остаётся на диске: удаление — отдельное действие.'));
  const name=input('Название (не значение)','');name.maxLength=80;name.required=true;
  const url=input('Точный HTTP endpoint','');url.placeholder='http://127.0.0.1:порт/mcp';url.required=true;url.maxLength=2048;
  const protocolLabel=el('label','Версия протокола'),protocol=el('select');protocol.setAttribute('aria-label','Версия протокола');for(const version of ['2025-11-25','2025-06-18']){const o=el('option',version);o.value=version;protocol.append(o)}protocol.value='2025-11-25';protocolLabel.append(protocol);form.append(protocolLabel);
  const submit=el('button','Выбрать файл и импортировать');submit.type='submit';submit.dataset.secretsAction='import';form.append(submit);
  form.onsubmit=e=>{e.preventDefault();run(async()=>{const result=await request({operation:'import',name:name.value,configuration:{transport:'http',url:url.value,protocolVersion:protocol.value,allowInsecureLoopback:true,auth:{type:'bearer',credentialRef:'pending'}}});await load();name.value='';showReceipt(result.receipt)},submit)};
  const registry=el('div');registry.className='stage4-secrets-registry';registry.setAttribute('aria-label','Реестр секретов');
  section.append(title,explanation,status,backendInfo,toolbar,form,registry);container.replaceChildren(section);
  function available(){return !dead&&!coreLost&&!!current?.folder&&current?.core?.available!==false&&current?.coreAvailable!==false&&typeof options.secrets==='function'}
  function controls(){for(const e of section.querySelectorAll('button,input,select'))e.disabled=!available()||busy;cancel.disabled=!available()||!busy;section.setAttribute('aria-busy',String(busy))}
  function showReceipt(r){status.textContent=r?.outcome==='succeeded'?'Подтверждено: '+r.operation+' · квитанция '+r.id:'Операция завершена без квитанции. Обновите состояние.'}
  function cancelOwned(){if(pendingMutation){pendingMutation=null;try{Promise.resolve(options.secrets({operation:'cancel'})).catch(()=>{})}catch{}}}
  async function request(r){if(!available())throw {code:'CORE_UNAVAILABLE'};const mine=generation;if(['import','replace','revoke'].includes(r.operation))pendingMutation=r;let reply;try{reply=await options.secrets(r)}catch{throw {code:'CORE_UNAVAILABLE'}}finally{if(pendingMutation===r)pendingMutation=null}if(dead||mine!==generation)throw {code:'STALE_VIEW'};if(!reply?.ok)throw {code:reply?.code??'SECRETS_FAILED'};return reply.result}
  async function load(){const result=await request({operation:'list'});if(result.projectId!==current.folder)throw {code:'STALE_SCOPE'};rows=Array.isArray(result.entries)?result.entries:[];backend=result.backend;draw();status.textContent='Реестр обновлён. Значения не загружаются в интерфейс.'}
  function draw(){
   registry.replaceChildren(el('h3','Реестр · область текущего проекта'));
   backendInfo.textContent='OS-backed хранилище: '+(backend?.readiness??'не проверено')+'. Список не запускает системный запрос. Keychain в этой сессии проверяется только при явном импорте.';
   if(!rows.length)registry.append(el('p','Секретов в текущем проекте нет. Импортируйте отдельный приватный файл.'));
   for(const row of rows){
    const card=el('article');card.className='stage4-secrets-card';card.dataset.secretId=row.id;
    card.append(el('h4',row.name),el('p','•••••••• · '+(row.status==='active'?'Действует':'Отозван')+' · версия '+row.revision),el('p','Область: проект '+row.projectId),el('p','Привязка: Bearer · '+row.binding.url+' · '+row.binding.protocolVersion));
    if(row.status==='active'){
     card.append(el('code',row.credentialRef));const actions=el('div');actions.className='stage4-secrets-actions';
     for(const [operation,label] of [['copyReference','Копировать ссылку'],['replace','Заменить'],['revoke','Отозвать']])actions.append(button(label,operation,async()=>{const result=await request({operation,id:row.id,revision:row.revision});if(operation==='copyReference')status.textContent='Скопирована только ограниченная ссылка, не значение секрета.';else{await load();showReceipt(result.receipt)}}));
     card.append(actions);
    }else card.append(el('p','Ссылка больше не работает. Исходный файл и уже переданные данные не удалены.'));
    registry.append(card);
   }
   controls();
  }
  async function run(fn,trigger){if(busy||!available())return;const mine=generation;busy=true;status.textContent='Ожидается ответ Core / системного диалога…';controls();try{await fn()}catch(error){if(dead||mine!==generation)return;status.textContent=messages[error?.code]??'Не удалось выполнить операцию. Значения и подробности ошибки скрыты.';if(error?.code==='CORE_UNAVAILABLE')coreLost=true;if(['STALE_SCOPE','SECRETS_NOT_FOUND','SECRETS_STALE_REVISION','CORE_UNAVAILABLE'].includes(error?.code)){rows=[];draw()}}finally{if(!dead&&mine===generation){busy=false;controls();if(trigger){if(trigger.isConnected)trigger.focus();else refresh.focus()}}}}
  function clear(){cancelOwned();generation++;busy=false;rows=[];backend=null;name.value='';url.value='';draw()}
  const view={update(next,nextHelpers){if(nextHelpers)options={...options,...nextHelpers};const nextKey=scope(next);current=next;coreLost=false;if(nextKey!==key){key=nextKey;clear();status.textContent=available()?'Область изменена. Содержимое прежнего проекта скрыто.':'Core или проект недоступен. Снимок скрыт.';if(available())void run(load)}else{controls();if(!busy&&available())void run(load)}},dispose(){cancelOwned();dead=true;generation++;container.replaceChildren();mounts.delete(container)},invalidate(){coreLost=true;clear();status.textContent='Снимок скрыт. Обновите список после проверки связи с Core.'}};
  mounts.set(container,view);draw();if(available())void run(load);else status.textContent='Выберите проект и подключите Core. Секреты недоступны.';return view;
 }
 root.Stage4Secrets={mount,dispose(container){mounts.get(container)?.dispose()}};
 if(typeof module!=='undefined')module.exports=root.Stage4Secrets;
})(typeof window!=='undefined'?window:globalThis);
