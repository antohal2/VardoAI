// Existing checkpoints only: this UI cannot start scheduled work.
(()=>{
 const panel=document.createElement('details');panel.id='backgroundApprovalsPanel';
 const title=document.createElement('summary');title.textContent='Фоновые подтверждения · точные действия';
 const note=document.createElement('p');note.textContent='Ожидание сохраняется без исполняющего слота. Уведомление не разрешает действие; срок, источник, права и ревизия проверяются повторно. Фон включается отдельно для точной привязки расписания.';
 const list=document.createElement('div'),result=document.createElement('pre');list.id='backgroundApprovalsList';result.id='backgroundApprovalsResult';panel.append(title,note,list,result);document.querySelector('#settingsDrawer').append(panel);
 let generation=0;
 async function render(){const own=++generation;try{
  const state=await window.vardo.state(),project=state.folder;const rows=project?await window.vardo.backgroundApprovals(project):[];
  if(own!==generation)return;list.replaceChildren();result.textContent='';
  for(const row of rows){const item=document.createElement('section');item.dataset.backgroundId=row.id;const pre=document.createElement('pre');pre.textContent=JSON.stringify(row,null,2);const button=document.createElement('button');button.textContent='Просмотреть точное действие';button.dataset.action='review';button.onclick=async()=>{button.disabled=true;try{const out=await window.vardo.backgroundReview(project,{id:row.id,digest:row.digest});if(own===generation)result.textContent=out.state;await render()}catch(e){if(own===generation)result.textContent=e.message;button.disabled=false}};item.append(pre,button);list.append(item)}
  if(!rows.length)list.textContent='Нет ожидающих точных действий.';
 }catch(e){if(own===generation)result.textContent=e.message}}
 window.vardo.changed(render);render();
})();
