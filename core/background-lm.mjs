import path from 'node:path';
import {run} from './run.mjs';
import {scopedFiles} from './files.mjs';
import {effectivePermission} from './broker.mjs';
const fail=code=>Object.assign(Error(code),{code});
// Explicitly invoked by a trusted occurrence host. Construction never ticks,
// starts schedules, enables login items or touches the machine clock.
// This slice supports enabled UTF-8 project sources and a new Markdown result.
// ask on input reads is a separate, unimplemented background continuation.
export function createBackgroundLMExecutor({store,background,sourceFor,modelFor=s=>s.definition.model}){
 return async context=>{
  const {schedule,occurrence,signal,beforeDispatch}=context,project=occurrence.projectId,file=sourceFor(schedule),p=store.project(project);
  if(schedule.definition.connection!=='lmstudio'||p.connection?.id!==schedule.definition.model)throw fail('SCHEDULE_CONNECTION_REQUIRED');
  if(schedule.definition.tools.some(t=>!['files_read','files_create_markdown'].includes(t)))throw fail('SCHEDULE_TOOLS_UNSUPPORTED');
  beforeDispatch();
  const sources=p.sources.filter(s=>s.enabled&&p.roots.some(r=>r.folder===s.root&&r.enabled)).map(s=>{
   if(effectivePermission({projectId:project,tool:'files_read',resource:path.join(s.root,s.file),policy:store.policy(project)})!=='allow')throw fail('BACKGROUND_READ_APPROVAL_REQUIRED');
   const snapshot=scopedFiles(s.root,s.file).read(signal,true);return {rootId:s.root,path:s.file,sha256:snapshot.sha256};
  });
  if(!sources.some(s=>s.rootId===project&&s.path===file))throw fail('SCHEDULE_SOURCE_REQUIRED');
  beforeDispatch();let checkpoint;
  try{
   const result=await run({folder:project,file,prompt:schedule.definition.prompt,model:modelFor(schedule),runId:occurrence.runId,signal,initialEpochs:context.epochs,currentEpochs:()=>{beforeDispatch();return store.epochs(project)},projectContext:()=>store.project(project),policy:()=>store.policy(project),onContract:m=>store.record(occurrence.runId,'v1:'+m.kind,JSON.stringify(m)),onEvent:e=>store.record(occurrence.runId,'background-lm:'+e.type,JSON.stringify(e)),approve:preview=>{
    if(preview.tool!=='files_create_markdown')throw fail('BACKGROUND_READ_APPROVAL_REQUIRED');
    checkpoint=background.prepare({occurrenceId:occurrence.id,name:preview.name,markdown:preview.markdown,sources});throw fail('BACKGROUND_CHECKPOINT_PARKED');
   }});
   return {outcome:'succeeded',result:result.path};
  }catch(e){
   if(e.code==='BACKGROUND_CHECKPOINT_PARKED'&&checkpoint)return {outcome:'waiting_approval',checkpointId:checkpoint.id};
   // This closed adapter has no modifying operation before its final Markdown
   // broker. A policy denial is a known non-dispatch, not an ambiguous effect.
   // The occurrence owner independently lets any durable unknown receipt win.
   if(e.code==='POLICY_DENIED')return {outcome:'failed',result:e.code};
   throw e;
  }
 };
}
