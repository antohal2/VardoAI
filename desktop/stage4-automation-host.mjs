import scheduleRoutes from '../core/schedule-rules.cjs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {createOccurrenceScheduler} from '../core/occurrences.mjs';
import {createBackgroundLMExecutor} from '../core/background-lm.mjs';
import {effectivePermission} from '../core/broker.mjs';
import {codexScheduleRoute,createScheduledCodex} from './background-codex.mjs';
import {createScheduleActions} from './schedule-actions.mjs';
const fail=code=>Object.assign(Error(code),{code});
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join()===keys;
const triggers=new Set(['resume','timer_resume']);
const active=new Set(['pending','queued','waiting_approval','running']);

// Additive module-owned tables: no changes to the existing migration ledger.
// Install ONLY after Store's normal migrations. SQLite backup includes these.
export function installStage4AutomationSchema(store){
 store.db.exec(`CREATE TABLE IF NOT EXISTS stage4_automation_scenarios(
 scheduleId TEXT PRIMARY KEY REFERENCES schedules(id),projectId TEXT NOT NULL REFERENCES projects(folder),
 revision INTEGER NOT NULL CHECK(revision>0),payload TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS stage4_automation_events(
 occurrenceId TEXT PRIMARY KEY REFERENCES schedule_occurrences(id),payload TEXT NOT NULL);`);
}

