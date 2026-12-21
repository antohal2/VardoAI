import scheduleRoutes from '../core/schedule-rules.cjs';
import {isDeepStrictEqual} from 'node:util';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {codexScheduleRoute,createScheduledCodex} from './background-codex.mjs';
import codex from './codex-route.cjs';
import {createOccurrenceScheduler} from '../core/occurrences.mjs';
import {createBackgroundLMExecutor} from '../core/background-lm.mjs';
import {effectivePermission} from '../core/broker.mjs';
const fail=code=>Object.assign(Error(code),{code});
// Trusted host only. Neither ticks, clocks, adapters nor endpoint overrides are IPC.
// A binding permits scheduling, not tools. Existing durable Core policy still wins.
export function createBackgroundLifecycle({store,queue,background,powerMonitor,getCodexService,changed=()=>{},clock=Date.now,setInterval=globalThis.setInterval,clearInterval=globalThis.clearInterval,execute}){
 let stopped=false,suspended=false,lastEvent=null,lastError=null;
 const rows=()=>store.db.prepare('select * from background_lifecycle_bindings order by scheduleId').all();
 const binding=id=>{const r=store.db.prepare('select payload from background_lifecycle_bindings where scheduleId=?').get(id);return r?JSON.parse(r.payload):null};
 function preview(project,request){
  if(!request||Object.keys(request).sort().join()!=='definitionRevision,id,sourceId'||typeof request.id!=='string'||typeof request.sourceId!=='string'||!Number.isSafeInteger(request.definitionRevision))throw fail('INVALID_LIFECYCLE_REQUEST');
  store.requireProject(project);const s=store.schedules(project).find(s=>s.id===request.id),p=store.project(project);
  if(!s||s.definitionRevision!==request.definitionRevision)throw fail('STALE_SCHEDULE_REVISION');
  if(!s.definition.enabled)throw fail('SCHEDULE_DISABLED');
  const recipient=s.definition.connection===codex.origin?codexScheduleRoute(store,s,getCodexService):null;
  store.checkCatalogModel?.(s.projectId,recipient??{model:s.definition.model,origin:'http://127.0.0.1:1234'});
  if(!recipient&&!scheduleRoutes.localTarget(store,project,s.definition))throw fail('SCHEDULE_CONNECTION_REQUIRED');
  if(s.definition.tools.length!==2||s.definition.tools.some(t=>!['files_read','files_create_markdown'].includes(t)))throw fail('SCHEDULE_TOOLS_UNSUPPORTED');
  const source=p.sources.find(s=>s.id===request.sourceId&&s.root===project&&s.enabled&&p.roots.some(r=>r.folder===s.root&&r.enabled));
  if(!source)throw fail('SCHEDULE_SOURCE_REQUIRED');
  const sources=recipient?[{...source}]:p.sources.filter(s=>s.enabled&&p.roots.some(r=>r.folder===s.root&&r.enabled)).map(s=>({...s}));
  for(const s of sources)if(effectivePermission({projectId:project,tool:'files_read',resource:path.join(s.root,s.file),policy:store.policy(project)})==='deny')throw fail('POLICY_DENIED');
  return {version:1,...(recipient?{recipient}:{}),projectId:project,scheduleId:s.id,definitionRevision:s.definitionRevision,sourceId:source.id,sourcePath:source.file,model:s.definition.model,epochs:{...store.epochs(project)},sources,roots:p.roots.filter(r=>r.enabled).map(r=>({...r}))};
 }
 function validate(s){
  if(stopped||suspended)throw fail('LIFECYCLE_INACTIVE');
  const b=binding(s?.id);if(!b)throw fail('BACKGROUND_NOT_ENABLED');
  const fresh=preview(b.projectId,{id:s.id,definitionRevision:b.definitionRevision,sourceId:b.sourceId});
  if(fresh.recipient){if(!b.activationId)throw fail('STALE_LIFECYCLE_BINDING');fresh.activationId=b.activationId}
  if(!isDeepStrictEqual(b,fresh))throw fail('STALE_LIFECYCLE_BINDING');return b;
 }
 const eligible=s=>{try{validate(s);return true}catch{return false}};
 const lm=execute??createBackgroundLMExecutor({store,background,sourceFor:s=>validate(s).sourcePath,bindRead:false});
 const subscription=createScheduledCodex({store,background,validate,getService:getCodexService});
 const dispatch=c=>{switch(c.schedule.definition.connection){case 'lmstudio:project':case 'lmstudio':return lm(c);case codex.origin:return subscription(c);default:throw fail('SCHEDULE_CONNECTION_REQUIRED')}};
 background.setCodexBinding?.(validate);background.setReadExecutor?.(dispatch);
 const scheduler=createOccurrenceScheduler({store,queue,clock,eligibleSchedule:eligible,authorize:()=> 'allow',validate:({schedule})=>{validate(schedule)},execute:dispatch});
 function tick(origin){if(stopped||suspended)return;lastEvent={origin,at:clock()};try{scheduler.tick();lastError=null}catch(e){lastError=e.code??e.message}changed()}
 const resume=()=>{suspended=false;tick('resume')},suspend=()=>{suspended=true;lastEvent={origin:'suspend',at:clock()};changed()};
 powerMonitor.on('resume',resume);powerMonitor.on('suspend',suspend);
 // No synchronous startup dispatch. First eligibility scan is the normal timer.
 const timer=setInterval(()=>tick('timer'),30000);timer.unref?.();
 return Object.freeze({preview,
  cancelRun(project,runId){const row=store.db.prepare("select id from schedule_occurrences where projectId=? and runId=? and state in ('queued','running')").get(project,runId);if(!row)return false;scheduler.cancel(project,row.id);changed();return true},
  enable(project,request,expected){const b=preview(project,request);if(expected&&!isDeepStrictEqual(b,expected))throw fail('STALE_LIFECYCLE_BINDING');if(stopped)throw fail('LIFECYCLE_INACTIVE');if(b.recipient)b.activationId=randomUUID();store.db.prepare('insert into background_lifecycle_bindings values(?,?,?) on conflict(scheduleId) do update set projectId=excluded.projectId,payload=excluded.payload').run(b.scheduleId,project,JSON.stringify(b));changed();return b},
  disable(project,id){store.requireProject(project);if(typeof id!=='string')throw fail('INVALID_LIFECYCLE_REQUEST');store.db.prepare('delete from background_lifecycle_bindings where projectId=? and scheduleId=?').run(project,id);changed()},
  status(project){store.requireProject(project);return {intervalMs:30000,suspended,stopped,lastEvent,lastError,bindings:rows().filter(r=>r.projectId===project).map(r=>({...JSON.parse(r.payload),eligible:eligible(store.schedules(project).find(s=>s.id===r.scheduleId))}))}},
  settled:()=>scheduler.settled(),
  async stop(){if(stopped)return;stopped=true;clearInterval(timer);powerMonitor.removeListener('resume',resume);powerMonitor.removeListener('suspend',suspend);await scheduler.stop()}
 });
}

