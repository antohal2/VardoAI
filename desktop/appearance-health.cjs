'use strict';
const {validateLocalRoute}=require('./dialogs-store.cjs');
const {isCodex}=require('./codex-route.cjs');
const themes=['system','light','dark'];
const themeKey='appearance.theme';

// Host-only metadata, not permission or inference evidence. Use the existing
// Store DB/preferences table, with a namespaced integer value: no new schema,
// no secrets, and no insert/update at startup or on a default preference read.
function createAppearanceHealth({store,nativeTheme,broadcast=()=>{},version,now=Date.now,fetch:transport=globalThis.fetch,getCodexStatus=()=>({available:false,authenticated:false}),timeout=2000}){
 const readTheme=()=>themes[store.db.prepare('select value from preferences where key=?').get(themeKey)?.value]??'system';
 const appearance=()=>({theme:readTheme(),effectiveTheme:nativeTheme.shouldUseDarkColors?'dark':'light'});
 nativeTheme.themeSource=readTheme();
 let applying=false;
 nativeTheme.on('updated',()=>{if(!applying)broadcast(appearance());});
 function setTheme(...args){
  if(args.length!==1||!themes.includes(args[0]))throw Error('INVALID_THEME');
  const theme=args[0],previous=nativeTheme.themeSource;
  applying=true;
  try{
   store.transaction(()=>{
    store.db.prepare('insert or replace into preferences(key,value) values(?,?)').run(themeKey,themes.indexOf(theme));
    if(readTheme()!==theme)throw Error('THEME_PERSISTENCE_FAILED');
    nativeTheme.themeSource=theme;
    if(nativeTheme.themeSource!==theme)throw Error('THEME_NATIVE_FAILED');
   });
  }catch(error){try{nativeTheme.themeSource=previous;}catch{}throw error;}finally{applying=false;}
  const receipt=appearance();broadcast(receipt);return receipt;
 }
 function selection(snapshot){
  const projectId=snapshot?snapshot.folder:store.db.prepare('select folder from selection where id=1').get()?.folder;
  if(!projectId)return {projectId:null,dialogId:null,route:null};
  const state=snapshot?.dialogState??store.dialogState(projectId),dialog=state.dialogs.find(d=>d.id===state.activeDialogId);
  // An existing legacy/inert dialog must not silently use the default route.
  const connectionId=state.activeDialogId?(dialog&&!dialog.legacy?dialog.connectionId:null):state.defaultConnectionId;
  return {projectId,dialogId:state.activeDialogId,route:state.connections.find(c=>c.connectionId===connectionId)??null};
 }
 async function aiHealth(selected){
  const route=selected.route;
  const result=(state,code,reason)=>({state,code,reason,checkedAt:now(),projectId:selected.projectId,...(route?{connectionId:route.connectionId,model:route.model,origin:route.origin}:{})});
  if(!route)return result('not_configured','AI_ROUTE_MISSING','Для текущего контекста не выбран AI-маршрут.');
  if(typeof route.model!=='string'||!route.model.trim())return result('no_model','AI_MODEL_MISSING','В выбранном маршруте не указана модель.');
  try{store.checkCatalogModel?.(selected.projectId,route)}catch{return result('unverified','AI_DISABLED','Проверьте доступ к модели в настройках.')}
  if(isCodex(route)){
   if(store.providerStatus)return store.providerStatus('codex',route.model)?result('ready','AI_CATALOGUE','Модель найдена в каталоге подписки.'):result('unverified','AI_UNVERIFIED','Обновите список в настройках моделей.');
   const status=getCodexStatus();
   if(!status.available)return result('no_adapter','AI_ADAPTER_UNAVAILABLE','Подписочный адаптер Codex отсутствует в этой сборке.');
   if(!status.authenticated)return result('auth_required','AI_AUTH_REQUIRED','Нет подтверждённого активного сеанса Codex. Проверка не запускает вход и не читает учётные данные.');
   const receipt=store.db.prepare("select f.run from privacy_facts f join run_dialog_bindings b on b.run=f.run where f.project=? and b.connection=? and f.recipient='codex-subscription' and f.fact='provider_completed' order by f.at desc limit 1").get(selected.projectId,route.connectionId);
   return receipt?{...result('ready','AI_COMPLETION_OBSERVED','Вход подтверждён. В журнале есть завершённый ответ обычного диалога этого проекта с этим подключением. Это не проверка сохранения результата или текущей доступности AI.'),runId:receipt.run}:result('unverified','AI_SESSION_OBSERVED','Вход подтверждён. Этот статус ищет в журнале завершённый ответ обычного диалога этого проекта с этим подключением; такой записи нет. AI-брифинги учитываются отдельно.');
  }
  try{validateLocalRoute({model:route.model,origin:route.origin});}catch{return result('no_adapter','AI_ADAPTER_UNAVAILABLE','Маршрут не поддерживается доступным локальным AI-адаптером.');}
  const signal=AbortSignal.timeout(timeout);let response;
  try{
   // Explicit current route only. Never default port, redirect, authentication,
   // model loading, tools, or POST. This GET proves catalogue visibility only.
   response=await transport(route.origin+'/v1/models',{method:'GET',redirect:'error',signal});
   if(response.status===401||response.status===403){await response.body?.cancel();return result('auth_required','AI_AUTH_REQUIRED','Выбранный AI endpoint требует авторизацию (HTTP '+response.status+').');}
   if(!response.ok){await response.body?.cancel();return result('unavailable','AI_HTTP_ERROR','Выбранный AI endpoint ответил HTTP '+response.status+'.');}
   let bytes=0;const chunks=[];
   if(!response.body)throw Error('INVALID_CATALOGUE');
   for await(const chunk of response.body){bytes+=chunk.length;if(bytes>1024*1024)throw Error('INVALID_CATALOGUE');chunks.push(chunk);}
   const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   if(!Array.isArray(data.data)||data.data.some(m=>!m||typeof m.id!=='string'))throw Error('INVALID_CATALOGUE');
   if(!data.data.some(m=>m.id===route.model))return result('no_model','AI_MODEL_NOT_FOUND','Выбранная модель отсутствует в текущем каталоге AI endpoint. Модель не загружалась автоматически.');
   return result('ready','AI_CATALOGUE_OBSERVED','Модель найдена в текущем каталоге выбранного endpoint; завершённый инференс не проверялся.');
  }catch{
   if(signal.aborted)return result('unavailable','AI_TIMEOUT','Истекло время проверки выбранного AI endpoint.');
   return response?result('unavailable','AI_PROTOCOL_ERROR','Выбранный AI endpoint вернул некорректный или слишком большой каталог.'):result('unavailable','AI_UNREACHABLE','Не удалось связаться с выбранным AI endpoint.');
  }
 }
 let observed=null,scopeKey=null,scopeRevision=0,probeSerial=0;
 // The revision is an optimistic precondition, never a renderer-supplied destination.
 function reconcile(selected=selection()){
  const key=JSON.stringify(selected);
  if(scopeKey!==key){scopeKey=key;scopeRevision++;observed=null;}
  return scopeRevision;
 }
 // A user-triggered S10 catalogue probe already made the exact GET. Project its
 // measured result only onto the same currently selected immutable connection.
 function observeCatalogue(r){const s=selection(),c=s.route;if(!c||s.projectId!==r.projectId||c.connectionId!==r.connectionId||r.method!=='catalogue')return false;
  const reasons={ready:['AI_CATALOGUE_OBSERVED','Модель найдена в каталоге выбранного подключения. Это не доказательство завершённого инференса.'],no_model:['AI_MODEL_NOT_FOUND','В каталоге выбранного подключения модель не найдена.'],auth_required:['AI_AUTH_REQUIRED','Для каталога требуется авторизация.'],unavailable:['AI_UNREACHABLE','Каталог выбранного подключения недоступен.']};if(!Object.hasOwn(reasons,r.state))return false;
  reconcile(s);++probeSerial;const [code,reason]=reasons[r.state];observed={key:JSON.stringify(s),status:{state:r.state,code,reason,origin:c.origin,model:c.model,connectionId:c.connectionId,projectId:s.projectId,checkedAt:r.checkedAt,...(Number.isFinite(r.latencyMs)&&r.latencyMs>=0?{catalogueLatencyMs:r.latencyMs}:{})}};return true;
 }
 async function snapshot(state,{probe=true,expectedRevision}={}){
  const selected=selection();
  if(state.folder!==selected.projectId||state.dialogState&&JSON.stringify(selection(state))!==JSON.stringify(selected))throw Error('STALE_STATE');
  const revision=reconcile(selected),routeKey=scopeKey;
  if(expectedRevision!==undefined&&expectedRevision!==revision)throw Error('STALE_STATE');
  const serial=probe?++probeSerial:probeSerial;
  const aiStatus=probe||!selected.route||isCodex(selected.route)?await aiHealth(selected):observed?.key===routeKey?observed.status:{state:'not_checked',code:'AI_NOT_CHECKED',reason:'Подключение не проверено. Выполните явную проверку.',model:selected.route.model,origin:selected.route.origin,projectId:selected.projectId,connectionId:selected.route.connectionId,checkedAt:null};
  // No cached success from a different project/dialog/connection after an await.
  if(reconcile()!==revision||probe&&serial!==probeSerial)throw Error('STALE_STATE');
  if(probe)observed={key:routeKey,status:aiStatus};
  return {...state,appearance:appearance(),core:{available:true,version,dataState:'current',code:'CORE_STATE_OK',reason:'Текущий снимок Core успешно получен host из Store и служб приложения.',checkedAt:now()},aiStatus:{...aiStatus,scopeRevision:revision}};
 }
 return {appearance,setTheme,snapshot,observeCatalogue,reconcile};
}
module.exports={createAppearanceHealth};
