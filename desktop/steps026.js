window.openSteps026=async(api,folder,id,draw)=>{
 const el=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
 const box=el('dialog'),error=el('p');
 box.id='steps026';box.setAttribute('aria-label','План работы');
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
  const start=op==='start';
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
 function render(edit){
  box.replaceChildren();
  const {body,route,state,pos,version,outputs}=plan;
  box.append(el('h2','План работы'+(version?' · v'+version:'')),
   el('p',route.model+' · Только ответы в этом чате. Без инструментов и изменений файлов.'));
  if(edit){
   if(version)box.append(el('p','Сохранение создаст новую версию. Её нужно утвердить заново. Предыдущие ответы останутся в чате.'));
   if(body.original){
    const details=el('details');details.append(el('summary','Исходный ответ модели'),el('pre',body.original));box.append(details);
    box.append(el('small','Сверьте с исходным ответом. Переносим до 8 нумерованных строк. Длинные поля сокращаются.'));
   }
   const field=(label,value,max)=>{
    const t=el('textarea');t.rows=2;t.maxLength=max;t.value=value;t.placeholder=label;t.setAttribute('aria-label',label);
    return t;
   };
   const goal=field('Цель',body.goal,1000),list=el('div');
   const add=button('Добавить шаг',()=>row({}));
   function row(s){
    const card=el('fieldset'),a=field('Действие',s.action||'',800),b=field('Ожидаемый результат',s.expected||'',400);
    card.append(a,b,button('Удалить шаг',()=>{card.remove();add.disabled=false}));
    list.append(card);add.disabled=list.children.length>=8;
   }
   body.steps.forEach(row);
   box.append(el('strong','Цель'),goal,list,add,button('Сохранить план',()=>update('save',{
    goal:goal.value,steps:[...list.children].map(c=>({action:c.children[0].value,expected:c.children[1].value}))
   })));
  }else{
   box.append(el('strong',body.goal),el('p','Принято шагов · '+pos+' из '+body.steps.length));
   body.steps.forEach((s,i)=>{
    const card=el('section');
    card.append(el('strong',(i<pos?'✓ ':'')+(i+1)+'. '+s.action),el('p','Ожидаемый результат — '+s.expected));
    if(i===pos)card.className='current';
    if(outputs[i]){
     const details=el('details');details.open=i===pos;
     details.append(el('summary',i<pos?'Принятый ответ':'Сверьте ответ с ожидаемым результатом'),el('pre',outputs[i]));
     card.append(details);
    }
    box.append(card);
   });
   if(state==='draft')box.append(button('Утвердить план',()=>update('approve')));
   if(state==='interrupted')box.append(el('p','Шаг прерван. Перед повтором проверьте последний ответ в чате.'));
   if(['ready','interrupted'].includes(state)){
    box.append(el('p','Модель получит цель, текущий шаг, инструкции проекта и принятые ответы этого плана.'),
     button('Выполнить шаг '+(pos+1),()=>update('start')));
   }
   if(state==='review')box.append(button('Принять результат',()=>update('accept')),button('Отклонить результат',()=>update('reject')));
   if(state==='done')box.append(el('p','Все результаты приняты.'));
   if(state==='running')box.append(el('p','Шаг выполняется. Остановить его можно в чате.'));
   else box.append(button('Изменить план',()=>render(true)));
  }
  box.append(button('Закрыть',()=>box.close()),error);
 }
 render(!plan.version);box.showModal();
};