// One occurrence owner per Store: REPLACES create/registerBackgroundLifecycle.
// Clock, timer, events and execute are trusted host dependencies, never IPC.
// resume = catch up this schedule only on an actual host resume event, NOT
// arbitrary workflow code, a synthetic renderer event, or a run for each wake.
export function createStage4Automation({store,queue,background,powerMonitor,getCodexService,changed=()=>{},clock=Date.now,setInterval=globalThis.setInterval,clearInterval=globalThis.clearInterval,execute}){
 installStage4AutomationSchema(store);
 let stopped=false,suspended=false,origin=null,lastEvent=null,lastError=null;
 const db=store.db,actions=createScheduleActions({store});
 const scenario=id=>{const r=db.prepare('select payload from stage4_automation_scenarios where scheduleId=?').get(id);return r?JSON.parse(r.payload):null};
 const binding=id=>{const r=db.prepare('select payload from background_lifecycle_bindings where scheduleId=?').get(id);return r?JSON.parse(r.payload):null};
 function preview(project,r){
  if(!exact(r,'definitionRevision,id,sourceId')||typeof r.id!=='string'||typeof r.sourceId!=='string'||!Number.isSafeInteger(r.definitionRevision))throw fail('INVALID_LIFECYCLE_REQUEST');
  store.requireProject(project);const s=store.schedules(project).find(s=>s.id===r.id),p=store.project(project);
  if(!s||s.definitionRevision!==r.definitionRevision)throw fail('STALE_SCHEDULE_REVISION');
  if(!s.definition.enabled)throw fail('SCHEDULE_DISABLED');
  const recipient=s.definition.connection==='codex:subscription'?codexScheduleRoute(store,s,getCodexService):null;
  store.checkCatalogModel?.(s.projectId,recipient??{model:s.definition.model,origin:'http://127.0.0.1:1234'});
  if(!recipient&&!scheduleRoutes.localTarget(store,project,s.definition))throw fail('SCHEDULE_CONNECTION_REQUIRED');
  if(s.definition.tools.length!==2||s.definition.tools.some(t=>!['files_read','files_create_markdown'].includes(t)))throw fail('SCHEDULE_TOOLS_UNSUPPORTED');
  const source=p.sources.find(s=>s.id===r.sourceId&&s.root===project&&s.enabled&&p.roots.some(root=>root.folder===s.root&&root.enabled));
  if(!source)throw fail('SCHEDULE_SOURCE_REQUIRED');
  const sources=recipient?[{...source}]:p.sources.filter(s=>s.enabled&&p.roots.some(root=>root.folder===s.root&&root.enabled)).map(s=>({...s}));
  for(const s of sources)if(effectivePermission({projectId:project,tool:'files_read',resource:path.join(s.root,s.file),policy:store.policy(project)})==='deny')throw fail('POLICY_DENIED');
  return {version:1,...(recipient?{recipient}:{}),projectId:project,scheduleId:s.id,definitionRevision:s.definitionRevision,sourceId:source.id,sourcePath:source.file,model:s.definition.model,epochs:{...store.epochs(project)},sources,roots:p.roots.filter(r=>r.enabled).map(r=>({...r}))};
 }
 function validate(s){
  if(stopped||suspended)throw fail('LIFECYCLE_INACTIVE');
  const b=binding(s?.id),sc=scenario(s?.id);if(!b||sc&&!sc.enabled)throw fail('BACKGROUND_NOT_ENABLED');
  const fresh=preview(b.projectId,{id:s.id,definitionRevision:b.definitionRevision,sourceId:b.sourceId});
  if(fresh.recipient){if(!b.activationId)throw fail('STALE_LIFECYCLE_BINDING');fresh.activationId=b.activationId}
  if(!isDeepStrictEqual(b,fresh)||sc&&(sc.definitionRevision!==s.definitionRevision||sc.sourceId!==b.sourceId))throw fail('STALE_LIFECYCLE_BINDING');
  return b;
 }
 const eligible=s=>{try{validate(s);return (scenario(s.id)?.trigger??'timer_resume')!=='resume'||origin==='resume'}catch{return false}};
 const lm=execute??createBackgroundLMExecutor({store,background,sourceFor:s=>validate(s).sourcePath,bindRead:false});
 const subscription=createScheduledCodex({store,background,validate,getService:getCodexService});
 function dispatch(c){
  validate(c.schedule);
  const saved=scenario(c.schedule.id),revision=saved?.scenarioRevision??null;
  const beforeDispatch=()=>{const result=c.beforeDispatch();validate(c.schedule);if((scenario(c.schedule.id)?.scenarioRevision??null)!==revision)throw fail('STALE_SCENARIO_REVISION');return result};
  beforeDispatch();
  if(!c.readConsent)store.record(c.occurrence.runId,'automation:scenario',JSON.stringify({scheduleId:c.schedule.id,scenarioRevision:revision,trigger:saved?.trigger??'timer_resume',sourceId:validate(c.schedule).sourceId}));
  switch(c.schedule.definition.connection){case 'lmstudio:project':case 'lmstudio':return lm({...c,beforeDispatch});case 'codex:subscription':return subscription({...c,beforeDispatch});default:throw fail('SCHEDULE_CONNECTION_REQUIRED')}
 }
 background.setCodexBinding?.(validate);background.setReadExecutor?.(dispatch);
 const scheduler=createOccurrenceScheduler({store,queue,clock,eligibleSchedule:eligible,authorize:()=> 'allow',validate:({schedule})=>{validate(schedule)},execute:dispatch});
 function tick(kind){
  if(stopped||suspended)return;
  origin=kind;lastEvent={origin:kind,at:clock()};
  try{
   const before=new Set(db.prepare('select id from schedule_occurrences').all().map(r=>r.id));
   scheduler.tick();
   // Only slots created by THIS event get provenance. Never backfill legacy
   // history with an event that did not create it.
   store.transaction(()=>{for(const r of db.prepare('select id,scheduleId from schedule_occurrences').all()){
    if(before.has(r.id))continue;
    const sc=scenario(r.scheduleId);db.prepare('insert into stage4_automation_events values(?,?)').run(r.id,JSON.stringify({...lastEvent,scenarioRevision:sc?.scenarioRevision??null,trigger:sc?.trigger??'timer_resume'}));
   }});lastError=null;
  }catch(e){lastError=e.code??e.message}finally{origin=null;changed()}
 }
 const resume=()=>{suspended=false;tick('resume')},suspend=()=>{suspended=true;lastEvent={origin:'suspend',at:clock()};changed()};
 powerMonitor.on('resume',resume);powerMonitor.on('suspend',suspend);
 const timer=setInterval(()=>tick('timer'),30000);timer.unref?.();
 function cancelSchedule(project,id){
  for(const r of scheduler.occurrences(project,id).filter(r=>active.has(r.state))){
   if(r.runId)background.cancelWaiting?.(project,r.runId);
   const fresh=scheduler.occurrences(project,id).find(x=>x.id===r.id);
   if(active.has(fresh.state))scheduler.cancel(project,r.id);
  }
 }
 function request(project,r){
  store.requireProject(project);
  if(!exact(r,'definitionRevision,enabled,id,scenarioRevision,sourceId,trigger')||typeof r.id!=='string'||typeof r.enabled!=='boolean'||typeof r.sourceId!=='string'||!triggers.has(r.trigger)||!Number.isSafeInteger(r.definitionRevision)||r.definitionRevision<1||r.scenarioRevision!==null&&(!Number.isSafeInteger(r.scenarioRevision)||r.scenarioRevision<1))throw fail('INVALID_AUTOMATION_REQUEST');
  if(stopped)throw fail('LIFECYCLE_INACTIVE');
  const s=store.schedules(project).find(s=>s.id===r.id);if(!s||s.definitionRevision!==r.definitionRevision)throw fail('STALE_SCHEDULE_REVISION');
  const prev=scenario(r.id);if((prev?.scenarioRevision??null)!==r.scenarioRevision)throw fail('STALE_SCENARIO_REVISION');
  return r.enabled?preview(project,{id:r.id,definitionRevision:r.definitionRevision,sourceId:r.sourceId}):null;
 }
 function configure(project,r,expected){
  const b=request(project,r);if(expected!==undefined&&!isDeepStrictEqual(b,expected))throw fail('STALE_LIFECYCLE_BINDING');
  const sc={projectId:project,scheduleId:r.id,definitionRevision:r.definitionRevision,scenarioRevision:(r.scenarioRevision??0)+1,sourceId:r.sourceId,trigger:r.trigger,enabled:r.enabled};
  if(b?.recipient)b.activationId=randomUUID();
  store.transaction(()=>{
   db.prepare('insert into stage4_automation_scenarios values(?,?,?,?) on conflict(scheduleId) do update set revision=excluded.revision,payload=excluded.payload').run(r.id,project,sc.scenarioRevision,JSON.stringify(sc));
   if(b)db.prepare('insert into background_lifecycle_bindings values(?,?,?) on conflict(scheduleId) do update set projectId=excluded.projectId,payload=excluded.payload').run(r.id,project,JSON.stringify(b));
   else db.prepare('delete from background_lifecycle_bindings where scheduleId=? and projectId=?').run(r.id,project);
  });
  // Reconfiguration is not permission to continue an old exact checkpoint.
  cancelSchedule(project,r.id);changed();return sc;
 }
 function status(project){
  store.requireProject(project);
  return {intervalMs:30000,suspended,stopped,lastEvent,lastError,
   bindings:db.prepare('select payload from background_lifecycle_bindings where projectId=? order by scheduleId').all(project).map(r=>{const b=JSON.parse(r.payload);let valid=false;try{validate(store.schedules(project).find(s=>s.id===b.scheduleId));valid=true}catch{}return {...b,eligible:valid}}),
   scenarios:store.schedules(project).map(s=>{const sc=scenario(s.id),b=binding(s.id);let valid=false,reason='';try{validate(s);valid=true}catch(e){reason=e.code??e.message}return {...(sc??{projectId:project,scheduleId:s.id,definitionRevision:s.definitionRevision,scenarioRevision:null,sourceId:b?.sourceId??'',trigger:'timer_resume',enabled:!!b}),eligible:valid,reason}})};
 }
 const api={preview,configure,check:request,status,
  history(project){return actions.history(project).map(r=>{const e=db.prepare('select payload from stage4_automation_events where occurrenceId=?').get(r.id);return {...r,reason:r.reason||(r.state==='skipped_expired'?'DEADLINE_EXPIRED':r.state==='coalesced'?'NEWER_DUE':''),event:e?JSON.parse(e.payload):null}})},
  enable(project,r,expected){const b=preview(project,r);if(expected&&!isDeepStrictEqual(b,expected))throw fail('STALE_LIFECYCLE_BINDING');const sc=scenario(r.id);configure(project,{...r,scenarioRevision:sc?.scenarioRevision??null,trigger:sc?.trigger??'timer_resume',enabled:true},b);return binding(r.id)},
  disable(project,id){store.requireProject(project);const s=store.schedules(project).find(s=>s.id===id);if(!s)throw fail('STALE_SCHEDULE_REVISION');const sc=scenario(id);return configure(project,{id,definitionRevision:s.definitionRevision,scenarioRevision:sc?.scenarioRevision??null,sourceId:sc?.sourceId??binding(id)?.sourceId??'',trigger:sc?.trigger??'timer_resume',enabled:false})},
  cancelRun(project,runId){const r=scheduler.occurrences(project).find(r=>r.runId===runId&&active.has(r.state));if(!r)return false;background.cancelWaiting?.(project,runId);if(active.has(scheduler.occurrences(project,r.scheduleId).find(x=>x.id===r.id).state))scheduler.cancel(project,r.id);changed();return true},
  settled:()=>scheduler.settled(),
  async stop(){if(stopped)return;stopped=true;clearInterval(timer);powerMonitor.removeListener('resume',resume);powerMonitor.removeListener('suspend',suspend);await scheduler.stop()}
 };
 return Object.freeze(api);
}

