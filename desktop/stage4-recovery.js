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
   if(typeof host!=='function'){el('p','Нет связи с приложением. Вернитесь в настройки и откройте раздел снова.');return}
   btn('Создать локальную копию',()=>act('create'),'create');btn('Обновить список',()=>act('list'),'list');
   el('h3','Возврат только лимита истории');el('p','Здесь можно изменить число записей в списке. Чаты и планы не восстанавливаются.');
   if(!backups.length)el('p','В списке пока нет копий.');else{const label=el('label','Копия по дате создания (местное время) ');const select=el('select',undefined,label);select.disabled=busy;
    for(const row of backups){const opt=el('option',new Date(row.createdAt).toLocaleString('ru-RU')+' · '+row.id.slice(14,22),select);opt.value=row.id}select.value=selected;
    select.addEventListener('change',()=>{if(!alive||busy||!container.contains(select))return;selected=select.value;act('select')});
    btn('Проверить и посмотреть состав',()=>act('preview'),'preview');}
   if(preview){el('h3','Проверенная копия');el('p',`Создана: ${preview.createdAt}. Совместима: схема ${preview.version}. SHA-256: ${preview.sha256}. Файлы: ${preview.members.join(', ')}.`);
    const details=el('details');el('summary','Состав внутренней базы: строки по таблицам',details);const list=el('ul',undefined,details);for(const r of preview.tables)el('li',r.name+': '+r.rows,list);
    el('p',`Лимит истории: ${show(preview.before)} → ${show(preview.after)}. Затрагиваемых строк: ${preview.affectedRows}. Права, файлы и запуски не меняются. До изменения будет сохранена проверенная обратная копия.`);
    btn('Вернуть только лимит истории',()=>act('apply'),'apply',!preview.changed);btn('Отменить предпросмотр',()=>act('cancel'),'cancel');}
   if(undo)btn('Предпросмотр обратной копии',()=>{selected=undo;act('preview')},'undo');
   const offline=el('details');el('summary','Как восстановить чаты и планы',offline);
   el('p','Это ручная проверка в отдельном профиле, не автоматический возврат данных. Если нет опыта работы с базами, обратитесь к специалисту.',offline);
   const list=el('ol',undefined,offline);
   for(const step of [
    "Выберите свою копию по дате и нажмите «Проверить и посмотреть состав». Сверьте схему, целостность, список таблиц и SHA-256 с доверенной копией. При ошибке или несовместимости остановитесь. Запишите дату и хеш.",
    "Подготовьте отдельно внешние файлы и доступ к секретам: их нет в снимке. Завершите VardoAI через ⌘Q. В «Мониторинге системы» убедитесь, что приложение, его помощники и фоновые процессы завершены. Сохраните весь закрытый профиль отдельно.",
    "В Finder нажмите ⇧⌘G. Для стандартного профиля откройте ~/Library/Application Support/VardoAI/stage4-recovery, для отдельного — stage4-recovery внутри выбранной папки. Найдите по дате снимок из store.sqlite и store.sqlite.json. Сверьте SHA-256 файла store.sqlite с записанным хешем. Не используйте неполный комплект, посторонние файлы или ссылки.",
    "Создайте новую пустую папку профиля с доступом только для себя. Скопируйте туда только проверенный store.sqlite под именем vardo.sqlite. Сверьте хеш ещё раз. Не заменяйте существующую базу. Исходный профиль и снимок оставьте без изменений.",
    "До запуска специалист должен проверить копию только для чтения: права и их отзывы, расписания, фоновые задания и ожидающие решения. Не запускайте её, если возможны нежелательные действия или вы не уверены в проверке.",
    "Для проверки используйте ту же версию VardoAI с отдельным профилем: запустите исполняемый файл из Contents/MacOS с параметром --user-data-dir=\"полный путь к новой папке\". Сверьте проекты, чаты, планы и историю без повторной отправки. Для возврата полностью завершите приложение и откройте его как обычно с исходным профилем. Не объединяйте базы."
   ])el('li',step,list);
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
