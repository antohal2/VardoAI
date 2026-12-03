// Only wire this observer to Core's onEvent callback, never renderer/tool data.
// A trusted terminal unknown event outranks later cancellation and catch cleanup.
function createLiveRunStatus({store,id,signal,refresh}){
 let reconciliation=false;
 return {
  onEvent(ev){
   if(ev?.runId!==id)return;
   store.record(id,ev.type,JSON.stringify({name:ev.name,path:ev.path,sha256:ev.sha256,code:ev.code,lineage:ev.lineage,text:ev.text}));
   if(ev.type==='needs_reconciliation'){
    reconciliation=true;store.update(id,'Нужна проверка результата',[ev.code,ev.path].filter(Boolean).join(' · '));refresh();return;
   }
   if(reconciliation)return;
   if(ev.type==='proposal_created'){store.update(id,'Создана предложенная редакция',ev.path);refresh()}
   else if(!signal?.aborted){
    store.update(id,'Выполняется',({proposal_reading:'Чтение исходного снимка',proposal_snapshot_read:'Исходный снимок прочитан',proposal_preparing:'Подготовка предложенной редакции · LM Studio',proposal_partial:'Неполный ответ · файл не создан',proposal_prepared:'Редакция подготовлена · перед сохранением',proposal_created:'Создана предложенная редакция',proposal_incomplete:'Неполный ответ · файл не создан'})[ev.type]??String(ev.type));refresh();
   }
  },
  failed(error){
   if(reconciliation)return;
   store.update(id,({CANCELLED:'Остановлено',WRITE_UNKNOWN:'Нужна проверка результата',APPROVAL_DENIED:'Отклонено',POLICY_DENIED:'Отклонено',STREAM_INCOMPLETE:'Неполный ответ · файл не создан'})[error.code]||'Ошибка',[error.message,error.path].filter(Boolean).join(' · '));refresh();
  }
 };
}
exports.createLiveRunStatus=createLiveRunStatus;
