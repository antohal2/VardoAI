/* S09 ordinary renderer. No imports, timers, source reads or synthetic events.
 * Stage4Automation.mount(container,state,helpers) synchronously returns
 * {update(state),destroy()}. helpers:
 *   api: {automationStatus(project),automationHistory(project),
 *         automationConfigure(project,{id,definitionRevision,scenarioRevision,
 *                                      sourceId,trigger,enabled})}
 *   openSchedule(scheduleId|null): reveal EXISTING #schedulePanel/form/list;
 *   openRun({projectId,runId}): exact host-validated navigation (never a neighbor).
 * Optional helpers default to window.vardo for IPC only. Host owns approvals.
 */
(()=>{
 'use strict';
 function mount(container,initial,helpers={}){
  const doc=container.ownerDocument,api=helpers.api||window.vardo;
  let snapshot=initial,project=null,dead=false,generation=0,scope=0,status=null,history=[],loadError='',notice='',loading=false;
  const drafts=new Map(),busy=new Set();
  const shell=container,heading=doc.createElement('h1'),eventContainer=doc.createElement('section');
  heading.textContent='Автоматизация';container=doc.createElement('section');
  shell.replaceChildren(heading,eventContainer,container);shell.className='stage4-automation';
  const eventUI=window.ManagedEvents?.mount(eventContainer,initial,helpers);
  const array=x=>Array.isArray(x)?x:[];
  const el=(tag,text,key)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;if(key)n.setAttribute('data-automation-key',key);return n};
  const valid=bound=>!dead&&project===bound&&snapshot?.folder===bound;
  const rows=()=>array(snapshot?.schedules).filter(r=>r.projectId===project);
  const allowedSources=()=>array(snapshot?.project?.sources).filter(s=>s.enabled&&s.root===project&&(!s.project||s.project===project)&&array(snapshot?.project?.roots).some(r=>r.enabled&&r.folder===s.root));
  const available=()=>snapshot?.core?.available!==false;
  const button=(label,key,fn,disabled=false)=>{const n=el('button',label,key);n.type='button';n.disabled=disabled;n.onclick=(...args)=>{if(!dead&&container.contains(n))return fn(...args)};return n};
  function showError(e,bound){if(valid(bound)){notice=e?.message||String(e);draw()}}
  function draftFor(row,sc){
   let draft=drafts.get(row.id);
   if(!draft||draft.definitionRevision!==row.definitionRevision){draft={definitionRevision:row.definitionRevision,sourceId:sc?.sourceId||allowedSources()[0]?.id||'',trigger:sc?.trigger||'resume',dirty:false};drafts.set(row.id,draft)}
   if(!draft.dirty&&sc){draft.sourceId=sc.sourceId||draft.sourceId;draft.trigger=sc.trigger}
   return draft;
  }
  async function save(row,enabled){
   const bound=project,ownScope=scope;if(!valid(bound)||!available()||busy.has(row.id))return;
   const current=rows().find(r=>r.id===row.id);if(!current||current.definitionRevision!==row.definitionRevision)return;
   const sc=array(status?.scenarios).find(s=>s.scheduleId===row.id&&s.projectId===bound),draft=draftFor(row,sc);
   if(enabled&&!allowedSources().some(s=>s.id===draft.sourceId)){notice='Выберите разрешённый источник проекта';draw();return}
   const request={id:row.id,definitionRevision:row.definitionRevision,scenarioRevision:sc?.scenarioRevision??null,sourceId:draft.sourceId,trigger:draft.trigger,enabled};
   busy.add(row.id);notice='';draw();
   try{
    const result=await api.automationConfigure(bound,request);
    if(!valid(bound)||scope!==ownScope)return;
    if(result?.cancelled){notice='Включение отменено';return}
    draft.dirty=false;notice=enabled?'Сценарий сохранён. Новые tool-права не выдавались.':'Сценарий отключён; старое ожидание закрыто.';
    await reload();
   }catch(e){if(valid(bound)&&scope===ownScope)notice=e.message||String(e)}finally{if(scope===ownScope){busy.delete(row.id);if(valid(bound))draw()}}
  }
  async function reload(){
   const bound=project,own=++generation;if(!bound||!available()){status=null;history=[];loading=false;draw();return}
   loading=true;loadError='';draw();
   try{
    const [s,h]=await Promise.all([api.automationStatus(bound),api.automationHistory(bound)]);
    if(!valid(bound)||own!==generation)return;
    status=s;history=array(h).filter(r=>r.projectId===bound);loadError='';
   }catch(e){if(valid(bound)&&own===generation){status=null;history=[];loadError=e.message||String(e)}}finally{if(valid(bound)&&own===generation){loading=false;draw()}}
  }
  function draw(){
   if(dead)return;
   const focused=container.contains(doc.activeElement)?doc.activeElement?.getAttribute('data-automation-key'):null;
   container.replaceChildren();container.className='stage4-automation';
   container.append(el('h2','Расписания и пробуждение'),el('p','Ограниченный сценарий: разрешённые UTF-8 источники → выбранная модель → отдельный Markdown. Время, зона, модель, инструменты и допуск задаются в существующей форме расписания.'));
   container.append(el('p','«Только пробуждение» проверяет наступивший срок, а не запускает работу при каждом wake. «Таймер + пробуждение» также проверяет каждые 30 секунд. Приложение должно работать. Включение не выдаёт tool-права и не включает Login Item.'));
   const bound=project;
   if(!bound){container.append(el('p','Выберите проект'));return}
   container.append(el('p',bound));
   const message=el('p',notice||loadError||(available()?'':'Core недоступен. Изменения заблокированы.'),'message');message.setAttribute('role',notice||loadError?'alert':'status');container.append(message);
   container.append(button('Новое расписание…','new',()=>{if(valid(bound))try{helpers.openSchedule?.(null)}catch(e){showError(e,bound)}},!available()||!helpers.openSchedule),button(loading?'Загрузка…':'Обновить журнал','refresh',()=>reload(),loading||!available()));
   if(!rows().length)container.append(el('p','Расписаний пока нет. Создайте определение в общей форме.'));
   for(const row of rows()){
    const sc=array(status?.scenarios).find(s=>s.scheduleId===row.id&&s.projectId===bound),draft=draftFor(row,sc),card=el('section');card.className='stage4-automation-card';card.setAttribute('data-schedule-id',row.id);
    const d=row.definition||{},provider=({'lmstudio:project':'LM Studio · проект',lmstudio:'LM Studio','codex:subscription':'Codex · облако'})[d.connection]||d.connection;

    card.append(el('h2',d.prompt||'Расписание'),el('pre',[
     'Редакция '+row.definitionRevision,d.time+' · '+d.timezone+' · '+provider+' / '+d.model,
     'Инструменты: '+(array(d.tools).join(', ')||'не выбраны'),
     'Допуск: '+(d.maxLateness===null?'без ограничения старта':d.maxLateness/3600000+' ч')+' · '+(d.missedPolicy==='skip'?'Пропускать':'Объединять в последний запуск'),
     autostart(row,sc),due(row)
    ].join('\n')));
    const detail=el('details');detail.append(el('summary','Технические сведения'),el('pre',JSON.stringify({id:row.id,connection:d.connection,scheduledForUTC:row.nextDue?.scheduledForUTC,reason:sc?.reason},null,2)));card.append(detail);

    const disabled=!available()||loading||!status||busy.has(row.id);
    const trigger=el('select',undefined,'trigger:'+row.id);trigger.setAttribute('aria-label','Триггер сценария '+row.id);
    for(const [value,label]of [['resume','Только пробуждение'],['timer_resume','Таймер + пробуждение']]){const o=el('option',label);o.value=value;trigger.append(o)}trigger.value=draft.trigger;trigger.disabled=disabled;trigger.onchange=()=>{if(valid(bound)){draft.trigger=trigger.value;draft.dirty=true}};
    const source=el('select',undefined,'source:'+row.id);source.setAttribute('aria-label','Источник сценария '+row.id);const empty=el('option','Выберите источник');empty.value='';source.append(empty);for(const s of allowedSources()){const o=el('option',s.file);o.value=s.id;source.append(o)}source.value=allowedSources().some(s=>s.id===draft.sourceId)?draft.sourceId:'';source.disabled=disabled;source.onchange=()=>{if(valid(bound)){draft.sourceId=source.value;draft.dirty=true}};
    card.append(el('label','Событие Core'),trigger,el('label','Основной источник'),source,
     button(busy.has(row.id)?'Сохранение…':'Включить / сохранить сценарий…','save:'+row.id,()=>valid(bound)?save(row,true):undefined,disabled||!d.enabled),
     button('Отключить сценарий','disable:'+row.id,()=>valid(bound)?save(row,false):undefined,disabled||!sc?.enabled),
     button('Расписание и параметры…','schedule:'+row.id,()=>{if(valid(bound))try{helpers.openSchedule?.(row.id)}catch(e){showError(e,bound)}},!helpers.openSchedule));
    container.append(card);
   }
   container.append(el('h2','Журнал событий'));
   if(loading)container.append(el('p','Загрузка фактического журнала Core…'));
   else if(loadError)container.append(el('p','Журнал не загружен. Повторите обновление.'));
   else if(!history.length)container.append(el('p','Событий пока нет'));
   for(const r of history){
    const card=el('article');card.className='stage4-automation-card';card.setAttribute('data-occurrence-id',r.id);
    const info=el('details');info.append(el('summary','Технические сведения'),el('pre',JSON.stringify({id:r.id,scheduleId:r.scheduleId,runId:r.runId,scheduledForUTC:r.scheduledForUTC,deadline:r.deadline,event:r.event,reason:r.reason,state:r.state},null,2)));
    const zone=r.slot?.timezone||rows().find(x=>x.id===r.scheduleId)?.definition?.timezone;
    card.append(el('pre',[(r.origin==='manual'?'Ручной запуск · Не по расписанию':r.event?'По событию':'По расписанию')+' · редакция '+r.definitionRevision,
     local(r.scheduledForUTC??r.created,zone),'Состояние: '+(window.scheduleEditor?.label(r.state)||r.state),
     'Причина: '+(window.scheduleEditor?.label(r.reason)||r.reason||'—')+' · объединено пропусков: '+(r.missedCount||0),
     'Срок: '+local(r.deadline,zone),'Результат: '+(r.state==='Завершено'?r.result:window.scheduleEditor?.label(r.result)||r.result||'Нет подтверждённого результата')].join('\n')),info);
    if(r.runId)card.append(button('Открыть запуск','run:'+r.id,async()=>{if(!valid(bound))return;try{await helpers.openRun?.({projectId:bound,runId:r.runId})}catch(e){showError(e,bound)}},!helpers.openRun));
    container.append(card);
   }
   if(focused)container.querySelector('[data-automation-key="'+focused.replace(/"/g,'')+'"]')?.focus();
  }
  function update(state){
   if(dead)return;const next=state?.folder||null;snapshot=state;
   eventUI?.update(state);
   if(project!==next){++scope;project=next;drafts.clear();busy.clear();status=null;history=[];notice='';loadError='';++generation}
   if(!available()){++generation;status=null;history=[];loading=false;draw();return}
   draw();void reload();
  }
  update(initial);
  return {update,destroy(){dead=true;++generation;eventUI?.destroy();drafts.clear();history=[];status=null;shell.replaceChildren()}};
 }
 function local(value,zone){
  if(value==null||!Number.isFinite(+new Date(value)))return '—';
  function show(timeZone){return new Intl.DateTimeFormat('ru-RU',{timeZone,dateStyle:'short',timeStyle:'short'}).format(new Date(value))+' ['+timeZone+']'}
  const here=Intl.DateTimeFormat().resolvedOptions().timeZone,time=show(here);
  try{return zone&&zone!==here?time+' · '+show(zone):time}catch{return time+' · проверьте часовой пояс'}
 }
 function autostart(row,sc){
  if(!row.definition.enabled||sc?.enabled===false)return 'Автозапуск выключен';
  if(!sc)return 'Состояние автозапуска не получено';
  return sc.eligible?'Автозапуск включён':'Автозапуск недоступен · проверьте условия';
 }
 function due(row){return row.nextDue?.scheduledForUTC?'Расчётное время при включённом автозапуске: '+local(row.nextDue.scheduledForUTC,row.definition.timezone):'Расчётное время не задано'}
 window.Stage4Automation=Object.freeze({mount,local,due,autostart});
})();