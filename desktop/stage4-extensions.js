/* S11 local script. Rendering/search/navigation never calls a privileged API.
 * mount(container,state,{route,getState,openLegacy,inspect?,openNative?,refresh?})
 * getState is SYNCHRONOUS; inspect is the narrow main extensionsInspect handler.
 * Native forms keep their nodes, handlers, rights and terminal cancellation.
 */
(function(root){
 'use strict';
 const views=new WeakMap(),bookmarks=new WeakMap(),list=x=>Array.isArray(x)?x:[],str=x=>typeof x==='string'?x:'',kinds=['modules','mcp','skills'];
 const labels={modules:'Модули',mcp:'MCP',skills:'Навыки'};
 const epochs=s=>s?.artifactEpochs??s?.epochs;
 const stamp=s=>JSON.stringify([s?.folder,epochs(s)?.contextEpoch,epochs(s)?.capabilityEpoch,s?.core?.available!==false]);
 const rev=(kind,row)=>kind==='mcp'?row.catalogueRevision:row.revision;
 const rows=(s,kind)=>list(s?.[kind]);
 const title=(kind,row)=>kind==='skills'?row.info?.name||row.id:kind==='modules'?row.name||row.id:row.serverInfo?.name||row.id;
 function stateLabel(kind,row,s){
  if(kind==='skills')return row.active?'Активен в этом проекте':'Отключён';
  if(kind==='mcp')return {ready:'Соединение готово',disconnected:'Нет соединения',catalogue_stale:'Каталог устарел'}[row.state]||'Состояние не сообщено';
  const states=[],statuses={failed:'ошибка процесса',degraded:'проверка процесса не пройдена',starting:'запускается',stopping:'останавливается',installed_disabled:'отключён'};
  for(const [entries,scope,ready] of [[s.moduleModel,'Для модели','Активен для модели'],[s.moduleUI,'Экран','Экран активен']]){
   const active=list(entries).find(x=>x.id===row.id&&x.projectId===s.folder&&x.revision===row.revision);
   if(active)states.push(active.state==='ready'?ready:scope+': '+(statuses[active.state]??'состояние не сообщено'));
  }
  return states.join(' · ')||'Установлен; активация отдельно';
 }
 const fail=code=>{throw Object.assign(Error(code),{code})};
 function validTarget(s,t){
  if(!s?.folder||s.core?.available===false||t.projectId!==s.folder||!kinds.includes(t.kind)||t.scope!==stamp(s))return false;
  const row=rows(s,t.kind).find(r=>r.id===t.id);return !!row&&rev(t.kind,row)===t.revision&&!row.pendingRevision;
 }
 // An explicit transfer is inert: no click/change, no dispatch, no approval. If
 // existing input differs, return a conflict before changing ANY field.
 function openNative({document:doc,getState,openLegacy},target){
  const s=getState();if(!validTarget(s,target))fail('STALE_SCOPE');
  const row=rows(s,target.kind).find(r=>r.id===target.id),fields=[];let focus;
  if(target.kind==='mcp'&&target.tool!==undefined){
   if(row.state!=='ready'||!list(row.tools).some(t=>t.name===target.tool))fail('STALE_REVISION');
   let args;try{args=JSON.parse(target.arguments)}catch{fail('INVALID_ARGUMENTS')}
   if(!args||typeof args!=='object'||Array.isArray(args)||JSON.stringify(args).length>1048576)fail('INVALID_ARGUMENTS');
   fields.push(['mcpConnection',target.id],['mcpTool',target.tool],['mcpArgs',target.arguments]);focus='mcpArgs';
  }else if(target.kind==='skills'&&target.path!==undefined){
   if(!row.active||!list(row.manifest).some(f=>f.path===target.path))fail('SKILL_INACTIVE');
   fields.push(['skillsChoice',target.id],['skillsPath',target.path]);focus='skillsPath';
  }else focus=target.kind==='modules'?'installedModules':target.kind==='skills'?'skillsList':'mcpConnections';
  const nodes=fields.map(([id,value])=>{const node=doc.getElementById(id);if(!node)fail('NATIVE_FORM_UNAVAILABLE');return {id,node,value,old:node.value}});
  const conflicts=nodes.filter(({old,value})=>old!==''&&old!==value).map(x=>x.id);
  if(conflicts.length&&target.replace!==true)return {conflict:true,fields:conflicts};
  // Validate again after preparing all values; never partially overwrite forms.
  if(!validTarget(getState(),target))fail('STALE_SCOPE');
  for(const {node,value}of nodes)node.value=value;
  try{openLegacy(focus)}catch(error){for(const {node,old}of nodes)node.value=old;throw error}
  if(!nodes.length){
   const parent=doc.getElementById(focus),needle=target.kind==='modules'?row.id:target.kind==='skills'?row.info?.name:JSON.stringify(row.id);
   const nativeRow=Array.from(parent?.children??[]).find(n=>n.textContent.includes(needle)&&n.textContent.includes(target.kind==='mcp'?row.id:row.revision));
   if(nativeRow){nativeRow.tabIndex=-1;nativeRow.focus({preventScroll:true})}
  }
  return {opened:true,projectId:s.folder,id:target.id,fields:fields.map(([id])=>id)};
 }
 function dispose(container){const view=views.get(container);if(view)view.dispose()}
 function mount(container,state,helpers={}){
  const previous=views.get(container),old=previous?.capture(true)??bookmarks.get(container);previous?.dispose();
  const doc=container.ownerDocument,requestedRoute=kinds.includes(helpers.route)?helpers.route:'modules';let snapshot=state,route=old?.requestedRoute===requestedRoute&&old?.project===state.folder?old.route:requestedRoute,query='',selected=null,inspection=null,dead=false,generation=0,pending=false,message='',conflict=null,args='{}',argumentError='',tool='',resource='SKILL.md';
  if(old?.project===state.folder){query=old.query??'';if(old.route===route)selected=old.selected;}
  if(old?.scope===stamp(state)&&old.route===route&&state.core?.available!==false){const row=rows(state,route).find(r=>r.id===selected);if(row&&rev(route,row)===old.revision&&!row.pendingRevision){inspection=old.inspection??null;args=old.args??'{}';tool=old.tool??'';resource=old.resource??'SKILL.md';}}
  const current=()=>typeof helpers.getState==='function'?helpers.getState():snapshot;
  const keyNodes=new Map();
  function el(tag,copy,key){const n=doc.createElement(tag);if(copy!==undefined)n.textContent=String(copy);if(key){n.id='stage4Extensions-'+key;n.setAttribute('data-extensions-key',key);keyNodes.set(key,n)}return n}
  function button(label,key,fn,disabled=false){const n=el('button',label,key);n.type='button';n.disabled=disabled;n.onclick=async()=>{if(dead||n.disabled)return;try{return await fn()}catch{message='Не удалось открыть форму. Данные не отправлены.';draw(key)}};return n}
  function fresh(){const s=current();return !dead&&s?.folder===snapshot.folder&&stamp(s)===stamp(snapshot)}
  function activeRow(){return rows(snapshot,route).find(r=>r.id===selected)}
  function target(extra={}){const row=activeRow();return {projectId:snapshot.folder,kind:route,id:row.id,revision:rev(route,row),scope:stamp(snapshot),...extra}}
  function native(extra={}){
   if(!fresh()){invalidate();return}
   const t=target(extra),result=typeof helpers.openNative==='function'?helpers.openNative(t):openNative({document:doc,getState:current,openLegacy:helpers.openLegacy},t);
   return Promise.resolve(result).then(r=>{if(!fresh())return;if(r?.conflict){conflict=t;message='В штатной форме есть другой черновик. Поля не изменены.';draw('keep-native')}else{conflict=null;message='Открыта штатная форма. Проверьте проект и точные параметры; запуск и решение — отдельно.';draw()}});
  }
  function legacy(id){if(!fresh()){invalidate();return}if(typeof helpers.openLegacy!=='function')return;helpers.openLegacy(id)}
  function invalidate(){generation++;pending=false;inspection=null;conflict=null;args='{}';argumentError='';tool='';resource='SKILL.md';message='Контекст изменён. Обновите раздел и проверьте действие заново.';draw('refresh')}
  async function inspect(id){
   if(pending||!fresh()){if(!fresh())invalidate();return}
   selected=id;inspection=null;conflict=null;message='';args='{}';argumentError='';tool='';resource='SKILL.md';const row=activeRow(),request={projectId:snapshot.folder,kind:route,id,revision:rev(route,row),epochs:{...epochs(snapshot)}},bound=stamp(snapshot),seq=++generation;
   pending=true;draw(container.contains(doc.activeElement)?'detail-title':undefined);
   try{
    const result=await helpers.inspect(request);
    if(dead||generation!==seq)return;if(!fresh()||bound!==stamp(current())){invalidate();return}
    if(result?.projectId!==request.projectId||result?.kind!==request.kind||result?.id!==id||result?.revision!==request.revision||JSON.stringify(result.epochs)!==JSON.stringify(request.epochs))throw Error('STALE_SCOPE');
    const now=rows(current(),route).find(r=>r.id===id);if(!now||rev(route,now)!==request.revision||now.pendingRevision){invalidate();return}
    inspection=result.detail;tool=list(inspection.tools)[0]?.name??'';resource=list(inspection.manifest)[0]?.path??'SKILL.md';message='Проверены данные выбранной ревизии. Это не активация и не разрешение действия.';
   }catch(error){if(!dead&&seq===generation){inspection=null;message=['STALE_SCOPE','STALE_REVISION','REVISION_CHANGED'].includes(error?.code)?'Контекст или ревизия изменены. Повторите проверку.':error?.code==='POLICY_DENIED'?'Просмотр запрещён правилами Core.':'Не удалось проверить расширение. Окно продолжает работать; повторите проверку или откройте штатную форму.';}}
   finally{if(!dead&&seq===generation){pending=false;draw()}}
  }
  function renderDetails(area){
   const row=activeRow();if(!row){area.append(el('p','Выберите расширение для проверки.'));return}
   const heading=el('h2',title(route,row),'detail-title');heading.tabIndex=-1;area.append(heading,el('p','ID: '+row.id),el('p','Область: '+snapshot.folder),el('p',stateLabel(route,row,snapshot)));
   area.append(el('p',{modules:'Полное отключение закрывает экран и прекращает доступ к инструментам модуля для следующих вызовов. Уже полученные результаты остаются в истории.',mcp:'После отзыва соединения следующий вызов через него блокируется. Отзыв не отменяет уже совершённые действия сервера.',skills:'После отзыва у проекта больше нет доступа к ресурсу или следующему запуску скрипта навыка. Уже сохранённые результаты не удаляются.'}[route]));
   area.append(button('Управление и отдельное решение…','manage',()=>native(),pending));
   if(!inspection){area.append(el('p',pending?'Проверка выбранной ревизии…':'Подробности загружаются только по явной проверке.'));return}
   if(route==='modules'){
    const d=inspection;area.append(el('h3','Совместимость и доверие'),el('p','Core API '+d.coreApi+' · manifest и SHA-256 проверены; рабочий процесс не запущен.'),el('pre',JSON.stringify({origin:d.origin,version:d.version,revision:d.revision,trust:d.trust,runtime:d.runtime,ui:d.ui,settings:d.settings},null,2)),el('h3','Контракт инструментов'),el('pre',JSON.stringify(d.tools,null,2)),el('p','Настройки, активация для модели, экран и отключение — отдельные действия в штатном управлении. Активация не выдаёт доступ к данным.'));
   }else if(route==='mcp'){
    const d=inspection;area.append(el('h3','Соединение и каталог'),el('pre',JSON.stringify({state:d.state,transport:d.transport,protocolVersion:d.protocolVersion,authentication:d.authentication,configuration:d.configuration,serverInfo:d.serverInfo,catalogueRevision:d.catalogueRevision},null,2)));
    const label=el('label','Инструмент'),select=el('select',undefined,'tool');select.setAttribute('aria-label','Инструмент MCP');
    for(const spec of list(d.tools)){const option=el('option',spec.name);option.value=spec.name;select.append(option)}select.value=tool;select.onchange=()=>{tool=select.value;conflict=null;draw('tool')};label.append(select);area.append(label);
    const spec=list(d.tools).find(t=>t.name===tool);area.append(el('h3','Схема выбранного инструмента'),el('pre',JSON.stringify(spec??{},null,2)));
    const argLabel=el('label','Аргументы JSON (данные, не права)'),editor=el('textarea',undefined,'arguments'),error=el('p',argumentError,'arguments-error');error.setAttribute('role','status');editor.value=args;editor.rows=7;editor.spellcheck=false;editor.setAttribute('aria-invalid',String(!!argumentError));editor.setAttribute('aria-describedby',error.id);editor.oninput=()=>{args=editor.value;argumentError='';editor.setAttribute('aria-invalid','false');error.textContent='';conflict=null};argLabel.append(editor);area.append(argLabel,error);
    area.append(button('Передать в штатную форму вызова…','transfer-mcp',()=>{try{const a=JSON.parse(args);if(!a||typeof a!=='object'||Array.isArray(a))throw Error()}catch{argumentError='Аргументы: нужен JSON-объект. Ввод сохранён; вызов не отправлен.';message=argumentError;draw('arguments');return}return native({tool,arguments:args})},d.state!=='ready'||!tool));
    area.append(el('p','Передача не вызывает инструмент. Полная схема, policy, согласие, срок, отмена и отзыв проверяются Core при отдельном запуске. Ошибка соединения не закрывает окно.'));
   }else{
    const d=inspection;area.append(el('h3','Инструкция (недоверенные данные)'),el('pre',d.instruction),el('h3','Шаблоны, ресурсы и скрипты'),el('pre',JSON.stringify(d.manifest,null,2)),el('p',d.runtime),el('p',d.dependencies));
    const label=el('label','Ресурс навыка'),select=el('select',undefined,'resource');select.setAttribute('aria-label','Ресурс навыка');for(const r of list(d.manifest)){const option=el('option',r.path);option.value=r.path;select.append(option)}select.value=resource;select.onchange=()=>{resource=select.value;conflict=null};label.append(select);area.append(label,button('Открыть ресурс в штатной форме…','transfer-skill',()=>native({path:resource}),!row.active));
    area.append(el('p','Чтение — отдельное действие. Скрипт выполняется только через управляемый Terminal с точной командой и новой проверкой прав. allowed-tools в тексте не выдаёт разрешений.'));
   }
  }
  function draw(focusKey){
   if(dead)return;const focused=doc.activeElement,key=focusKey??(container.contains(focused)?focused?.dataset?.extensionsKey:null),selection=container.contains(focused)&&typeof focused.selectionStart==='number'?{value:focused.value,start:focused.selectionStart,end:focused.selectionEnd,direction:focused.selectionDirection}:null,scroll=container.scrollTop;keyNodes.clear();container.classList.add('stage4-extensions');
   const head=el('h1','Модули, MCP и навыки','heading');head.tabIndex=-1;const output=el('p',message,'status');output.setAttribute('role','status');output.setAttribute('aria-live','polite');
   const tabs=el('nav');tabs.setAttribute('aria-label','Тип расширения');for(const kind of kinds){const b=button(labels[kind],'tab-'+kind,()=>{generation++;pending=false;route=kind;selected=null;inspection=null;conflict=null;query='';message='';args='{}';argumentError='';draw('tab-'+kind)});b.setAttribute('aria-current',kind===route?'page':'false');tabs.append(b)}
   container.replaceChildren(head,el('p','Проект: '+(snapshot.folder||'не выбран')),tabs,output);
   if(!snapshot.folder||snapshot.core?.available===false){container.append(el('p',!snapshot.folder?'Выберите проект.':'Core недоступен. Старый снимок не подтверждает доступ.'));return}
   const toolbar=el('div');toolbar.className='stage4-extensions-toolbar';
   const search=el('input',undefined,'search');search.type='search';search.value=query;search.setAttribute('aria-label','Поиск расширений');search.placeholder='Название или идентификатор';search.oninput=()=>{query=search.value;draw('search')};toolbar.append(search,button('Обновить','refresh',()=>typeof helpers.refresh==='function'?helpers.refresh():undefined),button(route==='modules'?'Установка локально / GitHub…':route==='mcp'?'Настроить соединение…':'Импорт навыка…','install',()=>legacy({modules:'installPanel',mcp:'mcpPanel',skills:'skillsPanel'}[route])),button('Terminal: команда и вывод…','terminal',()=>legacy('terminalPanel')));container.append(toolbar);
   const layout=el('div');layout.className='stage4-extensions-layout';const catalog=el('section'),details=el('section');catalog.setAttribute('aria-label',labels[route]);details.setAttribute('aria-label','Проверка расширения');
   const visible=rows(snapshot,route).filter(r=>(title(route,r)+' '+r.id).toLocaleLowerCase().includes(query.toLocaleLowerCase()));
   if(!visible.length)catalog.append(el('p',rows(snapshot,route).length?'Нет совпадений.':'В этом разделе пока нет расширений. Установка и соединение выполняются отдельно.'));
   for(const row of visible){const card=el('article');card.className='stage4-extensions-card';if(row.id===selected)card.setAttribute('data-selected','true');card.append(el('h2',title(route,row)),el('p',row.id),el('p',stateLabel(route,row,snapshot)),el('p',route==='mcp'?'Каталог: '+(row.catalogueRevision||'нет данных'):'Ревизия: '+(row.revision||'нет данных')));
    if(row.origin)card.append(el('pre',JSON.stringify(row.origin,null,2)));if(row.pendingRevision)card.append(el('p','Обновление ожидает освобождения предыдущей ревизии.'));
    const unavailable=!helpers.inspect||!epochs(snapshot)||!rev(route,row)||!!row.pendingRevision;
    const b=button('Проверить: '+title(route,row),'inspect-'+row.id,()=>inspect(row.id),pending||unavailable);b.setAttribute('aria-pressed',String(row.id===selected));b.onkeydown=e=>{if(!['ArrowDown','ArrowUp'].includes(e.key))return;e.preventDefault();const buttons=Array.from(catalog.querySelectorAll('button')).filter(x=>!x.disabled),i=buttons.indexOf(b);buttons[(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus()};card.append(b);if(!helpers.inspect)card.append(el('p','Проверка приложения ещё не подключена. Доступно штатное управление.'));catalog.append(card);
   }
   renderDetails(details);if(conflict){details.append(el('p','Заменить только выбранные поля? Остальные параметры, обработчики и права сохранятся.'),button('Оставить черновик и открыть форму','keep-native',()=>{const id=conflict.kind==='mcp'?'mcpArgs':'skillsPath';conflict=null;legacy(id)}),button('Заменить выбранные поля без запуска','replace-native',()=>native({...conflict,replace:true})));}
   layout.append(catalog,details);container.append(layout,el('p','Рабочий процесс, MCP-процесс и скрипт — доверенный код с правами пользователя, не OS sandbox. Просмотр и установка не предоставляют права инструментам.'));
   container.scrollTop=scroll;if(key&&keyNodes.get(key)&&!keyNodes.get(key).disabled){const node=keyNodes.get(key);node.focus({preventScroll:true});if(selection&&node.value===selection.value)node.setSelectionRange?.(selection.start,selection.end,selection.direction)}
  }
  const view={capture:includeContent=>({project:snapshot.folder,route,requestedRoute,selected,query,...(includeContent?{scope:stamp(snapshot),revision:activeRow()&&rev(route,activeRow()),inspection,args,tool,resource,focus:container.contains(doc.activeElement)?{key:doc.activeElement.dataset?.extensionsKey,value:doc.activeElement.value,start:doc.activeElement.selectionStart,end:doc.activeElement.selectionEnd,direction:doc.activeElement.selectionDirection}:null}:{})}),update(next){if(dead)return;const before=stamp(snapshot),row=activeRow(),oldRevision=row&&rev(route,row);snapshot=next;if(stamp(next)!==before){selected=null;inspection=null;query='';generation++;pending=false;args='{}';argumentError='';conflict=null;message=''}else if(selected){const now=activeRow();if(!now||rev(route,now)!==oldRevision||now.pendingRevision){inspection=null;generation++;pending=false;conflict=null;args='{}';argumentError='';message='Расширение изменилось. Нужна новая проверка.'}}draw()},dispose(){if(dead)return;bookmarks.set(container,view.capture());dead=true;generation++;inspection=null;conflict=null;args='';container.replaceChildren();if(views.get(container)===view)views.delete(container)}};
  views.set(container,view);const savedFocus=old?.scope===stamp(state)?old?.focus:null;draw(savedFocus?.key);const restored=savedFocus?.key&&keyNodes.get(savedFocus.key);if(restored&&restored.value===savedFocus.value&&typeof savedFocus.start==='number')restored.setSelectionRange?.(savedFocus.start,savedFocus.end,savedFocus.direction);return view;
 }
 root.Stage4Extensions=Object.freeze({mount,dispose,openNative});
})(typeof window==='undefined'?globalThis:window);
