import {el,select,button,failure} from './surface020.mjs';
import {icon} from './rail020.mjs';
import {manage} from './manage022.mjs';
import {routes} from './navigation020.mjs';
const {request,onAppearance}=window.preferences;
const bar=document.querySelector('.bar'),stream=document.querySelector('.stream');
const tabs=['Основные','Модели','Расширения','Приватность','Ещё'];
const labels={settings:'Быстрый доступ и дополнительные параметры',provider:'Подключения текущего проекта',modules:'Модули',mcp:'MCP',skills:'Навыки',terminal:'Terminal',security:'Безопасность и разрешения',privacy:'Конфиденциальность',secrets:'Секреты',memory:'Память',resources:'Ресурсы',journal:'Журнал',improve:'Саморазвитие',recovery:'Диагностика и восстановление'};
function theme(a){const {dataset}=document.documentElement;dataset.theme=a.theme;dataset.effectiveTheme=a.effectiveTheme}
onAppearance(theme);
let revision=0,dispose;
window.preferences.onStale(()=>{
 ++revision;dispose?.();dispose=null;document.querySelector('dialog[data-module-settings]')?.close();
 stream.replaceChildren(el('p','Проект или права изменены. Откройте раздел заново.'),button('К настройкам',()=>draw('Основные')));
});
async function detail(tab,id,receipt){
 const seq=++revision;dispose?.();dispose=null;
 let {token,state}=await request('route',id);if(seq!==revision)return;
 const back=button('‹ '+tab,async()=>{await draw(tab);bar.querySelector('[aria-current]')?.focus()});back.id='returnPrefs';
 const box=el('section');box.id='detail021';stream.replaceChildren(back,el('h1',labels[id]),box);
 const api={};for(const key of ['connectionsHub','securityPause','extensionsInspect','privacy','memoryHub','secrets','recoveryRoute','recovery','improve','quickAccessSet','quickAccessCancel','quickAccessConfirm'])api[key]=(...args)=>request('control',{token,key,args});
 const refresh=async()=>{
  if(seq!==revision)return;
  if(id==='resources')return detail(tab,id);
  try{
   const fresh=await request('route',id);if(seq!==revision)return;
   if(fresh.state.folder!==state.folder)throw Error('STALE_SETTINGS');
   token=fresh.token;state=fresh.state;view.show(inspect,id,state);
  }catch{if(seq===revision){view.invalidate();note('Контекст изменился. Откройте раздел заново.')}}
 };
 const note=text=>{document.querySelector('.issue').textContent=text};
 if(id==='settings'){
  const drawer=el('section');drawer.id='settingsDrawer';drawer.append(el('div',null,'drawer-heading'));const target=el('div');target.id='workspace';box.append(drawer,target);
  const quick=window.vardoQuickAccess.create({document,api,compact:false,openSettings:()=>drawer.querySelector('select').focus()});quick.render(state.quickAccess);
  const poll=setInterval(async()=>{try{const a=await request('read');if(seq===revision)quick.render(a.quickAccess)}catch{clearInterval(poll)}},800);
  dispose=()=>{clearInterval(poll);quick.close()};return;
 }
 if(id==='resources'){
  box.append(el('p','Выполняются: '+state.queue.running),select('Параллельные поручения',Array.from({length:16},(_,i)=>i+1).map(n=>[n,'Лимит: '+n]),state.queue.limit,async n=>{await request('control',{token,key:'queueLimit',args:[Number(n)]});await refresh()}));return;
 }
 if(id==='journal'){box.append(el('p','История запусков · '+state.events.length));for(const e of state.events)box.append(el('p',new Date(e.created).toLocaleString('ru')+' · '+e.status));return}
 const mount=()=>{
  manage(box,id,state,(key,...args)=>request('manage',{token,key,args}),result=>seq===revision&&detail(tab,id,result));
  const out=box.querySelector('#receipt022');if(out&&receipt!==undefined)out.textContent=receipt===false||receipt?.cancelled?'Отменено':receipt?.ok===false?receipt.code:'Состояние обновлено';
 };
 if(id==='terminal'&&state.folder){mount();return}
 if(!state.folder&&!['security','recovery'].includes(id)){box.append(el('p','Сначала выберите проект. Настройки личных подключений доступны в разделе «Модели».'));return}
 const view=window.Stage4Shell.create({doc:document,api,getSnapshot:()=>state,refresh,navigate:({route})=>Object.hasOwn(labels,route)?detail(tab,route):note('Откройте объект в проекте.'),openLegacy:key=>{
  const node=document.getElementById(key);if(node){node.closest('details')?.setAttribute('open','');node.scrollIntoView();node.focus();return}
  return detail(tab,({installPanel:'modules',mcpPanel:'mcp',skillsPanel:'skills',terminalPanel:'terminal',sourceFile:'security',localModel:'provider'})[key]||'security');
 }});
 mount();let inspect=box;
 if(box.querySelector('#control022')){
  const disclosure=el('details');inspect=el('div');disclosure.append(el('summary',id==='security'?'Пауза и проверка разрешений':'Проверка расширений и журнал'),inspect);box.append(disclosure);
 }
 view.show(inspect,id,state);inspect.querySelector('[data-shell-key^="legacy-"]')?.remove();dispose=()=>view.leave();
}
async function draw(tab){
 const rev=++revision;dispose?.();dispose=null;await request('leave');const a=await request('read');if(rev!==revision)return;theme(a);
 document.querySelector('.issue').textContent='';bar.replaceChildren();stream.replaceChildren(el('h1',tab));
 const symbols=['M4 6H20 M4 12H20 M4 18H20 M8 4V8 M16 10V14 M10 16V20','M2 7L12 2L22 7L12 12Z M2 12L12 17L22 12 M2 17L12 22L22 17','M3 4H10A3 3 0 1 1 16 4H20V11A3 3 0 1 1 20 17V21H3Z','M12 2L21 6V12Q21 18 12 22Q3 18 3 12V6Z','M12 2A10 10 0 1 1 11.99 2 M7 12H8 M12 12H13 M17 12H18'];
 for(const name of tabs){const b=button(name,()=>draw(name));b.prepend(icon(symbols[tabs.indexOf(name)]));if(name===tab)b.setAttribute('aria-current','page');bar.append(b)}
 if(tab==='Основные'){
  const box=el('section');box.id='updates023';stream.append(box);let timer;
  dispose=()=>clearTimeout(timer);
  async function show(action='state'){
   clearTimeout(timer);
   if(['componentCheck','check','fetch','install','manual'].includes(action))box.replaceChildren(el('p','Выполняется…'),button('Отменить',()=>show('cancel')));
   const s=await request('updates',action);if(rev!==revision)return;
   box.replaceChildren(el('h2','Обновления · '+s.version),el('p','Последняя проверка: '+(s.last?new Date(s.last).toLocaleString('ru'):'ещё не было')));
   if(s.restriction)box.append(el('p',s.restriction));
   if(s.available)box.append(el('strong','VardoAI '+s.available),el('p',s.notes));
   box.append(el('p',s.message));
   if(s.busy){box.append(button('Отменить',()=>show('cancel')));timer=setTimeout(()=>show().catch(failure),900);return}
   const toggle=(label,key,on)=>{
    const b=button(label,()=>show(key),'option026');
    b.setAttribute('role','switch');b.setAttribute('aria-checked',String(on));return b;
   };
   const options=el('div',null,'toggles026');
   options.append(toggle('Автопроверка','auto',s.auto),toggle('Предварительные версии','preview',s.preview));
   if(!s.restriction)options.append(toggle('Автозагрузка','download',s.download));
   else if(s.signed)options.append(toggle('Сохранять DMG автоматически','imageAuto',s.imageAuto));
   box.append(options);
   box.append(button('Проверить обновления…',()=>show('check')));
   box.append(button('Открыть GitHub Releases ↗',()=>show('releases')));
   if(s.available&&s.restriction)box.append(button('Скачать DMG и показать в Finder',()=>show('manual'),'primary'));
   const c=s.components;
   const section=el('details');section.open=action.startsWith('component');
   section.append(el('summary','Компоненты · '+(c.current||'встроенные')),el('p',c.message),el('p','Проектный чат → «+» → «Шаблоны». '+c.guide));
   if(c.enabled){
    section.append(toggle('Обновлять при проверке','componentAuto',c.automatic),
     button('Проверить компоненты',()=>show('componentCheck')));
    if(c.previous!==null)section.append(button('Восстановить · '+(c.previous||'встроенные'),()=>show('componentRollback')));
    if(c.previous)section.append(button('Удалить резервную копию',()=>show('componentClear')));
   }
   box.append(section);
   if(s.available&&!s.restriction)box.append(button(s.ready?'Установить и перезапустить':'Загрузить',()=>show(s.ready?'install':'fetch'),'primary'),button('Позже',()=>show('later')));
  }
  await show();if(rev!==revision)return;
  for(const [label,key,options] of [['При запуске','start',[['new','Новый чат'],['last','Последний диалог'],['overview','Обзор']]],['Оформление','theme',[['system','Системное'],['light','Светлое'],['dark','Тёмное']]]]){
   const row=el('label',label,'line');row.append(select(label,options,a[key],value=>request(key,value)));stream.append(row);
  }
 }
 if(tab==='Расширения'){
  const list=await request('catalog');if(rev!==revision)return;
  stream.append(el('h2','Общий каталог'),el('p','Каталог — доступность в приложении. Личный — отдельное разрешение в личном чате. Для проектов — в меню проекта. Проверка вызова: «+» → «Инструменты».'));
  const limits={sdk:'Только один инструмент чтения с аргументом text, без capabilities. Доверенный код с правами пользователя, без OS sandbox.',mcp:'Только HTTP 127.0.0.1, порт 1024–65535, путь /mcp. Без авторизации и секретов. Один аргумент text, ответ — текст.'};
  for(const item of list){
   const row=el('div',null,'line');row.append(el('strong',item.name));
   const apply=async payload=>{await request('catalog',payload);await draw(tab)};
   for(const [scope,label,active] of [[null,'Каталог',item.global],['','Личный',item.enabled]]){
    const b=button(label+(active?' ✓':' —'),()=>apply({scope,id:item.id,enabled:!active}));b.disabled=scope!==null&&!item.global;b.setAttribute('aria-pressed',String(active));row.append(b);
   }
   if(['skill','mcp','sdk'].includes(item.kind))row.append(button('Удалить',()=>apply({id:item.id})));
   stream.append(row);if(limits[item.kind])stream.append(el('p',limits[item.kind]));
  }
  stream.append(button('Импортировать SKILL.md…',async()=>{await request('importSkill023');await draw(tab)}),el('p','UTF-8, до 8000 символов. Только текст, заголовок name и description необязателен. Проверьте, что нет секретов. После импорта включите навык и выберите «+» → «Инструменты» → «Добавить в черновик».'));
  stream.append(el('p',limits.sdk),button('Установить текстовый модуль…',async()=>{await request('installCatalog');await draw(tab)}));
  const skill=el('details'),name=el('input'),content=el('textarea');name.placeholder='Название';content.placeholder='Текст инструкции без скриптов';
  skill.append(el('summary','Добавить · Навык'),el('p',content.placeholder),name,content,button('Добавить',async()=>{await request('catalog',{kind:'skill',name:name.value,content:content.value});await draw(tab)}));
  const form=el('details'),address=el('input'),results=el('div');let attempt=0;
  address.placeholder='http://127.0.0.1:порт/mcp';address.setAttribute('aria-label','Адрес локального MCP');address.autocomplete='off';
  results.setAttribute('aria-live','polite');address.oninput=()=>{attempt++;results.replaceChildren()};
  const find=button('Найти инструменты',async()=>{
   const run=++attempt;find.disabled=true;results.replaceChildren(el('p','Запрашиваю список…'));
   try{
    const {names,token}=await request('discoverMcp',address.value);
    if(run!==attempt||rev!==revision)return;
    if(!names.length){results.replaceChildren(el('p','Нет совместимых инструментов. Проверьте схему text.'));return}
    const add=button('Добавить в каталог',async()=>{
     if(run!==attempt||rev!==revision||!choice.value)return;
     await request('chooseMcp',{token,name:choice.value});if(rev===revision)await draw(tab);
    });add.disabled=true;
    const choice=select('Инструмент MCP',[['','Выберите инструмент'],...names.map(n=>[n,n])],'',value=>{add.disabled=!value});
    results.replaceChildren(el('p','Добавление не запускает инструмент. Включите доступ отдельно для личного чата или проекта.'),choice,add);
    results.scrollIntoView({block:'nearest'});choice.focus();
   }catch(error){if(run===attempt&&rev===revision)results.replaceChildren(el('p',error.message.includes('отменён')?'Поиск отменён':'Не удалось получить список. Проверьте адрес, права и доступность сервера.'))}
   finally{find.disabled=false}
  });
  form.append(el('summary','Добавить · MCP'),el('p',limits.mcp+' Поиск запрашивает только список инструментов.'),address,find,results);stream.append(skill,form);
 }
 if(tab==='Модели'){
  const {connections,defaultId}=await request('connections');if(rev!==revision)return;
  stream.append(el('p','Личные подключения доступны без проекта. Embedding и rerank не подходят для чата и скрыты. Для неизвестных моделей совместимость не подтверждена.'));
  for(const provider of ['lm','codex']){
   const row=el('div',null,'line');row.append(el('strong',provider==='lm'?'LM Studio':'Codex · подписка'));
   if(provider==='codex'){
    const note=el('p','Вход через ChatGPT в системном браузере. Пароли и коды в VardoAI не нужны.');note.role='status';
    const cancel=button('Отменить',()=>request('cancelLogin'));cancel.hidden=true;
    const start=button('Войти через ChatGPT',async()=>{
     start.disabled=true;cancel.hidden=false;note.textContent='Подтвердите вход и завершите его в браузере…';
     try{note.textContent=await request('signIn')}catch{note.textContent='Не удалось войти. Проверьте доступ к Связке ключей и повторите.'}
     finally{start.disabled=false;cancel.hidden=true}
    });row.append(note,start,cancel);
   }
   row.append(button('Проверить',async()=>{
    const models=await request('personal',{action:'models',provider});if(!models.length)throw Error('Нет доступных моделей');
    const model=select('Модель '+provider,models.map(x=>[x,x]),models[0],()=>{});
    row.replaceChildren(el('small','Найдена · ответ не проверен'),model,button('Подключить',async()=>{await request('personal',{action:'connect',provider,model:model.value});await draw(tab)},'primary'));
   }));stream.append(row);
  }
  for(const c of connections)stream.append(el('p',c.model+' · '+(c.provider==='lm'?'LM Studio':'Codex')+' · Настроено · '+(c.answered?'получен ответ в личном чате':'ответ в личном чате не проверен')));
  if(connections.length){const row=el('label','По умолчанию','line');row.append(select('По умолчанию',connections.map(x=>[x.id,x.model]),defaultId,connectionId=>request('personal',{action:'default',connectionId})));stream.append(row)}
 }
 for(const id of [...routes[tab],...tab==='Расширения'?['terminal']:tab==='Ещё'?['recovery']:[]])stream.append(button(labels[id]+' ›',()=>detail(tab,id),'line'));
}
window.addEventListener('keydown',e=>{
 if(e.key!=='Escape'||e.defaultPrevented||document.querySelector('dialog[open]'))return;
 const back=document.getElementById('returnPrefs');if(back)back.click();else window.close();
});
window.preferences.onUpdates?.(()=>draw('Основные').catch(failure));
draw('Основные').catch(failure);