// main.bind MUST validate sender; selected MUST verify the active project.
// No IPC event/tick, clock, executor, approval boolean, endpoint or arbitrary code.
// Drop-in replacement for registerBackgroundLifecycle at the existing call site.
export function registerStage4Automation(options){
 const {bind,store,selected,refresh,dialog,windowFor,app,isQuitting=()=>false}=options;
 const service=createStage4Automation({...options,changed:refresh});let reviewing=false;const reviews=new Map();
 bind('automationStatus',(_,...args)=>{if(args.length!==1)throw fail('INVALID_AUTOMATION_REQUEST');selected(args[0]);return service.status(args[0])});
 bind('automationHistory',(_,...args)=>{if(args.length!==1)throw fail('INVALID_AUTOMATION_REQUEST');selected(args[0]);return service.history(args[0])});
 async function configure(e,project,r){
  selected(project);const preview=service.check(project,r),generation=(reviews.get(r.id)??0)+1;reviews.set(r.id,generation);
  if(!r.enabled)return service.configure(project,r,preview);
  if(reviewing)throw fail('LIFECYCLE_REVIEW_BUSY');reviewing=true;
  try{
   const answer=await dialog.showMessageBox(windowFor(e),{type:'warning',title:'Автоматизация · явное включение',message:'Включить ограниченный сценарий?',detail:JSON.stringify({trigger:r.trigger,definition:store.schedules(project).find(s=>s.id===r.id).definition,scope:preview},null,2)+'\nТолько при работающем VardoAI. resume — проверка наступившего срока при пробуждении; timer_resume — также каждые 30 s. Не создаёт запуск на каждое пробуждение. LM Studio получает все включённые источники, Codex — выбранный. Tool-права и Login Item выдаются отдельно.',buttons:['Отмена','Включить'],defaultId:0,cancelId:0});
   if(isQuitting())throw fail('CANCELLED');selected(project);if(reviews.get(r.id)!==generation)throw fail('STALE_LIFECYCLE_REVIEW');if(answer.response!==1)return {enabled:false,cancelled:true};return service.configure(project,r,preview);
  }finally{reviewing=false}
 }
 bind('automationConfigure',(e,...args)=>{if(args.length!==2)throw fail('INVALID_AUTOMATION_REQUEST');return configure(e,...args)});
 // Existing schedule/background settings remain operational; single scheduler.
 bind('lifecycleStatus',(_,...args)=>{if(args.length!==1)throw fail('INVALID_LIFECYCLE_REQUEST');selected(args[0]);return {...service.status(args[0]),loginItem:app.getLoginItemSettings(),loginItemMutable:app.isPackaged&&process.platform==='darwin'}});
 bind('lifecycleConfigure',(e,...args)=>{if(args.length!==2||!exact(args[1],'definitionRevision,enabled,id,sourceId')||typeof args[1].enabled!=='boolean')throw fail('INVALID_LIFECYCLE_REQUEST');const [project,r]=args;selected(project);const sc=service.status(project).scenarios.find(s=>s.scheduleId===r.id);return configure(e,project,{...r,scenarioRevision:sc?.scenarioRevision??null,trigger:sc?.trigger??'timer_resume'})});
 bind('loginItemConfigure',async(e,...args)=>{
  if(args.length!==1||!exact(args[0],'openAtLogin')||typeof args[0].openAtLogin!=='boolean')throw fail('INVALID_LOGIN_ITEM_REQUEST');
  if(!app.isPackaged||process.platform!=='darwin')throw fail('PACKAGED_MAC_REQUIRED');if(reviewing)throw fail('LIFECYCLE_REVIEW_BUSY');reviewing=true;
  try{const desired=args[0].openAtLogin,answer=await dialog.showMessageBox(windowFor(e),{type:'warning',title:'Запуск при входе · macOS',message:desired?'Включить Login Item?':'Отключить Login Item?',detail:app.getPath('exe')+'\nОтдельная настройка macOS; не tool-разрешение.',buttons:['Отмена','Изменить'],defaultId:0,cancelId:0});if(isQuitting())throw fail('CANCELLED');if(answer.response!==1)return {changed:false,actual:app.getLoginItemSettings()};app.setLoginItemSettings({openAtLogin:desired});const actual=app.getLoginItemSettings();return {attempted:true,requested:desired,actual,verified:actual.openAtLogin===desired&&(desired?actual.status==='enabled':['not-registered','not-found'].includes(actual.status))}}finally{reviewing=false}
 });
 return service;
}
