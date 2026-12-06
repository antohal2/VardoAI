const {randomUUID}=require('node:crypto');
const fail=code=>Object.assign(Error(code),{code});
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join()===keys;
const fields=['title','prompt','sourceIds','connectionId','priority','dueDate','boardStatus'];
function validateDefinition(d){
 if(!exact(d,fields.toSorted().join())||typeof d.title!=='string'||!d.title.trim()||d.title.length>200||typeof d.prompt!=='string'||!d.prompt.trim()||d.prompt.length>16000||d.title.includes('\0')||d.prompt.includes('\0')||!Array.isArray(d.sourceIds)||d.sourceIds.length>100||!d.sourceIds.every(uuid)||new Set(d.sourceIds).size!==d.sourceIds.length||d.connectionId!==null&&(typeof d.connectionId!=='string'||!d.connectionId||d.connectionId.length>4096||d.connectionId.includes('\0'))||!['low','normal','high','urgent'].includes(d.priority)||!['todo','in_progress','done'].includes(d.boardStatus))throw fail('INVALID_TASK');
 if(d.dueDate!==null&&(typeof d.dueDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d.dueDate)||!Number.isFinite(Date.parse(d.dueDate+'T00:00:00Z'))||new Date(d.dueDate+'T00:00:00Z').toISOString().slice(0,10)!==d.dueDate))throw fail('INVALID_TASK_DATE');
 return structuredClone(d);
}
const unpack=r=>r?{id:r.id,projectId:r.projectId,revision:r.revision,...JSON.parse(r.payload),created:r.created,updated:r.updated}:null;
const methods={
 task(project,id){this.requireProject(project);if(!uuid(id))throw fail('INVALID_TASK_ID');const r=unpack(this.db.prepare('select * from project_tasks where id=? and projectId=?').get(id,project));if(!r)throw fail('TASK_NOT_FOUND');return r},
 taskDefinitions(project){this.requireProject(project);return this.db.prepare('select * from project_tasks where projectId=? order by created,id').all(project).map(unpack)},
 createTask(project,definition,now=Date.now()){this.requireProject(project);const d=validateDefinition(definition),id=randomUUID();this.db.prepare('insert into project_tasks values(?,?,1,?,?,?)').run(id,project,JSON.stringify(d),now,now);return this.task(project,id)},
 updateTask(project,request,now=Date.now()){
  if(!exact(request,'id,patch,revision')||!Number.isSafeInteger(request.revision)||request.revision<1||!request.patch||typeof request.patch!=='object'||Array.isArray(request.patch)||!Object.keys(request.patch).length||Object.keys(request.patch).some(k=>!fields.includes(k)))throw fail('INVALID_TASK_UPDATE');
  return this.transaction(()=>{const row=this.task(project,request.id);if(row.revision!==request.revision)throw fail('STALE_TASK_REVISION');const d=Object.fromEntries(fields.map(k=>[k,Object.hasOwn(request.patch,k)?request.patch[k]:row[k]]));validateDefinition(d);this.db.prepare('update project_tasks set revision=revision+1,payload=?,updated=? where id=? and projectId=?').run(JSON.stringify(d),now,row.id,project);return this.task(project,row.id)});
 },
 taskAttempts(project,id){this.task(project,id);return this.db.prepare('select * from task_attempts where projectId=? and taskId=? order by created,rowid').all(project,id).map(r=>({...r,snapshot:JSON.parse(r.snapshot)}))},
 // Build/pin before this transaction, then atomically compare the exact Task
 // revision and previous Run cursor and insert both the real Run and its binding.
 claimTaskRun(project,request,snapshot,now=Date.now(),onClaim=()=>{}){
  if(!exact(request,'id,previousRunId,revision')||!uuid(request.id)||!Number.isSafeInteger(request.revision)||request.revision<1||request.previousRunId!==null&&!uuid(request.previousRunId))throw fail('INVALID_TASK_START');
  return this.transaction(()=>{
   const task=this.task(project,request.id),attempts=this.taskAttempts(project,task.id);
   const existing=attempts.find(a=>a.previousRunId===request.previousRunId);
   if(existing){onClaim(existing.runId,true);return {taskId:task.id,runId:existing.runId,reused:true}}
   if(task.revision!==request.revision)throw fail('STALE_TASK_REVISION');
   const previous=attempts.at(-1);if((previous?.runId??null)!==request.previousRunId)throw fail('STALE_TASK_ATTEMPT');
   const rows=attempts.map(a=>this.db.prepare('select status from runs where id=?').get(a.runId));
   if(rows.some(r=>r.status==='Нужна проверка результата'))throw fail('TASK_RECONCILIATION_REQUIRED');
   if(rows.some(r=>['В очереди','Ожидает ресурс','Выполняется','Ожидает подтверждения','Останавливается'].includes(r.status)))throw fail('TASK_ALREADY_ACTIVE');
   if(!snapshot||snapshot.taskId!==task.id||snapshot.taskRevision!==task.revision||snapshot.projectId!==project)throw fail('INVALID_TASK_SNAPSHOT');
   const runId=this.begin(snapshot.prompt,snapshot.route.model,snapshot.sources[0].file,project);
   this.update(runId,'В очереди');
   this.db.prepare('insert into task_attempts values(?,?,?,?,?,?,?)').run(runId,task.id,project,request.previousRunId,task.revision,JSON.stringify(snapshot),now);
   this.db.prepare("insert into task_dispatches values(?,?,?,?,?,?,?,'queued','',?,NULL)").run(runId,runId,project,task.revision,now,snapshot.event?.deadline??now+14400000,runId,JSON.stringify(snapshot.epochs));
   this.record(runId,'task:binding',JSON.stringify({taskId:task.id,taskRevision:task.revision,previousRunId:request.previousRunId,route:snapshot.route,sourceIds:snapshot.sourceIds}));
   onClaim(runId);
   return {taskId:task.id,runId,reused:false};
  });
 }
};
module.exports={methods,validateDefinition,uuid,exact,fail};
