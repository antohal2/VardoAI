// Sender-bound S01 service. No chat mutation, files, memory, worker or fallback.
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {collectBriefingFacts,briefingHash,briefingError,validateBriefingAnswer,briefingCodexLease,BRIEFING_PROMPT,BRIEFING_MAX_AGE} from '../core/project-briefing.mjs';
import {withLocalLMRoute,connection,complete} from '../core/lmstudio.mjs';
import dialogs from './dialogs-store.cjs';
import codex from './codex-route.cjs';
import admission from './stage4-admission.cjs';
const fail=code=>{throw briefingError(code)};
const incompleteReason='AI не завершил ответ. Предыдущий подходящий брифинг сохранён; нового брифинга нет. Повтор — только по вашей команде.';
const reasons={NO_PROJECT:'Выберите проект.',BRIEFING_NO_FACTS:'Недостаточно фактов: создайте задачу или поручение. Содержимое файлов не используется.',BRIEFING_NO_AI:'AI не выбран. Откройте Подключения AI.',BRIEFING_NO_ADAPTER:'Подписочный адаптер недоступен в этой сборке.',PRIVACY_LOCAL_ONLY:'Включено «Только локально»: Codex не получит данные. Выберите LM Studio явно.',AGENT_PAUSED:'Новые поручения приостановлены в Безопасности.',BRIEFING_BUSY:'Брифинг уже формируется. Повторный запуск заблокирован.',BRIEFING_STALE:'Контекст, права, маршрут или факты изменились. Обновите обзор и запустите явно.',BRIEFING_EXPIRED:'Время согласия истекло. Запустите явно ещё раз.',BRIEFING_DENIED:'Передача отклонена. Запрос к AI не отправлен.',CANCELLED:'Запрос отменён. Уже переданные данные нельзя отозвать у провайдера.',BRIEFING_INVALID_ANSWER:'AI не вернул допустимый набор ссылок. Брифинг не заменён.',BRIEFING_INVALID_CALLBACK:'AI запросил недопустимое действие. Файлы не читались.',BRIEFING_UNAVAILABLE:'Не удалось завершить запрос выбранного AI. Автоповтора и другого провайдера нет.',BRIEFING_HIDDEN:'Последний успех скрыт: изменились права или область контекста. Сформируйте новый брифинг.'};
reasons.STREAM_INCOMPLETE=incompleteReason;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join()===keys;
export function createProjectBriefing({store,scheduler,selected,scopeVersion,privacy,getCodexService,review,changed,isQuitting=()=>false,now=Date.now,localComplete=complete}){
 const db=store.db,active=new Map(),session=randomUUID();
 const currentProject=()=>db.prepare('select folder from selection where id=1').get()?.folder??null;
 const journal=(id,type,v)=>store.record(id,'briefing:'+type,JSON.stringify(v));
 function route(p){const ds=store.dialogState(p);let c;if(ds.activeDialogId){const d=ds.dialogs.find(d=>d.id===ds.activeDialogId&&!d.legacy);if(!d)return null;c=ds.connections.find(c=>c.connectionId===d.connectionId)}else c=ds.connections.find(c=>c.connectionId===ds.defaultConnectionId);if(!c)return null;try{if(!codex.isCodex(c))dialogs.validateLocalRoute({model:c.model,origin:c.origin});return {...c,kind:codex.isCodex(c)?'codex-subscription':'lmstudio'}}catch{return null}}
 function permit(p,c){if(!c)fail('BRIEFING_NO_AI');store.checkCatalogModel?.(p,c);privacy.guard(p,c.kind==='lmstudio'?{kind:c.kind,origin:c.origin}:{kind:c.kind});if(c.kind==='codex-subscription'&&!getCodexService(p).available())fail('BRIEFING_NO_ADAPTER');if(store.newWorkPaused())fail('AGENT_PAUSED')}
 function latest(p,type){const row=db.prepare(`SELECT e.detail,r.id,r.status FROM events e JOIN runs r ON r.id=e.run WHERE r.folder=? AND e.type=? ORDER BY r.rowid DESC,e.seq DESC LIMIT 1`).get(p,'briefing:'+type);return row?{...row,value:JSON.parse(row.detail)}:null}
 function factsView(p,projection){return projection.facts.map(f=>{const title=f.kind==='task'?db.prepare("SELECT json_extract(payload,'$.title') title FROM project_tasks WHERE projectId=? AND id=?").get(p,f.id)?.title:db.prepare('SELECT prompt title FROM runs WHERE folder=? AND id=?').get(p,f.id)?.title;return {...f,localTitle:typeof title==='string'?title.slice(0,160):'',projectId:p}})}
 function snapshot(p=currentProject()){
  if(!p||p!==currentProject())return {projectId:p,code:'NO_PROJECT',reason:reasons.NO_PROJECT,canGenerate:false};
  const {projection,digest}=collectBriefingFacts(store,p),recipient=route(p),epochs={...store.epochs(p)},attempt=latest(p,'Snapshot'),receipt=latest(p,'Receipt'),success=latest(p,'Success');
  const key=briefingHash([session,p,scopeVersion(),epochs,recipient,digest,attempt?.id??null,admission.admission(store)]);
  let code=null;try{permit(p,recipient);if(!projection.facts.length)fail('BRIEFING_NO_FACTS');if(active.has(p))fail('BRIEFING_BUSY')}catch(e){code=Object.hasOwn(reasons,e.code)?e.code:'BRIEFING_UNAVAILABLE'}
  const old=success?.value,usable=old&&isDeepStrictEqual(old.epochs,epochs),stale=usable&&(old.digest!==digest||now()-old.asOf>=BRIEFING_MAX_AGE||now()<old.asOf);
  const last=usable?{...old,stale,staleReason:old.digest!==digest?'Записи изменились':stale?'Снимок старше 15 минут или часы изменились':null,sources:factsView(p,old.projection)}:null;
  const busy=active.get(p);return {projectId:p,key,recipient,canGenerate:!code,code,reason:code?reasons[code]:'',projection,digest,sources:factsView(p,projection),last,hidden:!!old&&!usable,hiddenReason:old&&!usable?reasons.BRIEFING_HIDDEN:null,busy:busy?{runId:busy.id,status:db.prepare('select status from runs where id=?').get(busy.id)?.status}:null,lastAttempt:attempt?{runId:attempt.id,status:attempt.status,...(receipt?.id===attempt.id?{outcome:receipt.value.outcome,code:receipt.value.code,reason:reasons[receipt.value.code]??null}:{reason:active.has(p)?null:'Попытка не завершена; после перезапуска не повторяется.'})}:null};
 }
 async function generate(event,...args){
  if(args.length!==1||!exact(args[0],'key,projectId')||typeof args[0].projectId!=='string'||typeof args[0].key!=='string')fail('INVALID_INPUT');
  const r=args[0],p=r.projectId;selected(p);const view=snapshot(p);if(active.has(p))return {ok:false,code:'BRIEFING_BUSY'};if(view.key!==r.key)fail('BRIEFING_STALE');if(!view.canGenerate)return {ok:false,code:view.code};
  const recipient=view.recipient,epochs={...store.epochs(p)},scope=scopeVersion(),asOf=now(),projection={...view.projection,asOf:new Date(asOf).toISOString()},expires=asOf+120000,ac=new AbortController();let dispatched=false;
  const input={schema:'project-briefing-snapshot/1',projectId:p,recipient,epochs,asOf,digest:view.digest,projection,prompt:BRIEFING_PROMPT};
  // Synchronous claim before any await. The new journal cursor invalidates all
  // copies of the previous view, even after this attempt has already finished.
  const id=store.transaction(()=>{const id=store.begin('AI-брифинг · метаданные проекта',recipient.model,'',p);journal(id,'Snapshot',input);return id});
  active.set(p,{id,ac});scheduler.activate({id,ac});changed();
  const fresh=()=>{if(ac.signal.aborted||isQuitting())fail('CANCELLED');scheduler.fresh();if(currentProject()!==p||scopeVersion()!==scope||!isDeepStrictEqual({...store.epochs(p)},epochs)||!isDeepStrictEqual(route(p),recipient))fail('BRIEFING_STALE');permit(p,recipient);if(collectBriefingFacts(store,p).digest!==view.digest)fail('BRIEFING_STALE')};
  const dispatch=fn=>{fresh();if(now()>=expires&&!dispatched)fail('BRIEFING_EXPIRED');if(!dispatched){journal(id,'Dispatch',{projectId:p,recipient,at:now(),projectionSHA:briefingHash(JSON.stringify(projection)),scope:'provider dispatch intent, not physical file IO'});dispatched=true}return fn()};
  try{
   await scheduler.start([{key:recipient.kind==='codex-subscription'?'codex:subscription':'briefing:'+p,mode:'exclusive'}]);fresh();
   store.update(id,'Ожидает подтверждения');changed();
   const approved=await review(event,{title:'AI-брифинг · передача метаданных',projectId:p,runId:id,recipient,expiresAt:new Date(expires).toISOString(),operation:recipient.kind==='codex-subscription'?'Codex: files_read/source.txt — виртуальная проекция Core из памяти. Никакой физический файл не читается.':'LM Studio: один запрос с проекцией Core, без инструментов.',excluded:'Названия записей остаются на Mac. Файлы, пути, история чата, память, секреты и чужие проекты НЕ передаются.',instruction:BRIEFING_PROMPT,projection,projectionSHA:briefingHash(JSON.stringify(projection))},ac.signal);
   fresh();if(!approved)fail('BRIEFING_DENIED');if(now()>=expires)fail('BRIEFING_EXPIRED');journal(id,'Consent',{projectId:p,recipient,projectionSHA:briefingHash(JSON.stringify(projection)),at:now(),decision:'allow-once'});store.update(id,'Выполняется');changed();
   let answer;
   if(recipient.kind==='lmstudio'){
    const message=await withLocalLMRoute(recipient,()=>localComplete(connection(recipient.model),[{role:'system',content:BRIEFING_PROMPT},{role:'user',content:JSON.stringify(projection)}],[],ac.signal,undefined,{maxTokens:4096,authorizeSend:dispatch}));
    if(message.tool_calls?.length||message.refusal)fail('BRIEFING_INVALID_ANSWER');answer=message.content;
   }else{
    let delivered=false;const lease=briefingCodexLease({projection,fresh:()=>{fresh();if(!delivered&&now()>=expires)fail('BRIEFING_EXPIRED')},delivered:detail=>{delivered=true;journal(id,'ProjectionDelivered',{...detail,projectId:p,physicalReads:0})}});
    answer=await dispatch(()=>getCodexService(p).run({model:recipient.model,signal:ac.signal,prompt:BRIEFING_PROMPT,lease,observe:(type,detail)=>journal(id,'ProviderFrame',{type,...detail})}));
   }
   fresh();const validated=validateBriefingAnswer(answer,projection),generatedAt=now(),receiptId=randomUUID();
   const success={...input,...validated,runId:id,receiptId,generatedAt};
   store.transaction(()=>{fresh();journal(id,'Receipt',{kind:'BriefingReceipt',receiptId,runId:id,projectId:p,outcome:'success',recipient,asOf,generatedAt,digest:view.digest,projectionSHA:briefingHash(JSON.stringify(projection)),answerSHA:validated.answerSHA,factIds:validated.factIds,physicalReads:0});journal(id,'Success',success);store.update(id,'Завершено','Брифинг сохранён в локальном журнале Core; файл не создавался')});
   return {ok:true,runId:id,receiptId};
  }catch(e){const code=ac.signal.aborted?'CANCELLED':['STALE_SCOPE','Проект изменился'].includes(e.code)?'BRIEFING_STALE':Object.hasOwn(reasons,e.code)?e.code:'BRIEFING_UNAVAILABLE';journal(id,'Receipt',{kind:'BriefingReceipt',receiptId:randomUUID(),runId:id,projectId:p,outcome:code==='BRIEFING_DENIED'?'denied':code==='CANCELLED'?'cancelled':'failed',code,dispatchIntent:dispatched,physicalReads:0,at:now()});store.update(id,code==='CANCELLED'?'Остановлено':code==='BRIEFING_DENIED'?'Отклонено':'Ошибка',reasons[code]);return {ok:false,runId:id,code};
  }finally{active.delete(p);scheduler.finish();changed()}
 }
 return {snapshot,generate};
}
