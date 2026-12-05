// Main-only presentation. The native decision index is never taken from a renderer.
const path=require('node:path');
const fits=(s,n)=>s.length<=n&&!/[\x00-\x09\x0b-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(s)&&s.split('\n').length<=6;
const label=(s,n)=>{const quoted=JSON.stringify(String(s)).slice(1,-1).replace(/[\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu,c=>'\\u'+c.charCodeAt(0).toString(16));return quoted.length<=n?quoted:quoted.slice(0,n)+'…'};
function backgroundOptions(row,full,title,endpoint){
 const p=row.preview,read=p.tool==='files_read';if(!read&&p.tool!=='files_create_markdown')throw Error('UNSUPPORTED_BACKGROUND_REVIEW');
 if(row.recipient&&!require('./codex-route.cjs').isCodex(row.recipient))throw Error('UNSUPPORTED_BACKGROUND_RECIPIENT');
 const recipient=row.recipient?`Подписочный Codex · ${label(row.model,56)}\n${row.recipient.origin}`:`LM Studio · ${label(row.model,56)}\n${endpoint}`;
 const summary=[`Проект: ${label(path.basename(row.projectId),40)} · Поручение: ${label(title||row.runId,54)}`,read?`Файл: ${label(p.sourcePath||p.resource,55)} · Источников: ${p.sources.length}`:`Новый файл: ${label(p.name,60)} · ${Buffer.byteLength(p.markdown)} байт`,read?`Получатель: ${recipient}`:'Источник: результат фонового поручения. Запись только в проект.','Полные пути и параметры — до решения.'].join('\n');
 return {title:'Фоновое действие · точное подтверждение',type:'question',message:read?'Прочитать источники и передать модели?':'Создать отдельный Markdown-файл?',detail:summary,reviewText:full,buttons:['Отклонить','Разрешить один раз','Отмена'],defaultId:0,cancelId:2};
}
async function present(options,ask,inspect){
 const {reviewText,...o}=options, message=o.message??'',detail=o.detail??'';
 if(!Array.isArray(o.buttons)||o.buttons.length<2||o.defaultId!==0||![0,2].includes(o.cancelId))throw Error('UNSUPPORTED_CONFIRMATION');
 if(!reviewText&&fits(message,92)&&fits(detail,360))return ask(o);
 const full=reviewText??(message+'\n\n'+detail),buttons=[...o.buttons];
 const cancelId=o.cancelId===0?(buttons.push('Отмена')-1):o.cancelId;
 const more=buttons.push('Все параметры…')-1;
 const summary=reviewText?detail:'Полный текст действия и его параметры доступны по кнопке «Все параметры…».';
 const sheet={...o,message:fits(message,92)?message:label(message,75),detail:summary,buttons,defaultId:0,cancelId};
 if(!fits(sheet.detail,490)||full.length>2000000){await ask({title:'Действие заблокировано',message:'Не удалось безопасно показать все параметры.',detail:'Уменьшите объём запроса и повторите. Разрешение не выдано.',buttons:['Закрыть'],defaultId:0,cancelId:0});return {response:0}}
 // Index 1 on this FIRST sheet is disclosure only. It never leaves this function as consent.
 if(o.signal?.aborted)return {response:0};
 const first=await ask({...sheet,buttons:[buttons[0],'Все параметры…','Отмена'],cancelId:2});
 if(first.response!==1||o.signal?.aborted||!await inspect(full,o.signal))return {response:0};
 while(!o.signal?.aborted){const answer=await ask(sheet);if(o.signal?.aborted)break;if(answer.response!==more)return answer.response===1?answer:{...answer,response:0};if(!await inspect(full,o.signal))break;}
 return {response:0};
}
function inspectText(parent,text,signal){
 const {BrowserWindow,screen}=require('electron');if(!parent||parent.isDestroyed()||signal?.aborted)return Promise.resolve(false);
 const area=screen.getDisplayMatching(parent.getBounds()).workAreaSize;
 const w=new BrowserWindow({parent,modal:true,show:false,width:Math.min(700,area.width),height:Math.min(560,area.height),title:'Все параметры действия',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,devTools:false}});
 w.webContents.setWindowOpenHandler(()=>({action:'deny'}));w.webContents.on('will-navigate',e=>e.preventDefault());
 return new Promise(resolve=>{let back=false;const close=()=>{if(!w.isDestroyed())w.destroy()};signal?.addEventListener('abort',close,{once:true});parent.once('closed',close);w.once('closed',()=>{parent.removeListener('closed',close);signal?.removeEventListener('abort',close);resolve(back&&!signal?.aborted)});
 w.webContents.on('before-input-event',(event,input)=>{if(input.type==='keyDown'&&input.key==='Escape'){event.preventDefault();close()}});
 w.loadFile(path.join(__dirname,'review-details.html')).then(async()=>{if(w.isDestroyed())return;await w.webContents.executeJavaScript(`document.querySelector('pre').textContent=${JSON.stringify(text)};void 0`);if(w.isDestroyed())return;w.show();const returned=await w.webContents.executeJavaScript(`new Promise(resolve=>document.querySelector('button').onclick=()=>resolve(true))`);back=returned===true;close()}).catch(close);
 });
}
module.exports={backgroundOptions,present,inspectText};