// Sender validation is main.bind's responsibility; literal native answers only.
export function registerBackgroundLifecycle({bind,store,queue,background,powerMonitor,getCodexService,refresh,selected,dialog,windowFor,app,isQuitting}){
 const service=createBackgroundLifecycle({store,queue,background,powerMonitor,getCodexService,changed:refresh});let reviewing=false;const reviews=new Map();
 bind('lifecycleStatus',(_,...args)=>{if(args.length!==1)throw fail('INVALID_LIFECYCLE_REQUEST');selected(args[0]);return {...service.status(args[0]),loginItem:app.getLoginItemSettings(),loginItemMutable:app.isPackaged&&process.platform==='darwin'}});
 bind('lifecycleConfigure',async(e,...args)=>{
  if(args.length!==2)throw fail('INVALID_LIFECYCLE_REQUEST');const [project,r]=args;selected(project);
  if(!r||Object.keys(r).sort().join()!=='definitionRevision,enabled,id,sourceId'||typeof r.enabled!=='boolean')throw fail('INVALID_LIFECYCLE_REQUEST');
  if(!r.enabled){reviews.set(r.id,(reviews.get(r.id)??0)+1);service.disable(project,r.id);return {enabled:false}}
  if(reviewing)throw fail('LIFECYCLE_REVIEW_BUSY');reviewing=true;
  try{const revision=(reviews.get(r.id)??0)+1;reviews.set(r.id,revision);const request=Object.freeze({id:r.id,definitionRevision:r.definitionRevision,sourceId:r.sourceId}),preview=service.preview(project,request);
   const scope=preview.recipient?'Только выбранный источник → подписочный Codex.':'Все включённые источники проекта → LM Studio.';
   const answer=await dialog.showMessageBox(windowFor(e),{type:'warning',title:'Фон · явное включение',message:'Включить это расписание в работающем VardoAI?',detail:JSON.stringify(preview,null,2)+'\n30 s timer / resume. '+scope+' Не выдаёт tool-права. Закрытие окна скрывает его; Quit прекращает работу. Не работает при выключенном приложении/Mac. Изменение проекта/источников/прав требует повторного включения.',buttons:['Отмена','Включить'],defaultId:0,cancelId:0});
   if(isQuitting())throw fail('CANCELLED');selected(project);if(reviews.get(request.id)!==revision)throw fail('STALE_LIFECYCLE_REVIEW');if(answer.response!==1)return {enabled:false};service.enable(project,request,preview);return {enabled:true};
  }finally{reviewing=false}
 });
 bind('loginItemConfigure',async(e,...args)=>{
  if(args.length!==1||!args[0]||Object.keys(args[0]).join()!=='openAtLogin'||typeof args[0].openAtLogin!=='boolean')throw fail('INVALID_LOGIN_ITEM_REQUEST');
  if(!app.isPackaged||process.platform!=='darwin')throw fail('PACKAGED_MAC_REQUIRED');if(reviewing)throw fail('LIFECYCLE_REVIEW_BUSY');reviewing=true;
  try{const desired=args[0].openAtLogin,answer=await dialog.showMessageBox(windowFor(e),{type:'warning',title:'Запуск при входе · macOS',message:desired?'Включить Login Item для этого приложения?':'Отключить Login Item этого приложения?',detail:app.getPath('exe')+'\nЭто настройка macOS для текущей учётной записи, не tool-разрешение. Требуется отдельное явное согласие.',buttons:['Отмена','Изменить'],defaultId:0,cancelId:0});
   if(isQuitting())throw fail('CANCELLED');if(answer.response!==1)return {changed:false,actual:app.getLoginItemSettings()};
   app.setLoginItemSettings({openAtLogin:desired});const actual=app.getLoginItemSettings();return {attempted:true,requested:desired,actual,verified:actual.openAtLogin===desired&&(desired?actual.status==='enabled':['not-registered','not-found'].includes(actual.status))};
  }finally{reviewing=false}
 });return service;
}
