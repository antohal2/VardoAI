export function overview(store,jobs,pending){
 const requests=[],active=[],schedules=[],db=store.db;
 const byId=db.prepare('SELECT id AS runId,folder,substr(prompt,1,100) AS title,status FROM runs WHERE id=? AND folder=?');
 for(const {folder} of db.prepare('SELECT folder FROM projects').all()){
  for(const {id,runId} of pending(folder)){
   const row=byId.get(runId,folder);if(row)requests.push({...row,checkpointId:id});
  }
  for(const {definition,nextDue} of store.schedules(folder))if(definition.enabled)schedules.push({folder,title:definition.prompt.slice(0,100),nextDue});
 }
 for(const job of jobs){
  const row=byId.get(job.id,job.projectId??null);if(row&&!requests.some(x=>x.runId===job.id))active.push(row);
 }
 const history=db.prepare('SELECT id AS runId,folder,substr(prompt,1,100) AS title,status,created FROM runs ORDER BY created DESC LIMIT ?').all(store.preference('historyLimit')).filter(x=>![...requests,...active].some(y=>y.runId===x.runId));
 return {requests,active,history,schedules:schedules.sort((a,b)=>a.nextDue-b.nextDue)};
}
