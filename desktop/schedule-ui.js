// B031: project-scoped definitions, explicit Run Now and read-only history.
// Never ticks/starts the occurrence scheduler.
(()=>{
 const $=id=>document.getElementById(id),v=window.vardo;
 let project=null,editing=null,latest=null,historyToken=0;
 const controls=['scheduleRule','scheduleDate','scheduleTime','scheduleZone','schedulePrompt','scheduleConnection','scheduleModel','scheduleTools','scheduleEnabled','schedulePolicy','scheduleLateness','scheduleSave','scheduleNew'];
 const defaults=()=>({recurrence:'daily',date:null,time:'08:00',timezone:'Asia/Novosibirsk',weekdays:[],enabled:true,prompt:'',connection:'lmstudio',model:latest?.project?.connection?.id??'',tools:[],missedPolicy:'coalesce_latest',maxLateness:14400000});
 function mode(){const r=$('scheduleRule').value;$('scheduleDate').disabled=!project||r!=='once';$('scheduleDays').hidden=r!=='selected_weekdays';$('scheduleLateness').disabled=!project||$('schedulePolicy').value==='skip'}
 function populate(row=null){
  editing=row;const d=row?.definition??defaults();
  for(const [id,key]of Object.entries({scheduleRule:'recurrence',scheduleDate:'date',scheduleTime:'time',scheduleZone:'timezone',schedulePrompt:'prompt',scheduleConnection:'connection',scheduleModel:'model',schedulePolicy:'missedPolicy'}))$(id).value=d[key]??'';
  $('scheduleTools').value=d.tools.join('\n');$('scheduleEnabled').checked=d.enabled;$('scheduleLateness').value=d.maxLateness===null?'':String(d.maxLateness/3600000);
  for(const c of $('scheduleDays').querySelectorAll('input'))c.checked=d.weekdays.includes(Number(c.value));
  $('scheduleEditing').textContent=row?'Правка '+row.id+' · revision '+row.definitionRevision:'Новое определение';$('scheduleResult').textContent='';mode();
 }
 function definition(){const recurrence=$('scheduleRule').value,h=$('scheduleLateness').value;return {recurrence,date:recurrence==='once'?$('scheduleDate').value:null,time:$('scheduleTime').value,timezone:$('scheduleZone').value,weekdays:recurrence==='selected_weekdays'?[...$('scheduleDays').querySelectorAll('input:checked')].map(c=>Number(c.value)):[],enabled:$('scheduleEnabled').checked,prompt:$('schedulePrompt').value,connection:$('scheduleConnection').value,model:$('scheduleModel').value,tools:$('scheduleTools').value.split('\n').map(s=>s.trim()).filter(Boolean),missedPolicy:$('schedulePolicy').value,maxLateness:h===''?null:Number(h)*3600000}}
 $('scheduleRule').onchange=mode;$('schedulePolicy').onchange=mode;$('scheduleNew').onclick=()=>populate();
 $('scheduleSave').onclick=async()=>{
  const bound=project;try{
   const request={id:editing?.id??null,definitionRevision:editing?.definitionRevision??null,definition:definition()};
   const row=await v.schedule(bound,request);
   if(project!==bound)return;populate(row);$('scheduleResult').textContent='Сохранено · revision '+row.definitionRevision+' · автозапуск не подключён';
  }catch(e){if(project===bound)$('scheduleResult').textContent=e.message}
 };
 window.scheduleEditor={render(state){
  latest=state;
  if(project!==state.folder){project=state.folder;populate()}
  for(const id of controls)$(id).disabled=!project;
  for(const c of $('scheduleDays').querySelectorAll('input'))c.disabled=!project;
  mode();$('scheduleProject').textContent=project??'Выберите проект';
  $('scheduleList').replaceChildren(...(state.schedules??[]).map(row=>{
   const a=document.createElement('article');a.dataset.scheduleId=row.id;const d=row.definition,n=row.nextDue,bound=project;
   const pre=document.createElement('pre');pre.textContent=d.prompt+'\n'+d.recurrence+' · '+d.time+' · '+d.timezone+' · '+(d.enabled?'включено (автозапуск не подключён)':'отключено')+'\nrevision '+row.definitionRevision+' · '+d.connection+' / '+d.model+'\n'+(n?'Следующий срок: '+n.localDate+' '+n.localTime+' ['+n.timezone+'] · UTC offset '+n.offsetMinutes+' min\n'+n.scheduledForUTC:'Следующий срок: нет (отключено, прошёл или DST gap)');
   const edit=document.createElement('button');edit.textContent='Редактировать определение';edit.onclick=()=>populate(row);
   const toggle=document.createElement('button');toggle.dataset.action='toggle';toggle.textContent=d.enabled?'Отключить':'Включить';toggle.onclick=async()=>{try{await v.schedule(bound,{id:row.id,definitionRevision:row.definitionRevision,definition:{...d,enabled:!d.enabled}})}catch(e){if(project===bound)$('scheduleResult').textContent=e.message}};
   const source=document.createElement('select');source.dataset.action='source';source.setAttribute('aria-label','Явный источник для ручного запуска');
   const empty=document.createElement('option');empty.value='';empty.textContent='Выберите источник для Run Now';source.append(empty);
   for(const s of state.project?.sources??[])if(s.enabled&&s.root===bound&&state.project.roots.some(r=>r.folder===s.root&&r.enabled)){const o=document.createElement('option');o.value=s.id;o.textContent=s.file;source.append(o)}
   const now=document.createElement('button');now.dataset.action='run-now';now.textContent='Запустить сейчас · вручную';now.disabled=!d.enabled;now.onclick=async()=>{
    if(!source.value){$('scheduleResult').textContent='Выберите явный источник проекта';return}const sourceId=source.value;now.disabled=true;
    try{const r=await v.scheduleRunNow(bound,{id:row.id,definitionRevision:row.definitionRevision,sourceId});if(project===bound)$('scheduleResult').textContent='Ручной запуск · '+r.runId+' · '+(r.ok?'Завершено · '+r.path:r.code)}catch(e){if(project===bound)$('scheduleResult').textContent=e.message}finally{if(now.isConnected)now.disabled=!d.enabled}
   };
   a.append(pre,edit,toggle,source,now);return a;
  }));
  const bound=project,token=++historyToken;
  $('scheduleHistory').replaceChildren();
  if(bound)v.scheduleHistory(bound).then(rows=>{
   if(project!==bound||token!==historyToken)return;
   $('scheduleHistory').replaceChildren(...rows.map(r=>{
    const a=document.createElement('article');a.dataset.occurrenceId=r.id;const p=document.createElement('pre');
    p.textContent=(r.origin==='manual'?'Вручную · Run Now':'По расписанию · occurrence')+' · '+r.scheduleId+' · revision '+r.definitionRevision+'\n'+(r.scheduledForUTC??'Не scheduled slot')+(r.slot?' · '+r.slot.localDate+' '+r.slot.localTime+' ['+r.slot.timezone+'] · UTC offset '+r.slot.offsetMinutes+' min':'')+'\nСостояние: '+r.state+(r.runStatus?' · run: '+r.runStatus:'')+'\nПричина: '+(r.reason||'—')+' · Объединено пропусков: '+(r.missedCount??0)+'\nRun: '+(r.runId??'не создан')+'\nРезультат: '+(r.result||'Нет подтверждённого результата');
    a.append(p);
    const artifact=(state.runs??[]).find(run=>run.id===r.runId)?.artifacts?.[0];
    if(artifact&&r.origin==='manual'&&r.state==='Завершено'){const open=document.createElement('button');open.textContent='Открыть подтверждённый результат…';open.dataset.action='open-result';open.onclick=async()=>{if(project!==bound)return;try{await window.artifactCall({operation:'open',runId:r.runId,artifactId:artifact.id})}catch(e){if(project===bound)$('scheduleResult').textContent=e.message}};a.append(open)}
    if(r.runId&&['pending','queued','waiting_approval','running','Выполняется','В очереди','Ожидает ресурс','Ожидает подтверждения'].includes(r.state)&&r.origin==='manual'){const stop=document.createElement('button');stop.textContent='Остановить ручной запуск';stop.dataset.action='stop';stop.onclick=()=>v.cancel(r.runId).catch(e=>{if(project===bound)$('scheduleResult').textContent=e.message});a.append(stop)}
    return a;
   }));
  },e=>{if(project===bound&&token===historyToken)$('scheduleHistory').textContent=e.message});
 }};
 populate();
})();
