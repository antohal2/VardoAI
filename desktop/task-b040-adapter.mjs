import {isDeepStrictEqual} from 'node:util';
import {createBackgroundApproval} from '../core/background-approval.mjs';
import {createBackgroundLMExecutor} from '../core/background-lm.mjs';
import {createScheduledCodex} from './background-codex.mjs';
import codex from './codex-route.cjs';
import {assertManagedEventAttempt} from './managed-events.mjs';
const fail=code=>Object.assign(Error(code),{code});
// Trusted, per-attempt compatibility adapter for the unchanged B040 engines.
// This is NOT a schedule: timer definitions, cursors, occurrences, lifecycle
// activation and global background checkpoints never enter this namespace.
// No SQL, executor, route override, clock or prepare() crosses renderer IPC.
export function createTaskExecution({store,attempt,queue,clock,changed,getCodexService}){
 const {runId,projectId}=attempt,s=attempt.snapshot,isCodex=codex.isCodex(s.route);
 const schedule={id:runId,projectId,definitionRevision:s.taskRevision,definition:{enabled:true,connection:isCodex?codex.origin:'lmstudio',model:s.route.model,prompt:s.prompt,tools:['files_read','files_create_markdown']}};
 const binding={activationId:runId,sourceId:s.sourceIds[0],sourcePath:s.sources[0].file,recipient:s.route};
 const replacements={background_approvals:'task_checkpoints',schedule_occurrences:'task_dispatches',background_lifecycle_bindings:'task_route_bindings'};
 // Only internal, static B040 SQL is translated. Restrict every checkpoint
 // SELECT to this attempt, including the engine's startup recovery scan.
 const db={prepare(sql){
  sql=sql.replace(/\b(background_approvals|schedule_occurrences|background_lifecycle_bindings)\b/g,n=>replacements[n]);
  const scoped=/^select\b/i.test(sql)&&/\bfrom task_checkpoints\b/i.test(sql);
  if(scoped){const alias=/\bfrom task_checkpoints a\b/i.test(sql)?'a':'task_checkpoints';sql+=(/\bwhere\b/i.test(sql)?' AND ':' WHERE ')+alias+'.occurrenceId=?'}
  const statement=store.db.prepare(sql);
  return Object.fromEntries(['get','all','run'].map(method=>[method,(...args)=>statement[method](...args,...(scoped?[runId]:[]))]));
 }};
 function routeFresh(){
  assertManagedEventAttempt(store,attempt,clock);
  store.checkCatalogModel?.(projectId,s.route);
  const live=store.dialogState(projectId).connections.find(c=>c.connectionId===s.route.connectionId);
  if(!live||!isDeepStrictEqual({...live},s.route))throw fail('TASK_ROUTE_CHANGED');
 }
 const facade={db,
  requireProject:p=>{if(p!==projectId)throw fail('TASK_PROJECT_MISMATCH');store.requireProject(p)},
  schedules:p=>{facade.requireProject(p);return [schedule]},
  project:p=>{
   facade.requireProject(p);routeFresh();const live=store.project(p);
   return {...live,connection:{id:s.route.model},sources:live.sources.filter(source=>s.sourceIds.includes(source.id)),roots:live.roots.filter(root=>s.roots.some(pin=>pin.folder===root.folder&&pin.dev===root.dev&&pin.ino===root.ino))};
  },
  epochs:p=>{facade.requireProject(p);routeFresh();return store.epochs(p)},
  policy:p=>store.policy(p),transaction:fn=>store.transaction(fn),record:(id,type,detail)=>{
   if(type==='artifact:Artifact'){
    const artifact=JSON.parse(detail);artifact.basis=s.event?'Managed receipt event → pinned project Task from independently authorized UTF-8 source (B040 executor)':'Manual project Task result from verified UTF-8 sources (B040 executor)';detail=JSON.stringify(artifact);
   }
   return store.record(id,type,detail);
  },update:(...args)=>store.update(...args)
 };
 // Metadata-only Codex route recovery uses the same durable B040 binding, but
 // the binding is an explicit manual attempt, never background activation.
 if(isCodex)store.db.prepare('insert or ignore into task_route_bindings values(?,?,?)').run(runId,projectId,JSON.stringify(binding));
 const background=createBackgroundApproval({store:facade,queue,clock,changed});
 const validate=()=>{routeFresh();if(getCodexService?.()?.isAuthenticated?.()!==true)throw fail('CODEX_AUTH_REQUIRED');return binding};
 let execute;
 if(isCodex){background.setCodexBinding(validate);execute=createScheduledCodex({store:facade,background,validate,getService:getCodexService})}
 else execute=createBackgroundLMExecutor({store:facade,background,sourceFor:()=>s.sources[0].file,modelFor:()=>({id:s.route.model,baseURL:s.route.origin+'/v1'}),bindRead:false});
 background.setReadExecutor(execute);
 return {background,execute,schedule,facade};
}
