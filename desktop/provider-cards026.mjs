import {el,button} from './surface020.mjs';
const phases={unknown:'Требуется проверка',connected:'Подключён',checking:'Выполняется проверка',auth:'Требуется авторизация',offline:'Недоступен',off:'Выключен'};
const date=t=>new Date(t).toLocaleString('ru',{dateStyle:'short',timeStyle:'short'});
function toggle(name,on,change,disabled=false){
 const b=button('',()=>change(!on),'toggle026');
 b.role='switch';b.ariaLabel=name;b.ariaChecked=String(on);b.disabled=disabled;
 return b;
}
export function providerCards(stream,request){
 const root=el('div'),note=el('div'),cards=el('div');
 note.role='status';root.append(note,cards);stream.append(root);
 let disposed=false,signingIn=false,state;
 const operations=new Map();
 const call=q=>request('providers026',q);
 const expanded=new Set();
 async function run(q,quiet=false){
  if(disposed||operations.has(q.id)||q.id==='codex'&&signingIn)return;
  operations.set(q.id,q);if(!quiet)note.textContent='';
  try{
   if(state&&!quiet)render();
   state=await call(q);
  }catch{note.textContent='Не удалось выполнить действие. Проверьте разрешения и повторите.'}
  finally{operations.delete(q.id);if(state&&!disposed)render()}
 }
 async function signIn(){
  if(signingIn||operations.has('codex'))return;
  signingIn=true;render();note.textContent='Завершите вход в браузере.';
  try{note.textContent=await request('signIn')}
  catch{note.textContent='Не удалось войти. Проверьте доступ к Связке ключей.'}
  finally{signingIn=false;if(!disposed)await run({op:'state'},true)}
 }
 function render(){
  for(const node of cards.children)node.querySelector('details').open?expanded.add(node.dataset.provider):expanded.delete(node.dataset.provider);
  const focus=[...cards.querySelectorAll('button,summary')].indexOf(document.activeElement);
  const fragment=document.createDocumentFragment();
  for(const p of state.providers){
   const {id,enabled,models}=p;
   const pending=operations.get(id),login=signingIn&&id==='codex';
   const phase=pending?.id===id&&['list','check','test','toggle'].includes(pending.op)?'checking':p.phase;
   const card=el('section',null,'provider026'),head=el('div'),actions=el('div'),details=el('details');
   card.dataset.provider=id;
   const status=el('span',id==='codex'&&phase==='unknown'?'Нет свежей диагностики':phases[phase]);status.dataset.phase=phase;status.role='status';
   const mark=el('span',p.icon==='local'?'▣':'☁','mark026');mark.ariaHidden='true';
   head.append(mark,el('strong',p.name),status,toggle(p.name,enabled,value=>run({id,op:'toggle',enabled:value}),!!pending||login));
   const action=(title,op,model)=>Object.assign(button(title,()=>run({id,op,...model&&{model}})),{disabled:!enabled||!!pending||login});
   actions.append(action('Проверить','check'),action('Обновить список','list'));
   if(id==='codex')actions.append(login?button('Отменить вход',()=>request('cancelLogin')):Object.assign(button('Войти через ChatGPT',signIn),{disabled:!enabled||!!pending}));
   card.append(head,el('small',p.address+(p.success?' · Последняя успешная проверка '+date(p.success):'')),actions);
   if(id==='codex'&&phase==='unknown')card.append(el('small','Ответы в чате не обновляют диагностику подключения. Нажмите «Проверить», чтобы обновить статус и список доступных моделей.'));
   if(p.error)card.append(el('small',p.error,'error026'));
   if(models.some(m=>m.isDefault&&(!enabled||!m.enabled||!m.personal||['auth','offline'].includes(phase)||phase==='connected'&&!m.found)))
    card.append(el('small','Основная модель недоступна. Выберите другую для новых чатов.','error026'));
   const found=models.filter(m=>m.found).length;
   details.append(el('summary',phase==='connected'?!found?'Нет подходящих моделей для чата':'Модели · найдено '+found+' · доступно '+models.filter(m=>m.usable).length:'Модели · сохранено '+models.filter(m=>m.connection).length));
   details.open=expanded.has(id);
   details.ontoggle=()=>{if(details.isConnected)details.open?expanded.add(id):expanded.delete(id)};
   if(!models.length)details.append(el('small',!enabled?'Включите провайдера для проверки.':phase==='connected'?'Добавьте совместимую модель и обновите список.':'Нажмите «Обновить список».'));
   else details.append(el('small','Проверка модели отправит только «Ответь только OK». История чатов не передаётся.'));
   for(const m of models){
    const row=el('div',null,'model026'),info=el('div'),controls=el('div');
    info.append(el('strong',m.name||m.id));
    if(m.name&&m.name!==m.id)info.append(el('small',m.id));
    const meta=[!enabled?'Провайдер выключен':!m.found?phase==='connected'?'Нет в каталоге':'Сохранена':!m.enabled?'Найдена':!m.personal?'Личный доступ закрыт':m.usable?'Доступна':'Требуется проверка'];
    if(typeof m.loaded==='boolean')meta.push(m.loaded?'Загружена':'Не загружена');
    for(const c of m.capabilities||[])meta.push(c==='image'?'Изображения':'Текст');
    meta.push(pending?.model===m.id&&pending.op==='test'?'Проверяем…':m.test?(m.test.ok?'Ответ получен ':'Ошибка проверки ')+date(m.test.checked):'Ответ не проверен');
    info.append(el('small',meta.join(' · ')));
    const test=action('Проверить','test',m.id),primary=action(m.isDefault?'✓ Основная':'По умолчанию','default',m.id);
    test.disabled||=!m.usable||!m.personal;primary.disabled||=test.disabled||m.isDefault;
    controls.append(test,primary,toggle(m.id,m.enabled,value=>run({id,op:'model',model:m.id,enabled:value}),!!pending||login||!enabled||!m.enabled&&!m.found));
    row.append(info,controls);details.append(row);
   }
   card.append(details);fragment.append(card);
  }
  cards.replaceChildren(fragment);
  if(focus>=0)cards.querySelectorAll('button,summary')[focus]?.focus({preventScroll:true});
 }
 const poll=()=>{if(!document.hidden&&state?.providers.some(p=>p.id==='lm'&&p.enabled))return run({op:'list',id:'lm'},true)};
 run({op:'state'}).then(()=>{if(state?.providers.some(p=>p.id==='lm'&&p.enabled))return run({op:'list',id:'lm'})});
 const timer=setInterval(poll,20000);
 return ()=>{disposed=true;clearInterval(timer);if(signingIn)request('cancelLogin').catch(()=>{})};
}
