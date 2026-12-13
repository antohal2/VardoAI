import {el,button,failure} from './surface020.mjs';
const folded=new Set(),expanded=new Set(),tabs=new Map();
const name=p=>p.split('/').pop()||p;
export function rail({root,side,bar,stream,nav,data,enter,resume,legacy,api,settings}){
 const {screen,key}=nav.current;
 const items=data.dialogs.slice().reverse().map(d=>({...d,kind:'personal',open:()=>enter('chat',d.id)}));
 for(const {folder,dialogs} of data.projects)for(const d of dialogs)items.push({...d,folder,kind:'project',title:d.title||(d.legacy?'Архив':d.model+' · '+new Date(d.created).toLocaleString('ru')),open:()=>legacy('chat',{projectId:folder,dialogId:d.id})});
 const pinKey=x=>x.kind+':'+x.id,pinned=x=>data.pins.includes(pinKey(x));
 const toggle=x=>api.pin020(x.kind,x.id,!pinned(x));
 function menu(entries){
  const box=el('dialog');root.append(box);box.onclose=()=>box.remove();
  for(const [text,fn] of entries)box.append(button(text,()=>{box.close();return fn()},'line'));
  box.append(button('Отмена',()=>box.close()));box.showModal();
 }
 function context(b,entries){
  const show=e=>{e.preventDefault();menu(entries)};
  b.oncontextmenu=show;b.onkeydown=e=>{if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10')show(e)};
  b.onclick=((open)=>e=>e.ctrlKey?show(e):open(e))(b.onclick);
 }
 async function create(folder){await api.select(folder);const d=await api.dialogCreate(folder);await legacy('chat',{projectId:folder,dialogId:d.id})}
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
  context(b,[['Открыть',()=>enter('project',folder)],['Новый чат в проекте',()=>create(folder)],['Файлы',()=>legacy('files',{projectId:folder})],['Права',()=>legacy('security',{projectId:folder})]]);
  b.ondragover=e=>{if(drag&&drag.folder!==folder)e.preventDefault()};
  b.ondrop=e=>{e.preventDefault();if(drag&&drag.folder!==folder)move(drag,folder).catch(failure)};
 }
 function row(x){
  const wrap=el('div',null,'railRow'),b=button(x.title,x.open),pin=button(pinned(x)?'−':'＋',()=>toggle(x),'pin');
  pin.title=pinned(x)?'Открепить':'Закрепить';pin.setAttribute('aria-label',pin.title+' · '+x.title);b.title=[x.folder,x.title].filter(Boolean).join(' · ');
  if(screen==='chat'&&key===x.id)b.setAttribute('aria-current','page');
  wrap.append(b,pin);decorate(b,x,()=>toggle(x),pin.title);return wrap;
 }
 function group(title,rows){
  if(!rows.length)return;
  const body=el('div'),head=button(title,()=>{body.hidden=!body.hidden;if(body.hidden)folded.add(title);else folded.delete(title);head.setAttribute('aria-expanded',String(!body.hidden))},'group');
  body.hidden=folded.has(title);head.setAttribute('aria-expanded',String(!body.hidden));body.append(...rows);side.append(head,body);
 }
 side.replaceChildren();
 for(const [id,title,icon] of [['chat','Новый чат','✎'],['search','Поиск','⌕'],['overview','Обзор','⊞']]){
  const b=button(title,()=>enter(id),'command');b.dataset.icon=icon;b.title=title;
  if(screen===id&&!key)b.setAttribute('aria-current','page');side.append(b);
 }
 group('Закреплённые',items.filter(pinned).map(row));
 group('Проекты',data.projects.map(({folder})=>{
  const line=el('div',null,'railRow'),box=el('div'),list=el('div',null,'nested');
  const show=button(name(folder),()=>enter('project',folder));show.title=folder;
  const twist=button(expanded.has(folder)?'⌄':'›',()=>{if(expanded.has(folder))expanded.delete(folder);else expanded.add(folder);list.hidden=!expanded.has(folder);twist.textContent=list.hidden?'›':'⌄'});
  twist.setAttribute('aria-label','Чаты · '+name(folder));list.hidden=!expanded.has(folder);
  if(screen==='project'&&key===folder)show.setAttribute('aria-current','page');
  list.append(...items.filter(x=>x.folder===folder&&!pinned(x)).map(row));line.append(twist,show);box.append(line,list);projectMenu(show,folder);return box;
 }));
 side.append(button('＋ Создать проект',()=>api.choose(),'create'));
 group('Недавние',items.filter(x=>!x.folder&&!pinned(x)).map(row));
 const foot=el('div',null,'railRow foot');foot.append(el('strong','Антон'),button('⚙',settings));foot.lastChild.setAttribute('aria-label','Настройки');side.append(foot);
 const fold=button('◫',()=>root.classList.toggle('folded'));fold.setAttribute('aria-label','Боковая панель');bar.prepend(fold);
 if(screen==='search'){
  bar.append(button('К чату',resume));const q=el('input'),results=el('div');q.type='search';q.placeholder='Чаты, проекты, разделы';stream.append(q,results);
  function filter(){
   const match=t=>t.toLocaleLowerCase().includes(q.value.toLocaleLowerCase());results.replaceChildren();
   for(const x of items)if(match(x.title)||x.messages?.some(m=>match(m.content)))results.append(row(x));
   for(const p of data.projects)if(match(name(p.folder)))results.append(button(name(p.folder),()=>enter('project',p.folder),'line'));
   if(!location.hash)for(const x of window.vardoStage3Shell.searchIndex({}).filter(x=>match(x.label)))results.append(button(x.label,()=>legacy(x.target.route),'line'));
  }
  q.oninput=filter;filter();q.focus();
 }
 if(screen==='project'){
  bar.append(el('strong',name(key)),button('К чату',resume));const tab=tabs.get(key)||'Обзор',tabsBar=el('div',null,'line');stream.append(tabsBar);
  for(const t of ['Обзор','Чаты','Файлы']){const b=button(t,()=>{tabs.set(key,t);enter('project',key)});if(tab===t)b.setAttribute('aria-selected','true');tabsBar.append(b)}
  if(tab==='Чаты')stream.append(button('Новый чат в проекте',()=>create(key),'line'),...items.filter(x=>x.folder===key).map(row));
  else for(const [title,route] of tab==='Файлы'?[['Файлы','files'],['Документы','docs'],['Знания','knowledge']]:[['Сводка и AI-брифинг','home'],['Задачи','tasks'],['Подключения','provider'],['Разрешения','security'],['Инструменты · Terminal','terminal']])stream.append(button(title,()=>legacy(route,{projectId:key}),'line'));
 }
 const {requests,active,history,schedules}=data.overview;
 const count=requests.length+active.length+Number(data.busy);
 if(count&&screen!=='overview')bar.append(button('Активность · '+count,()=>enter('overview'),'activity'));
 if(screen==='overview'){
  bar.append(button('К чату',resume));stream.append(el('h1','Обзор','overview'));
  const commands=el('div',null,'line');commands.append(button('Задачи',()=>legacy('tasks')),button('История запусков',()=>legacy('runs')),button('Автоматизация',()=>legacy('automation')));stream.append(commands);
  if(data.busy)stream.append(el('p','Личный чат · ожидается ответ'));
  for(const [title,rows] of [['Ждут решения',requests],['В работе',active],['По расписанию',schedules],['Последние поручения',history]]){
   stream.append(el('h2',title));if(!rows.length)stream.append(el('p','Нет записей','muted'));
   for(const x of rows){
    const b=button(x.title||'Поручение',()=>legacy(x.runId?'runs':'automation',{projectId:x.folder,...x.runId?{runId:x.runId}:{},...x.checkpointId?{checkpointId:x.checkpointId}:{}}),'line');
    b.append(el('small',name(x.folder)+' · '+(x.status||new Date(x.nextDue).toLocaleString('ru')),'muted'));stream.append(b);
   }
  }
 }
}
