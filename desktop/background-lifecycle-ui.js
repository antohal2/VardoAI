(()=>{
 const panel=document.createElement('details');panel.id='backgroundLifecyclePanel';const title=document.createElement('summary');title.textContent='Фон · явное включение / Login Item';
 const note=document.createElement('p');note.textContent='Закрытие окна скрывает его. Quit останавливает VardoAI. Фон только при работающем приложении: 30 s timer / resume. Нет системного daemon, гарантий wake или работы на выключенном Mac. Изменение источников/прав/модели требует повторного включения; tool-права не выдаются.';
 const list=document.createElement('div'),status=document.createElement('pre'),result=document.createElement('pre');panel.append(title,note,status,list,result);document.querySelector('#settingsDrawer').append(panel);let generation=0;
 async function render(){const own=++generation;try{const s=await window.vardo.state();if(!s.folder){list.replaceChildren();status.textContent='Выберите проект';return}const project=s.folder,l=await window.vardo.lifecycleStatus(project);if(own!==generation)return;list.replaceChildren();status.textContent=JSON.stringify(l,null,2);
 for(const row of s.schedules){const item=document.createElement('section'),label=document.createElement('p'),select=document.createElement('select'),enable=document.createElement('button'),disable=document.createElement('button');item.dataset.lifecycleId=row.id;label.textContent=row.id+' · '+row.definition.prompt;
 for(const source of s.project.sources.filter(x=>x.enabled&&x.root===project)){const option=document.createElement('option');option.value=source.id;option.textContent=source.file;select.append(option)}
 enable.textContent='Включить фон…';disable.textContent='Отключить фон';enable.onclick=()=>act(()=>window.vardo.lifecycleConfigure(project,{id:row.id,definitionRevision:row.definitionRevision,sourceId:select.value,enabled:true}));disable.onclick=()=>act(()=>window.vardo.lifecycleConfigure(project,{id:row.id,definitionRevision:row.definitionRevision,sourceId:select.value,enabled:false}));item.append(label,select,enable,disable);list.append(item)}
 const login=document.createElement('button');login.textContent=l.loginItem.openAtLogin?'Отключить Login Item…':'Включить Login Item…';login.disabled=!l.loginItemMutable;login.onclick=()=>act(()=>window.vardo.loginItemConfigure({openAtLogin:!l.loginItem.openAtLogin}));list.append(login);
 }catch(e){if(own===generation)result.textContent=e.message}}
 async function act(fn){try{result.textContent=JSON.stringify(await fn());await render()}catch(e){result.textContent=e.message}}
 window.vardo.changed(render);render();
})();
