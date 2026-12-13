import {surface,el,button,select,failure} from './surface020.mjs';
import {routes,navigation} from './navigation020.mjs';
const api=window.vardo, panel=location.hash==='#panel', nav=navigation();
const {root,side,bar,stream,composer,input,issue}=surface();
const personal=action=>api.personal(typeof action==='string'?{action}:action);
const drafts=new Map();let data,model,mode='chat',generation=0;
const current=()=>data.dialogs.find(x=>x.id===nav.current.key);
const label=c=>`${c.provider==='lm'?'LM Studio':'Codex'} · ${c.model}`;
function enter(screen,key=null){
 issue.textContent='';nav.open(screen,key);render();
}
function resume(){nav.resume();render()}
function legacy(route='home',context={}){
 document.body.classList.remove('modern020');root.hidden=true;back.hidden=false;
 if(panel)return;
 return productShell.navigate({route,...context});
}
const back=button('‹ Вернуться к чату',()=>{document.body.classList.add('modern020');root.hidden=false;back.hidden=true;resume()});
back.id='return020';back.hidden=true;document.body.append(root,back);document.body.classList.add('modern020');
function connections(){
 stream.append(el('h1','Модели'),el('p','Личные подключения работают без проекта. У чата нет доступа к файлам, памяти и инструментам проекта.'));
 for(const provider of ['lm','codex']){
  const row=el('div',null,'line');row.append(el('strong',provider==='lm'?'LM Studio · 127.0.0.1:1234':'Codex · подписка'));
  if(provider==='codex')row.append(button('Войти',()=>personal({action:'login'})));
  row.append(button('Проверить',async()=>{
   const names=await personal({action:'models',provider});if(!names.length)throw Error('Нет доступных моделей');
   const choice=select('Модель '+provider,names.map(x=>[x,x]),names[0],()=>{});
   row.replaceChildren(choice,button('Подключить',async()=>{
    await personal({action:'connect',provider,model:choice.value});await update();
   },'primary'));
  }));stream.append(row);
 }
 for(const c of data.connections)stream.append(button(label(c)+(data.defaultId===c.id?' · По умолчанию':' · Сделать основной'),()=>personal({action:'default',connectionId:c.id}),'line'));
}
async function send(){
 if(data.busy)return personal('cancel');
 const text=input.value,key=nav.current.key,connectionId=current()?.connectionId??model;
 if(!text.trim())return;
 if(!connectionId)return enter('models');
 const id=await personal({action:'send',connectionId,dialogId:key,text,mode});
 if(drafts.get(key)===text)drafts.delete(key);
 await update();if(nav.current.screen==='chat'&&nav.current.key===key)enter('chat',id);
}
input.oninput=()=>drafts.set(nav.current.key,input.value);
input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey){e.preventDefault();if(!data.busy)send().catch(failure)}};
function chat(){
 const dialog=current();bar.append(el('strong',dialog?.title||'Новый чат'));
 if(data.connections.length){
  model=dialog?.connectionId??model??data.defaultId??data.connections[0].id;
  bar.append(select('Модель',data.connections.map(c=>[c.id,label(c)]),model,id=>{model=id;enter('chat')}));
 }else bar.append(button('Подключить модель',()=>enter('models')));
 if(!dialog)stream.append(el('h1','Чем помочь?'),el('p','Личный чат · без доступа к проектам'));
 for(const message of dialog?.messages??[]){
  const box=el('div',null,message.role==='user'?'bubble':'answer');
  if(message.role!=='user')box.append(el('strong','VardoAI'));
  box.append(el('div',message.content));stream.append(box);
 }
 const value=drafts.get(nav.current.key)??'';if(input.value!==value)input.value=value;
 composer.append(select('Режим',[['chat','Чат'],['plan','Планирование']],mode,x=>{mode=x}),input,button(data.busy?'Стоп':'↑',send,'primary'));
 stream.scrollTop=stream.scrollHeight;
}
function render(){
 const focused=document.activeElement===input;
 side.replaceChildren(button('Новый чат',()=>enter('chat')),button('Проекты',()=>legacy('projects')),button('Модели',()=>enter('models')));
 for(const row of data.dialogs)side.append(button(row.title,()=>enter('chat',row.id)));
 stream.replaceChildren();bar.replaceChildren();composer.replaceChildren();composer.hidden=nav.current.screen!=='chat';
 if(nav.current.screen==='models'){bar.append(button('К чату',resume));connections()}
 else chat();
 if(focused&&!composer.hidden)input.focus();
}
async function update(){const seq=++generation;const result=await personal('state');if(seq!==generation)return;data=result;render()}
api.changed(()=>update().catch(failure));update().catch(failure);
