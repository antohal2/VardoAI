// B031: project-scoped definitions, explicit Run Now and read-only history.
// Never ticks/starts the occurrence scheduler.
(()=>{
 const $=id=>document.getElementById(id),v=window.vardo;
 let project=null,editing=null,latest=null,historyToken=0;
 const controls=['scheduleRule','scheduleDate','scheduleTime','scheduleZone','schedulePrompt','scheduleConnection','scheduleModel','scheduleTools','scheduleEnabled','schedulePolicy','scheduleLateness','scheduleSave','scheduleNew'];
 const defaults=()=>({recurrence:'daily',date:null,time:'08:00',timezone:'Asia/Novosibirsk',weekdays:[],enabled:true,prompt:'',connection:targets().some(t=>t.connection==='lmstudio:project')&&!targets().some(t=>t.connection==='lmstudio')?'lmstudio:project':'lmstudio',model:targets().find(t=>t.preferred&&t.connection==='lmstudio')?.model??'',tools:[],missedPolicy:'coalesce_latest',maxLateness:14400000});
 function mode(){const r=$('scheduleRule').value;$('scheduleDate').disabled=!project||r!=='once';$('scheduleDays').hidden=r!=='selected_weekdays';$('scheduleLateness').disabled=!project||$('schedulePolicy').value==='skip'}
 const prompt=$('schedulePrompt'),result=$('scheduleResult');
 const targets=()=>latest?.scheduleTargets??[],provider=$('scheduleConnection'),model=$('scheduleModel');
 const stateLabel=value=>Object.hasOwn(states,value)?states[value]:value;
 const states={BACKGROUND_NOT_ENABLED:'Автозапуск выключен',DEADLINE_EXPIRED:'Срок истёк',NEWER_DUE:'Есть более поздний срок',skipped_expired:'Пропущено по сроку',APPROVAL_DENIED:'Пользователь отклонил действие',POLICY_DENIED:'Действие запрещено правилами',CANCELLED:'Запуск остановлен',STALE_SCOPE:'Контекст или права изменились',WRITE_UNKNOWN:'Проверьте результат записи',pending:'Ожидает',queued:'В очереди',running:'Выполняется',waiting_approval:'Ожидает подтверждения',succeeded:'Завершено',failed:'Ошибка',cancelled:'Остановлено',skipped:'Пропущено',missed:'Пропущено',coalesced:'Объединено',needs_reconciliation:'Нужна проверка результата',denied:'Отклонено',interrupted:'Прервано',unknown:'Неизвестный результат'};
 const names={lmstudio:'LM Studio · прежняя привязка','lmstudio:project':'LM Studio · проект','codex:subscription':'Codex · облако'};
 function choose(el,choices,value,empty){
  el.replaceChildren(new Option(empty,''),...choices.map(([id,label])=>new Option(label,id)));
  if(value&&!choices.some(([id])=>id===value))el.add(Object.assign(new Option('Недоступно · '+value,value),{disabled:true}));
  el.value=value;
 }
 function recipients(connection,value){
  const list=targets().filter(t=>t.connection===connection);
  choose(provider,Object.entries(names).filter(([id])=>id==='lmstudio'||targets().some(t=>t.connection===id)),connection,'Выберите подключение');
  choose(model,list.map(t=>[t.model,(t.preferred?'Модель проекта · ':'')+t.model+' · '+names[t.connection]]),value,list.length?'Выберите модель':'Нет доступных моделей');
 }
 provider.onchange=()=>recipients(provider.value,'');
 let invalid=null;
 function clearError(){if(invalid){invalid.removeAttribute('aria-invalid');invalid.removeAttribute('aria-errormessage');result.textContent='';invalid=null}}
 for(const id of [...controls,'scheduleDays'])$(id).addEventListener('input',clearError);
 function fail(id,text){
  clearError();invalid=id==='scheduleDays'?$(id).querySelector('input'):$(id);
  result.setAttribute('role','alert');result.textContent=text;
  invalid.setAttribute('aria-invalid','true');invalid.setAttribute('aria-errormessage',result.id);invalid.focus({preventScroll:true});invalid.scrollIntoView({block:'center',behavior:'instant'});return false;
 }
 function valid(d){
  if(!d.prompt.trim())return fail(prompt.id,'Введите текст поручения');
  if(d.prompt.length>10000)return fail(prompt.id,'Сократите поручение до 10 000 символов');
  if(!d.recurrence)return fail('scheduleRule','Выберите правило');
  if(d.recurrence==='once'&&(!d.date||d.date<'1970-01-01'||d.date>'9998-12-31'||d.date.length!==10))return fail('scheduleDate','Укажите дату с 1970 по 9998 год');
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time))return fail('scheduleTime','Укажите время');
  try{
   if(d.timezone.length>100||!/^(UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+\-]+)+)$/.test(d.timezone))throw Error();
   new Intl.DateTimeFormat('ru',{timeZone:d.timezone});
  }catch{return fail('scheduleZone','Укажите часовой пояс IANA')}
  if(d.recurrence==='selected_weekdays'&&!d.weekdays.length)return fail('scheduleDays','Выберите дни недели');
  if(!d.connection||provider.selectedOptions[0]?.disabled)return fail(provider.id,'Выберите доступное подключение');
  if(!d.model||!targets().some(t=>t.connection===d.connection&&t.model===d.model))return fail(model.id,'Выберите модель для расписания');
  if(d.tools.length>100||new Set(d.tools).size!==d.tools.length||d.tools.some(x=>x.length>200))return fail('scheduleTools','До 100 разных инструментов по 200 символов');
  if(!d.missedPolicy)return fail('schedulePolicy','Выберите правило пропуска');
  if(d.missedPolicy!=='skip'&&(!$('scheduleLateness').validity.valid||d.maxLateness!==null&&(!Number.isSafeInteger(d.maxLateness)||d.maxLateness<0)))return fail('scheduleLateness','Укажите допустимое опоздание в часах');
  return true;
 }
 let saved=null,confirming=false;
 const fingerprint=()=>JSON.stringify(controls.slice(0,-2).map(id=>$(id).type==='checkbox'?$(id).checked:$(id).value).concat([...$('scheduleDays').querySelectorAll('input')].map(e=>e.checked)));
 function leave(next){
  if(confirming)return;
  if(!project||saved===null||fingerprint()===saved)return next();
  const owner=project,original=editing,stamp=fingerprint(),box=document.createElement('dialog');
  confirming=true;box.setAttribute('aria-label','Несохранённое расписание');
  const title=document.createElement('p'),stay=document.createElement('button'),discard=document.createElement('button');
  title.textContent='Изменения расписания не сохранены.';stay.textContent='Остаться';discard.textContent='Не сохранять';
  stay.onclick=()=>box.close();discard.onclick=()=>box.close('discard');
  box.onclose=()=>{
   confirming=false;box.remove();
   if(project!==owner||editing!==original||stamp!==fingerprint())return;
   if(box.returnValue!=='discard'){prompt.focus();return}
   populate(original);next();
  };
  box.append(title,stay,discard);document.body.append(box);box.showModal();stay.focus();
 }
 function populate(row=null){
  clearError();
  editing=row;const d=row?.definition??defaults();
  for(const [id,key]of Object.entries({scheduleRule:'recurrence',scheduleDate:'date',scheduleTime:'time',scheduleZone:'timezone',schedulePrompt:'prompt',schedulePolicy:'missedPolicy'}))$(id).value=d[key]??'';
  recipients(d.connection,d.model);
  $('scheduleTools').value=d.tools.join('\n');$('scheduleEnabled').checked=d.enabled;$('scheduleLateness').value=d.maxLateness===null?'':String(d.maxLateness/3600000);
  for(const c of $('scheduleDays').querySelectorAll('input'))c.checked=d.weekdays.includes(Number(c.value));
  $('scheduleEditing').textContent=row?'Правка '+row.id+' · редакция '+row.definitionRevision:'Новое определение';$('scheduleResult').textContent='';mode();saved=fingerprint();
 }
 function definition(){const recurrence=$('scheduleRule').value,h=$('scheduleLateness').value;return {recurrence,date:recurrence==='once'?$('scheduleDate').value:null,time:$('scheduleTime').value,timezone:$('scheduleZone').value,weekdays:recurrence==='selected_weekdays'?[...$('scheduleDays').querySelectorAll('input:checked')].map(c=>Number(c.value)):[],enabled:$('scheduleEnabled').checked,prompt:$('schedulePrompt').value,connection:$('scheduleConnection').value,model:$('scheduleModel').value,tools:$('scheduleTools').value.split('\n').map(s=>s.trim()).filter(Boolean),missedPolicy:$('schedulePolicy').value,maxLateness:$('schedulePolicy').value==='skip'||h===''?null:Number(h)*3600000}}
 $('scheduleRule').onchange=mode;$('schedulePolicy').onchange=mode;$('scheduleNew').onclick=()=>leave(()=>populate());
 $('scheduleSave').onclick=async()=>{
  clearError();if(!valid(definition()))return;
  const bound=project;try{
   const request={id:editing?.id??null,definitionRevision:editing?.definitionRevision??null,definition:definition()};
   const row=await v.schedule(bound,request);
   if(project!==bound)return;populate(row);$('scheduleResult').textContent='Сохранено · редакция '+row.definitionRevision+' · автозапуск не подключён';
  }catch(e){if(project===bound)fail(model.id,/Получатель/.test(e.message)?'Получатель недоступен. Проверьте подключение и модель.':'Не удалось сохранить. Проверьте данные и версию расписания.')}
 };
 window.scheduleEditor={leave,label:stateLabel,render(state){
  const before=JSON.stringify(targets());latest=state;
  if(project===state.folder&&before!==JSON.stringify(targets()))recipients(provider.value,model.value);
  if(project!==state.folder){project=state.folder;populate()}
  for(const id of controls)$(id).disabled=!project;
  for(const c of $('scheduleDays').querySelectorAll('input'))c.disabled=!project;
  mode();$('scheduleProject').textContent=project??'Выберите проект';
  $('scheduleList').replaceChildren(...(state.schedules??[]).map(row=>{
   const a=document.createElement('article');a.dataset.scheduleId=row.id;const d=row.definition,n=row.nextDue,bound=project;
   const pre=document.createElement('pre');pre.textContent=d.prompt+'\n'+Array.from($('scheduleRule').options).find(o=>o.value===d.recurrence)?.textContent+' · '+d.time+' · '+d.timezone+' · '+(d.enabled?'включено · автозапуск настраивается отдельно':'отключено')+'\nРедакция '+row.definitionRevision+' · '+(Object.hasOwn(names,d.connection)?names[d.connection]:d.connection)+' / '+d.model+'\n' +window.Stage4Automation.due(row);
   const tech=document.createElement('details'),caption=document.createElement('summary');caption.textContent='Технические сведения';tech.append(caption,document.createTextNode(JSON.stringify({id:row.id,scheduledForUTC:n?.scheduledForUTC,connection:d.connection})));
   const edit=document.createElement('button');edit.textContent='Редактировать определение';edit.onclick=()=>leave(()=>populate(row));
   const toggle=document.createElement('button');toggle.dataset.action='toggle';toggle.textContent=d.enabled?'Отключить':'Включить';toggle.onclick=async()=>{try{await v.schedule(bound,{id:row.id,definitionRevision:row.definitionRevision,definition:{...d,enabled:!d.enabled}})}catch(e){if(project===bound)$('scheduleResult').textContent=e.message}};
   const source=document.createElement('select');source.dataset.action='source';source.setAttribute('aria-label','Явный источник для ручного запуска');
   const empty=document.createElement('option');empty.value='';empty.textContent='Выберите источник для ручного запуска';source.append(empty);
   for(const s of state.project?.sources??[])if(s.enabled&&s.root===bound&&state.project.roots.some(r=>r.folder===s.root&&r.enabled)){const o=document.createElement('option');o.value=s.id;o.textContent=s.file;source.append(o)}
   source.onchange=()=>{if(source.value&&result.textContent==='Выберите явный источник проекта')result.textContent=''};
   const now=document.createElement('button');now.dataset.action='run-now';now.textContent='Запустить сейчас · вручную';now.disabled=!d.enabled;now.onclick=async()=>{
    if(!source.value){$('scheduleResult').textContent='Выберите явный источник проекта';return}const sourceId=source.value;now.disabled=true;
    try{const r=await v.scheduleRunNow(bound,{id:row.id,definitionRevision:row.definitionRevision,sourceId});if(project===bound)$('scheduleResult').textContent='Ручной запуск · '+(r.ok?'Завершено · '+r.path:stateLabel(r.code))}catch(e){if(project===bound)$('scheduleResult').textContent=e.message}finally{if(now.isConnected)now.disabled=!d.enabled}
   };
   const status=document.createElement('p');status.dataset.autostart='';
   a.append(pre,status,tech,edit,toggle,source,now);return a;
  }));
  const bound=project,token=++historyToken;
  $('scheduleHistory').replaceChildren();
  if(bound&&state.schedules?.length&&v.automationStatus)v.automationStatus(bound).then(x=>x?.scenarios??[],()=>[]).then(rows=>{
   if(project!==bound||token!==historyToken)return;
   for(const node of $('scheduleList').children){
    const row=state.schedules.find(s=>s.id===node.dataset.scheduleId);
    node.querySelector('[data-autostart]').textContent=window.Stage4Automation.autostart(row,rows.find(s=>s.projectId===bound&&s.scheduleId===row.id));
   }
  });
  if(bound)v.scheduleHistory(bound).then(rows=>{
   if(project!==bound||token!==historyToken)return;
   $('scheduleHistory').replaceChildren(...rows.map(r=>{
    const a=document.createElement('article');a.dataset.occurrenceId=r.id;const p=document.createElement('pre');
    p.textContent=(r.origin==='manual'?'Ручной запуск · Не по расписанию':'По расписанию')+' · редакция '+r.definitionRevision+'\n'+window.Stage4Automation.local(r.scheduledForUTC??r.created,r.slot?.timezone??state.schedules.find(s=>s.id===r.scheduleId)?.definition.timezone)+'\nСостояние: '+stateLabel(r.state)+(r.runStatus?' · Статус запуска: '+r.runStatus:'')+'\nПричина: '+(stateLabel(r.reason)||'—')+' · Объединено пропусков: '+(r.missedCount??0)+'\nРезультат: '+((r.state==='Завершено'?r.result:stateLabel(r.result))||'Нет подтверждённого результата');
    const details=document.createElement('details'),summary=document.createElement('summary'),raw=document.createElement('pre');
    summary.textContent='Технические сведения';raw.textContent=JSON.stringify({id:r.id,scheduledForUTC:r.scheduledForUTC,slot:r.slot,origin:r.origin,state:r.state,reason:r.reason,result:r.result,runId:r.runId,scheduleId:r.scheduleId},null,2);
    details.append(summary,raw);a.append(p,details);
    const artifact=(state.runs??[]).find(run=>run.id===r.runId)?.artifacts?.[0];
    if(artifact&&r.origin==='manual'&&r.state==='Завершено'){const open=document.createElement('button');open.textContent='Открыть подтверждённый результат…';open.dataset.action='open-result';open.onclick=async()=>{if(project!==bound)return;try{await window.artifactCall({operation:'open',runId:r.runId,artifactId:artifact.id})}catch(e){if(project===bound)$('scheduleResult').textContent=e.message}};a.append(open)}
    if(r.runId&&['pending','queued','waiting_approval','running','Выполняется','В очереди','Ожидает ресурс','Ожидает подтверждения'].includes(r.state)&&r.origin==='manual'){const stop=document.createElement('button');stop.textContent='Остановить ручной запуск';stop.dataset.action='stop';stop.onclick=()=>v.cancel(r.runId).catch(e=>{if(project===bound)$('scheduleResult').textContent=e.message});a.append(stop)}
    return a;
   }));
  },e=>{if(project===bound&&token===historyToken)$('scheduleHistory').textContent=e.message});
 }};
 populate();
})();