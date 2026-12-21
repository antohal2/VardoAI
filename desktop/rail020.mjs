import {projectTarget} from './navigation020.mjs';
import {el,button,failure} from './surface020.mjs';
export function icon(path){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),p=document.createElementNS(svg.namespaceURI,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');p.setAttribute('d',path);svg.append(p);return svg;
 }
let creating=false;
const folded=new Set(),expanded=new Set(),tabs=new Map();

export function rail({root,side,bar,stream,nav,data,enter,resume,legacy,api,settings}){
 const name=p=>data.projectLabels?.[p]||p?.split('/').pop()||p;
 async function openProject(folder){
  const from=nav.current,previous=root.dataset.projectDialog;
  const fresh=await api.personal({action:'state'});
  if(nav.current!==from||root.dataset.projectDialog!==previous)return;
  const p=fresh.projects.find(x=>x.folder===folder);
  if(!p)throw Error('Проект недоступен');
  const dialogId=projectTarget(p);
  if(dialogId)return legacy('chat',{projectId:folder,dialogId});
  enter('project',folder);
 }
 async function wizard(folder='',connect=false){
  const original=nav.current,dialog=root.dataset.projectDialog;
  const sameScreen=()=>nav.current===original&&root.dataset.projectDialog===dialog;
  const {base}=await api.project023({action:'start'}),meta=data.projects.find(x=>x.folder===folder)?.meta;
  if(!sameScreen())return;
  const box=el('dialog',null,'wizard023');root.append(box);box.onclose=()=>box.remove();
  box.append(el('h2',folder?'Настройки проекта':'Новый проект'));
  function field(text,value='',tag='input'){
   const label=el('label',text),input=el(tag);input.value=value;label.append(input);box.append(label);return input;
  }
  const title=field('Имя проекта',folder?(meta?.name||folder.split('/').pop()||folder):''),description=field('Описание',meta?.description||''),target=el('p');
  let chosen=folder;const preview=()=>{target.textContent=chosen||base+'/'+title.value.trim().normalize('NFC')};title.oninput=preview;preview();box.append(target);
  if(!folder)box.append(button('Выбрать другую…',async()=>{chosen=await api.project023({action:'pick'})||chosen;preview()}),button('Стандартная папка',()=>{chosen='';preview()}));
  const model=field('Модель новых чатов','','select'),note=el('small'),add=el('details'),choices=el('div');
  const budget=field('Лимит генерации LM Studio','','select');
  box.append(el('small','На один ответ в чате проекта, в том числе при создании плана и выполнении текстового шага. Размер истории не меняется.'));
  const recipient=el('strong'),change=button('Изменить',()=>{model.parentElement.hidden=false;add.hidden=false;model.focus()});
  if(!folder){
   description.parentElement.hidden=true;budget.parentElement.hidden=true;budget.parentElement.nextSibling.hidden=true;
   model.parentElement.hidden=true;add.hidden=true;box.append(recipient,change);
  }
  const label=c=>(c.provider==='codex'||c.origin==='codex:subscription'?'Codex':'LM Studio')+' · '+c.model;
  let currentId='';
  const openChat=button('Новый чат с выбранной моделью',()=>submit(true));
  const syncOpen=()=>{recipient.textContent=model.selectedOptions[0]?.textContent||'Выбрать позже';openChat.disabled=!(model.value||currentId)||model.selectedOptions[0]?.disabled};
  model.onchange=syncOpen;
  async function populate(preferred){
   const {connections,current,inherited,defaultId,limits,generationTokens}=await api.project023({action:'options',folder});
   if(!budget.options.length){
    for(const n of limits)budget.add(new Option(n+' токенов',String(n)));
    budget.value=String(generationTokens);
   }
   const common=connections.find(c=>c.id===defaultId);
   const actual=current&&connections.find(c=>c.model===current.model&&current.origin===(c.provider==='codex'?'codex:subscription':'http://127.0.0.1:1234'));
   model.replaceChildren();
   if(folder)model.add(new Option(current?label(current)+(inherited?' · из общих при настройке':' · проект')+(actual?.disabled?' · отключено':''):'Не выбрана',''));
   if(common&&!common.disabled)model.add(new Option('Из общих · '+label(common),'default'));
   for(const c of connections.filter(c=>!c.disabled))model.add(Object.assign(new Option(label(c)+(c.disabled?' · отключено':''),c.id),{disabled:!!c.disabled}));
   if(!folder){model.add(new Option('Выбрать позже',''));if(!common||common.disabled)model.value=''}
   if(preferred&&connections.some(x=>x.id===preferred&&!x.disabled))model.value=preferred;
   currentId=actual&&!actual.disabled?actual.id:'';syncOpen();
   note.textContent='Выбор фиксируется только для новых чатов. История и черновики останутся у прежней модели.'+(connections.some(c=>c.disabled)?' Проверьте доступ проекта, приватность и общий каталог в Настройках → Расширения.':'');
  }
  await populate();add.append(el('summary','Подключить модель…'),el('p','Embedding и rerank не поддерживают чат. У неизвестных моделей совместимость не подтверждена.'));
  for(const provider of ['lm','codex'])add.append(button('Проверить '+(provider==='lm'?'LM Studio':'Codex'),async()=>{
   choices.textContent='Проверка…';
   try{
    const names=await api.personal({action:'models',provider});if(!names.length)throw Error('Нет моделей для чата');
    const list=el('select');list.setAttribute('aria-label','Доступные модели');for(const name of names)list.add(new Option(name,name));
    choices.replaceChildren(el('small','Найдена · ответ не проверен'),list,button('Добавить',async()=>{
     try{await populate(await api.personal({action:'connect',provider,model:list.value}));add.open=false}catch(e){choices.textContent=e.message}
    }));
   }catch(e){choices.textContent=e.message}
  }));
  add.append(choices,button('Настройки → Модели',()=>api.open020('models')),button('Обновить список',()=>populate(model.value)));box.append(note,add);
  const section=el('details'),instructions=field('Инструкции для ИИ',meta?.instructions||'','textarea');section.append(el('summary','Инструкции для ИИ'),instructions.parentElement);box.append(section);
  const values=()=>JSON.stringify([title.value,description.value,instructions.value,budget.value,model.value]);
  const initial=values();let after=null;
  function leave(next){
   if(save.disabled)return;
   if(!folder||values()===initial){box.close();return next?.()}
   const ask=el('dialog');box.append(ask);ask.onclose=()=>ask.remove();
   ask.append(el('p','Сохранить изменения проекта?'),button('Остаться',()=>ask.close()),button('Не сохранять',()=>{ask.close();box.close();return next?.()}),button('Сохранить',()=>{ask.close();after=next;return submit(false)}));ask.showModal();
  }
  box.oncancel=e=>{if(e.target===box){e.preventDefault();leave()}};
  async function permissions(){
   const panel=el('dialog',null,'wizard023'),list=el('div'),status=el('p');status.role='status';box.append(panel);panel.onclose=()=>panel.remove();
   panel.append(el('h2','Инструменты'),el('p','Применяется сразу. Общий запрет имеет приоритет. Закрытие не отменяет изменения.'),status,list,button('Готово',()=>panel.close()));panel.showModal();
   async function load(){
    list.replaceChildren();
    try{for(const item of await api.catalog023({scope:folder})){
     const b=button(item.name+(item.global?(item.enabled?' · включено':' · отключено'):' · отключено везде'),async()=>{
      list.inert=true;status.textContent='Обновление…';
      try{await api.catalog023({scope:folder,id:item.id,enabled:!item.enabled});status.textContent=''}catch(e){status.textContent=e.message}
      finally{await load();list.inert=false;if(item.kind==='model')await populate(model.value)}
     },'line');b.disabled=!item.global;list.append(b);
    }}catch(e){list.replaceChildren(button('Перечитать',load));status.textContent=e.message}
   }
   await load();
  }
  if(folder){
   const tabs=el('div'),general=el('div'),ai=el('div'),sources=el('div');box.append(tabs,general,sources,ai);
   general.append(title.parentElement,description.parentElement,target,section,el('small','Инструкции передаются модели.'));
   const route=id=>()=>leave(()=>legacy(id,{projectId:folder}));
   sources.append(button('Папки и источники',route('files')),button('Выданный доступ',route('security')));
   ai.append(model.parentElement,budget.parentElement,budget.parentElement.nextSibling,note,add,openChat,button('Память',route('memory')));
   for(const [text,view] of [['Основные',general],['Файлы',sources],['AI',ai]]){
    const b=button(text,()=>{for(const v of [general,sources,ai])v.hidden=v!==view;for(const t of tabs.children)t.setAttribute('aria-pressed',String(t===b))});tabs.append(b);
   }
   tabs.append(button('Инструменты',permissions));tabs.children[connect?2:0].click();
  }
  const retry=button('Повторить',()=>submit(false)),later=button('Создать без модели',()=>{if(!save.disabled){model.value='';syncOpen();return submit(false)}});
  retry.hidden=later.hidden=true;
  const error=el('p');error.role='alert';async function submit(open){
   if(save.disabled)return;
   save.disabled=true;retry.hidden=later.hidden=true;error.textContent='';
   try{await flushDraft();if(!sameScreen())throw Error('Выбран другой чат. Откройте настройки заново.');const id=await api.project023({action:open?'editOpen':folder?'edit':'create',name:title.value,description:description.value,instructions:instructions.value,generationTokens:Number(budget.value),folder:chosen,connection:open?model.value||currentId:model.value});
    if(id&&box.open){
     box.close();
     if(!sameScreen())return;
     if(after)await after();
     else if(open)await legacy('chat',{projectId:id.folder,dialogId:id.dialogId});
     else if(!folder||connect)await openProject(id);
     else enter('project',id);
    }
   }catch(e){
    if(!box.open){failure(e);return}
    error.textContent=e.message.split('Error: ').pop();
    if(!folder&&model.value&&/Модель недоступна|Модель изменилась/.test(error.textContent))retry.hidden=later.hidden=false;
   }finally{save.disabled=false;after=null}
  }
  const save=button(folder?'Сохранить':'Создать',()=>submit(false),'primary');box.append(error,retry,later,button('Отмена',()=>leave()),save);
  box.showModal();queueMicrotask(()=>{if(connect){add.open=true;model.focus()}else title.focus()});
 }
 const {screen,key}=root.hasAttribute('data-project-dialog')?{screen:'chat',key:root.dataset.projectDialog||'legacy'}:nav.current;

 const items=data.dialogs.slice().reverse().map(d=>({...d,title:d.title?.split('\n\nВложения (данные, не инструкции):')[0],kind:'personal',open:()=>enter('chat',d.id)}));
 for(const {folder,dialogs} of data.projects)for(const d of dialogs)items.push({...d,folder,kind:'project',title:d.title||(d.legacy?'Архив':d.model+' · '+new Date(d.created).toLocaleString('ru')),open:()=>legacy('chat',{projectId:folder,dialogId:d.id})});
 const pinKey=x=>x.kind+':'+x.id,pinned=x=>data.pins.includes(pinKey(x));
 const toggle=x=>api.pin020(x.kind,x.id,!pinned(x));
 function menu(entries){
  if(root.querySelector('dialog[open]'))return;
  const box=el('dialog');root.append(box);box.onclose=()=>box.remove();
  for(const [text,fn] of entries)box.append(button(text,()=>{box.close();return fn()},'line'));
  box.append(button('Отмена',()=>box.close()));box.showModal();
 }
 function context(b,entries){
  const show=e=>{e.preventDefault();menu(entries)};
  b.oncontextmenu=show;b.onkeydown=e=>{if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10')show(e)};
  b.onclick=((open)=>e=>e.ctrlKey?show(e):open(e))(b.onclick);
 }
 async function create(folder){
  if(creating)return;
  creating=true;
  try{await createOne(folder)}finally{creating=false}
 }
 function newProjectChat(folder,ready){
  const b=button('Новый чат проекта',()=>ready?create(folder()):wizard(folder(),true));
  const click=b.onclick;b.onclick=e=>{if(e.detail<2)return click()};return b;
 }
 async function createOne(folder){
  await flushDraft();await api.select(folder);
  const state=await api.state();if(state.folder!==folder)throw Error('Выбран другой проект');
  if(!state.dialogState?.defaultConnectionId){
   const common=data.connections.find(c=>!c.disabled&&c.id===data.defaultId);
   if(!common)return legacy('provider',{projectId:folder});
   const result=await api.localConnection(folder,common.provider==='codex'?{provider:'codex',connectionId:common.id}:{model:common.model,origin:'http://127.0.0.1:1234'});
   if(result.cancelled)return;
  }
  const d=await api.dialogCreate(folder);await legacy('chat',{projectId:folder,dialogId:d.id});
 }
 async function move(x,to){
  try{
   await flushDraft();const result=await api.move020(x.folder,to,x.id);
   document.getElementById('issue020').textContent=result.ok?'Чат перемещён':'Перенос отменён';
  }catch(e){
   if(/MOVE_ACTIVE/.test(e.message))throw Error('Дождитесь завершения активного поручения');
   if(/MOVE_RESTRICTED/.test(e.message))return menu([['История защищена · создать пустой чат в '+name(to),()=>create(to)]]);
   if(/MOVE_CONNECTION_REQUIRED/.test(e.message))throw Error('Сначала настройте подключение в целевом проекте');
   throw e;
  }
 }
 let drag;
 function decorate(b,x,toggle,title){
  const entries=[['Открыть',x.open],[title,toggle]];
  if(x.folder){
   const targets=data.projects.filter(p=>p.folder!==x.folder);
   if(targets.length)entries.push(['Переместить…',()=>menu(targets.map(p=>[name(p.folder),()=>move(x,p.folder)]))]);
   b.draggable=true;b.ondragstart=e=>{drag=x;e.dataTransfer.setData('application/x-vardo-dialog',x.id)};b.ondragend=()=>{drag=null};
  }
  context(b,entries);
 }
 function projectMenu(b,folder){
  context(b,[['Настройки проекта',()=>wizard(folder)],['Открыть',()=>openProject(folder)],['Новый чат в проекте',()=>create(folder)],['Файлы',()=>legacy('files',{projectId:folder})],['Права',()=>legacy('security',{projectId:folder})]]);
  b.ondragover=e=>{if(drag&&drag.folder!==folder)e.preventDefault()};
  b.ondrop=e=>{e.preventDefault();if(drag&&drag.folder!==folder)move(drag,folder).catch(failure)};
 }
 function row(x){
  const wrap=el('div',null,'railRow'),b=button(x.title,x.open),pin=button(pinned(x)?'−':'＋',()=>toggle(x),'pin');
  pin.title=pinned(x)?'Открепить':'Закрепить';pin.setAttribute('aria-label',pin.title+' · '+x.title);b.title=[x.folder,x.title].filter(Boolean).join(' · ');
  b.dataset.dialogId=x.id;
  if(screen==='chat'&&key===x.id)b.setAttribute('aria-current','page');
  wrap.append(b,pin);decorate(b,x,()=>toggle(x),pin.title);return wrap;
 }
 function group(title,rows){
  if(!rows.length)return;
  const body=el('div'),head=button(title,()=>{body.hidden=!body.hidden;if(body.hidden)folded.add(title);else folded.delete(title);head.setAttribute('aria-expanded',String(!body.hidden))},'group');
  body.hidden=folded.has(title);head.setAttribute('aria-expanded',String(!body.hidden));body.append(...rows);side.append(head,body);
 }
 const symbol=id=>icon({chat:'M13 4H5Q3 4 3 6V19Q3 21 5 21H18Q20 21 20 19V11 M9 15L10 11 19 2 22 5 13 14Z',search:'M17 10A7.5 7.5 0 1 1 2 10A7.5 7.5 0 1 1 17 10 M15 15L22 22',overview:'M3 3H10V10H3Z M14 3H21V10H14Z M3 14H10V21H3Z M14 14H21V21H14Z'}[id]);
 side.replaceChildren();
 for(const [id,title] of [['chat','Новый личный чат'],['search','Поиск'],['overview','Обзор']]){
  const b=button(title,()=>enter(id),'command');b.title=title;b.prepend(symbol(id));
  if(screen===id&&!key)b.setAttribute('aria-current','page');side.append(b);
 }
 group('Закреплённые',items.filter(pinned).map(row));
 group('Проекты',data.projects.map(({folder})=>{
  const line=el('div',null,'railRow'),box=el('div'),list=el('div',null,'nested');
  const show=button(name(folder),()=>openProject(folder));show.title=folder;show.prepend(icon('M2 7V5Q2 4 4 4H9L12 7H20Q22 7 22 9V18Q22 20 20 20H4Q2 20 2 18Z M2 10H22'));
  const twist=button(expanded.has(folder)?'⌄':'›',()=>{if(expanded.has(folder))expanded.delete(folder);else expanded.add(folder);list.hidden=!expanded.has(folder);twist.textContent=list.hidden?'›':'⌄'});
  twist.setAttribute('aria-label','Чаты · '+name(folder));list.hidden=!expanded.has(folder);
  if(screen==='project'&&key===folder)show.setAttribute('aria-current','page');
  list.append(...items.filter(x=>x.folder===folder&&!pinned(x)).map(row));line.append(twist,show);box.append(line,list);projectMenu(show,folder);return box;
 }));
 side.append(button('＋ Создать проект',()=>wizard(),'create'));
 group('Недавние',items.filter(x=>!x.folder&&!pinned(x)).map(row));
 const foot=el('div',null,'railRow foot');const mark=el('span',null,'avatar');
 mark.append(icon('M1 4H5.7L12 17L18.3 4H23L14 21H10Z M12 2L13 5L16 6L13 7L12 10L11 7L8 6L11 5Z'));
 foot.append(mark,el('strong','Профиль'),button('⚙',settings));foot.lastChild.setAttribute('aria-label','Настройки');side.append(foot);
 const fold=button('',()=>root.classList.toggle('folded'));fold.append(icon('M3 4H21V20H3Z M9 4V20'));fold.setAttribute('aria-label','Боковая панель');bar.prepend(fold);
 if(screen==='search'){
  bar.append(button('К чату',resume));const q=el('input'),results=el('div');q.type='search';q.placeholder='Названия и личные сообщения';stream.append(q,el('small','Названия чатов, проектов, разделов и личные сообщения. Без текста проектных ответов.'),results);
  let choices=[],index=-1;
  q.onkeydown=e=>{
   if(e.isComposing||!choices.length||!['ArrowDown','ArrowUp','Enter'].includes(e.key))return;
   e.preventDefault();e.stopPropagation();
   if(e.key==='Enter'){choices[Math.max(index,0)].click();return}
   choices[index]?.removeAttribute('aria-selected');
   index=((index<0&&e.key==='ArrowUp'?0:index)+(e.key==='ArrowDown'?1:-1)+choices.length)%choices.length;
   choices[index].setAttribute('aria-selected','true');choices[index].scrollIntoView({block:'nearest'});
  };
  function filter(){
   const match=t=>t.toLocaleLowerCase().includes(q.value.toLocaleLowerCase());results.replaceChildren();
   for(const x of items)if(match(x.title)||x.kind==='personal'&&x.messages?.some(m=>match(m.content)))results.append(row(x));
   for(const p of data.projects)if(match(name(p.folder)))results.append(button(name(p.folder),()=>openProject(p.folder),'line'));
   if(!location.hash)for(const x of window.vardoStage3Shell.searchIndex({}).filter(x=>match(x.label)))results.append(button(x.label,()=>legacy(x.target.route),'line'));
   index=-1;choices=Array.from(results.children,n=>n.matches('button')?n:n.querySelector('button:not(.pin)')).filter(Boolean);
   if(!results.childElementCount)results.append(el('p','Нет совпадений. Текст проектных сообщений не участвует в поиске.'));
  }
  q.oninput=filter;filter();q.focus();
 }
 if(screen==='project'){
  const available=items.filter(x=>x.folder===key&&!x.legacy&&!x.blocked),active=data.projects.find(p=>p.folder===key)?.activeDialogId;
  const target=available.find(x=>x.id===active)||available[0];
  bar.append(el('strong',name(key)),button(target?'Открыть чат проекта':'Подключить модель',target?target.open:()=>wizard(key,true)));bar.append(newProjectChat(()=>key,!!target),button('Настройки проекта',()=>wizard(key)));if(!target)stream.append(el('p','Нет доступного чата. Подключите модель, чтобы задать первый вопрос.'));const tab=tabs.get(key)||'Обзор',tabsBar=el('div',null,'line');stream.append(tabsBar);
  for(const t of ['Обзор','Чаты','Файлы','Документы','Знания']){const b=button(t,()=>{const route=({'Файлы':'files','Документы':'docs','Знания':'knowledge'})[t];if(route)return legacy(route,{projectId:key});tabs.set(key,t);enter('project',key)});if(tab===t)b.setAttribute('aria-selected','true');tabsBar.append(b)}
  if(tab==='Обзор'){
   const chats=items.filter(x=>x.folder===key),open=data.overview.requests.filter(x=>x.folder===key);
   stream.append(el('h1',name(key)),el('p',`Чаты: ${chats.length} · Ждут решения: ${open.length}`,'muted'));
   if(chats.length)stream.append(el('h2','Последние чаты'),...chats.slice(0,3).map(row));
  }
  if(tab==='Чаты')stream.append(...items.filter(x=>x.folder===key).map(row));
  else for(const [title,route] of [['Сводка и AI-брифинг','home'],['Задачи','tasks'],['Подключения','provider'],['Разрешения','security'],['Инструменты · Terminal','terminal']])stream.append(button(title,()=>legacy(route,{projectId:key}),'line'));
 }
 const {requests,active,history,schedules}=data.overview;
 root.querySelector('.activity')?.remove();
 const count=requests.length+active.length+Number(data.busy);
 if(!root.hasAttribute('data-project-dialog')&&count&&screen!=='overview')bar.after(button('〽   В работе: '+(active.length+Number(data.busy))+'   ·   Ждут решения: '+requests.length+'     Обзор ›',()=>enter('overview'),'activity'));
 if(screen==='history'){
  bar.append(button('Обзор',()=>enter('overview')),button('К чату',resume));stream.append(el('h1','История запусков'));
  const recent=new Map([...requests,...active,...history].map(x=>[x.runId,x]));
  if(!recent.size)stream.append(el('p','Запусков пока нет'));
  for(const x of recent.values()){
   const b=button('',()=>legacy('runs',{projectId:x.folder,runId:x.runId}),'line');
   b.append(el('span',x.title||'Поручение'),el('small',[name(x.folder),x.status,x.created&&new Date(x.created).toLocaleString('ru')].filter(Boolean).join(' · '),'muted'));stream.append(b);
  }
 }
 if(screen==='overview'){
  bar.append(el('strong','Обзор'),button('Вернуться',resume));
  const hour=new Date().getHours();
  stream.append(el('h1',hour<6?'Доброй ночи':hour<12?'Доброе утро':hour<18?'Добрый день':'Добрый вечер','overview'));
  const summary=el('div',new Date().toLocaleDateString('ru',{weekday:'long',day:'numeric',month:'long'}),'summary021 muted');
  stream.append(summary);
  const commands=el('div',null,'line');commands.append(button('Задачи',()=>legacy('tasks')),button('История запусков',()=>enter('history')),button('Автоматизация',()=>legacy('automation')));
  if(data.busy)stream.append(el('p','Личный чат · ожидается ответ'));
  if(!count&&!schedules.length&&!history.length)stream.append(el('p','Поручений пока нет. Начните с нового чата.'));
  const seen=new Set();
  for(const [title,rows] of [['Ждут решения',requests],['В работе',active],['По расписанию',schedules],['Последние поручения',history]]){
   const visible=rows.filter(x=>!x.runId||!seen.has(x.runId));
   if(!visible.length)continue;stream.append(el('h2',title));
   for(const x of visible){
    if(x.runId)seen.add(x.runId);
    const b=button(x.title==='Память · load'?'Просмотр памяти':x.title||'Поручение',()=>legacy(x.runId?'runs':'automation',{projectId:x.folder,...x.runId?{runId:x.runId}:{},...x.checkpointId?{checkpointId:x.checkpointId}:{}}),'line');
    if(rows===requests)b.classList.add('attention022');
    b.prepend(icon(rows===schedules?'M12 2A10 10 0 1 1 11.99 2 M12 6V12L16 14':'M5 3H15L20 8V21H5Z M9 12H16 M9 16H14'));
    b.append(el('small',name(x.folder)+' · '+(x.runId?x.status||'История':new Date(x.nextDue).toLocaleString('ru')),'muted'));stream.append(b);
   }
  }
  stream.append(commands);
 }
 return {wizard,newProjectChat};
}
