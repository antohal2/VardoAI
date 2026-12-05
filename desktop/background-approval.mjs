import {createBackgroundApproval} from '../core/background-approval.mjs';
import review from './native-review.cjs';
import {DEFAULT_BASE_URL} from '../core/lmstudio.mjs';
const fail=code=>Object.assign(Error(code),{code});
// Only binds response/list for existing Core checkpoints. No prepare, scheduler
// tick, clock, prompt or provider endpoint is exposed to the renderer.
export function registerBackgroundApproval({bind,store,queue,selected,refresh,dialog,windowFor,Notification,showMain,isQuitting=()=>false,clock=Date.now}){
 const notifications=new Set();
 const service=createBackgroundApproval({store,queue,clock,changed:refresh,notify:message=>{
  if(!Notification?.isSupported())return;
  const notification=new Notification({title:message.title,body:message.body,silent:true});
  notifications.add(notification);notification.on('close',()=>notifications.delete(notification));
  notification.on('click',()=>{
   if(isQuitting())return;
   const run=store.db.prepare('select folder from runs where id=?').get(message.runId);
   if(run?.folder!==message.projectId)return;
   // Navigation only: no respond(), native answer, grant or tool dispatch.
   showMain(Object.freeze({projectId:message.projectId,runId:message.runId,id:message.id,occurrenceId:message.occurrenceId}));
  });notification.show();
 }});
 bind('backgroundApprovals',(_,...args)=>{if(args.length!==1)throw fail('INVALID_BACKGROUND_REQUEST');selected(args[0]);return service.list(args[0])});
 bind('backgroundReview',async(e,...args)=>{
  if(args.length!==2)throw fail('INVALID_BACKGROUND_REQUEST');const [project,request]=args;selected(project);
  if(!request||Object.keys(request).sort().join()!=='digest,id'||typeof request.id!=='string'||typeof request.digest!=='string')throw fail('INVALID_BACKGROUND_REQUEST');
  const row=service.list(project).find(r=>r.id===request.id);if(!row||row.digest!==request.digest)throw fail('PREVIEW_MISMATCH');
  const snapshot=store.db.prepare('select payload from background_approvals where id=? and projectId=? and digest=?').get(row.id,project,row.digest);
  if(!snapshot)throw fail('PREVIEW_MISMATCH');
  const title=store.db.prepare('select prompt from runs where id=? and folder=?').get(row.runId,project)?.prompt;
  const full=JSON.stringify({projectId:project,id:row.id,occurrenceId:row.occurrenceId,digest:row.digest,payload:JSON.parse(snapshot.payload)},null,2);
  const answer=await dialog.showMessageBox(windowFor(e),review.backgroundOptions(row,full,title,DEFAULT_BASE_URL));
  if(isQuitting())throw fail('CANCELLED');selected(project);
  return service.respond(project,{id:row.id,digest:row.digest,accept:answer.response===1});
 });
 service.notifyWaiting();return service;
}
