// Main-only owner of activation, binding, isolated sessions and worker lifecycle.
import {BrowserWindow,ipcMain,session} from 'electron';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {ModuleWorker,moduleUIResources} from '../sdk/host.mjs';
import {createModuleUIBridge,moduleUIRequestAllowed,MODULE_UI_CSP} from '../sdk/ui.mjs';
import {check} from '../sdk/protocol.mjs';
export function createModuleUIService({dialog,installer,access=()=>true,currentProject,invoke,changed}){
 const entries=new Map(),senders=new Map(),busy=new Set(),generations=new Map();let stopping=false;
 ipcMain.handle('module-ui:request',(event,request)=>{const entry=senders.get(event.sender);check(entry,'UNTRUSTED_UI');return entry.bridge(event,request);});
 const fresh=e=>access(e.projectId,e.id,e.worker.revision)&&e.live&&!stopping&&currentProject()===e.projectId&&e.worker.state==='ready';
 function close(e){
  if(e.closing)return e.closing;e.live=false;senders.delete(e.sender);e.ac.abort();
  e.closing=Promise.resolve().then(async()=>{try{await e.worker.shutdown();}finally{await e.lease.release();await installer.setEnabled(e.id,false);if(entries.get(e.id)===e)entries.delete(e.id);changed();}});if(e.session){e.session.webRequest.onBeforeRequest((_request,callback)=>callback({cancel:true}));e.session.protocol.unhandle('vardo-module');}if(e.window&&!e.window.isDestroyed())e.window.destroy();return e.closing;
 }
 return Object.freeze({
  status:()=>[...entries.values()].map(e=>({id:e.id,projectId:e.projectId,state:e.live?e.worker.state:'stopping',revision:e.worker.revision})),
  reconcileProject(project){for(const e of entries.values())if(e.projectId!==project)close(e).catch(console.error);},
  async open(id,parent){
   check(!stopping && !busy.has(id),'MODULE_UI_BUSY');check(typeof id==='string','MODULE_NOT_FOUND');const projectId=currentProject();check(typeof projectId==='string','INVALID_PROJECT');const previous=entries.get(id);if(previous){check(fresh(previous),'STALE_UI');previous.window.show();return {opened:true};}
   busy.add(id);const generation=generations.get(id)??0,still=()=>check(!stopping&&currentProject()===projectId&&(generations.get(id)??0)===generation,'STALE_UI');let lease,e,enabled=false;
   try{
    const record=(await installer.list()).find(r=>r.id===id);check(record && record.ui && !record.pendingRevision,'NO_MODULE_UI');
    const permit=()=>{still();check(access(projectId,id,record.revision),'STALE_UI')};permit();
    const answer=await dialog.showMessageBox(parent,{type:'warning',title:'Активация Module UI',message:'Запустить выбранный модуль для текущего проекта?',detail:JSON.stringify({id,installationId:record.installationId,projectId,revision:record.revision,source:record.origin,ui:record.ui},null,2)+'\n\nWorker — доверенный исполняемый код с правами текущего пользователя, НЕ OS sandbox. Экран ограничен; доступны только собственные read-инструменты без capabilities, права действия проверяются host по общему для чата и экрана правилу. Активация не сохраняется после закрытия/смены проекта/перезапуска.',buttons:['Отмена','Запустить экран и worker'],defaultId:0,cancelId:0});
    if(answer.response!==1)return {cancelled:true};check(!stopping && currentProject()===projectId,'STALE_UI');const now=(await installer.list()).find(r=>r.id===id);check(now?.revision===record.revision && !now.pendingRevision,'STALE_REVISION');
    permit();await installer.setEnabled(id,true);enabled=true;lease=await installer.acquire(id);check(lease.installationId===record.installationId && lease.descriptor.revision===record.revision,'STALE_REVISION');
    permit();const worker=new ModuleWorker(lease.descriptor,{trusted:true,transport:'electron'});e={id,projectId,lease,worker,ac:new AbortController(),live:false};entries.set(id,e);await worker.start();permit();await worker.describe();permit();check((await worker.health()).ok,'MODULE_UNHEALTHY');permit();check(!e.closing,'STALE_UI');
    const bundle=moduleUIResources(lease.descriptor),key=randomUUID(),url=`vardo-module://${key}/${bundle.entry}`,s=session.fromPartition('module-ui-'+key,{cache:false});e.session=s;
    s.setPermissionRequestHandler((_c,_p,callback)=>callback(false));s.setPermissionCheckHandler(()=>false);s.setDevicePermissionHandler(()=>false);s.on('will-download',event=>event.preventDefault());
    s.webRequest.onBeforeRequest((request,callback)=>callback({cancel:!e.live || !moduleUIRequestAllowed(request,url)}));
    await s.protocol.handle('vardo-module',request=>{
     if(!fresh(e) || !moduleUIRequestAllowed({url:request.url,method:request.method,resourceType:request.url===url?'mainFrame':'script'},url))return new Response(null,{status:403});
     const resource=bundle.read(new URL(request.url).pathname.slice(1));if(!resource)return new Response(null,{status:403});
     return new Response(resource.body,{headers:{'Content-Type':resource.mime,'Content-Security-Policy':MODULE_UI_CSP,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}});
    });
    const w=new BrowserWindow({title:'VardoAI · Module · '+record.ui.title,width:760,height:650,show:false,webPreferences:{session:s,preload:path.join(path.dirname(fileURLToPath(import.meta.url)),'module-ui-preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,nodeIntegrationInWorker:false,nodeIntegrationInSubFrames:false,webSecurity:true,webviewTag:false,allowRunningInsecureContent:false,devTools:false}});e.window=w;e.sender=w.webContents;e.live=true;
    w.webContents.setWindowOpenHandler(()=>({action:'deny'}));for(const event of ['will-navigate','will-frame-navigate','will-redirect'])w.webContents.on(event,event=>event.preventDefault());w.webContents.on('will-attach-webview',event=>event.preventDefault());w.on('page-title-updated',event=>event.preventDefault());w.on('closed',()=>close(e).catch(console.error));w.webContents.on('render-process-gone',()=>close(e).catch(console.error));
    e.bridge=createModuleUIBridge({sender:w.webContents,url,identity:{projectId,installationId:lease.installationId,moduleRevision:worker.revision},current:()=>fresh(e),invoke:(tool,args)=>invoke({entry:e,tool,args,current:()=>fresh(e)})});senders.set(w.webContents,e);
    await w.loadURL(url);check(fresh(e),'STALE_UI');w.show();changed();return {opened:true};
   }catch(error){if(e)await close(e);else{await lease?.release();if(enabled)await installer.setEnabled(id,false);}throw error;}finally{busy.delete(id);}
  },
  async revoke(id){generations.set(id,(generations.get(id)??0)+1);const e=entries.get(id);if(e)await close(e)},
  async disable(id){check(typeof id==='string','MODULE_NOT_FOUND');generations.set(id,(generations.get(id)??0)+1);const e=entries.get(id);if(e)await close(e);else await installer.setEnabled(id,false);changed();},
  async shutdown(){stopping=true;await Promise.all([...entries.values()].map(close));}
 });
}
