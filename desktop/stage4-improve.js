/* S17 first stage only. State: {folder,epochs|artifactEpochs,core:{available},project}.
 * mount returns synchronously {update(state),destroy()}. The host owns evidence
 * and persisted consideration. helpers.api.improve(request) is the ONLY IPC.
 * Call update on trusted epoch/Core/project changes and destroy on route exit.
 */
(function(root){
 'use strict';
 const mounted=new WeakMap(),arr=x=>Array.isArray(x)?x:[];
 const epochs=s=>s?.epochs??s?.artifactEpochs;
 const fingerprint=s=>JSON.stringify([s?.folder,epochs(s),s?.core?.available,s?.project?.roots,s?.project?.sources]);
 const sameEpoch=(a,b)=>a&&b&&a.contextEpoch===b.contextEpoch&&a.capabilityEpoch===b.capabilityEpoch;
 const safeErrors={IMPROVE_STALE:'Контекст изменён. Обновите диагностику перед решением.',IMPROVE_PROJECT_CHANGED:'Контекст изменён. Данные прежнего проекта скрыты.',IMPROVE_STOPPED:'Core недоступен. Подключитесь и обновите диагностику.',IMPROVE_REVIEW_LIMIT:'Достигнут предел истории рассмотрения. Новая запись не сохранена.'};
 function mount(container,state,helpers={}){
  if(mounted.has(container)){const old=mounted.get(container);old.update(state);return old}
  const doc=container.ownerDocument;let snapshot=state,key=fingerprint(state),generation=0,dead=false,busy=false,data=null,message='',failed=false;
  const api=()=>helpers.api??root.vardo;
  function el(tag,copy){const n=doc.createElement(tag);if(copy!==undefined)n.textContent=String(copy);return n}
  const section=el('section');section.className='stage4-improve';section.setAttribute('aria-label','Саморазвитие · диагностика');
  const heading=el('h2','Саморазвитие'),intro=el('p','Диагностика локального журнала Core → проблема → гипотеза → предложение. Гипотеза не проверена. Просмотр и принятие к рассмотрению не меняют Core, права или подключение AI.');
  const toolbar=el('div');toolbar.className='stage4-improve-toolbar';
  const notice=el('p');notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');
  const summary=el('div'),proposals=el('div'),history=el('div');proposals.setAttribute('aria-label','Предложения');history.setAttribute('aria-label','История рассмотрения');
  const later=el('section');later.className='stage4-improve-later';later.append(el('h3','Позднее · отдельный экспериментальный цикл'),el('p','Очередь → изолированный эксперимент → сравнение базы и кандидата → тесты → точка восстановления → отдельное согласование → применение → наблюдение и откат.'),el('p','В этом этапе нет запуска экспериментов, применения или обновления Core. CPU, RAM, бюджет AI, питание и причины паузы: Нет данных. Эти показатели не измеряются диагностикой. Пользовательские поручения приоритетны.'));
  function available(){return !dead&&!!snapshot?.folder&&snapshot?.core?.available!==false&&typeof api()?.improve==='function'&&!!epochs(snapshot)}
  function control(label,id,fn){const b=el('button',label);b.type='button';b.setAttribute('data-improve-key',id);b.onclick=()=>fn();return b}
  const refresh=control('Обновить диагностику','refresh',()=>run('load',load));toolbar.append(refresh);
  section.append(heading,intro,toolbar,notice,summary,proposals,history,later);container.replaceChildren(section);
  function permissions(){
   section.setAttribute('aria-busy',String(busy));
   for(const b of section.querySelectorAll('button'))b.disabled=!available()||busy||b.getAttribute('data-considered')==='true';
  }
  function feedback(){notice.textContent=message;notice.setAttribute('role',failed?'alert':'status');permissions()}
  function noData(){return !snapshot?.folder?'Выберите проект для диагностики.':snapshot?.core?.available===false?'Core недоступен. Прежние данные скрыты.':!epochs(snapshot)?'Нет актуального состояния прав Core. Обновите состояние.':'Диагностика недоступна: приложение не подключено.'}
  function evidence(card,p){
   const details=el('details'),title=el('summary','Свидетельства Core · '+p.evidenceCount);details.append(title);
   for(const [index,e]of arr(p.evidence).entries()){
    const line=el('p','Запуск '+e.runId+' · событие '+e.eventSeq+' · '+e.eventType+' · '+e.outcome+(e.tool?' · '+e.tool:''));
    if(typeof helpers.navigate==='function')line.append(control('Открыть запуск','run-'+p.id+'-'+index,()=>{
     if(!available()||busy||!data?.proposals.some(row=>row.id===p.id))return;
     return helpers.navigate({route:'runs',projectId:snapshot.folder,runId:e.runId});
    }));details.append(line);
   }
   if(p.evidenceTruncated)details.append(el('p','Список свидетельств сокращён. Указано полное число событий в выборке.'));
   card.append(details);
  }
  function draw(){
   const focused=section.contains(doc.activeElement)?doc.activeElement?.getAttribute('data-improve-key'):null;
   summary.replaceChildren();proposals.replaceChildren();history.replaceChildren(el('h3','История рассмотрения'));
   if(!data){summary.append(el('p',busy?'Чтение локального журнала Core…':available()?'Диагностика ещё не загружена.':noData()));history.append(el('p','История не загружена.'));feedback();return}
   const d=data.diagnostics;
   summary.append(el('p','Источник: '+d.source+' · поручений в выборке: '+d.sampledRuns+' · принятых событий: '+d.acceptedEvents+' · пропущенных событий: '+d.ignoredEvents+' · исключённых поручений: '+d.skippedRuns),el('p','Только контракты Core v1 текущих эпох прав и контекста. Другие форматы журналов не интерпретируются. CPU / RAM / AI-бюджет: Нет данных.'));
   if(d.truncated)summary.append(el('p','Выборка ограничена: последние '+d.limits.runs+' поручений, до '+d.limits.eventsPerRun+' событий на поручение. Слишком большие журналы исключены целиком.'));
   if(!data.proposals.length)proposals.append(el('p','Нет диагностических предложений. Нет подходящих событий текущего контекста; это не подтверждает отсутствие ошибок.'));
   for(const p of data.proposals){
    const card=el('article');card.className='stage4-improve-card';card.tabIndex=-1;card.setAttribute('data-improve-key','proposal-'+p.id);card.setAttribute('aria-label',p.title);
    card.append(el('h3',p.title));for(const [label,value]of [['Проблема',p.problem],['Гипотеза',p.hypothesis],['Критерий будущей проверки',p.criterion]])card.append(el('h4',label),el('p',value));
    card.append(el('h4','Риски'));const risks=el('ul');for(const risk of arr(p.risks))risks.append(el('li',risk));card.append(risks);evidence(card,p);
    const consider=control(p.considered?'К рассмотрению принято':'Принять к рассмотрению','consider-'+p.id,()=>run('save',async()=>{
     if(p.considered)return;
     const value=await request({operation:'consider',id:p.id,revision:p.revision});
     if(value.review?.id!==p.id||value.review.status!=='considered')throw Error('IMPROVE_INVALID_RESULT');
     p.considered=true;const item={...value.review,proposal:p};data.history=[item,...data.history.filter(h=>h.id!==p.id)];message='К рассмотрению принято. Запись сохранена локально; Core не изменён.';draw();
     const target=Array.from(proposals.querySelectorAll('[data-improve-key]')).find(n=>n.getAttribute('data-improve-key')==='proposal-'+p.id);target?.focus();
    }));
    consider.setAttribute('data-considered',String(p.considered));card.append(consider);proposals.append(card);
   }
   if(!data.history.length)history.append(el('p','Предложения к рассмотрению ещё не принимались.'));
   for(const row of data.history){
    const label=row.status==='considered'&&row.proposal?row.proposal.title+' · К рассмотрению принято':'Устаревшее рассмотрение · свидетельства скрыты после смены области или выборки';
    const line=el('p',label);if(Number.isFinite(row.consideredAt))line.append(el('span',' · '+new Date(row.consideredAt).toLocaleString('ru-RU')));history.append(line);
   }
   if(data.historyTruncated)history.append(el('p','Показаны последние 100 рассмотрений. Более ранние записи сохранены.'));
   feedback();
   if(focused){const target=Array.from(section.querySelectorAll('[data-improve-key]')).find(n=>n.getAttribute('data-improve-key')===focused&&!n.disabled);(target??refresh).focus()}
  }
  async function request(r){
   if(!available())throw Error('IMPROVE_STOPPED');
   const mine=generation,scope=key,reply=await api().improve(r);
   if(dead||mine!==generation||scope!==key)throw Error('IMPROVE_STALE_VIEW');
   if(reply?.ok===false)throw Object.assign(Error('IMPROVE_REQUEST_FAILED'),{code:reply.code});
   const value=reply?.ok===true?reply.result:reply;
   if(!value||value.projectId!==snapshot.folder||!sameEpoch(value.epochs,epochs(snapshot)))throw Error('IMPROVE_STALE');
   return value;
  }
  async function load(){
   const result=await request({operation:'list'});
   if(!result.diagnostics||!Array.isArray(result.proposals)||!Array.isArray(result.history)||result.executionAvailable!==false)throw Error('IMPROVE_INVALID_RESULT');
   data=result;message='Диагностика прочитана. Никаких действий над системой не выполнено.';draw();
  }
  async function run(kind,fn){
   if(dead||busy||!available())return;const mine=generation,initialFocus=doc.activeElement,focusKey=section.contains(initialFocus)?initialFocus.getAttribute('data-improve-key'):null;busy=true;failed=false;message=kind==='save'?'Сохранение рассмотрения…':'Чтение локального журнала Core…';feedback();
   try{await fn()}catch(error){
    if(dead||mine!==generation)return;
    const code=error?.code??error?.message;
    failed=true;message=safeErrors[code]??(kind==='save'?'Не удалось сохранить рассмотрение. Предложение сохранено на экране; повторите явно.':'Не удалось загрузить диагностику. Повторите после проверки Core.');
    if(['IMPROVE_STALE','IMPROVE_PROJECT_CHANGED','IMPROVE_STOPPED'].includes(code))data=null;
    draw();
   }finally{if(!dead&&mine===generation){
    busy=false;feedback();const active=doc.activeElement;
    if(focusKey&&(failed||active===initialFocus||active===doc.body)&&(section.contains(active)||active===initialFocus||active===doc.body)){
     const target=Array.from(section.querySelectorAll('[data-improve-key]')).find(n=>n.getAttribute('data-improve-key')===focusKey&&!n.disabled);
     if(target)target.focus();else if(!refresh.disabled)refresh.focus();
    }
   }}
  }
  const view={update(next){
   if(dead)return;const nextKey=fingerprint(next),different=nextKey!==key;snapshot=next;key=nextKey;
   if(different){generation++;busy=false;data=null;failed=false;message=available()?'Контекст изменён. Прежние данные скрыты.':noData();draw();if(available())void run('load',load)}else permissions();
  },destroy(){if(dead)return;dead=true;generation++;data=null;container.replaceChildren();mounted.delete(container)}};
  mounted.set(container,view);draw();if(available())void run('load',load);else{message=noData();feedback()}return view;
 }
 root.Stage4Improve=Object.freeze({mount});
 if(typeof module!=='undefined')module.exports=root.Stage4Improve;
})(typeof window!=='undefined'?window:globalThis);
