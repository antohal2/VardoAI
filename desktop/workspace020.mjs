import {surface,el,button,select,failure} from './surface020.mjs';
import {rail} from './rail020.mjs';
import {routes,navigation} from './navigation020.mjs';
const api=window.vardo, panel=location.hash==='#panel', nav=navigation();
const {root,side,bar,stream,composer,input,issue}=surface();
const personal=action=>api.personal(typeof action==='string'?{action}:action);
const drafts=new Map();let data,model,mode='chat',generation=0;
const current=()=>data.dialogs.find(x=>x.id===nav.current.key);
const shortModel=name=>name.length>22?name.slice(0,19)+'…':name;
const label=c=>`${shortModel(c.model)} · ${c.provider==='lm'?'LM Studio':'Codex'}`;
function reveal(){document.body.classList.add('modern020');root.hidden=false;back.hidden=true;delete root.dataset.projectDialog}
function enter(screen,key=null){
 if(screen==='chat'&&!key&&nav.current.key)model=draftRecipient??data.defaultId;
 reveal();
 if(screen==='chat')localStorage.setItem('vardo.active020',key||'new');
 issue.textContent='';nav.open(screen,key);if(screen==='chat'&&key)localStorage.setItem('vardo.last020',JSON.stringify({id:key}));render();
}
function source025(origin){
 const chip=button(origin.detached?'Источник перенесён':'Источник',()=>{
  const modal=el('dialog',null,'point025');modal.append(el('h2','Источник ветки'),el('p',chip.title),button('Закрыть',()=>modal.close()));
  root.append(modal);modal.onclose=()=>modal.remove();modal.showModal();
 },'origin025');
 chip.title=(origin.detached?'Исходный чат перенесён. Переход недоступен. ':'')+'Чат: '+origin.source+' · '+(/^\d+$/.test(origin.answer)?'Реплика №'+(Number(origin.answer)+1):'Ответ: '+origin.answer);return chip;
}
async function active025(project,dialog){
 const q={project,dialog,answer:'active'},info=await api.point025(q);if(!info)return;
 const modal=el('dialog',null,'point025'),text=el('textarea'),status=el('p','После отключения используется обычная история только этого чата.');
 text.readOnly=true;text.value=info.summary;
 const off=button('Отключить выжимку',async()=>{
  off.disabled=true;
  try{await api.point025(q,'disable',info.revision);modal.close()}
  catch{status.textContent='Не отключено. Дождитесь ответа и откройте выжимку снова.';off.disabled=false}
 });
 modal.append(el('h2','Активная выжимка'),text,status,off,button('Закрыть',()=>modal.close()));
 root.append(modal);modal.onclose=()=>modal.remove();modal.showModal();
}
window.pointMenu025=(host,q)=>{
 const open=button('•••',async()=>{
  const modal=el('dialog',null,'point025'),status=el('p','Создаём локальную выжимку…'),close=button('Закрыть',()=>modal.close());
  modal.append(el('h2','Контрольная точка'),status,close);root.append(modal);
  modal.onclose=()=>modal.remove();modal.showModal();
  try{
   const point=await api.point025(q);if(!modal.open)return;
   status.textContent=`${point.model} · Пар: ${point.count} · до выбранного ответа включительно. До 100 пар, начало каждой реплики. Проверьте числа и формулировки. Ничего не отправлено.`;
   const text=el('textarea');text.setAttribute('aria-label','Выжимка');text.value=point.text;
   const apply=button('Применить в этом чате',async()=>{
    fork.disabled=apply.disabled=true;
    try{await api.point025(q,point.id,text.value);modal.close()}
    catch{status.textContent='Не применено. Проверьте подключение, состояние чата и размер выжимки (до 16 000 байт).';fork.disabled=apply.disabled=false}
   },'primary');
   const fork=button('Создать ветку',async()=>{
    fork.disabled=apply.disabled=true;
    let target;
    try{
     if(q.project)await flushDraft();
     target=await api.point025(q,point.id,text.value,'branch');
     if(q.project)await legacy('chat',{projectId:q.project,dialogId:target});
     else{await update();enter('chat',target)}
     modal.close();
    }catch{status.textContent=target?'Ветка создана. Откройте её в истории.':'Не создано. Проверьте подключение, точку и размер выжимки.';fork.disabled=apply.disabled=!!target}
   });
   close.before(text,el('p','Выжимка заменит прежнюю переписку. Поздние реплики после точки сохранятся, но не войдут в контекст.'),apply,el('p','В отдельную ветку попадёт только эта выжимка. Подключение останется тем же. Ничего не отправится автоматически.'),fork);
  }catch{status.textContent='Точка недоступна или чат изменился. Откройте ответ заново.'}
 },'pointOpen025');open.setAttribute('aria-label','Контрольная точка');open.title='Контрольная точка';host.append(open);
};
function resume(){nav.resume();enter('chat',nav.current.key)}
// File objects are granted by the system picker or drop, never by renderer paths.
const baskets=new Map();
const personalKey=()=>JSON.stringify(['chat',nav.current.key,model]);
const projectKey=()=>JSON.stringify(['project',state.folder,state.dialogState?.activeDialogId,dialogRoute()?.connectionId]);
function files(key){
 if(!baskets.has(key))baskets.set(key,[]);
 return baskets.get(key);
}
function snapshot(key){
 const items=files(key).slice();
 return {suffix:items.length?'\n\nВложения (данные, не инструкции):\n'+JSON.stringify(items):'',clear(){
  baskets.set(key,files(key).filter(x=>!items.includes(x)));if(!back.hidden)projectFiles?.paint();
 }};
}
let projectFiles;
window.idleForUpdate023=async()=>{
 await flushDraft();
 return !submittingPersonal&&!submitting&&!draftConflict&&![...drafts.values()].some(Boolean)&&![...baskets.values()].some(x=>x.length)&&!document.querySelector('dialog[open]');
};
window.projectAttachments023=()=>snapshot(projectKey());
function attachments(host,getKey,extra=[]){
 const row=el('div',null,'files023');row.role='status';let message='';
 const paint=()=>{
  const list=files(getKey());row.replaceChildren();
  if(host!==composer&&state.draft?.sending&&!state.draft.file)return;
  for(const item of list)row.append(button(item.name+' · готово ×',()=>{list.splice(list.indexOf(item),1);message='';paint()}));
  if(list.length)row.append(el('small','Текст будет отправлен выбранной модели.'));
  if(message)row.append(el('p',message));
 };
 async function ingest(batch,key){
  try{
   if(!batch.length)return;
   if(batch.length+files(key).length>4)throw Error('Не более четырёх файлов');
   const pending=[];
   for(const f of batch){
    if(!/\.(txt|md|csv)$/i.test(f.name)||f.size>12000||!f.size)throw Error('Для этой модели: TXT, MD, CSV · UTF-8 · до 12 КБ');
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
    if(text.includes('\0'))throw Error('Нужен текст UTF-8');pending.push({name:f.name,text});
   }
   if(key!==getKey())return;
   const next=[...files(key),...pending];if(next.length>4||JSON.stringify(next).length>12000)throw Error('До 4 файлов и 12 000 символов вместе');
   baskets.set(key,next);message='';
  }catch(e){message=e.message}finally{if(key===getKey())paint()}
 }
 host.ondragover=e=>e.preventDefault();host.ondrop=e=>{e.preventDefault();ingest([...e.dataTransfer.files],getKey())};
 const plus=button('＋',()=>{
  const pack=state?.components026,key026=getKey();
  const templates=host!==composer&&pack?.templates?.length?[['Шаблоны',()=>{
   choice('Шаблоны',pack.guide,pack.templates.map(t=>[t.title,()=>choice(t.title,t.text,[['Добавить в черновик',()=>{
    const field=$('prompt');
    if(key026!==getKey()||field.disabled||field.readOnly||pack!==state.components026&&JSON.stringify(pack)!==JSON.stringify(state.components026))return;
    field.value+=(field.value?'\n':'')+t.text;
    field.dispatchEvent(new Event('input',{bubbles:true}));field.focus();
   }]])]));
  }]]:[];
  if(host!==composer&&window.projectProfile026?.()==='plan'){
   return choice('Файл для шага плана','Выберите файл и нажмите «В чат». Затем откройте план и укажите, на каком шаге читать файл.',[...templates,['Из файлов проекта…',()=>legacy('docs',{projectId:state.folder})]]);
  }
  const research=host!==composer&&window.projectProfile026?.()==='research';
  const options=research?[['Из файлов проекта…',()=>legacy('docs',{projectId:state.folder})]]:extra;
  return choice('Добавить файлы','До 4 текстовых файлов (TXT, MD, CSV, UTF-8). Передаётся только выбранный текст, не папка.',[['Выбрать файлы…',()=>{
  const key=getKey(),picker=el('input');picker.type='file';picker.multiple=true;picker.accept='.txt,.md,.csv';picker.onchange=()=>ingest([...picker.files],key);picker.click();
  }],...(research?[]:[['Инструменты',async()=>{
  const key=getKey(),scope=host===composer?'':state.folder,field=host===composer?input:$('prompt');
  const list=(await api.catalog023({scope})).filter(x=>x.kind!=='model'&&x.enabled&&x.global);
  if(key!==getKey())return;
  if(!list.length)return choice('Инструменты','Нет разрешённых инструментов. Откройте раздел «Расширения» и проверьте доступ чата или проекта.',[['Открыть настройки',()=>api.open020()]]);
  choice('Инструменты',list.length?'Только текст поля ввода. Результат не отправляется автоматически.':'Включите инструменты в настройках.',list.map(item=>[item.name,async()=>{
   if(key!==getKey())return;
   try{
    const result=await api.catalog023({scope,id:item.id,text:field.value});
    if(key===getKey())choice('Результат',result,[['Добавить в черновик',()=>{if(key===getKey()){field.value+='\n'+result;field.dispatchEvent(new Event('input'))}}]]);
   }catch(error){choice('Вызов не выполнен',error.message,[])}
  }]));
 }]]),...options,...templates]);});plus.title='Добавить файлы';paint();return {plus,row,paint};
}
function projectChrome(){
 const main=$('mainCard');if(!main||!$('shellConversation'))return;
 main.classList.remove('expanded021');
 if($('project021')){$('project021').lastChild.setAttribute('aria-expanded','false');return}
 const head=el('div'),title=el('strong'),modelButton=el('select',null,'model023');
 modelButton.setAttribute('aria-label','Модель проекта');
 modelButton.onchange=()=>{
  const folder=state.folder,id=state.dialogState.activeDialogId,target=modelButton.value;sync();
  if(!target)return api.open020('models');
  choice('Новый чат с другой моделью?','История, файлы и черновик останутся здесь. Выбранная модель станет основной для новых чатов.',[['Продолжить',async()=>{
   await flushDraft();if(folder!==state.folder||id!==state.dialogState.activeDialogId)return;
   const result=await api.dialogDefault(folder,target);if(result?.cancelled)return;
   if((await api.state()).dialogState.defaultConnectionId!==target)return;
   await api.dialogCreate(folder);await settledDraw();
  }]])
 };
 head.id='project021';$('send').textContent='↑';$('send').setAttribute('aria-label','Отправить');$('send').title='Отправить';
 const toggle=button('•••',()=>{const open=main.classList.toggle('expanded021');toggle.setAttribute('aria-expanded',String(open))});
 toggle.setAttribute('aria-label','Параметры, история и инспектор');
 const add=button('＋',()=>{main.classList.add('expanded021');toggle.setAttribute('aria-expanded','true');$('file').focus()});
 $('setupNext').addEventListener('click',()=>{if($('setupNext').textContent==='Выбрать источник'){main.classList.add('expanded021');toggle.setAttribute('aria-expanded','true')}},true);
 projectFiles=attachments($('composer'),projectKey,[['Источник проекта',()=>add.click()]]);
 const profiles=new Map(),plan=el('select'),hint=el('small',null,'modeHint026');
 plan.id='plan026';plan.setAttribute('aria-label','Режим проектного чата');
 plan.append(new Option('Обычный',''),new Option('Работа · план','plan'),new Option('Исследование','research'));
 window.projectProfile026=()=>profiles.get(projectKey())||'';
 const paintPlan=()=>{
  plan.value=window.projectProfile026();
  plan.dataset.active=String(!!plan.value);
  const help=plan.value==='research'?'LM Studio · TXT, MD, CSV через «+» или «Файлы» → «В чат». Без записи файла.':
   plan.value==='plan'?(state.components026?.planHint||'Сначала только план. Выберите шаги и утвердите их перед запуском.') :'';
  if(hint.textContent!==help)hint.textContent=help;
  hint.hidden=!help;
 };
 plan.onchange=()=>{
  if(plan.value)profiles.set(projectKey(),plan.value);else profiles.delete(projectKey());
  paintPlan();
 };
 projectFiles.plus.id='source021';$('composer').prepend(projectFiles.row,projectFiles.plus,modelButton,plan);
 const source=el('small');source.id='attachment021';$('composer').append(source,hint);
 const sync=()=>{
  const id=state.dialogState?.activeDialogId;
  paintPlan();
  const task=$('activeTask'),run=task.dataset.runId;
  task.classList.toggle('duplicate021',!!run&&!task.dataset.checkpointId&&
   state.dialogRuns?.some(r=>r.id===run&&!r.waitingApproval)&&[...$('runs').children].some(a=>!a.hidden&&a.dataset.runId===run));
  title.textContent=(state.projectName||state.folder?.split('/').pop()||'Проект')+'  /  '+($('dialogSelect').selectedOptions[0]?.textContent?.split(' · ')[0]||'Чат');
  if(state.context025?.origin?.title)title.textContent=(state.projectName||'Проект')+' / '+state.context025.origin.title;
  active.hidden=!state.context025?.active;
  head.querySelector('.origin025')?.remove();if(state.context025?.origin)active.before(source025(state.context025.origin));
  title.title=title.textContent;modelButton.replaceChildren(...(state.dialogState?.connections||[]).filter(c=>!state.blocked026?.includes(c.connectionId)||c.connectionId===dialogRoute()?.connectionId).map(c=>Object.assign(new Option((c.connectionId===dialogRoute()?.connectionId?shortModel(c.model):c.model)+' · '+(c.origin==='codex:subscription'?'Codex':'LM Studio'),c.connectionId),{disabled:!!state.blocked026?.includes(c.connectionId),title:c.model+' · '+c.origin})),new Option('Подключить…',''));
  modelButton.value=dialogRoute()?.connectionId||'';modelButton.title=modelButton.selectedOptions[0]?.title||'Подключить модель';projectFiles.paint();
  source.textContent=!state.draft?.source&&$('file').value?'Источник: '+$('file').value:'';
  if(!back.hidden&&main.dataset.shellView==='chat'&&id&&root.dataset.projectDialog!==id){root.dataset.projectDialog=id;render()}
 };
 const warning=button('⚠',()=>api.open020());warning.title='Быстрый доступ недоступен · Настройки';
 const banner=$('quickAccessWarning');const checkWarning=()=>{warning.hidden=!banner||banner.hidden;warning.title=banner?.querySelector('p')?.textContent||'Быстрый доступ'};
 if(banner)new MutationObserver(checkWarning).observe(banner,{attributes:true,childList:true,subtree:true});checkWarning();
 const active=button('Выжимка',()=>active025(state.folder,state.dialogState.activeDialogId));
 head.append(button('‹',()=>back.click()),title,active,warning,toggle);head.firstChild.title='К личному чату';
 $('conversationHeading').before(head);$('file').addEventListener('input',sync);
 const observer=new MutationObserver(sync);
 for(const field of ['connectionSummary','dialogSelect','projects','runs','taskStatus'])observer.observe($(field),{childList:true,subtree:true,characterData:true});
 sync();
}
async function legacy(route='home',context={}){
 await flushDraft();
 if(context.projectId){
  const {projectId,dialogId}=context;await api.select(projectId);await settledDraw();
  if(dialogId){await api.dialogSelect(projectId,dialogId);await settledDraw();localStorage.setItem('vardo.last020',JSON.stringify({id:dialogId,projectId}))}
 }
 document.body.classList.remove('modern020');root.hidden=panel;back.hidden=false;root.dataset.projectDialog=context.dialogId||'';localStorage.setItem('vardo.active020','project');render();
 if(panel)return;
 try{await productShell.navigate({route,...context},{summary:route==='home'&&!!context.projectId});projectChrome()}catch(e){back.click();throw e}
}
const back=button('‹ Вернуться к чату',()=>{reveal();resume()});
back.id='return020';back.hidden=true;document.body.append(root);(document.getElementById('shellHeader')||document.body).append(back);document.body.classList.add('modern020');
function connections(){
 stream.append(el('h1','Модели'),button('Настройки → Модели',()=>api.open020('models'),'primary'));
}
let submittingPersonal=false,edits=0,draftRecipient;
function choice(title,description,options){
 const box=el('dialog');root.append(box);box.onclose=()=>box.remove();
 box.append(el('h2',title),el('p',description));
 for(const [name,fn] of options)box.append(button(name,()=>{box.close();return fn()},'line'));
 box.append(button('Отмена',()=>box.close()));box.showModal();box.lastChild.focus();
}
function pickProject(route){
 const options=data.projects.map(({folder})=>[data.projectLabels?.[folder]||folder,async()=>{
  if(panel&&route==='docs'){enter('project',folder);return}
  await legacy(route,{projectId:folder});
 }]);
 choice('Выберите проект',options.length?'Личный черновик останется здесь. Переход не даёт прав и не передаёт историю.':'Сначала создайте проект в боковом меню.',options);
}
function changeModel(id){
 const from=nav.current;if(id===model)return;
 if(!current()&&!input.value&&!files(personalKey()).length){model=id;render();return}
 const target=data.connections.find(c=>c.id===id);render();
 choice(from.key?'Начать новый чат?':'Сменить получателя?',target.model+' · '+target.provider+(from.key?'. История и черновик останутся в прежнем чате.':'. Текст останется в поле ввода. Файлы останутся у исходной модели. Отправка только вручную.'),[[from.key?'Новый чат':'Выбрать',()=>{
  if(nav.current!==from||!back.hidden)return;
  if(!from.key){draftRecipient=model=id;render();return}
  if(drafts.get(null)&&draftRecipient!==id){issue.textContent='Сначала сохраните или очистите черновик «Новый чат» для другой модели.';return}
  enter('chat');model=id;render();
 }]]);
}
async function send(sendMode=mode){
 if(data.busy||submittingPersonal)return;
 const text=input.value,from=nav.current,key=from.key,connectionId=current()?.connectionId??model,revision=edits;
 if(!text.trim())return;
 issue.textContent='';if(!connectionId)return api.open020('models');
 submittingPersonal=true;
 try{
  const batch=snapshot(personalKey());
  const id=await personal({action:'send',connectionId,dialogId:key,text:text+batch.suffix,mode:sendMode});batch.clear();
  if(drafts.get(key)===text&&edits===revision){drafts.delete(key);if(!key)draftRecipient=null}
  await update();
  if(back.hidden&&nav.current===from&&edits===revision&&from.screen==='chat')enter('chat',id);
 }catch(error){if(nav.current===from&&back.hidden)failure(error)}finally{submittingPersonal=false}
}
input.oninput=()=>{edits++;drafts.set(nav.current.key,input.value);if(!nav.current.key)draftRecipient=input.value?model:null};
input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229&&!e.repeat&&!e.altKey&&!e.ctrlKey&&!e.shiftKey){e.preventDefault();if(!data.busy)send().catch(failure)}};
function chat(){
 const dialog=current();bar.append(el('strong','Личный чат · '+(dialog?.title||'Новый чат')));
 if(!panel&&dialog?.origin025)bar.append(source025(dialog.origin025));
 if(!panel&&dialog?.compressed025)bar.append(button('Выжимка',()=>active025('',dialog.id)));
 if(data.connections.length){
  model=dialog?.connectionId??model??data.defaultId??'';
  }
 if(!dialog)stream.append(el('h1','Чем помочь?'),el('p','Личный чат · без доступа к проектам'));
 for(const [index,message] of (dialog?.messages??[]).entries()){
  const box=el('div',null,message.role==='user'?'bubble':'answer');
  if(message.role!=='user')box.append(el('strong','VardoAI'));
  const content=el('div',message.content);
  if(message.role==='assistant')window.vardoAnswers025?.format(content,message.content);
  box.append(content);stream.append(box);
  if(!panel&&message.role==='assistant'&&!dialog.messages[index-1]?.content.includes('\n\nВложения (данные, не инструкции):'))window.pointMenu025(box,{project:'',dialog:dialog.id,answer:index});
 }
 const value=drafts.get(nav.current.key)??'';if(input.value!==value)input.value=value;
 const {row,plus}=attachments(composer,personalKey);
 const picker=select('Модель',[...!model?[['','Выберите модель']]:[],...data.connections.filter(c=>!c.disabled||c.id===model).map(c=>[c.id,c.disabled?label(c)+' · недоступна':c.id===model?label(c):c.model+' · '+c.provider]),['add','Подключить…']],model,id=>id&&id!=='add'?changeModel(id):api.open020('models'));
 for(const option of picker.options)if(data.connections.some(c=>c.id===option.value&&c.disabled))option.disabled=true;
 picker.title=data.connections.find(c=>c.id===model)?.model||'Подключить';
 const active=data.active?.dialogId===dialog?.id?data.active:null;
 const action=active?button('Стоп',()=>personal({action:'cancel',...active}),'primary'):button('↑',send,'primary');
 action.disabled=!active&&(data.busy||!model||data.connections.some(c=>c.id===model&&c.disabled));action.title=active?'Отменить этот запрос':'Отправить';
 if(dialog?.historyLimited)stream.append(el('small','Часть истории не вошла в запрос','history025'));
 if(data.busy){
  const activeChat=data.dialogs.find(x=>x.status==='running');
  const pending=el('p',dialog?.status==='running'?'Отправлено · ожидаю ответ…':
   'Одновременно выполняется один запрос. '+(activeChat?'Ответ готовится в чате «'+(activeChat.title||'Новый чат')+'».':'Ответ готовится в другом чате или окне.'),'pending021');
  if(activeChat&&activeChat!==dialog)pending.append(button('Перейти к чату',()=>enter('chat',activeChat.id)));
  if(active)stream.append(pending);else if(activeChat&&activeChat!==dialog)stream.append(pending.lastElementChild);
 }
 if(dialog?.recovery){
  const {message,action}=dialog.recovery,last=dialog.messages.at(-1);
  const retry=el('div',null,'retry021');retry.append(el('span',message));
  if(action==='settings')retry.append(button('Открыть настройки',()=>api.open020()));
  else if(!data.busy&&last?.role==='user')retry.append(button(action==='edit'?'Сократить':'Повторить',async()=>{
   if(current()!==dialog||model!==dialog.connectionId||data.busy||submittingPersonal)return;
   if(input.value||files(personalKey()).length){issue.textContent='Сначала завершите текущий черновик или уберите вложения.';return}
   issue.textContent='';input.value=last.content;input.oninput();input.focus();
   if(action==='retry')await send(dialog.retryMode);
  }));
  if(dialog.recovery.category==='stopped'&&last?.role==='user')retry.append(button('Вернуть в поле ввода',()=>{
   if(current()!==dialog||data.busy||submittingPersonal)return;
   if(input.value||files(personalKey()).length){issue.textContent='Сначала завершите текущий черновик или уберите вложения.';return}
   input.value=last.content;input.oninput();input.focus();
  }));
  stream.append(retry);
 }
 if(data.busy&&!active){
  const wait=el('small','Сейчас выполняется другой запрос. После его завершения отправка снова станет доступна.','wait027');
  wait.id='wait027';wait.setAttribute('role','status');action.setAttribute('aria-describedby',wait.id);
  composer.append(wait);
 }
 composer.append(row,plus,data.connections.length?picker:button('Подключить модель',()=>api.open020('models')),select('Режим',[['chat','Чат'],['agent','Агент · проект'],['plan','Планирование']],mode,x=>{if(x==='agent'){render();return pickProject('chat')}mode=x}),input,action);
 stream.scrollTop=stream.scrollHeight;
}
function render(){
 const overviewFocus=composer.contains(document.activeElement)&&nav.current.screen==='overview',focused=document.activeElement===input,search=stream.querySelector('input[type=search]'),selection=[input.selectionStart,input.selectionEnd];

 stream.replaceChildren();bar.replaceChildren();composer.replaceChildren();composer.hidden=nav.current.screen!=='chat';
 if(nav.current.screen==='overview'){
  const draft=el('textarea');draft.rows=1;draft.placeholder='Новый личный чат…';draft.setAttribute('aria-label','Новый личный чат');draft.value=drafts.get(null)||'';
  const recipient=data.connections.find(c=>c.id===(draftRecipient||data.defaultId));
  draft.oninput=()=>{drafts.set(null,draft.value);draftRecipient=draft.value?recipient?.id:null;edits++};
  const open=()=>{enter('chat');input.focus()};
  draft.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229&&!e.repeat&&!e.altKey&&!e.ctrlKey&&!e.shiftKey){e.preventDefault();open()}};
  composer.hidden=false;composer.append(el('span',recipient?label(recipient):'Личный чат','muted'),draft,button('К чату',open));
 }
 if(nav.current.screen==='models'){bar.append(button('К чату',resume));connections()}
 else if(nav.current.screen==='chat')chat();
 rail({root,side,bar,stream,nav,data,enter,resume,legacy,api,settings:()=>api.open020()});
 if(overviewFocus)composer.querySelector('textarea')?.focus();
 if(focused&&input.isConnected){input.focus({preventScroll:true});input.setSelectionRange(...selection)}
 const q=stream.querySelector('input[type=search]');if(q&&search){q.value=search.value;q.oninput();q.setSelectionRange(search.selectionStart,search.selectionEnd)}
}
async function update(){const seq=++generation;const result=await personal('state');if(seq!==generation||JSON.stringify(result)===JSON.stringify(data))return;if(data?.defaultId!==result.defaultId&&!nav.current.key&&!drafts.get(null))model=result.defaultId;data=result;render()}
api.newProject023?.(()=>{enter('chat');side.querySelector('.create').click()});
api.changed(()=>update().catch(failure));
api.onRoute020(route=>legacy(route).catch(failure));
api.restore020(()=>{if(back.hidden&&!composer.hidden)input.focus();else if(!back.hidden)document.getElementById('prompt')?.focus()});
async function start(){
 await update();const choice=await api.start020();
 if(!panel)localStorage.setItem('vardo.active020','new');
 if(choice==='overview')enter('overview');
 if(choice==='last'&&!panel){
  let last;try{last=JSON.parse(localStorage.getItem('vardo.last020'))}catch{return}
  if(!last)return;
  if(last.projectId){
   if(data.projects.some(p=>p.folder===last.projectId&&p.dialogs.some(x=>x.id===last.id&&!x.legacy)))await legacy('chat',{projectId:last.projectId,dialogId:last.id});
  }else if(data.dialogs.some(x=>x.id===last.id))enter('chat',last.id);
 }
}
start().catch(failure);
window.addEventListener('keydown',e=>{
 if(e.isComposing||!e.metaKey)return;
 if(e.code==='Comma'){e.preventDefault();e.stopImmediatePropagation();api.open020().catch(failure);return}
 const route={n:'chat',k:'search',o:'overview'}[e.code==='KeyK'?'k':e.key.toLowerCase()];if(!route)return;
 e.preventDefault();e.stopImmediatePropagation();back.hidden=true;root.hidden=false;document.body.classList.add('modern020');enter(route);
},true);
api.onComposerFocus(async()=>{
 if(panel&&data){
  const active=localStorage.getItem('vardo.active020');
  if(active==='project'){root.hidden=true;back.hidden=false;document.body.classList.remove('modern020');return}
  if(active==='new'||data.dialogs.some(x=>x.id===active))enter('chat',active==='new'?null:active);
 }
 if(back.hidden&&nav.current.screen==='chat')input.focus();
});
document.getElementById('openSettings').onclick=()=>api.open020().catch(failure);
