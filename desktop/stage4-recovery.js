// Local renderer, no node, window.vardo, URLs, paths or HTML from the bridge.
(() => {
 'use strict';
 const mounted=new WeakMap();
 const reasons={CHECKSUM_MISMATCH:'Контрольная сумма базы не совпала.',MANIFEST_CHANGED:'Манифест изменён.',INCOMPATIBLE_VERSION:'Версия схемы несовместима с работающим Core.',INCOMPATIBLE_SCHEMA:'Структура базы или журнал миграций отличаются.',INTEGRITY_FAILED:'Нарушена целостность базы или связей.',UNEXPECTED_MEMBERS:'Обнаружен неожиданный файл, WAL или журнал.',UNSAFE_MEMBER:'Небезопасный файл в копии.',UNSAFE_DIRECTORY:'Небезопасный каталог копий.',STALE_SCOPE:'Контекст или права изменились.',STALE_PREVIEW:'Предпросмотр устарел.',INVALID_HISTORY_LIMIT:'Недопустимый лимит истории.',BACKUP_MISSING:'Копия больше недоступна.',RECOVERY_BUSY:'Операция ещё не завершена.'};
 const show=n=>n===null?'по умолчанию (50), строка отсутствует':String(n);
 function dispose(container){mounted.get(container)?.()}
 function mount(container,state,helpers){
  dispose(container);const host=helpers?.recovery;let alive=true,busy=false,preview=null,applying=null,backups=[],message='',selected='',undo='';
  const doc=container.ownerDocument,call=req=>host.call(helpers,req);
  function cleanup(){if(!alive)return;alive=false;mounted.delete(container);const token=preview?.token??applying;if(token)Promise.resolve().then(()=>call({op:'cancel',token})).catch(()=>{});container.replaceChildren()}
  mounted.set(container,cleanup);
  function render(focus){if(!alive)return;container.replaceChildren();let next;
   function el(tag,text,parent=container){const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;parent.append(n);return n}
   function btn(label,fn,tag,disabled=false){const b=el('button',label);b.type='button';b.disabled=busy||disabled;b.addEventListener('click',()=>{if(alive&&container.contains(b)&&!busy&&!b.disabled)fn()});if(focus===tag)next=b;return b}
   el('h2','Резервные копии и восстановление');el('p','Копия содержит внутреннюю базу всех проектов, включая историю и прежние правила доступа. Внешние файлы, значения из хранилища секретов и Keychain не копируются. Это не зашифрованный экспорт.');
   el('p',message||(busy?'Операция выполняется…':'Готово к выбору.')).setAttribute('role','status');
   if(typeof host!=='function'){el('p','Нет связи с доверенным host. Вернитесь в настройки и откройте раздел снова.');return}
   btn('Создать локальную копию',()=>act('create'),'create');btn('Обновить список',()=>act('list'),'list');
   if(!backups.length)el('p','В списке пока нет копий.');else{const label=el('label','Копия по дате создания (местное время) ');const select=el('select',undefined,label);select.disabled=busy;
    for(const row of backups){const opt=el('option',new Date(row.createdAt).toLocaleString('ru-RU')+' · '+row.id.slice(14,22),select);opt.value=row.id}select.value=selected;
    select.addEventListener('change',()=>{if(!alive||busy||!container.contains(select))return;selected=select.value;act('select')});
    btn('Проверить и посмотреть состав',()=>act('preview'),'preview');}
   if(preview){el('h3','Проверенная копия');el('p',`Создана: ${preview.createdAt}. Совместима: схема ${preview.version}. SHA-256: ${preview.sha256}. Файлы: ${preview.members.join(', ')}.`);
    const details=el('details');el('summary','Состав внутренней базы: строки по таблицам',details);const list=el('ul',undefined,details);for(const r of preview.tables)el('li',r.name+': '+r.rows,list);
    el('p',`Онлайн меняется только лимит истории (preferences.historyLimit): ${show(preview.before)} → ${show(preview.after)}. Затрагиваемых строк: ${preview.affectedRows}. Права, файлы и Runs не меняются. До изменения будет сохранена проверенная обратная копия.`);
    btn('Перейти к подтверждению изменения',()=>act('apply'),'apply',!preview.changed);btn('Отменить предпросмотр',()=>act('cancel'),'cancel');}
   if(undo)btn('Предпросмотр обратной копии',()=>{selected=undo;act('preview')},'undo');
   const offline=el('details');el('summary','Как восстановить другие данные',offline);el('p','Не заменяйте работающую базу. Полностью завершите VardoAI и workers; сохраните текущий профиль. По процедуре B034/QA05 оператор восстанавливает проверенный снимок только в новый пустой профиль совместимой сборки. До запуска отдельно сверяются отозванные права и ожидающие действия. Если безопасный запуск не обеспечен, оставьте копию закрытой. Исходный профиль остаётся путём назад.',offline);
   if(next&&!next.disabled)next.focus();
  }
  async function act(op,initial=false){if(!alive||busy)return;busy=true;const old=preview;applying=op==='apply'?old.token:null;preview=null;message='';render();let focus='preview';
   try{
    if(old&&!['apply','cancel'].includes(op))await call({op:'cancel',token:old.token});
    if(!alive)return;
    if(op==='list'||op==='create'){
     let created;if(op==='create'){created=await call({op});message=created.status==='cancelled'?'Создание отменено.':'Копия создана. Для проверки выберите предпросмотр.'}
     if(!alive)return;const r=await call({op:'list'});backups=r.backups;selected=created?.id??(backups.some(x=>x.id===selected)?selected:backups[0]?.id??'');if(!backups.length)focus='create';
    }else if(op==='preview'){const r=await call({op,id:selected});if(!alive){await call({op:'cancel',token:r.token});return}preview=r;message='Целостность, схема и совместимость проверены. Изменений нет.';focus=r.changed?'apply':'cancel';
    }else if(op==='cancel'){await call({op,token:old.token});message='Предпросмотр отменён. Данные не изменены.';
    }else if(op==='apply'){const r=await call({op,token:old.token});if(r.status==='applied'){undo=r.undoId;message='Изменена одна строка лимита истории. Обратная копия доступна для отдельного просмотра.';focus='undo';if(alive)backups=(await call({op:'list'})).backups}else message=r.status==='cancelled'?'Изменение отменено. Данные не изменены.':'Изменения не требуются.';}
   }catch(error){const code=Object.keys(reasons).find(k=>String(error?.message??'').includes(k));message=(reasons[code]??'Операцию не удалось подтвердить.')+' Обновите список и повторите проверку.'+(op==='apply'?' Не повторяйте применение без нового сравнения.':'');focus='list';}
   finally{applying=null;busy=false;render(initial?undefined:focus)}
  }
  if(typeof host==='function')void act('list',true);else render();return cleanup;
 }
 window.Stage4Recovery=Object.freeze({mount,dispose});
})();
