import scheduleRoutes from '../core/schedule-rules.cjs';
import {withLocalLMRoute as pinnedLM} from '../core/lmstudio.mjs';
import path from 'node:path';
import {run} from './run.mjs';
import {scopedFiles} from './files.mjs';
import {effectivePermission} from './broker.mjs';
import {withoutLocalLMRoute} from './lmstudio.mjs';
import {registerScheduledArtifact} from './background-approval.mjs';
const fail=code=>Object.assign(Error(code),{code});
// Closed UTF-8 -> LM Studio -> new Markdown adapter. Input consent binds every
// enabled source's metadata to this occurrence, model, epochs and deadline.
// No promise/grant/provider state is retained across the durable input ask.
export function createBackgroundLMExecutor({store,background,sourceFor,modelFor=s=>s.definition.model,bindRead=true}){
 const execute=async context=>withoutLocalLMRoute(async()=>{
  const {schedule,occurrence,signal,beforeDispatch,readConsent}=context,project=occurrence.projectId,file=sourceFor(schedule),p=store.project(project);
  if(context.sourcePath!==undefined&&context.sourcePath!==file)throw fail('SCHEDULE_SOURCE_CHANGED');
  if(!scheduleRoutes.localTarget(store,project,schedule.definition))throw fail('SCHEDULE_CONNECTION_REQUIRED');
  if(schedule.definition.tools.length!==2||schedule.definition.tools.some(t=>!['files_read','files_create_markdown'].includes(t)))throw fail('SCHEDULE_TOOLS_UNSUPPORTED');
  beforeDispatch();
  const enabled=p.sources.filter(s=>s.enabled&&p.roots.some(r=>r.folder===s.root&&r.enabled));
  if(!enabled.some(s=>s.root===project&&s.file===file))throw fail('SCHEDULE_SOURCE_REQUIRED');
  const decision=s=>effectivePermission({projectId:project,tool:'files_read',resource:path.join(s.root,s.file),policy:store.policy(project)});
  if(enabled.some(s=>decision(s)==='deny'))return {outcome:'failed',result:'POLICY_DENIED'};
  if(!readConsent&&enabled.some(s=>decision(s)==='ask')){
   const checkpoint=background.prepareRead({occurrenceId:occurrence.id,sourcePath:file});
   return {outcome:'waiting_approval',checkpointId:checkpoint.id};
  }
  const sourceMetadata=readConsent?(root,file)=>{
   beforeDispatch();const pin=readConsent.sources.find(s=>s.rootId===root&&s.path===file);if(!pin)throw fail('INPUT_CONSENT_SCOPE_MISMATCH');return pin.metadata;
  }:undefined;
  const sources=enabled.map(s=>{
   beforeDispatch();const pin=sourceMetadata?.(s.root,s.file);
   if(decision(s)!=='allow'&&!pin)throw fail('BACKGROUND_READ_APPROVAL_REQUIRED');
   const snapshot=scopedFiles(s.root,s.file).read(signal,true,pin);return {rootId:s.root,path:s.file,sha256:snapshot.sha256};
  });
  beforeDispatch();let checkpoint,lineage;
  try{
   const executeRun=()=>run({folder:project,file,prompt:schedule.definition.prompt,model:modelFor(schedule),runId:occurrence.runId,signal,sourceMetadata,initialEpochs:context.epochs,currentEpochs:()=>{beforeDispatch();return store.epochs(project)},projectContext:()=>scheduleRoutes.localProject(store,project,schedule.definition),policy:()=>store.policy(project),onContract:m=>store.record(occurrence.runId,'v1:'+m.kind,JSON.stringify(m)),onEvent:e=>{if(e.type==='context_assembled')lineage=e.lineage.map(s=>({sourceId:s.sourceId,rootId:s.root,path:s.path,revision:s.sha256}));store.record(occurrence.runId,'background-lm:'+e.type,JSON.stringify(e))},approve:preview=>{
    if(preview.tool==='files_read'){
     beforeDispatch();if(!readConsent?.sources.some(s=>path.join(s.rootId,s.path)===preview.resource))throw fail('INPUT_CONSENT_SCOPE_MISMATCH');return true;
    }
    if(preview.tool!=='files_create_markdown')throw fail('BACKGROUND_TOOL_UNSUPPORTED');
    if(!lineage||lineage.length!==sources.length||sources.some(s=>!lineage.some(l=>l.rootId===s.rootId&&l.path===s.path&&l.revision===s.sha256)))throw fail('STALE_SOURCE');
    checkpoint=background.prepare({occurrenceId:occurrence.id,name:preview.name,markdown:preview.markdown,sources,readConsent});throw fail('BACKGROUND_CHECKPOINT_PARKED');
   }});
   const target=scheduleRoutes.localTarget(store,project,schedule.definition);
   if(!target)throw fail('SCHEDULE_CONNECTION_REQUIRED');
   const result=await (target.connectionId?pinnedLM(target,executeRun):executeRun());
   registerScheduledArtifact(store,occurrence,result,lineage);return {outcome:'succeeded',result:result.path};
  }catch(e){
   if(e.code==='BACKGROUND_CHECKPOINT_PARKED'&&checkpoint)return {outcome:'waiting_approval',checkpointId:checkpoint.id};
   if(e.code==='POLICY_DENIED')return {outcome:'failed',result:e.code};
   throw e;
  }
 });
 if(bindRead)background.setReadExecutor?.(execute);return execute;
}
