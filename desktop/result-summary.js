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
 const api={summarizeRun,toolSummary};if(typeof module!=='undefined')module.exports=api;else root.vardoResultView=api;
})(typeof window==='undefined'?globalThis:window);
