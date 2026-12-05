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
  const projectId=snapshot?snapshot.folder:store.state().folder;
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
  if(isCodex(route)){
   const status=getCodexStatus();
   if(!status.available)return result('no_adapter','AI_ADAPTER_UNAVAILABLE','Подписочный адаптер Codex отсутствует в этой сборке.');
   if(!status.authenticated)return result('auth_required','AI_AUTH_REQUIRED','Нет подтверждённого активного сеанса Codex. Проверка не запускает вход и не читает учётные данные.');
   return result('ready','AI_SESSION_OBSERVED','Host подтверждает активный авторизованный сеанс Codex; завершённый инференс не проверялся.');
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
 async function snapshot(state){
  const selected=selection();
  if(state.folder!==selected.projectId||state.dialogState&&JSON.stringify(selection(state))!==JSON.stringify(selected))throw Error('STALE_STATE');
  const aiStatus=await aiHealth(selected);
  // No cached success from a different project/dialog/connection after an await.
  if(JSON.stringify(selection())!==JSON.stringify(selected))throw Error('STALE_STATE');
  return {...state,appearance:appearance(),core:{available:true,version,dataState:'current',code:'CORE_STATE_OK',reason:'Текущий снимок Core успешно получен host из Store и служб приложения.',checkedAt:now()},aiStatus};
 }
 return {appearance,setTheme,snapshot};
}
module.exports={createAppearanceHealth};
