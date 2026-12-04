(function(root){
 function describe(value,depth=0){
  if(value===null||value===undefined)return '';
  if(typeof value!=='object')return String(value);
  if(depth>2)return JSON.stringify(value);
  if(Array.isArray(value))return value.slice(0,12).map(v=>describe(v,depth+1)).join('\n')+(value.length>12?'\nЕщё '+(value.length-12)+' — в технических деталях':'');
  return Object.entries(value).slice(0,12).map(([k,v])=>k+': '+describe(v,depth+1)).join('\n');
 }
 function toolSummary(result){
  const content=result.structuredContent??{},data=content.data??content;
  if(Array.isArray(data.mailboxes)){
   const names=new Map((data.accounts??[]).map(a=>[a.id,a.name]));
   return data.mailboxes.length?data.mailboxes.map(b=>(names.get(b.account_id)??b.account_id??'Локально')+' · '+b.mailbox+' — писем: '+b.message_count+', непрочитанных: '+b.unread_count).join('\n'):'Почтовых папок нет.';
  }
  return describe(data);
 }
 function summarizeRun(run){
  const status=run.status??'',evidence=status;let outcome='active',label=status||'Выполняется';
  if(/неизвест|нужна проверка|unknown|uncertain/i.test(evidence)){outcome='unknown';label='Исход неизвестен — проверьте результат';}
  else if(/отклон|запре|denied|DENY|отказ/i.test(evidence)){outcome='denied';label='Действие не разрешено';}
  else if(run.partial||/прерван|останов|отмен|частич|неполн|таймаут|incomplete|cancel|partial/i.test(evidence)){outcome='incomplete';label='Поручение не завершено';}
  else if(/ошиб|error|failed/i.test(status)){outcome='error';label='Не удалось выполнить';}
  else if(/завершено|создана предложенная редакция/i.test(status)){outcome='complete';label='Готово';}
  const results=run.validatedMCPResults??[];
  const detail=typeof run.result==='string'?run.result:'';
  let explanation=null;
  if(outcome==='denied'&&/APPROVAL_DENIED/.test(detail))explanation='Вы отклонили запрошенное действие. Поручение остановлено; ранее выполненные действия не отменены.';
  else if(outcome==='denied'&&/POLICY_DENIED/.test(detail))explanation='Действие запрещено текущими правами. Проверьте правила проекта; автоматического обхода запрета нет.';
  else if(outcome==='error'&&/^LM Studio unavailable:/.test(detail))explanation='Выбранное подключение модели недоступно. Проверьте его адрес и запущенный сервер. Другое подключение автоматически не используется.';
  else if(outcome==='incomplete'&&detail==='Provider completion not finished (length)')explanation='Ответ модели остановлен по лимиту длины. Поручение не завершено'+(!run.artifacts?.length?'; файл результата не создан.':'.');
  const summary=results.length?results.map(toolSummary).join('\n\n'):outcome==='complete'?(run.proposal?'Предложенная редакция сохранена отдельно. Оригинал не изменён.':run.artifacts?.length?'Результат сохранён в файл.':run.result??'Поручение завершено.'):outcome==='active'?label:explanation??run.partial??run.result??label;
  const prefix=results.length&&outcome!=='complete'?'Промежуточные данные инструмента. Поручение не завершено.\n\n':'';
  const concise=summary.length>1500?summary.slice(0,1500)+'\nПолный результат — в технических деталях.':summary;
  return {outcome,label,summary:prefix+concise};
 }
 function waitingReason(run){
  const a=run?.waitingApproval;if(!a)return '';
  const resource=typeof a.resource==='string'?a.resource.split(/[\\/]/).filter(Boolean).at(-1):null;
  if(a.tool==='files_read')return resource?'Нужно разрешение прочитать '+resource+' для этого поручения.':'Нужно разрешение прочитать источник для этого поручения.';
  if(a.tool==='files_create_markdown')return resource?'Нужно разрешение создать '+resource+' — файл результата.':'Нужно разрешение создать файл результата.';
  return 'Нужно разрешение: '+(a.tool||'действие Core')+(resource?' · '+resource:'')+'.';
 }
 function panelTask(state,selectedRunId){
  const runs=state.runs??[],pending=runs.filter(r=>r.waitingApproval);
  // A notification stays selected while live; an explicit named choice may change it.
  const active=pending.find(r=>r.id===selectedRunId)??pending.find(r=>r.id===state.backgroundOpen?.runId)??pending[0]??runs.find(r=>(state.queue?.jobs??[]).some(j=>j.id===r.id))??(state.dialogRuns??[])[0]??runs[0];
  return {active,pending};
 }
 function taskLabel(run,queue){
  if(run?.waitingApproval)return 'Нужно ваше решение';
  const job=queue?.jobs?.find(j=>j.id===run?.id);
  if(job&&['waiting_resource','waiting_resources'].includes(job.state))return 'Ожидает освобождения ресурса';
  if(job&&job.state!=='running')return 'В очереди';
  return summarizeRun(run??{}).label;
 }
 // Artifact registration already verified the Core write invocation. This view
 // matches its saved receipt for presentation; opening still revalidates in Core.
 function inspectorArtifacts(run){
  if(summarizeRun(run).outcome!=='complete')return [];
  return (run.artifacts??[]).flatMap(artifact=>{
   if(artifact.kind!=='Artifact'||artifact.creatorRunId!==run.id||artifact.projectId!==run.folder||!['md','markdown'].includes(artifact.format)||!artifact.id||typeof artifact.path!=='string'||!/^[a-f0-9]{64}$/.test(artifact.sha256))return [];
   const name=artifact.path.split('/').at(-1);
   const receipt=(run.technicalEvidence??[]).find(e=>e.kind==='Receipt'&&e.outcome==='succeeded'&&e.runId===run.id&&e.projectId===run.folder&&e.detail?.path===artifact.path&&e.detail?.sha256===artifact.sha256);
   return name&&receipt?[{name,artifact,receipt}]:[];
  });
 }
 const api={summarizeRun,toolSummary,waitingReason,panelTask,taskLabel,inspectorArtifacts};if(typeof module!=='undefined')module.exports=api;else root.vardoResultView=api;
})(typeof window==='undefined'?globalThis:window);
