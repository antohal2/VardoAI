import {validateLocalRoute} from './dialogs-store.cjs';
import codex from './codex-route.cjs';
export function registerDialogHost({store,bind,selected,refresh,confirm,guardRoute=()=>{},reviewDefault,codexAvailable=()=>false}){
 bind('localConnection',async(e,...args)=>{
  if(args.length!==2)throw Error('INVALID_CONNECTION_REQUEST');const [project,request]=args;selected(project);
  const explicit=request?.provider==='codex'&&Object.keys(request).sort().join()==='connectionId,provider'&&typeof request.connectionId==='string';
  if(explicit||request==='codex:subscription'){
   const chosen=explicit?store.db.prepare("SELECT model FROM personal_connections WHERE provider='codex' AND id=?").get(request.connectionId)?.model:null;
   const model=explicit?chosen:store.db.prepare("SELECT c.model FROM personal_connections c JOIN personal_settings s ON s.default_id=c.id WHERE c.provider='codex'").get()?.model;
   if(!model)throw Error('Выберите модель в настройках проекта');
   store.providerGuard?.('codex',model);
   guardRoute(project,{kind:'codex-subscription'});if(!codexAvailable())throw Error('Подписочный Codex host отсутствует в этой сборке');
   const answer=await confirm(e,{type:'question',title:'Codex · подписка',message:'Использовать Codex для новых диалогов этого проекта?',detail:project+' · '+model+'\nПоручение и отдельно разрешённый выбранный текст передаются Codex. Подключение не выдаёт права на файлы.',buttons:['Отмена','Подключить Codex'],defaultId:0,cancelId:0});
   selected(project);if(store.state().folder!==project)throw Error('STALE_PROJECT');if(answer.response!==1)return {cancelled:true};guardRoute(project,{kind:'codex-subscription'});const result=store.addCodexConnection(project,model);refresh();return result;
  }
  const route=validateLocalRoute(request);
  const answer=await confirm(e,{type:'warning',title:'Локальное соединение · новый диалог',message:'Доверять точной локальной модели и origin?',detail:JSON.stringify({project,...route},null,2)+'\nТолько numeric 127.0.0.1 HTTP. Модель и origin сохраняются неизменно. Настройка по умолчанию относится только к НОВЫМ диалогам; старые Runs не меняются. Это не выдаёт tool-права.',buttons:['Отмена','Сохранить для новых диалогов'],defaultId:0,cancelId:0});
  selected(project);if(store.state().folder!==project)throw Error('STALE_PROJECT');if(answer.response!==1)return {cancelled:true};const result=store.addLocalConnection(project,route);refresh();return result;
 });
 bind('dialogCreate',(_,...args)=>{if(args.length!==1)throw Error('INVALID_DIALOG_REQUEST');selected(args[0]);const row=store.createDialog(args[0]);refresh();return row});
 bind('dialogSelect',(_,...args)=>{if(args.length!==2)throw Error('INVALID_DIALOG_REQUEST');selected(args[0]);store.selectDialog(...args);refresh();return {ok:true}});
 bind('dialogDefault',(e,...args)=>{if(args.length!==2)throw Error('INVALID_DIALOG_REQUEST');selected(args[0]);if(reviewDefault)return reviewDefault(e,...args);store.setDialogDefault(...args);refresh();return {ok:true}});
}
// Compatibility view for Core v1's project-model check. Only the model/route
// comes from the immutable Run; roots, sources and permissions remain live.
export function dialogProjectContext(store,project,runId){
 if(store.db.prepare('select folder from runs where id=?').get(runId)?.folder!==project)throw Error('RUN_PROJECT_MISMATCH');
 const route=store.runRoute(runId);store.checkCatalogModel?.(project,route);return {...store.project(project),connection:{id:route.model,connectionId:route.connectionId,origin:route.origin}};
}
export function routeDialogSend({store,project,withRoute,send}){
 return async(e,req)=>{
  const folder=project();if(!req||req.folder!==folder||typeof req.dialogId!=='string')throw Error('DIALOG_REQUIRED');
  if(['origin','connectionId','route','baseURL'].some(k=>Object.hasOwn(req,k)))throw Error('INVALID_ROUTE_AUTHORITY');
  if(store.dialogState(folder).activeDialogId!==req.dialogId)throw Error('STALE_DIALOG');
  const route=store.dialogRoute(folder,req.dialogId);if(req.model!==route.model)throw Error('DIALOG_MODEL_MISMATCH');
  store.checkCatalogModel?.(folder,route);
  if(codex.isCodex(route))return send(e,req);
  return withRoute(route,()=>send(e,req));
 };
}

// Called only after the foreground check and construction of the in-memory
// message window. No file, tool, attachment or step can opt into this via IPC.
export function checkChatScope({store,selected,folder,id,route,req,ticket,studying,planOnly,chatOnly,prepared}){
 if(!prepared||!chatOnly||ticket||studying||planOnly||Object.hasOwn(req,'attachmentText')){
  selected(folder);
  return;
 }
 const current=store.dialogRoute(folder,req.dialogId);
 if(store.db.prepare('select folder from runs where id=?').get(id)?.folder!==folder||
    route.dialogId!==req.dialogId||current.connectionId!==route.connectionId||
    current.model!==route.model||current.origin!==route.origin)throw Error('STALE_DIALOG');
}
