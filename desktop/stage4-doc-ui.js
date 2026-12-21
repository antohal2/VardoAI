/* S06/S07 · isolated renderer. See stage4-doc-integration.md for host contract.
 * mount/update/navigation are read-only; only explicit controls read sources.
 * Raw HTML, Markdown links/images and CSV formulas are inert text, never DOM.
 * clear() invalidates all pending callbacks, contents and cached editor state.
 */
(function(root){
 'use strict';
 const mounts=new WeakMap(),array=x=>Array.isArray(x)?x:[],plain=x=>typeof x==='string'?x:'',json=x=>JSON.stringify(x,null,2);
 const epochs=s=>s?.artifactEpochs??s?.epochs;
 const scope=s=>JSON.stringify({project:s?.folder,epochs:epochs(s),roots:array(s?.project?.roots).map(r=>[r.folder,r.enabled,r.dev,r.ino]),sources:array(s?.project?.sources).map(r=>[r.id,r.enabled,r.root,r.file])});
 const fail=code=>Object.assign(Error(code),{code});
 const sameEpoch=(a,b)=>a?.contextEpoch===b?.contextEpoch&&a?.capabilityEpoch===b?.capabilityEpoch;
 function mount(container,state,helpers={}){
  if(mounts.has(container)){const old=mounts.get(container);old.update(state);return old;}
  if(!container?.ownerDocument)throw Error('Stage4Docs requires a container');
  const doc=container.ownerDocument,host=doc.createElement('section');host.className='stage4-docs';host.setAttribute('aria-label','Файлы и документы проекта');container.append(host);
  let snapshot=state,binding=scope(state),generation=0,busy=false,notice='',selected=null,opened=null,editor=null,comparison=null,unknownMutation=false;
  let rootId='',folder='',query='',listing=null,listRequest=null,preview=null,createForm=null,moveForm=null;
  const tree=new Map(),anchors=new Map(),treeKey=(r,p)=>JSON.stringify([r,p]);
  const TREE_NODES=32,TREE_DEPTH=8;let compareSides=[null,null],fileComparison=null;
  let routeRevision=0,route=state?.route??helpers.route??'docs',documents=array(state?.stage4Documents??state?.documents);
  const api=helpers.api??root.vardo;
  const make=(tag,copy,key)=>{const n=doc.createElement(tag);if(copy!==undefined)n.textContent=String(copy);if(key)n.setAttribute('data-doc-key',key);return n;};
  const online=()=>!!snapshot?.folder&&snapshot?.core?.available!==false&&Number.isSafeInteger(epochs(snapshot)?.contextEpoch)&&Number.isSafeInteger(epochs(snapshot)?.capabilityEpoch);
  const roots=()=>array(snapshot?.project?.roots).filter(r=>r.enabled);
  const rootAllowed=id=>roots().some(r=>r.folder===id);
  const sourceAllowed=s=>rootAllowed(s.rootId)&&!array(snapshot?.project?.sources).some(x=>x.root===s.rootId&&x.file===s.path&&!x.enabled)&&(!s.sourceId||array(snapshot?.project?.sources).some(x=>x.id===s.sourceId&&x.enabled));
  const allowed=d=>d?.projectId===snapshot.folder&&d.available!==false&&(d.kind==='managed'?rootAllowed(snapshot.folder):sourceAllowed(d.source))&&array(d.lineage).every(sourceAllowed);
  function button(title,key,fn,disabled=false){const n=make('button',title,key);n.type='button';n.disabled=disabled||busy||!online();n.onclick=async()=>{if(n.disabled||busy)return;try{return await fn();}catch(e){notice=message(e);draw();}};return n;}
  function accessHint(code,r=rootId,relative=''){
   if(!['FILE_ACCESS_DENIED','FILE_IO'].includes(code))return '';
   const denied=code==='FILE_ACCESS_DENIED';
   const docs=/^\/Users\/[^/]+\/Documents(?:\/|$)/.test([r,relative].filter(Boolean).join('/').replace(/\/+/g,'/'));
   const reason=denied?'macOS отказала в доступе. ':'Не удалось прочитать данные. Проверьте, что папка доступна. ';
   return reason+(docs?'Проверьте доступ VardoAI к «Документам» в macOS. Откройте «Системные настройки» → «Конфиденциальность и безопасность» → «Файлы и папки» → VardoAI → «Документы». Если приложения нет в списке, выберите папку заново и подтвердите запрос macOS. ':'Проверьте права на чтение и при необходимости выберите папку заново. ')+'Повторите действие.';
  }
  function message(e){const code=e?.code??e?.message??'DOCUMENT_FAILED';if(e?.uiMessage)return e.uiMessage;
   if(e?.readHint)return e.readHint;
   if(['APPROVAL_DENIED','CANCELLED'].includes(code)){
    const denied=code==='APPROVAL_DENIED';
    if(['createManaged','importManaged'].includes(e.operation))return (denied?'Вы отклонили создание управляемого документа.':'Создание управляемого документа отменено.')+' Документ не создан; исходные файлы не изменены.';
    if(e.operation==='save'&&editor?.status==='saved')return (denied?'Вы отклонили изменение.':'Изменение отменено.')+' Черновик сохранён.';
    return denied?'Вы отклонили действие. Изменения не применены.':'Действие отменено. Изменения не применены.';
   }
   return ({VERSION_CONFLICT:'Версия изменилась. Черновик сохранён; сравните тексты.',DRAFT_CONFLICT:'Другой редактор изменил черновик. Ваш текст сохранён отдельной веткой.',SOURCE_REVOKED:'Доступ отозван. Содержимое скрыто.',REVISION_CONFLICT:'Исходный файл изменился. Черновик сохранён; запись не выполнена.',WRITE_UNKNOWN:'Исход записи неизвестен. Черновик сохранён; повтор заблокирован до сверки квитанции.',STALE_VIEW:'Контекст изменился. Откройте объект заново.',CORE_UNAVAILABLE:'Core недоступен. Черновик не считается сохранённым.',MEMORY_UNVERIFIED:'Редактирование отчёта с памятью пока недоступно; откройте его через проверенный просмотр результата.'})[code]??String(code);}
  function info(parent,title,value){const d=make('details'),s=make('summary',title),p=make('pre',typeof value==='string'?value:json(value));d.append(s,p);parent.append(d);}
  function field(parent,title,key,value,oninput,tag='input'){const l=make('label',title),n=make(tag,undefined,key);n.disabled=busy||!online();n.value=value;n.oninput=()=>{const result=oninput(n.value);result?.catch?.(()=>{});return result;};if(tag==='textarea'){n.spellcheck=false;n.setAttribute('aria-label',title);}l.append(n);parent.append(l);return n;}
  function pick(parent,title,key,values,value,change){const l=make('label',title),s=make('select',undefined,key);s.disabled=busy||!online();for(const [v,label] of values){const o=make('option',label);o.value=v;s.append(o);}s.value=value;s.onchange=async()=>{if(s.disabled)return;try{await change(s.value)}catch(e){notice=message(e);draw()}};l.append(s);parent.append(l);return s;}
  function key(name){return Array.from(host.querySelectorAll('[data-doc-key]')).find(n=>n.getAttribute('data-doc-key')===name);}
  function invalidate(reason='Контекст изменился. Откройте объект заново.'){
   generation++;opened=null;editor=null;comparison=null;preview=null;listing=null;listRequest=null;createForm=null;moveForm=null;selected=null;busy=false;documents=[];tree.clear();anchors.clear();compareSides=[null,null];fileComparison=null;folder='';query='';notice=reason;draw();
  }
  function update(next){const old=binding;snapshot=next;binding=scope(next);documents=array(next?.stage4Documents??next?.documents);if(next?.route&&next.route!==route){route=next.route;routeRevision++;}
   if(old!==binding||!online()||opened&&!allowed(opened.document)||preview&&!sourceAllowed(preview.source))invalidate(!online()?'Core недоступен. Содержимое скрыто.':'Контекст или права изменились. Содержимое скрыто.');else draw();
  }
  async function fresh(token){
   if(token!==generation||!online())throw fail('STALE_VIEW');if(typeof helpers.getState!=='function')throw fail('CORE_UNAVAILABLE');const expected=binding;let next;
   try{next=await helpers.getState()}catch{if(token===generation){snapshot={...snapshot,core:{available:false}};invalidate('Core недоступен. Содержимое скрыто.');}throw fail('CORE_UNAVAILABLE');}
   if(token!==generation||expected!==binding)throw fail('STALE_VIEW');
   if(scope(next)!==expected||next?.core?.available===false){snapshot=next;binding=scope(next);invalidate('Контекст или права изменились. Содержимое скрыто.');throw fail('STALE_VIEW');}
   snapshot=next;return next;
  }
  async function call(request,token=generation){await fresh(token);const response=await api.stage4Docs(snapshot.folder,request);if(token!==generation)throw fail('STALE_VIEW');await fresh(token);if(response?.epochs&&!sameEpoch(response.epochs,epochs(snapshot)))throw fail('STALE_VIEW');if(!response?.ok&&!['DRAFT_CONFLICT','VERSION_CONFLICT'].includes(response?.code))throw Object.assign(fail(response?.code??'DOCUMENT_FAILED'),response,{operation:request.operation});return response;}
  async function files(request,token=generation){await fresh(token);if(typeof helpers.files!=='function')throw fail('FILES_HOST_REQUIRED');const mutating=['write_text','move'].includes(request.operation);if(mutating&&unknownMutation)throw fail('WRITE_UNKNOWN');try{const p=snapshot.folder,r=await helpers.files(p,request);if(token!==generation)throw fail('STALE_VIEW');await fresh(token);if(!r?.ok)throw Object.assign(fail(r?.code??'FILES_FAILED'),r);if(r.epochs&&!sameEpoch(r.epochs,epochs(snapshot)))throw fail('STALE_VIEW');if(mutating){tree.clear();listing=null;listRequest=null;fileComparison=null;compareSides=[null,null]}return r;}catch(e){
   if(!mutating&&token===generation&&accessHint(e.code,request.rootId,request.path)){
    e.readHint=accessHint(e.code,request.rootId,request.path);
    listing=null;listRequest=null;preview=null;
    if(request.operation==='list')dropBranch(request.rootId,request.path);
   }
   if(mutating&&!['DESTINATION_EXISTS','REVISION_CONFLICT','INVALID_INPUT','SCOPE_DENIED','POLICY_DENIED','APPROVAL_DENIED','CANCELLED','STALE_EPOCH','UNSUPPORTED_FILE','UNSUPPORTED_ATOMIC_REPLACE'].includes(e.code))unknownMutation=true;throw e;}}
  async function action(work){if(busy)return;const token=generation;busy=true;notice='Выполняется…';draw();try{await work(token)}catch(e){if(token===generation){notice=message(e);e.uiMessage=notice;if(['SOURCE_REVOKED','STALE_VIEW','SCOPE_DENIED','POLICY_DENIED','STALE_EPOCH','CANCELLED'].includes(e.code)){opened=null;preview=null;editor=null;comparison=null;tree.clear();anchors.clear();listing=null;listRequest=null;compareSides=[null,null];fileComparison=null;}throw e}}finally{if(token===generation){busy=false;draw()}}}
  function remember(d){const {drafts,versions,unknownPublications,...metadata}=d;documents=[metadata,...documents.filter(x=>x.id!==d.id)];}
  async function reload(){return action(async token=>{const r=await call({operation:'list'},token);documents=r.documents;notice=documents.length?'Список обновлён.':'Пока нет документов. Выберите Markdown-файл в разделе «Файлы».';});}
  async function selectDocument(d){if(!allowed(d))throw fail('SOURCE_REVOKED');if(editor&&editor.status!=='saved')throw fail('Сначала сохраните черновик или завершите редактирование.');return action(async token=>{const r=await call({operation:'metadata',documentId:d.id},token);selected=d.id;opened={document:r.document,version:null,text:null};editor=null;comparison=null;notice='Выберите версию и явно откройте её. Содержимое ещё не прочитано.';});}
  async function openVersion(id){if(!opened)return;const d=opened.document;return action(async token=>{const r=await call({operation:'open',documentId:d.id,versionId:id},token);if(r.document.projectId!==snapshot.folder||r.version.documentId!==d.id)throw fail('STALE_VIEW');opened=r;selected=d.id;editor=null;comparison=null;remember(r.document);notice='Открыт проверенный снимок. Повторное чтение — только по кнопке.';});}
  async function beginEdit(){if(editor||typeof opened?.text!=='string')return;const token=generation;editor={documentId:opened.document.id,baseVersionId:opened.version.id,id:null,revision:0,text:opened.text,status:'pending',chain:Promise.resolve(),unknown:false};draw();await persist(editor,token);}
  function status(copy){if(key('draft-status'))key('draft-status').textContent=copy;}
  function persist(ed,token=generation){const body=ed.text;comparison=null;if(opened?.document.kind==='managed'&&key('save-version'))key('save-version').disabled=true;ed.status='pending';status('Черновик сохраняется…');ed.chain=ed.chain.catch(()=>{}).then(async()=>{
   if(editor!==ed||token!==generation)return;
   try{const r=await call({operation:'draft',documentId:ed.documentId,draftId:ed.id,revision:ed.revision,baseVersionId:ed.baseVersionId,text:body},token);if(editor!==ed||token!==generation)return;ed.id=r.draft.id;ed.revision=r.draft.revision;ed.status='saved';ed.unknown=r.draft.state==='unknown';if(r.code)notice=message(r);status(r.code?message(r):ed.text===body?'Черновик сохранён на диске':'Сохраняются следующие изменения…');}
   catch(e){if(editor!==ed||token!==generation)return;ed.status='error';status('Не сохранено: '+message(e));throw e;}
  });return ed.chain;}
  async function flush(){const ed=editor;if(ed){await ed.chain;if(ed.status!=='saved')throw fail('Черновик не сохранён. Повторите сохранение черновика.');}}
  async function saveVersion(){const ed=editor;if(!ed||ed.unknown)return;await flush();if(opened?.document.kind==='managed'&&(!comparison||comparison.draft.revision!==ed.revision))throw fail('Сначала покажите изменения сохранённого черновика.');return action(async token=>{
   let r;try{r=await call({operation:'save',documentId:ed.documentId,draftId:ed.id,revision:ed.revision},token)}catch(e){if(editor===ed&&!['VERSION_CONFLICT','REVISION_CONFLICT','STALE_SOURCE','DRAFT_CONFLICT','DOCUMENT_BUSY','POLICY_DENIED','APPROVAL_DENIED','CANCELLED'].includes(e.code))ed.unknown=true;throw e;}
   if(!r.ok){notice=message(r);if(r.document){opened.document=r.document;remember(r.document)}return;}
   // Publication response is not a content read. Do not invent text or open it
   // implicitly; previous preview remains exact until the next explicit open.
   opened={document:r.document,version:r.version,text:null,artifact:r.artifact,receipt:r.receipt};remember(r.document);editor=null;comparison=null;notice=r.document.kind==='managed'?'Редакция применена к управляемому документу: добавлена внутренняя версия. Обычные файлы не изменены.':'Создана отдельная неизменяемая версия. Предыдущая версия и оригинал не заменены.';
  });}
  async function compareDraft(){await flush();const ed=editor;return action(async token=>{const r=await call({operation:'compare',documentId:ed.documentId,draftId:ed.id},token);comparison=r;notice=r.different?'Текущая версия отличается от черновика.':'Тексты совпадают.';});}
  async function rebase(){if(!editor||!comparison)return;const ed=editor;ed.baseVersionId=comparison.currentVersion.id;comparison=null;await persist(ed);notice='Черновик привязан к показанной текущей версии; запись ещё не выполнена.';draw();}
  async function recover(draft){const token=generation;return action(async()=>{const r=await call({operation:'drafts',documentId:opened.document.id},token),found=r.drafts.find(x=>x.id===draft.id);if(!found)throw fail('DRAFT_SCOPE');editor={...found,status:'saved',chain:Promise.resolve(),unknown:found.state==='unknown'};comparison=null;notice='Восстановлен сохранённый черновик. Новая версия создаётся отдельно.';});}
  function dropBranch(r,p){for(const [k,n] of tree)if(n.rootId===r&&(n.path===p||!p||n.path.startsWith(p+'/')))tree.delete(k);}
  async function loadTree(r,p,cursor=null){return action(async token=>{
   if(!rootAllowed(r))throw fail('SOURCE_REVOKED');if(p.split('/').filter(Boolean).length>TREE_DEPTH)throw fail('TREE_DEPTH_LIMIT');
   const k=treeKey(r,p),previous=tree.get(k);if(!previous&&tree.size>=TREE_NODES)throw fail('TREE_NODE_LIMIT');
   if(cursor&&previous?.result.continuation!==cursor)throw fail('INVALID_CURSOR');
   const req={operation:'list',rootId:r,path:p,limit:50,cursor},result=await files(req,token);
   if(!cursor)dropBranch(r,p);
   const node={rootId:r,path:p,open:true,result:cursor?{...result,items:[...previous.result.items,...result.items]}:result};tree.set(k,node);
   listing=null;listRequest=null;preview=null;notice='Дерево — ограниченный снимок. Раскрытие и продолжение читают только выбранную папку.';
  });}
  async function toggleTree(r,p){const node=tree.get(treeKey(r,p));if(node){await fresh(generation);node.open=!node.open;draw();return;}return loadTree(r,p);}
  async function listFiles(operation='list',cursor=null){
   if(operation==='list'){const r=rootId,p=folder;await loadTree(r,p,cursor);if(tree.has(treeKey(r,p)))anchors.set(r,p);draw();return;}
   return action(async token=>{const req=cursor?{...listRequest,cursor}:{operation,rootId,query,limit:50,cursor:null,...(folder?{path:folder}:{})};const r=await files(req,token);listing=cursor?{...r,items:[...listing.items,...r.items]}:r;listRequest=req;preview=null;const warning=array(r.warnings).find(w=>accessHint(w.code,req.rootId,w.path));
   notice=warning?'Поиск выполнен не полностью. '+accessHint(warning.code,req.rootId,warning.path||req.path):'Результаты поиска — отдельный ограниченный снимок, не раскрытие всего дерева.';});
  }
  async function readFile(file,r=rootId){return action(async token=>{if(!sourceAllowed({rootId:r,path:file}))throw fail('SOURCE_REVOKED');const extension=file.split('.').pop().toLowerCase(),extract=['pdf','docx','xlsx'].includes(extension);const result=await files({operation:extract?'extract_document':'read_text',rootId:r,path:file,...(extract?{expectedRevision:null}:{})},token);preview={...result,source:{rootId:r,path:file,revision:result.revision??result.sha256},extraction:extract};moveForm=null;notice=extract?'Извлечение только поддержанных единиц. Не доказательство изучения всего документа.':'Открыт ограниченный текстовый снимок; ссылки и HTML не исполняются.';});}
  function selectCompare(side){if(!preview||preview.extraction||!preview.identity)throw fail('VERIFIED_TEXT_IDENTITY_REQUIRED');compareSides[side]={...preview.source,identity:preview.identity};fileComparison=null;draw();}
  async function compareFiles(){fileComparison=null;return action(async token=>{
   const [left,right]=compareSides;if(!left||!right)throw fail('SELECT_TWO_FILES');
   if(!sourceAllowed(left)||!sourceAllowed(right))throw fail('SOURCE_REVOKED');
   try{fileComparison=await files({operation:'compare_text',left,right},token);notice=fileComparison.different?'Тексты различаются. Сравнение только для чтения.':'Тексты совпадают. Сравнение только для чтения.';}
   catch(e){fileComparison=null;if(['STALE_SOURCE','REVISION_CONFLICT'].includes(e.code)){compareSides=[null,null];preview=null;notice='Файл изменился. Откройте и выберите оба файла заново; сравнение не опубликовано.';return;}throw e;}
  });}
  function renderTree(list,node,top=false){
   const items=make('ul');items.setAttribute('aria-label',node.rootId+'/'+node.path);
   for(const [i,item] of array(node.result.items).entries()){
    const full=(node.path?node.path+'/':'')+item.name,child=tree.get(treeKey(node.rootId,full)),row=make('li'),directory=item.type==='directory';
    const control=button((directory?(child?.open?'▾ ':'▸ '):'')+item.name,top?'file-'+i:'tree-file-'+treeKey(node.rootId,full),async()=>{
     if(directory)return toggleTree(node.rootId,full);
     const restoreFocus=doc.activeElement===control||doc.activeElement===doc.body,at=routeRevision;
     await readFile(full,node.rootId);
     if(restoreFocus&&routeRevision===at&&doc.activeElement===doc.body&&preview?.source.rootId===node.rootId&&preview.source.path===full)key('file-list')?.querySelector('button[aria-current="true"]')?.focus({preventScroll:true});
    },['symlink','other'].includes(item.type)||directory&&full.split('/').length>TREE_DEPTH);
    if(directory)control.setAttribute('aria-expanded',String(!!child?.open));
    else if(item.type==='file'&&preview?.source.rootId===node.rootId&&preview.source.path===full)control.setAttribute('aria-current','true');
    row.append(control);
    if(directory&&child?.open){row.append(button('Обновить папку','tree-refresh-'+treeKey(node.rootId,full),()=>loadTree(node.rootId,full)));renderTree(row,child);}
    items.append(row);
   }
   list.append(items);if(!node.result.items.length)list.append(make('p',node.result.truncated||array(node.result.warnings).length?'Список неполный.':'Папка пуста.'));
   info(list,'Границы папки '+(node.path||'/'),{completeness:node.result.completeness,truncated:node.result.truncated,warnings:node.result.warnings});
   if(node.result.continuation)list.append(button('Продолжить папку '+(node.path||'/'),top?'more':'tree-more-'+treeKey(node.rootId,node.path),()=>loadTree(node.rootId,node.path,node.result.continuation)));
   if(node.result.truncated)list.append(make('p','Достигнут предел снимка Core (до 512 элементов папки); продолжение не обещает полный обход.'));
  }
  function renderFileComparison(){
   const section=make('section',undefined,'file-comparison');section.append(make('h2','Сравнение двух выбранных текстовых файлов'));
   compareSides.forEach((s,i)=>{section.append(make('p',(i?'B: ':'A: ')+(s?s.rootId+'/'+s.path+' · '+s.revision:'не выбран')));if(s)section.append(button('Убрать '+(i?'B':'A'),'compare-clear-'+i,()=>{compareSides[i]=null;fileComparison=null;draw();}));});
   const same=compareSides[0]&&compareSides[1]&&compareSides[0].rootId===compareSides[1].rootId&&compareSides[0].path===compareSides[1].path;
   section.append(button('Сравнить A и B (без записи)','compare-files',compareFiles,!compareSides.every(Boolean)||same));
   if(fileComparison){const panes=make('div');panes.className='stage4-file-compare-panes';for(const [side,s] of [['A',fileComparison.left],['B',fileComparison.right]]){const pane=make('section');pane.append(make('h3',side+' · '+s.source.rootId+'/'+s.source.path),make('pre',s.text));info(pane,'Проверенная identity и SHA-256',{identity:s.identity,sha256:s.sha256,source:s.source});panes.append(pane);}section.append(panes);info(section,'Границы сравнения и квитанции',{readOnly:fileComparison.readOnly,scope:fileComparison.scope,receipts:fileComparison.receipts});}
   host.append(section);
  }
  async function importFile(managed=false){
   const source=preview?.source;if(!source)return;const start=generation,at=routeRevision,invoked=doc.activeElement===key('import');
   const request=managed?{operation:'importManaged',rootId:source.rootId,path:source.path,expectedRevision:source.revision,requestId:preview.managedRequestId??(preview.managedRequestId=root.crypto.randomUUID())}:{operation:'import',rootId:source.rootId,path:source.path};
   await action(async token=>{const r=await call(request,token);remember(r.document);
    if(at!==routeRevision)return;opened={document:r.document,version:r.version??null,text:null};selected=r.document.id;notice='Markdown зарегистрирован. Выберите версию для явного открытия.';});
   if(start!==generation||at!==routeRevision||route!=='files')return;
   // The busy redraw replaced the invoking button. Retain its Back bookmark,
   // but never move focus away from a control the user selected meanwhile.
   if(invoked&&doc.activeElement===doc.body)key('import')?.focus({preventScroll:true});
   await switchRoute('docs');
  }
  function switchRoute(next){if(next!==route)return navigate({route:next,projectId:snapshot.folder});}
  async function navigate(target){await flush();await fresh(generation);if(typeof helpers.navigate!=='function')throw fail('NAVIGATION_HOST_REQUIRED');return helpers.navigate(target);}
  function renderFiles(){
   const tools=make('div');tools.className='stage4-doc-toolbar';
   for(const run of array(snapshot?.runs))if(run.folder===snapshot.folder&&run.model==='Files v1'&&run.prompt==='Files · search_text'&&['Выполняется','Ожидает подтверждения','В очереди'].includes(run.status)&&api?.cancel){
    const stop=make('button','Остановить поиск · '+(run.file||rootId),'stop-search-'+run.id);stop.type='button';
    stop.onclick=async()=>{stop.disabled=true;try{await api.cancel(run.id)}catch{notice='Проверьте состояние поиска в журнале запусков.';draw()}};tools.append(stop);
   }
   pick(tools,'Разрешённый корень','root',roots().map(r=>[r.folder,r.folder]),rootId,async v=>{rootId=v;folder=anchors.get(v)??'';listing=null;listRequest=null;preview=null;moveForm=null;draw();});
   field(tools,'Папка относительно корня','folder',folder,v=>folder=v);tools.append(button('Показать папку','list',()=>listFiles()),button('Сбросить дерево','tree-reset',()=>{tree.clear();anchors.clear();listing=null;listRequest=null;preview=null;draw();}));
   field(tools,'Поиск','query',query,v=>{query=v;for(const name of ['search-paths','search-text'])if(key(name))key(name).disabled=!query||busy||!online();});tools.append(button('По пути','search-paths',()=>listFiles('search_paths'),!query),button('По тексту','search-text',()=>listFiles('search_text'),!query),button('Новый текстовый файл','new-file',()=>{createForm={path:'',text:''};draw();}));host.append(tools);
   if(createForm){const f=make('div');field(f,'Новый относительный путь','new-path',createForm.path,v=>createForm.path=v);field(f,'Текст (новый файл, без замены)','new-text',createForm.text,v=>createForm.text=v,'textarea');f.append(button('Создать отдельный файл','create',()=>action(async token=>{const r=await files({operation:'write_text',rootId,path:createForm.path,text:createForm.text,expectedRevision:null},token);preview={...r,source:{rootId,path:createForm.path,revision:r.sha256}};createForm=null;notice='Запись подтверждена Core: '+r.path;})),button('Отмена','cancel-create',()=>{createForm=null;draw();}));host.append(f);}
   const list=make('div',undefined,'file-list');list.setAttribute('aria-label','Раскрываемое дерево выбранного корня');
   if(folder)list.append(button('↑ Родительская папка','parent',()=>{folder=folder.split('/').slice(0,-1).join('/');return listFiles();}));
   const anchor=anchors.get(rootId),node=anchor===undefined?null:tree.get(treeKey(rootId,anchor));
   if(!node&&anchor!==undefined)list.append(make('p','Дерево устарело после записи: '+(anchor||'/')),button('Обновить','refresh-stale',()=>{folder=anchor;return loadTree(rootId,anchor)}));
   else if(!listing&&!node)list.append(make('p','Нажмите «Показать папку». Навигация сама не читает файлы.'));
   if(!listing&&node)renderTree(list,node,true);
   for(const [i,item] of array(listing?.items).entries()){const full=item.path;const row=make('div');row.setAttribute('role','listitem');row.append(button(full+(item.line?' · строка '+item.line:''),'file-'+i,()=>readFile(full,listRequest.rootId),item.type==='symlink'||item.type==='other'));if(item.text)row.append(make('pre',item.text));list.append(row);}host.append(list);
   host.append(make('p','Предел дерева: 32 снимка папок (включая свёрнутые), глубина 8; до 50 элементов за явное продолжение. Поиск выполняется отдельно.'));renderFileComparison();
   if(listing){info(host,'Границы списка и предупреждения',{completeness:listing.completeness,truncated:listing.truncated,warnings:listing.warnings,continuation:listing.continuation});if(listing.continuation)host.append(button('Продолжить список','more',()=>listFiles(listRequest.operation,listing.continuation)));}
   if(preview){const p=make('article');p.append(make('h2',preview.source.path));p.append(make('pre',preview.extraction?array(preview.units).map(u=>json(u.source)+'\n'+u.text+(u.formula?'\nФормула (не выполняется): '+u.formula:'')).join('\n\n'):preview.text??'Запись подтверждена; содержимое ещё не прочитано. Откройте файл явно.'));info(p,'Происхождение, границы и квитанция',{path:preview.path,sha256:preview.sha256,completeness:preview.completeness,status:preview.status,truncated:preview.truncated,warnings:preview.warnings,limits:preview.capabilities,receipts:preview.receipts??preview.receipt??'Host не передал квитанцию'});
    const registered=array(snapshot.project?.sources).filter(s=>s.enabled&&s.root===preview.source.rootId&&s.file===preview.source.path);
    p.append(button('В чат','attach',()=>navigate({route:'chat',projectId:snapshot.folder,source:{...preview.source,sourceId:registered[0].id,identity:preview.identity??null},launch:false}),registered.length!==1));
    if(!registered.length&&helpers.registerViewed&&preview.identity&&preview.runId&&/\.(txt|csv|md)$/i.test(preview.source.path)&&sourceAllowed(preview.source)){
     const seen=preview;
     p.append(button('Зарегистрировать источник…','register-viewed',()=>action(async token=>{
      await fresh(token);if(seen!==preview)throw fail('STALE_VIEW');
      if(!await helpers.registerViewed(seen.runId))notice='Регистрация отменена.';
     }),!snapshot.dialogState?.activeDialogId||!!snapshot.draft?.file||!!snapshot.draft?.sending));
    }
    if(registered.length!==1)p.append(make('p','Для черновика зарегистрируйте этот точный файл как источник проекта. Другой корень не подставляется.'));
    if(!preview.extraction&&typeof preview.text==='string')p.append(button('Выбрать как A','compare-a',()=>selectCompare(0),!preview.identity),button('Выбрать как B','compare-b',()=>selectCompare(1),!preview.identity));
    if(/\.(md|markdown)$/i.test(preview.source.path)){p.append(make('p','Обычный файл: правки сохраняются отдельно. Применение к этому пути недоступно.'));
     p.append(button('В документы (отдельная версия)','import',()=>importFile(false)),button('Импортировать как управляемый документ…','import-managed',()=>importFile(true)));}
    if(!preview.extraction)p.append(button('Переместить без замены','move-form',()=>{moveForm={rootId,path:''};draw();}));
    if(moveForm){pick(p,'Корень назначения','destination-root',roots().map(r=>[r.folder,r.folder]),moveForm.rootId,v=>moveForm.rootId=v);field(p,'Новый относительный путь','destination',moveForm.path,v=>moveForm.path=v);p.append(button('Переместить выбранную ревизию','move',()=>action(async token=>{const r=await files({operation:'move',rootId:preview.source.rootId,path:preview.source.path,destinationRootId:moveForm.rootId,destination:moveForm.path,expectedRevision:preview.sha256},token);notice='Перемещение подтверждено Core: '+r.path;preview=null;moveForm=null;listing=null;listRequest=null;tree.clear();anchors.clear();compareSides=[null,null];fileComparison=null;})));}host.append(p);
   }
  }
  function renderDocs(){
   host.append(make('p','Управляемые документы: эталонный текст и история — во внутренней БД VardoAI. Отдельные файлы версий: обычные документы, исходник не заменяется.'));
   host.append(button('Создать пустой управляемый документ…','create-managed',()=>action(async token=>{const r=await call({operation:'createManaged',requestId:root.crypto.randomUUID(),title:'Новый управляемый документ',text:''},token);selected=r.document.id;opened={document:r.document,version:r.version,text:null,receipt:r.receipt};remember(r.document);notice='Управляемый документ создан. Откройте версию для редактирования.';})));
   host.append(button('Обновить список документов','refresh',reload));
   const list=make('nav');list.setAttribute('aria-label','Документы');for(const d of documents.filter(x=>x.projectId===snapshot.folder)){const b=button(allowed(d)?d.title:'Документ недоступен','document-'+d.id,()=>selectDocument(d),!allowed(d));b.setAttribute('aria-current',String(selected===d.id));list.append(b);}if(!documents.length)list.append(make('p','Нет документов. Откройте разрешённый Markdown в разделе «Файлы».'));host.append(list);
   if(!opened)return;const d=opened.document,article=make('article');article.append(make('h2',d.title),make('p',d.kind==='managed'?'Управляемый документ · внутреннее хранилище SQLite':'Отдельные файлы версий · исходник не заменяется'));
   if(d.kind==='managed')info(article,'Идентичность управляемого документа',{projectId:d.projectId,documentId:d.id,headVersionId:d.headVersionId});
   const versions=make('div');versions.setAttribute('aria-label','Неизменяемые версии');for(const v of array(d.versions))versions.append(button('Версия '+v.ordinal+(v.id===d.headVersionId?' · текущая':''),'version-'+v.id,()=>openVersion(v.id),!!editor));article.append(versions);
   if(opened.version){article.append(make('p','SHA-256: '+opened.version.sha256),make('p',opened.version.storage==='sqlite-v1'?'Внутренняя версия: '+opened.version.id:opened.version.path));article.append(button('Назад к поручению','creator',()=>navigate({route:'runs',projectId:snapshot.folder,runId:opened.version.creatorRunId,focusRunId:opened.version.creatorRunId,...(opened.version.artifactId?{artifactId:opened.version.artifactId}:{})})));}
   info(article,'Источники и границы результата',{source:d.source,lineage:d.lineage,completeness:d.completeness,warnings:d.warnings,truncated:d.truncated});
   if(opened.version)info(article,'Квитанция подтверждённой записи Core',opened.receipt??'Квитанция не передана приложением. Наличие согласия не доказывает запись.');
   if(array(d.unknownPublications).length){article.append(make('p','Неизвестный исход публикации. Новые версии заблокированы до сверки Core.'));info(article,'Неподтверждённая публикация',d.unknownPublications);}
   if(typeof opened.text==='string'){article.append(make('h3','Безопасный просмотр Markdown'),make('pre',opened.text));if(!editor)article.append(button('Редактировать Markdown','edit',beginEdit));}
   for(const dr of array(d.drafts))article.append(button('Восстановить черновик · '+dr.state+' · '+dr.updated,'recover-'+dr.id,()=>recover(dr),!!editor));
   if(editor){const ed=editor;article.append(make('h3','Черновик Markdown'));field(article,'Markdown (HTML и ссылки инертны)','editor',ed.text,v=>{ed.text=v;if(key('draft-preview'))key('draft-preview').textContent=v;return persist(ed);},'textarea');article.append(make('p',ed.status==='saved'?'Черновик сохранён на диске':ed.status==='error'?'Черновик не сохранён':'Черновик сохраняется…','draft-status'));
    article.append(button('Сохранить черновик','draft-save',()=>persist(ed)),button(d.kind==='managed'?'Применить к управляемому документу…':'Создать новую версию','save-version',saveVersion,ed.unknown||d.kind==='managed'&&(!comparison||comparison.draft.revision!==ed.revision)),button(d.kind==='managed'?'Показать изменения к базовой версии':'Сравнить с текущей версией','compare',compareDraft),button('Закончить редактирование','finish-edit',async()=>{await flush();editor=null;comparison=null;draw();}));
    article.append(make('h3','Предпросмотр черновика (инертный текст)'),make('pre',ed.text,'draft-preview'));
   }
   if(comparison){const cmp=make('section');cmp.className='stage4-doc-comparison';
    if(d.kind==='managed')cmp.append(make('h3','Базовая версия '+comparison.baseVersion.ordinal+' · '+comparison.baseVersion.id),make('p','SHA-256: '+comparison.baseVersion.sha256),make('pre',comparison.baseText));
    cmp.append(make('h3','Текущая версия '+comparison.currentVersion.ordinal),make('pre',comparison.currentText),make('h3','Ваш сохранённый черновик'),make('pre',editor.text),button('Принять показанную версию как основу (текст сохранить)','rebase',rebase));article.append(cmp);}host.append(article);
  }
  function draw(){host.replaceChildren();host.append(make('h1',route==='files'?'Файлы':'Документы'));const nav=make('div');nav.className='stage4-doc-toolbar';nav.append(route==='files'?button('Документы','route-docs',()=>switchRoute('docs')):button('Файлы','route-files',()=>switchRoute('files')));host.append(nav);const note=make('p',notice,'notice');note.setAttribute('role','status');note.setAttribute('aria-live','polite');host.append(note);if(!online()){host.append(make('p','Core или проверенный контекст недоступен. Содержимое скрыто.'));return;}if(!rootAllowed(rootId))rootId=roots()[0]?.folder??'';if(route==='files')renderFiles();else renderDocs();}
  const controller={update,clear:invalidate,flush,refresh:reload,open:async id=>{const d=documents.find(x=>x.id===id);if(!d)return false;await selectDocument(d);return true;},get selection(){return selected;},destroy(){invalidate('');host.replaceChildren();mounts.delete(container);if(typeof host.remove==='function')host.remove();}};
  mounts.set(container,controller);draw();return controller;
 }
 root.Stage4Docs=Object.freeze({mount,clear(container,reason){mounts.get(container)?.clear(reason);}});
})(window);
