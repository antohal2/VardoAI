// Presentation-only durable target. Never recreates a queue job or approval.
const fs=require('node:fs');
function createRunNavigation({store,filename}){
 let target=null;
 const checkpoint=(projectId,runId,id)=>store.db.prepare('select a.id from background_approvals a join schedule_occurrences o on o.id=a.occurrenceId where a.projectId=? and o.projectId=a.projectId and o.runId=?'+(id===undefined?'':' and a.id=?')).get(...[projectId,runId,...(id===undefined?[]:[id])]);
 const valid=value=>{
  if(!value||typeof value.projectId!=='string'||typeof value.runId!=='string')return false;
  const run=store.db.prepare('select folder from runs where id=?').get(value.runId);
  if(run?.folder!==value.projectId)return false;
  return value.checkpointId===undefined||!!checkpoint(value.projectId,value.runId,value.checkpointId);
 };
 try{const saved=JSON.parse(fs.readFileSync(filename,'utf8'));if(valid(saved))target={projectId:saved.projectId,runId:saved.runId,...(saved.checkpointId?{checkpointId:saved.checkpointId}:{}),navigation:Number.isSafeInteger(saved.navigation)?saved.navigation:0}}catch{}
 function read(){
  if(!valid(target)||store.state().folder!==target.projectId)return null;
  const binding=store.db.prepare('select dialog from run_dialog_bindings where run=?').get(target.runId);
  if(binding&&store.dialogState(target.projectId).activeDialogId!==binding.dialog)return null;
  return {...target};
 }
 function open(value){
  if(!valid(value))throw Error('RUN_PROJECT_MISMATCH');
  const id=value.id??value.checkpointId;
  if(id!==undefined&&(typeof id!=='string'||!checkpoint(value.projectId,value.runId,id)))throw Error('CHECKPOINT_RUN_MISMATCH');
  const request=checkpoint(value.projectId,value.runId,id);
  const binding=store.db.prepare('select dialog from run_dialog_bindings where run=?').get(value.runId);
  // Dialog identity comes exclusively from the durable host binding, never IPC.
  store.transaction(()=>{store.requireProject(value.projectId);store.select(value.projectId);if(binding)store.selectDialog(value.projectId,binding.dialog)});
  const next={projectId:value.projectId,runId:value.runId,...(request?{checkpointId:request.id}:{}),navigation:(target?.navigation??0)+1};
  const temporary=filename+'.tmp';fs.writeFileSync(temporary,JSON.stringify(next),{mode:0o600});fs.renameSync(temporary,filename);target=next;return read();
 }
 return {open,read};
}
exports.createRunNavigation=createRunNavigation;
