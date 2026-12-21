window.openSteps026=async(api,folder,id,draw)=>{
 const el=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
 const box=el('dialog'),error=el('p');
 box.id='steps026';box.dataset.plan=id;box.setAttribute('aria-label','План работы');
 error.role='alert';
 const call=(op,body)=>api.steps026({folder,id,op,body,rev:plan?.rev});
 let plan,working=false;
 plan=await call('view');
 document.body.append(box);box.onclose=()=>{if(!box.open)box.remove()};
 function button(name,fn){
  const b=el('button',name);b.type='button';
  b.onclick=async()=>{
   if(working)return;
   error.textContent='';
   try{await fn()}catch(e){error.textContent=e.message.replace(/^Error invoking remote method .*?Error: /,'')}
  };
  return b;
 }
 async function update(op,body){
  working=true;
  const start=op==='start'||op==='auto'||op==='autoLocal';
  if(start)box.close();
  try{
   plan=await call(op,body);
   if(!start)render(false);
  }catch(e){
   if(start){
    try{plan=await call('view');document.body.append(box);box.showModal();render(false)}catch{return}
   }
   throw e;
  }finally{working=false;await draw()}
 }
 async function preview(){
  const rev=plan.rev;
  const doc=await api.steps026({folder,id,rev,op:'preview'});
  if(!box.open)return;
  const name=el('input'),label=el('label','Имя нового файла'),text=el('pre',doc.text);
  name.value=doc.name;name.setAttribute('aria-label','Имя нового файла');label.append(name);
  text.className='report026';text.tabIndex=0;
  const location=el('details'),formatted=el('div',doc.text);
  if(!plan.comparisonText)location.append(el('summary','Папка · '+folder.split('/').pop()),el('small',folder));else location.hidden=true;
  formatted.className='report026';formatted.tabIndex=0;
  if(doc.text.length<=65000)window.vardoAnswers025?.format(formatted,doc.text);
  text.hidden=formatted.classList.contains('formatted025');
  formatted.hidden=!text.hidden;
  const toggle=button('Показать Markdown',()=>{
   text.hidden=!text.hidden;formatted.hidden=!text.hidden;
   toggle.textContent=text.hidden?'Показать Markdown':'Показать документ';
  });
  toggle.hidden=!text.hidden;
  const progress=el('p');progress.role='status';
  const stop=el('button','Остановить сохранение');stop.type='button';stop.hidden=true;
  stop.onclick=async()=>{
   stop.disabled=true;
   try{await api.steps026({folder,id,rev,op:'cancelExport'});progress.textContent='Остановка запрошена. Дождитесь результата.'}
   catch{progress.textContent='Проверьте состояние файла в плане.'}
  };
  const save=button('Сохранить в проект',async()=>{
   stop.hidden=false;stop.disabled=false;progress.textContent='Сохранение · ожидание разрешения или записи';
   const started=performance.now();
   working=true;name.disabled=save.disabled=true;
   try{
    const result=await api.steps026({folder,id,rev,op:'export',digest:doc.digest,name:name.value});
    plan.exported={state:'saved',name:result.name,ms:Math.round(performance.now()-started)};
    render(false);
   }finally{working=false;stop.hidden=true;progress.textContent='';name.disabled=save.disabled=false;await draw()}
  });
  save.disabled=!!plan.exported;
  save.className='saveReport026';
  box.replaceChildren(el('h2','Итоговый документ'),el('p',plan.comparisonText?'Markdown · Только сверки этой версии':'Markdown · Только принятые ответы версии '+plan.version+'.'),
   label,location,formatted,text,toggle,save,progress,stop,button('Назад к плану',()=>render(false)),error);
  box.scrollTop=0;name.focus();
 }
 function render(edit){
  box.replaceChildren();error.textContent='';
  if(plan.hidden){box.append(el('p','Источник или расширение больше недоступны. Результаты скрыты.'),button('Закрыть',()=>box.close()));return}
  const {body,route,state,pos,version,outputs,candidate,tools=[]}=plan;
  const local=route.origin.startsWith('http://127.0.0.1:');
  const label=src=>src.rootId.split('/').pop()+'/'+src.path;
  const sourceDetails=src=>{
   const details=el('details');
   details.append(el('summary',label(src)),el('small',src.rootId+' · '+src.revision));
   return details;
  };
  box.append(el('h2','План работы'+(version?' · v'+version:'')),
   el('p',(local?'LM Studio':'Codex · облако')+' · '+route.model));
  if(!local)box.append(el('small','Цель и принятые ответы передаются в Codex. Для передачи файла или результата расширения нужен отдельный допуск.'));
  if(edit){
   if(version)box.append(el('p','Сохранение создаст новую версию. Её нужно утвердить заново. Предыдущие ответы останутся в чате.'));
   if(body.original){
    const details=el('details');details.append(el('summary','Исходный ответ модели'),el('pre',body.original));box.append(details);
    box.append(el('small',body.invalid?'Не удалось импортировать план. Проверьте формат JSON, поля и зависимости шагов или заполните план вручную.':'Сверьте шаги с исходным ответом.'));
   }
   const field=(label,value,max)=>{
    const t=el('textarea');t.rows=2;t.maxLength=max;t.value=value;t.placeholder=label;t.setAttribute('aria-label',label);
    return t;
   };
   const goal=field('Цель',body.goal,1000),list=el('div');
   if(local||route.origin==='codex:subscription'){
    if(candidate)box.append(el('small','Для шагов доступен файл проекта'),sourceDetails(candidate));
    else box.append(el('small','Для чтения или поиска выберите TXT, MD или CSV через «+» → «Из файлов проекта…» → «В чат», затем откройте план снова.'));
   }
   const picked=new Map(),selection=el('p');
   const search=el('input'),hits=el('div');search.placeholder='Часть пути, например .md';search.maxLength=160;
   box.append(search,button('Найти в разрешённых папках',async()=>{
    hits.replaceChildren();working=true;
    try{
     const result=await call('findSources',search.value);
     hits.append(el('p',(result.partial?'Поиск неполный · часть путей пропущена':'Поиск завершён')+' · найдено: '+result.items.length));
     for(const item of result.items){
      if(!item.sourceId){hits.append(el('p',label(item)+' · сначала добавьте источник в проект'));continue}
      hits.append(button('Выбрать / убрать · '+item.rootId+'/'+item.path,async()=>{
       if(picked.has(item.sourceId))picked.delete(item.sourceId);
       else{
        if(picked.size>=4)throw Error('До четырёх источников на шаг.');
        working=true;
        try{picked.set(item.sourceId,await call('pinSource',item.sourceId))}finally{working=false}
       }
       selection.textContent='Выбраны: '+[...picked.values()].map(label).join(', ');
      }));
     }
    }finally{working=false}
   }),hits,selection,el('small','Выбор читает файл локально для сверки версии. В каждом шаге укажите, какие файлы использовать.'));
   const add=button('Добавить шаг',()=>row({}));
   function row(s){
    const card=el('fieldset'),a=field('Действие',s.action||'',800),b=field('Ожидаемый результат',s.expected||'',400);
    const kind=el('select'),query=el('input');
    kind.setAttribute('aria-label','Тип шага');
    kind.append(new Option('Только текст','text'),new Option('Файлы проекта','documents'));
    let sources=s.sources||[];
    const group=el('div'),names=el('div');
    const show=()=>names.replaceChildren(...sources.map(sourceDetails));show();
    group.append(button('Привязать выбранные файлы',()=>{sources=[...picked.values()];show()}),names);
    const type=el('select'),opts=el('div'),c=s.comparison||{};
    type.setAttribute('aria-label','Сверка двух файлов');
    type.append(new Option('Без сверки',''),new Option('Сумма и валюта','amount'),new Option('Дата','date'));
    const column=field('Поле сверки',c.field||'',80),key=field('Ключ строки',c.key||'',80),value=field('Значение ключа',c.value||'',80);
    opts.append(el('small','Два файла. TXT/MD: Счёт: B; Оплата: 100 ₽. CSV: заголовок и строки через запятую. Даты: ГГГГ-ММ-ДД или ДД.ММ.ГГГГ.'),column,key,value);
    type.value=c.type||'';type.onchange=()=>{opts.hidden=!type.value};type.onchange();group.append(type,opts);
    if(candidate)kind.append(new Option('Прочитать файл','read'),new Option('Найти строки','search'));
    for(const t of tools)kind.append(new Option(t.name+' · '+({module:'Модуль',skill:'Навык',sdk:'SDK',mcp:'MCP'})[t.kind],'tool:'+t.id));
    if(s.tool){
     if(tools.some(t=>t.id===s.tool.id&&t.digest===s.tool.digest))kind.value='tool:'+s.tool.id;
     else{kind.append(new Option('Расширение недоступно','stale'));kind.value='stale'}
    }else if(s.source&&(!candidate||['rootId','path','revision','identity','sourceId'].some(k=>candidate[k]!==s.source[k]))){
     kind.append(new Option('Источник изменился · выберите действие','stale'));
     kind.value='stale';
     card.append(el('small','Ранее выбран '+label(s.source)));
    }else kind.value=s.kind||'text';
    query.maxLength=160;query.placeholder='Точный текст с учётом регистра';
    query.setAttribute('aria-label','Строка поиска');query.value=s.query||'';
    const argument=field('Текст для инструмента',s.argument||'',4000);
    const chosen=()=>tools.find(t=>kind.value==='tool:'+t.id);
    const format=el('small');
    kind.onchange=()=>{
     format.textContent=chosen()?.schema?'Аргументы JSON · '+JSON.stringify(chosen().schema):'';
     group.hidden=kind.value!=='documents';query.hidden=kind.value!=='search';argument.hidden=!chosen()||chosen().kind==='skill'};
    kind.onchange();
    if(s.dependsOn?.length)card.append(el('small','После шагов: '+s.dependsOn.map(id=>body.steps.findIndex(x=>x.id===id)+1).join(', ')));
    card.values=()=>{
     if(kind.value==='stale')throw Error('Выберите тип шага для нового источника.');
     if(kind.value==='documents')return {action:a.value,expected:b.value,kind:'documents',sources,...(type.value?{comparison:{type:type.value,field:column.value,...(key.value||value.value?{key:key.value,value:value.value}:{})}}:{})};
     if(chosen())return {action:a.value,expected:b.value,kind:'tool',tool:chosen(),argument:chosen().kind==='skill'?'':argument.value};
     return {action:a.value,expected:b.value,kind:kind.value,
      ...(kind.value!=='text'?{source:candidate}:{}),...(kind.value==='search'?{query:query.value}:{})};
    };
    card.append(kind,query,format,argument,group);
    card.append(a,b,button('Удалить шаг',()=>{card.remove();add.disabled=false}));
    card.graph=s.id?{id:s.id,dependsOn:s.dependsOn||[]}:{};
    list.append(card);add.disabled=list.children.length>=8;
   }
   const revising=version>0&&state!=='done'&&body.schema===1;
   if(revising)goal.disabled=true;
   body.steps.forEach((s,i)=>{
    row(s);
    if(revising&&i<pos){const card=list.lastElementChild;card.disabled=true;card.values=()=>s}
   });
   box.append(el('strong','Цель'),goal,list,add,button('Сохранить план',()=>update(revising?'replan':'save',{
    goal:goal.value,steps:[...list.children].map(c=>({...c.values(),...c.graph}))
   })));
  }else{
   box.append(el('strong',body.goal),el('p','Принято шагов · '+pos+' из '+body.steps.length));
   const status={pending:'Ожидает',partial:'Не все шаги приняты или не хватает доказательств',
    refused:'Отказ',cancelled:'Остановлено',unknown:'Исход неизвестен',accepted:'Ответ принят, содержание не проверено'};
   const labelFor=value=>status[value]??'Содержание не проверено';
   const overall=plan.goalState==='unknown'||plan.exported?.state==='unknown'?'unknown':
    state==='cancelled'?'cancelled':plan.goalState;
   const summary=overall==='accepted'&&pos>1?'Ответы приняты, содержание не проверено':labelFor(overall);
   box.append(el('strong','Итог · '+summary));
   if(plan.recovery){
    const next={inspect:'Проверьте историю. Повтор заблокирован.',review:'Проверьте ответ без новой отправки.',
     manual:'Продолжить можно вручную после проверки доступа.',stop:'План остановлен.',paused:'Снимите паузу для продолжения.',
     report:plan.exported?'Сверьте состояние файла.':'Откройте предпросмотр.',wait:'Дождитесь завершения или проверьте черновик.'};
    box.append(el('p',(plan.recovery.accepted?'Последний принятый шаг: '+plan.recovery.accepted:'Принятых шагов нет')+'. '+next[plan.recovery.action]));
   }
   if(plan.comparisonText){
    const output=el('pre',plan.comparisonText);output.className='comparison028';output.tabIndex=0;
    output.setAttribute('aria-label','Markdown сверки');box.append(output);
    if(!plan.exported)box.append(el('p','Файл ещё не сохранён.'));
   }
   body.steps.forEach((s,i)=>{
    const card=el('section');
    const evidence=plan.evidence[i];
    card.append(el('small',evidence.status==='partial'?
     (evidence.accepted?'Ответ принят, доказательства неполны':'Ответ не принят'):labelFor(evidence.status)));
    if(evidence.actionOutcome==='completed')card.append(el('p','Выполнение действия подтверждено. Это не проверка ответа.'));
    if(evidence.actionOutcome==='unknown')card.append(el('p','Исход действия неизвестен.'));
    if(evidence.actionOutcome==='unconfirmed'&&evidence.run)card.append(el('p','Нет подтверждения действия.'));
    if(evidence.readOutcome==='completed')card.append(el('p','Чтение подтверждено. Значения в ответе не сверены.'));
    if(evidence.readOutcome==='unconfirmed'&&evidence.run)card.append(el('p','Чтение всех источников не подтверждено.'));
    if(evidence.timing){
     const captions={prepare:'Подготовка',read:'Чтение',approval:'Согласие',model:'Ответ модели',review:'Оценка',save:'Запись'};
     const time=Object.entries(evidence.timing.ms).map(([k,v])=>captions[k]+': '+v+' мс').join(' · ');
     card.append(el('small',time+({timeout:' · Истекло время ожидания',cancelled:' · Остановлено',failed:' · Ошибка'}[evidence.timing.outcome]||'')));
    }
    const run=evidence.run;
    if(run)card.append(button('Открыть запуск шага '+(i+1),async()=>{
     const current=await call('view');
     if(current.hidden||current.rev!==plan.rev||current.evidence[i].run!==run){plan=current;render(false);return}
     box.close();await api.focusRun(run);
    }));
    card.append(el('strong',(i<pos?'✓ ':'')+(i+1)+'. '+s.action),el('p','Ожидаемый результат — '+s.expected));
    if(s.tool)card.append(el('strong',s.tool.name),el('p',s.argument||'Применить навык к текущему шагу'));
    if(s.sources&&!s.comparison)card.append(el('p','Чтение с отдельным подтверждением'),...s.sources.map(sourceDetails));
    if(s.source)card.append(el('p',s.kind==='search'?'Найти «'+s.query+'» · модели передаются только совпавшие строки':'Передать текст файла модели'),sourceDetails(s.source));
    if(i===pos)card.className='current';
    const usage=plan.usage?.[i];
    if(s.comparison){
     const c=s.comparison;
     card.append(el('strong','Сверка · '+c.field+(c.key?' · '+c.key+': '+c.value:'')));
     const result=evidence.comparison;
     if(result){
      card.append(el('p',({match:'Значения совпадают',difference:'Значения различаются',missing:'Нет значения',clarify:'Уточните поле, ключ, формат или цитаты'})[result.status]));
      const excerpt=el('pre');excerpt.tabIndex=0;excerpt.hidden=true;excerpt.style.overflowWrap='anywhere';excerpt.style.whiteSpace='pre-wrap';
      for(const row of result.rows)card.append(button(`${row.id} · строка ${row.line} · ${row.value} ${row.currency||''}`,async()=>{
       excerpt.hidden=true;excerpt.textContent='';
       const selected=await call('comparisonLine',{index:i,id:row.id});
       if(!box.open||!excerpt.isConnected)return;
       excerpt.textContent=selected.line+' · '+selected.text;excerpt.hidden=false;excerpt.focus();
      }));
      card.append(excerpt);
     }
    }
    if(usage?.ambiguous)card.append(el('p','Цитата повторяется. Уточните строку.'));
    if(usage?.contradiction)card.append(el('p','Сумма в ответе отличается от цитаты.'));
    if(usage){
     const stats=el('details');
     stats.append(el('summary','Использование контекста'),el('small',`Вход ${usage.input} Б · резерв ответа ${usage.reserve} Б · бюджет ${usage.limit} Б`));
     card.append(stats);
     for(const src of usage.sources)stats.append(el('p',`${src.id} · ${src.name}: передано ${src.included} Б · пропущено ${src.omitted} Б`));
    }
    if(plan.repeated?.[i])card.append(el('p','Ответ повторяет предыдущий результат. Проверьте, нужно ли это совпадение, и решите вручную.'));
    if(outputs[i]&&!(plan.comparisonText&&s.comparison)){
     const details=el('details');details.open=i===pos;
     details.append(el('summary',i<pos?'Принятый ответ':'Сверьте ответ с ожидаемым результатом'),el('pre',outputs[i]));
     card.append(details);
     const review=plan.reviews?.[i];
     if(review){
      card.append(el('strong',review.pass===true?'Мнение модели · положительное':'Мнение модели · требуется проверка'),el('p',review.reason));
      if(review.suggestion){
       card.append(el('p','Предложение · '+review.suggestion));
       if(i===pos&&state==='review')card.append(button('Исправить в черновике',()=>{
        render(true);
        const field=box.querySelectorAll('textarea[aria-label="Действие"]')[i];
        field.value=review.suggestion;field.focus();
       }));
      }
     }
    }
    box.append(card);
   });
   const modes={legacy:'Ручной запуск',controlled:'Под контролем',rules:'По правилам',autonomous:'Автономно'};
   box.append(el('small',(modes[plan.mode]??modes.legacy)+' · до 8 шагов, 2 попытки на шаг, 2 пересмотра. До 2 мин на попытку и 5 мин на автозапуск.'));
   if(plan.paused||state==='cancelled'){
    box.append(el('p',state==='cancelled'?'План отменён.':state==='running'?'Пауза после текущего шага.':'Пауза. Продолжение не запускает шаг автоматически.'));
    if(plan.paused&&state!=='running')box.append(button('Снять паузу',()=>update('resume')));
    box.append(button('Закрыть',()=>box.close()),error);return;
   }
   if(['ready','review','running','interrupted'].includes(state))box.append(button('Пауза после шага',()=>update('pause')),button('Отменить план',()=>update('cancel')));
   if(state==='draft'){
    const mode=el('select');mode.setAttribute('aria-label','Степень самостоятельности');
    for(const [key,name] of Object.entries(modes))if(key!=='legacy'||plan.mode==='legacy')mode.append(new Option(name,key));
    mode.value=plan.mode;mode.onchange=()=>update('mode',mode.value).catch(e=>{error.textContent=e.message});
    box.append(mode,el('p','Под контролем — ручная приёмка. По правилам — один шаг с оценкой модели. Автономно — до границы разрешений. Права не меняются.'),button('Утвердить план',()=>update('approve')));
   }
   if(state==='interrupted')box.append(el('p',overall==='unknown'?'Исход неизвестен. Не повторяйте действие без сверки.':'Шаг прерван. Перед повтором проверьте последний ответ в чате.'));
   if(state==='ready'&&body.steps[pos]?.kind!=='text')box.append(el('p','Граница автоматического запуска: проверьте источник или действие вручную.'));
   if(['ready','interrupted'].includes(state)&&overall!=='unknown'){
    if(body.steps[pos].tool)box.append(el('p','Вызов и передача результата модели подтверждаются отдельно. Перед повтором проверьте, не выполнено ли действие.'));
    if(body.steps[pos].source)box.append(el('p','Перед чтением потребуется отдельное разрешение.'));
    const verify=el('input'),label=el('label');verify.type='checkbox';
    label.append(verify,' Запросить мнение той же модели об ответе');
    box.append(label);
    box.append(el('p','Модель получит цель, текущий шаг, инструкции проекта и принятые ответы этого плана.'),
     button('Выполнить шаг '+(pos+1),()=>update('start',{verify:verify.checked})));
    if(plan.localAuto)box.append(button('Автовыполнение со статистикой…',()=>update('autoLocal')));
    if(plan.mode!=='controlled'&&local&&state==='ready'&&(!body.steps[pos].kind||body.steps[pos].kind==='text')){
     box.append(button('Автовыполнение…',()=>{
      box.replaceChildren(el('h2','Автовыполнение'),el('p','На каждый текстовый шаг уйдут два запроса к той же модели. Для автоприёмки нужна положительная оценка модели. Она не доказывает верность ответа. При сомнении нужно ваше решение. Перед файлом, инструментом или навыком план остановится. Запись итогового документа останется ручной.'),
       button('Запустить автоматически',()=>update('auto')),button('Назад',()=>render(false)),error);
     }));
    }
   }
   if(state==='review')box.append(button('Принять результат',()=>update('accept')),button('Отклонить результат',()=>update('reject')));
   if(state==='done'){
    box.append(el('p','Все результаты приняты.'));
    if(plan.exported)box.append(el('p',plan.exported.state==='saved'?'Сохранено в проекте · '+plan.exported.name+(plan.exported.ms!=null?' · '+plan.exported.ms+' мс':''):
      'Запись не подтверждена. Перед повтором проверьте файл '+plan.exported.name));
    box.append(button('Предпросмотр итога',preview));
   }
   if(state==='running')box.append(el('p','Шаг выполняется. Остановить его можно в чате.'));
   else if(state!=='done')box.append(button('Изменить план',()=>render(true)));
  }
  box.append(button('Закрыть',()=>box.close()),error);
 }
 render(!plan.version);box.showModal();
};
