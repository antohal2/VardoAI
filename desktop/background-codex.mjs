import path from 'node:path';
import route from './codex-route.cjs';
import {makeRun} from '../core/contracts.mjs';
import {createToolBroker,effectivePermission} from '../core/broker.mjs';
import {selectedCodexSource} from '../core/codex-selected-source.mjs';
import {registerScheduledArtifact} from '../core/background-approval.mjs';
const fail=code=>Object.assign(Error(code),{code});

// Connection settings and executable presence are not authentication. Never
// start the host here: only the already authenticated, app-owned instance runs.
export function codexScheduleRoute(store,schedule,getService){
 const d=schedule.definition;
 if(d.connection!==route.origin||!route.valid(d.model))throw fail('SCHEDULE_CONNECTION_REQUIRED');
 const connection=store.dialogState(schedule.projectId).connections.find(c=>route.isCodex(c)&&c.model===d.model);
 if(!connection)throw fail('SCHEDULE_CONNECTION_REQUIRED');
 store.checkCatalogModel?.(schedule.projectId,connection);
 const host=getService?.();if(host?.isAuthenticated?.()!==true)throw fail('CODEX_AUTH_REQUIRED');
 return {connectionId:connection.connectionId,origin:route.origin,model:d.model};
}
export function createScheduledCodex({store,background,validate,getService}){
 return async context=>{
  const {schedule,occurrence,signal,readConsent}=context,project=occurrence.projectId,id=occurrence.runId;
  const binding=validate(schedule),file=binding.sourcePath,resource=path.join(project,file);
  function fresh(){context.beforeDispatch();const current=validate(schedule);if(current.activationId!==binding.activationId)throw fail('STALE_LIFECYCLE_BINDING');return store.epochs(project)}
  fresh();if(context.sourcePath!==undefined&&context.sourcePath!==file)throw fail('SCHEDULE_SOURCE_CHANGED');
  const permission=()=>effectivePermission({projectId:project,resource,tool:'files_read',policy:store.policy(project)});
  if(permission()==='deny')throw fail('POLICY_DENIED');
  if(!readConsent&&permission()==='ask')return {outcome:'waiting_approval',checkpointId:background.prepareRead({occurrenceId:occurrence.id,sourcePath:file}).id};
  const journal=m=>store.record(id,'background-v1:'+m.kind,JSON.stringify(m));
  const snapshot=makeRun({runId:id,projectId:project,model:schedule.definition.model,connectionId:'codex-subscription',...context.epochs});journal(snapshot);
  let revision,checkpoint;
  const broker=createToolBroker({snapshot,signal,currentEpochs:fresh,policy:()=>store.policy(project),journal,approve:preview=>{
   fresh();if(preview.tool==='files_read')return preview.resource===resource&&readConsent?.sources.length===1&&readConsent.sources[0].sourceId===binding.sourceId;
   if(preview.tool!=='files_create_markdown'||!revision)throw fail('BACKGROUND_TOOL_UNSUPPORTED');
   checkpoint=background.prepare({occurrenceId:occurrence.id,name:preview.name,markdown:preview.markdown,sources:[{rootId:project,path:file,sha256:revision}],readConsent});throw fail('BACKGROUND_CHECKPOINT_PARKED');
  }});
  try{
   const source=selectedCodexSource({snapshot,file,signal,broker,journal,projectContext:()=>store.project(project)});
   const lease={fresh:source.fresh,reply:(frame,deliver)=>source.reply(frame,r=>{fresh();revision=r.result.sha256;deliver(r)})};
   const host=getService(project);fresh();const answer=await host.run({model:schedule.definition.model,signal,lease,prompt:schedule.definition.prompt,observe:(name,value)=>store.record(id,'background-codex:'+name,JSON.stringify(value))});
   fresh();journal(broker.event('provider_completed'));const out=await source.save(answer);registerScheduledArtifact(store,occurrence,out,out.document.lineage);return {outcome:'succeeded',result:out.path};
  }catch(error){broker.cancelPending(error);if(error.code==='BACKGROUND_CHECKPOINT_PARKED'&&checkpoint)return {outcome:'waiting_approval',checkpointId:checkpoint.id};if(error.code==='POLICY_DENIED')return {outcome:'failed',result:error.code};throw error}
 };
}
