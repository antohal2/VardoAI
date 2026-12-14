// Main-only IPC wiring. Installation, activation and action permission are separate.
import {registerSettings,readSettings} from './module-settings.mjs';
import {createInstalledModelModules} from './installed-model-modules.mjs';
import {createInstalledModelTools} from '../core/model-tools.mjs';
import {check,exact} from '../sdk/protocol.mjs';
export function registerInstalledModelHost({installer,access,store,scheduler,bind,selected,refresh,approval,windowFor,isQuitting}){
 registerSettings({installer,store,bind,selected,refresh,approval,windowFor});
 const service=createInstalledModelModules({installer,access,currentProject:()=>isQuitting()?null:store.state().folder});
 const bump=project=>store.transaction(()=>{store.bump(project,'contextEpoch');store.bump(project,'capabilityEpoch')});
 bind('moduleModelActivate',async(e,...args)=>{
  check(args.length===1&&typeof args[0]==='string','INVALID_INPUT');const project=scheduler.project();selected(project);const before=JSON.stringify(store.epochs(project));
  const result=await service.activate(project,args[0],async preview=>{
   const a=await approval(windowFor(e),{type:'warning',title:'Активация модуля для модели',message:'Запустить точную установленную ревизию только для текущего проекта?',detail:JSON.stringify(preview,null,2)+'\n\nУстановка не является активацией. Разрешены только read-инструменты без заявленных capabilities; модель получает схемы manifest, до 3 последовательных вызовов. Каждый вызов проходит Core policy и точное согласие, если требуется. Worker — доверенный код с ambient-правами пользователя, НЕ OS sandbox. Без автоматического восстановления активации после смены проекта/перезапуска.',buttons:['Отмена','Активировать для модели'],defaultId:0,cancelId:0});
   selected(project);check(!isQuitting()&&JSON.stringify(store.epochs(project))===before,'STALE_SCOPE');return a.response===1;
  });if(result.active)bump(project);refresh();return result;
 });
 bind('moduleModelRevoke',async(_,...args)=>{check(args.length===1&&typeof args[0]==='string','INVALID_INPUT');const project=scheduler.project();selected(project);const closing=service.revoke(project,args[0]);bump(project);scheduler.abort(project);refresh();await closing;return {ok:true}});
 return Object.freeze({
  status:project=>service.status(project),reconcileProject:project=>service.reconcileProject(project),shutdown:()=>service.shutdown(),
  async invalidate(id){const active=service.status(store.state().folder).filter(e=>e.id===id);const closing=service.revokeId(id);for(const e of active){bump(e.projectId);scheduler.abort(e.projectId)}await closing},
  registry(selection,options){check(exact(selection,['id'])&&typeof selection.id==='string','INVALID_INPUT');const entry=service.selected(options.snapshot.projectId,selection.id);return createInstalledModelTools({...options,entry,settings:readSettings(store,entry.projectId,{...entry,settings:entry.worker.manifest.settings})})}
 });
}
