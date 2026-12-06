/* S12 presentation. No IPC on mount/update/filter/select/navigation. Explicit
 * operations only through the narrow memoryHub adapter; Core owns all effects. */
(function(root){
 'use strict';
 const views=new WeakMap(),arr=x=>Array.isArray(x)?x:[],categories={'short-term':'Кратковременная','long-term':'Долговременная',project:'Проектная',operational:'Операционная'},modes={manual:'Вручную',suggestions:'Предлагать',auto:'Автоматически',inherit:'Наследовать'},epochs=s=>s?.artifactEpochs??s?.epochs;
 const fingerprint=s=>JSON.stringify([s?.folder,epochs(s),s?.project?.roots,s?.project?.sources,s?.core?.available]);
 const sameEpoch=(a,b)=>a?.contextEpoch===b?.contextEpoch&&a?.capabilityEpoch===b?.capabilityEpoch;
 function mount(container,state,helpers={}){
  if(views.has(container)){const view=views.get(container);view.update(state,helpers);return view}
  const doc=container.ownerDocument;let snapshot=state,options=helpers,key=fingerprint(state),generation=0,dead=false,busy=false,loaded=false,records=[],candidates=[],settings=null,selected=null,selectedCandidate=null,confirmation=null,acknowledgedWrite=null;
  const el=(tag,copy)=>{const n=doc.createElement(tag);if(copy!==undefined)n.textContent=copy;return n};
  const section=el('section');section.className='stage4-memory';section.setAttribute('aria-label','Память');
  function button(label,fn,name){const b=el('button',label);b.type='button';b.dataset.memoryAction=name;b.onclick=()=>fn();return b}
  function field(label,tag='input',values=null){const box=el('label',label),n=el(tag);n.setAttribute('aria-label',label);if(values)for(const [v,t]of Object.entries(values)){const o=el('option',t);o.value=v;n.append(o)}box.append(n);return {box,input:n}}
  const title=el('h2','Память'),intro=el('p','Категории содержимого не меняют режим записи и не дают прав. Открытие раздела ничего не читает из источников, не запускает AI и не сохраняет память.');
  const notice=el('p');notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');
  const controls=el('div');controls.className='stage4-memory-toolbar';
  const filter=field('Категория содержимого','select',{'':'Все категории',...categories});filter.input.onchange=drawLists;
  const query=field('Найти запись');query.input.type='search';query.input.maxLength=200;
  const searchForm=el('form');searchForm.className='stage4-memory-toolbar';
  const search=el('button','Найти / загрузить');search.type='submit';search.dataset.memoryAction='load';
  searchForm.append(query.box,search);searchForm.onsubmit=e=>{e.preventDefault();return run(load)};
  const legacy=button('Открыть исходные настройки памяти',()=>options.openLegacy?.('memoryPanel'),'legacy');controls.append(filter.box,legacy);
  const modeSummary=el('p','Режим записи: не загружен. Ручное сохранение доступно при любом режиме.');
  const rules=el('details');rules.append(el('summary','Общая настройка и исключения'));
  const ruleLevel=field('Область правила','select',{project:'Текущий проект',source:'Источник проекта',default:'Общая — все проекты'}),ruleMode=field('Режим записи','select',modes),ruleSource=field('Источник правила','select',{'':'Выберите источник'});
  const ruleList=el('div');ruleList.className='stage4-memory-rules';
  const ruleSave=button('Сохранить правило',()=>run(()=>apply({operation:'rule',level:ruleLevel.input.value,mode:ruleMode.input.value,sourceId:ruleLevel.input.value==='source'?ruleSource.input.value||null:null},null)),'rule');
  ruleLevel.input.onchange=disable;
  rules.append(el('p','Источник имеет приоритет над проектом, проект — над общей настройкой. «Автоматически» обрабатывает явно отправленные кандидаты; фонового сбора нет. Согласие и права Core обязательны. «Наследовать» удаляет исключение; без правил Core использует «Предлагать».'),ruleLevel.box,ruleMode.box,ruleSource.box,ruleSave,ruleList);
  const resultBox=el('div');resultBox.setAttribute('aria-label','Записи памяти');const candidateBox=el('div');candidateBox.setAttribute('aria-label','Предложения и противоречия');
  const editor=el('section');editor.className='stage4-memory-editor';editor.setAttribute('aria-label','Редактор памяти');
  const selectedLabel=el('h3','Новая ручная запись');
  const content=field('Содержимое записи','textarea');content.input.maxLength=16000;content.input.rows=4;
  const category=field('Категория записи','select',categories);category.input.value='project';
  const scope=field('Область новой записи','select',{project:'Только текущий проект',global:'Общая — доступна другим проектам'}),source=field('Источник новой записи','select',{'':'Ручное утверждение без источника'}),assertion=field('Тип предложения','select',{statement:'Утверждение',inference:'Вывод / гипотеза'});
  scope.input.onchange=()=>{if(scope.input.value==='global')source.input.value='';disable()};
  const editorActions=el('div');editorActions.className='stage4-memory-toolbar';
  const create=button('Сохранить вручную',()=>run(()=>apply({operation:'create',scope:scope.input.value,text:content.input.value,sourceId:scope.input.value==='global'?null:source.input.value||null},category.input.value)),'create');
  const edit=button('Исправить выбранную запись',()=>run(()=>apply({operation:'edit',id:selected.id,revision:selected.revision,text:content.input.value},category.input.value)),'edit');
  const classify=button('Сохранить категорию',()=>run(async()=>{await request({operation:'categorize',id:selected.id,revision:selected.revision,category:category.input.value});afterWrite('Категория сохранена. Содержание и права не изменены.')}),'categorize');
  const propose=button('Отправить предложение',()=>run(()=>apply({operation:'candidate',text:content.input.value,sourceId:source.input.value||null,assertion:assertion.input.value,targetId:selected?.scope==='project'&&selected.owned?selected.id:null,targetRevision:selected?.scope==='project'&&selected.owned?selected.revision:null},category.input.value)),'candidate');
  const accept=button('Принять предложение отдельной записью',()=>run(()=>apply({operation:'resolve',id:selectedCandidate.id,decision:'accept',text:content.input.value},category.input.value)),'accept');
  const reset=button('Новая запись',()=>{selected=null;selectedCandidate=null;content.input.value='';category.input.value='project';source.input.value='';scope.input.value='project';selectedLabel.textContent='Новая ручная запись';disable();content.input.focus()},'new');
  editorActions.append(create,edit,classify,propose,accept,reset);
  editor.append(selectedLabel,content.box,category.box,scope.box,source.box,assertion.box,el('p','Ручное сохранение не подтверждает истинность. При принятии противоречия Core создаёт отдельную запись, не перезаписывает исходную. Чтобы исключить старое значение из будущего контекста и сводок, явно исправьте или удалите исходную запись.'),editorActions);
  const confirmBox=el('section');confirmBox.hidden=true;confirmBox.className='stage4-memory-confirm';confirmBox.setAttribute('aria-label','Подтверждение удаления');
  const confirmText=el('p'),cancelDelete=button('Не удалять',cancelConfirmation,'cancel-delete'),confirmDelete=button('Удалить эту ревизию',()=>{const r=confirmation;if(!r)return;return run(async()=>{await apply({operation:'delete',id:r.id,revision:r.revision},null);cancelConfirmation()})},'confirm-delete');confirmBox.append(confirmText,cancelDelete,confirmDelete);confirmBox.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();cancelConfirmation()}};
  const empty=el('p');
  section.append(title,intro,notice,controls,searchForm,modeSummary,rules,empty,resultBox,candidateBox,editor,confirmBox);container.replaceChildren(section);
  const api=()=>options.api;
  function available(){return !dead&&!!snapshot?.folder&&snapshot?.core?.available!==false&&typeof api()?.memoryHub==='function'}
  function disable(){
   for(const n of section.querySelectorAll('button,input,textarea,select'))n.disabled=busy||!available();
   legacy.disabled=dead||busy||typeof options.openLegacy!=='function';
   filter.input.disabled=busy||!loaded;
   ruleSource.input.disabled||=ruleLevel.input.value!=='source';
   ruleSave.disabled||=ruleLevel.input.value==='source'&&!ruleSource.input.value;
   source.input.disabled||=scope.input.value==='global';
   edit.disabled||=!selected?.editable;classify.disabled||=!selected?.owned;accept.disabled||=!selectedCandidate;
   propose.disabled||=!!selected&&(selected.scope!=='project'||!selected.editable);
   section.setAttribute('aria-busy',String(busy));
  }
  function drawSources(){for(const f of [source,ruleSource]){const value=f.input.value;f.input.replaceChildren();const blank=el('option',f===source?'Ручное утверждение без источника':'Выберите источник');blank.value='';f.input.append(blank);for(const s of arr(snapshot?.project?.sources).filter(s=>s.enabled&&arr(snapshot?.project?.roots).some(r=>r.enabled&&r.folder===s.root))){const o=el('option',s.file);o.value=s.id;f.input.append(o)}f.input.value=[...f.input.querySelectorAll('option')].some(o=>o.value===value)?value:''}}
  function p(copy){return el('p',copy)}
  function formatTime(value){if(!Number.isFinite(value))return 'Нет данных';try{return new Date(value).toLocaleString('ru-RU')}catch{return 'Нет данных'}}
  function selectRecord(r){selected=r;selectedCandidate=null;content.input.value=r.text;category.input.value=r.category;selectedLabel.textContent='Выбрана запись · '+r.id+' · ревизия '+r.revision;disable();content.input.focus()}
  function drawLists(){
   resultBox.replaceChildren(el('h3','Сохранённые записи'));candidateBox.replaceChildren(el('h3','Предложения и противоречия'));
   const chosen=filter.input.value,rows=records.filter(r=>!chosen||r.category===chosen),pending=candidates.filter(r=>!chosen||r.category===chosen);
   empty.textContent=loaded?'':'Содержимое не загружено. Нажмите «Найти / загрузить»: Core отдельно проверит память и связанные источники. До этого — ноль чтений источников.';
   if(loaded&&!rows.length)resultBox.append(p(query.input.value?'Совпадений нет.':'Нет записей в выбранной категории.'));
   for(const r of rows){const card=el('article');card.className='stage4-memory-card';card.dataset.memoryId=r.id;card.tabIndex=-1;
    const text=el('pre',r.text);text.className='stage4-memory-content';
    const evidence=el('details');evidence.append(el('summary','Источник и основания'),el('pre',JSON.stringify(r.evidence,null,2)));
    card.append(p(categories[r.category]??r.category),text,p((r.scope==='global'?'Общая память':'Текущий проект')+' · '+formatTime(r.updated)+' · ревизия '+r.revision),p('Способ записи: '+({manual:'Вручную',derived:'Производная — точная копия',suggestion:'Проверенное предложение',auto:'Автоматически'}[r.mode]??'Нет данных')),p(r.verification),p('Причина контекста: '+r.contextReason.text),evidence);
    if(r.contextReason.runId&&typeof options.navigate==='function')card.append(button('Открыть поручение основания',()=>options.navigate({route:'runs',projectId:snapshot.folder,runId:r.contextReason.runId}),'run-'+r.id));
    if(r.owned&&r.scope==='project'&&r.evidence?.kind!=='receipt-snapshot'&&typeof options.openLegacy==='function'){
     card.append(p('Для следующего поручения: в штатной форме найдите и выберите эту запись ('+r.id+', ревизия '+r.revision+'), затем отметьте включение памяти. В запрос попадёт только явный выбор после проверки Core, а не весь результат поиска.'));
     card.append(button('К выбору памяти для поручения…',()=>{if(dead||busy||!records.includes(r)||fingerprint(options.getState?.())!==key)return;options.openLegacy('memoryQuery')},'context-'+r.id));
    }
    card.append(button(r.editable?'Выбрать / исправить':'Просмотреть запись',()=>selectRecord(r),'select-'+r.id));
    if(r.owned){
     card.append(button('Создать производную сводку — точную копию',()=>run(()=>apply({operation:'derive',id:r.id,revision:r.revision},'operational')),'derive-'+r.id));
     const remove=button('Удалить запись…',()=>{confirmation={...r,trigger:remove};confirmText.textContent='Удалить только запись '+r.id+' ревизии '+r.revision+'? Core исключит значение и зависимые сводки из будущего контекста. Уже переданные провайдеру данные этим не удаляются.';confirmBox.hidden=false;cancelDelete.focus()},'delete-'+r.id);card.append(remove);
    }
    resultBox.append(card);
   }
   if(loaded&&!pending.length)candidateBox.append(p('Нет ожидающих предложений. Отклонённые предложения не являются фактами.'));
   for(const r of pending){const card=el('article');card.className='stage4-memory-card';card.dataset.candidateId=r.id;const conflict=r.status==='conflict',target=records.find(x=>x.id===r.target);
    card.append(el('h4',conflict?'Противоречие — требуется решение':'Предложение — не факт'),p(categories[r.category]??r.category),el('pre',r.text),p(formatTime(r.created)+' · '+(r.assertion==='inference'?'Вывод / гипотеза':'Утверждение')),p(r.verification),p(r.contextReason.text));
    if(conflict)card.append(p('Исходная запись: '+r.target+' · ревизия '+r.target_revision),el('pre',target?.text??'Исходный текст не входит в этот разрешённый результат поиска. Не подгружается автоматически.'));
    const evidence=el('details');evidence.append(el('summary','Основания предложения'),el('pre',JSON.stringify(r.evidence,null,2)));card.append(evidence);
    card.append(button('Проверить / изменить перед принятием',()=>{selected=null;selectedCandidate=r;content.input.value=r.text;category.input.value=r.category;selectedLabel.textContent='Проверка предложения · '+r.id;disable();content.input.focus()},'review-'+r.id),button('Отклонить предложение',()=>run(()=>apply({operation:'resolve',id:r.id,decision:'reject',text:null},null)),'reject-'+r.id));
    if(conflict&&target?.editable)card.append(button('Исправить исходную запись',()=>selectRecord(target),'target-'+r.id));candidateBox.append(card);
   }
   disable();
  }
  function cancelConfirmation(){const trigger=confirmation?.trigger;confirmation=null;confirmBox.hidden=true;confirmText.textContent='';if(trigger?.isConnected)trigger.focus();else search.focus()}
  function clear(clearDraft=true){loaded=false;records=[];candidates=[];settings=null;selected=null;selectedCandidate=null;confirmation=null;confirmBox.hidden=true;confirmText.textContent='';ruleList.replaceChildren();modeSummary.textContent='Режим записи: не загружен. Ручное сохранение доступно при любом режиме.';if(clearDraft){acknowledgedWrite=null;content.input.value='';query.input.value='';source.input.value='';ruleSource.input.value='';category.input.value='project';scope.input.value='project';ruleLevel.input.value='project';ruleMode.input.value='manual';assertion.input.value='statement';filter.input.value='';selectedLabel.textContent='Новая ручная запись'}drawLists()}
  async function request(extra){
   if(!available())throw Error('MEMORY_UNAVAILABLE');const mine=generation,scopeKey=key,expected=epochs(snapshot),project=snapshot.folder;
   if(!expected)throw Error('STALE_MEMORY_HUB');
   const response=await api().memoryHub({operation:extra.operation,projectId:project,epochs:{...expected},...extra});
   if(dead||mine!==generation||scopeKey!==key)throw Error('STALE_MEMORY_HUB');
   const latest=options.getState?.();if(latest&&(latest.folder!==project||latest.core?.available===false))throw Error('STALE_MEMORY_HUB');
   if(!response?.ok)throw Error(response?.code??'MEMORY_HUB_FAILED');
   const value=response.result;
   if(value?.projectId!==project||!value.epochs)throw Error('STALE_MEMORY_HUB');
   if(extra.operation==='load'&&(!sameEpoch(value.epochs,expected)||latest&&!sameEpoch(epochs(latest),expected)))throw Error('STALE_MEMORY_HUB');
   if(extra.operation!=='load')acknowledgedWrite={projectId:project,epochs:{...value.epochs},message:null};
   return value;
  }
  async function load(){const value=await request({operation:'load',query:query.input.value});records=arr(value.records);candidates=arr(value.candidates);if(selected&&!records.some(r=>r.id===selected.id&&r.revision===selected.revision)||selectedCandidate&&!candidates.some(r=>r.id===selectedCandidate.id)){selected=null;selectedCandidate=null;content.input.value='';selectedLabel.textContent='Новая ручная запись'}settings=value.settings;loaded=true;modeSummary.textContent='Режим записи: '+(modes[settings?.effective]??'Нет данных')+'. Ручное сохранение доступно при любом режиме.';ruleList.replaceChildren();for(const r of arr(settings?.rules))ruleList.append(p((r.level==='default'?'Общая настройка':r.level==='project'?'Исключение проекта':'Источник '+r.source)+' · '+(modes[r.mode]??r.mode)));drawLists();notice.textContent=value.possiblyTruncated?'Показаны первые 50 записей или предложений. Уточните поиск.':'Загружен проверенный снимок. Новый контекст требует отдельной проверки Core.'}
  function afterWrite(message){clear(false);content.input.value='';selectedLabel.textContent='Новая ручная запись';notice.textContent=message+' Для просмотра нажмите «Найти / загрузить».';if(acknowledgedWrite)acknowledgedWrite.message=notice.textContent;search.focus()}
  async function apply(requestValue,selectedCategory){
   const value=await request({operation:'apply',request:requestValue,category:selectedCategory});
   const status=value.result?.status;
   const message=status==='skipped'?'Не сохранено: '+({MANUAL_MODE:'режим «Вручную» разрешает только ручное сохранение.',MEMORY_TOMBSTONED:'основание было удалено ранее.'}[value.result.reason]??'Core не сохранил предложение.'):status==='rejected'?'Предложение отклонено; фактом не стало.':status==='conflict'?'Противоречие сохранено как предложение, не как факт.':status==='pending'?'Предложение ожидает проверки; фактом не стало.':requestValue.operation==='rule'?'Правило сохранено Core.':'Core подтвердил операцию. Производных сводок исключено: '+value.invalidatedSummaries+'.';
   afterWrite(message);
  }
  async function run(fn){
   if(busy||dead||!available())return;const mine=generation;busy=true;notice.textContent='Проверка и локальная операция Core…';disable();
   try{await fn();if(mine!==generation)return}
   catch(error){if(mine!==generation)return;const code=error?.message;const stale=/STALE|REVOK|SCOPE|REVISION|POLICY_DENIED|UNAVAILABLE/.test(code??'');if(stale)clear(true);notice.textContent=stale?'Контекст или права изменены. Старые данные скрыты; загрузите актуальное состояние.':code==='APPROVAL_DENIED'?'Согласие не получено. Данные не сохранены; введённое осталось в форме.':code==='INVALID_MEMORY_HUB_INPUT'?'Проверьте заполнение полей. Изменение не выполнено.':'Операция не подтверждена. Введённое сохранено. Повторяйте изменение только после проверки результата.'}
   finally{if(mine===generation&&!dead){busy=false;disable()}}
   if(mine===generation&&!dead)await options.refresh?.();
  }
  const view={update(next,nextHelpers){if(dead)return;if(nextHelpers)options={...options,...nextHelpers};const nextKey=fingerprint(next),changed=nextKey!==key;snapshot=next;key=nextKey;if(changed){const receipt=acknowledgedWrite?.projectId===next?.folder&&sameEpoch(acknowledgedWrite?.epochs,epochs(next))&&next?.core?.available!==false?acknowledgedWrite?.message:null;generation++;busy=false;clear(true);notice.textContent=receipt??(next?.folder?(next?.core?.available===false?'Core недоступен. Старые данные скрыты.':'Контекст изменён. Содержимое прежней области скрыто.'):'Выберите проект.')}drawSources();disable()},invalidate(){if(dead)return;generation++;busy=false;clear(true);notice.textContent='Снимки памяти скрыты. Загрузите их после проверки доступа.'},dispose(){if(dead)return;dead=true;generation++;clear(true);snapshot={};options={};section.replaceChildren();container.replaceChildren();views.delete(container)},destroy(){this.dispose()}};
  views.set(container,view);drawSources();drawLists();disable();notice.textContent=!snapshot?.folder?'Выберите проект.':!available()?'Core или Memory Hub недоступен.':'Для просмотра нужен явный запрос. Ручное сохранение доступно независимо от режима.';return view;
 }
 const api={mount,dispose(container){views.get(container)?.dispose()},categories};root.Stage4Memory=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
