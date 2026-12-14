// Sender authentication is provided by main.bind; selected() alone captures an ALS scope,
// so also verify the live project and selection generation across every asynchronous review.
import path from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {createStage4Connections} from './stage4-connections-host.mjs';
import {createStage4Documents,registerStage4Documents} from './stage4-documents.mjs';
import {createStage4KnowledgeHost} from './stage4-knowledge-host.mjs';
import {createStage4Improve,registerStage4Improve} from './stage4-improve-host.mjs';
import {createStage4Extensions,registerStage4Extensions} from './stage4-extensions-host.mjs';
import {createStage4Memory,validateMemoryHubRequest} from './stage4-memory-host.mjs';
import {createRecoveryHost} from './stage4-recovery-host.mjs';
import admission from './stage4-admission.cjs';
import policy from '../core/policy.cjs';
import {createToolBroker} from '../core/broker.mjs';
import {createFilesService} from '../core/files.mjs';
import {makeRun} from '../core/contracts.mjs';
const fail=code=>Object.assign(Error(code),{code});
export function registerHubs({settingsSender=()=>false,store,scheduler,bind,selected,refresh,isQuitting,review,windowFor,main,userData,mcp,skills,installer,artifactsFor,privacy,getCodexStatus,observeCatalogue=()=>false,onManagedCommitted,aiObservations}){
 const project=()=>store.db.prepare('select folder from selection where id=1').get()?.folder??null;
 const live=p=>{selected(p);if(project()!==p||isQuitting())throw fail('STALE_PROJECT')};
 let owner=project(),epochKey=owner?JSON.stringify(store.epochs(owner)):null,generation=0,route=false,routeRevision=0;
 const documents=createStage4Documents({store,onManagedCommitted}),improve=createStage4Improve({store,currentProject:project,changed:refresh});
 registerStage4Improve({bind,service:improve,currentProject:project,selected:live});
 registerStage4Extensions({bind,selected:live,service:createStage4Extensions({store,installer,managedRoot:path.join(userData,'managed-modules'),skills,mcp,currentProject:project,isQuitting})});
 const connections=createStage4Connections({store,selectedProject:project,scopeVersion:()=>generation,guard:(p,r)=>privacy.guard(p,r),getCodexStatus:()=>getCodexStatus(),review:(e,v)=>review(windowFor(e),'Маршрут AI',JSON.stringify(v,null,2)),changed:refresh,aiObservations});
 bind('connectionsHub',async(e,...a)=>{if(e.sender!==main.webContents&&!settingsSender(e)||a.length!==1)throw fail('INVALID_INPUT');const r=await connections.request(e,a[0]);if(a[0].operation==='probe'&&observeCatalogue(r))refresh();return r});
 const consent=(e,preview,signal)=>review(windowFor(e),preview.kind==='ManagedDocumentAction'&&preview.operation==='save'?'Применить редакцию':preview.kind==='ManagedDocumentAction'&&['createManaged','importManaged'].includes(preview.operation)?'Создать управляемый документ':'Точное действие Core',JSON.stringify(preview,null,2),signal);
 const knowledge=createStage4KnowledgeHost({store,scheduler,bind,selected:live,approve:consent,refresh,isQuitting});
 async function localRun(e,p,label,lock,use){
  live(p);const ticket=generation,id=store.begin(label,'Core local','',p),ac=new AbortController();scheduler.activate({id,ac});
  const fresh=()=>{scheduler.fresh();live(p);if(ticket!==generation)throw fail('STALE_PROJECT')};
  try{await scheduler.start([{key:lock+':'+p,mode:'exclusive'}]);fresh();
   const snapshot=makeRun({runId:id,projectId:p,model:'Core local',connectionId:'files',...scheduler.epochs()});const journal=m=>store.record(id,'v1:'+m.kind,JSON.stringify(m));journal(snapshot);
   const approve=async preview=>{fresh();const answer=await consent(e,preview,ac.signal);fresh();return answer===true};
   const broker=createToolBroker({snapshot,signal:ac.signal,currentEpochs:()=>{fresh();return store.epochs(p)},policy:()=>store.policy(p),journal,approve});
   const files=createFilesService({broker,projectId:p,projectContext:()=>store.project(p),currentEpochs:()=>store.epochs(p),signal:ac.signal});
   const result=await use({files,artifacts:artifactsFor(p),runId:id,fresh,approve,current:q=>!ac.signal.aborted&&!isQuitting()&&project()===p&&p===q&&ticket===generation&&scheduler.current()?.id===id});
   store.update(id,result?.ok===false?'Отклонено':'Завершено',result?.code??label);return result;
  }catch(error){store.update(id,error.code==='WRITE_UNKNOWN'?'Нужна проверка результата':'Отклонено',error.code??'LOCAL_FAILED');throw error}finally{scheduler.finish();refresh()}
 }
 registerStage4Documents({bind,selected:live,currentProject:project,service:documents,refresh,run:(e,p,r,use)=>localRun(e,p,'Документы · '+r.operation,'documents',use)});
 bind('memoryHub',async(e,...args)=>{try{if(args.length!==1)throw fail('INVALID_INPUT');const r=validateMemoryHubRequest(args[0]),p=project();live(p);if(r.projectId!==p||!isDeepStrictEqual(r.epochs,{...store.epochs(p)}))throw fail('STALE_SCOPE');return await localRun(e,p,'Память · '+r.operation,'memory',async io=>{const service=createStage4Memory({...io,store,readSource:(_p,s)=>io.files.execute({operation:'read_text',rootId:s.root,path:s.file}),mcpEvidenceState:(p,c)=>mcp.list(p).find(x=>x.id===c)});const result=await service.execute(p,r);store.record(io.runId,'memory:Result',JSON.stringify({operation:r.operation,action:r.request?.operation,id:result?.result?.id,revision:result?.result?.revision,invalidatedSummaries:result?.invalidatedSummaries,count:result?.records?.length,skipped:result?.result?.status==='skipped'}));return {ok:true,result,project:p,epochs:store.epochs(p)}})}catch(error){return {ok:false,code:error.code??'MEMORY_HUB_FAILED'}}});
 bind('securityPause',async(e,...args)=>{const [r]=args,s=admission.admission(store);if(e.sender!==main.webContents&&!settingsSender(e)||args.length!==1||!r||Object.keys(r).sort().join()!=='paused,revision'||typeof r.paused!=='boolean'||r.revision!==s.revision)throw fail('STALE_ADMISSION');if(!r.paused&&s.paused&&!await review(e.sender===main.webContents?main:windowFor(e),'Возобновить приём новых поручений?','Все проекты. Права не меняются; расписания обрабатываются по своим правилам.'))return admission.admission(store);if(isQuitting())throw fail('CANCELLED');const out=admission.changeAdmission(store,r);refresh();return out});
 const scope=()=>{if(!route||isQuitting()||main.isDestroyed())throw fail('STALE_SCOPE');const p=project();return JSON.stringify([p,p?store.epochs(p):null,generation,routeRevision])};
 const recovery=createRecoveryHost({store,directory:path.join(userData,'stage4-recovery'),scope,confirm:r=>review(main,'Резервная копия и восстановление','Локальная незашифрованная копия БД всех проектов, истории и прав; без внешних файлов и Keychain. При восстановлении меняется только лимит истории; сначала создаётся обратная копия.\n'+JSON.stringify(r,null,2))});
 const leave=()=>{route=false;routeRevision++;recovery.invalidate()};main.on('hide',leave);main.webContents.on('did-start-loading',leave);
 bind('recoveryRoute',(e,...args)=>{if(e.sender!==main.webContents||args.length!==1||typeof args[0]!=='boolean')throw fail('INVALID_ROUTE');leave();route=args[0];return route});
 bind('recovery',async(e,...args)=>{if(e.sender!==main.webContents||args.length!==1)throw fail('INVALID_REQUEST');scope();const result=await recovery.handle(args[0]);if(result.status==='applied')refresh();return result});
 function reconcile(){const p=project(),epoch=p?JSON.stringify(store.epochs(p)):null;if(p===owner&&epoch===epochKey)return;const old=owner,switched=p!==old;owner=p;epochKey=epoch;generation++;if(switched)leave();else recovery.invalidate();for(const id of new Set([old,p].filter(Boolean))){knowledge.invalidate(id,switched?'PROJECT_CHANGED':'SCOPE_CHANGED');improve.invalidate(id)}}
 function extra(s){const p=s.folder,dialog=s.dialogState?.activeDialogId;return {connectionsHub:p?connections.snapshot(p):null,securityGate:admission.admission(store),securitySources:(s.project?.sources??[]).map(x=>({sourceId:x.id,file:x.file,tool:'files_read',decision:x.enabled&&s.project.roots.some(r=>r.folder===x.root&&r.enabled)?policy.effectivePermission({projectId:p,tool:'files_read',resource:path.join(x.root,x.file),policy:store.policy(p)}):'deny'})),stage4Documents:p?documents.list(p):[],knowledgeDraft:dialog?{attachments:knowledge.draft(p,dialog).attachments.map(({text,rootId,projectId,...ref})=>ref)}:{attachments:[]}}}
 return {knowledge,connections,reconcile,extra,generation:()=>generation,stop(){leave();knowledge.stop();improve.stop()}};
}
