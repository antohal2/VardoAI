'use strict';
// Stable numeric values in the existing preferences table; never reorder IDs.
const KEY='quickAccess.shortcut';
const CHOICES=Object.freeze([
 Object.freeze({id:0,accelerator:'CommandOrControl+Shift+Space',label:'⌘⇧Space (стандартное)'}),
 Object.freeze({id:1,accelerator:'CommandOrControl+Alt+Space',label:'⌘⌥Space'}),
 Object.freeze({id:2,accelerator:'CommandOrControl+Shift+Alt+Space',label:'⌘⌥⇧Space'}),
 Object.freeze({id:3,accelerator:'Control+Alt+Shift+Space',label:'⌃⌥⇧Space'})
]);
function createQuickAccess({store,shortcuts,activate,cancel=()=>{},isQuitting=()=>false,changed=()=>{},clock=Date.now,timers={setTimeout,clearTimeout},timeoutMs=45000}){
 let active=null,saved=null,issue=null,attempted=null,stopped=false,started=false,trial=null,timer=null;
 const owned=new Map();
 const read=()=>store.db.prepare('select value from preferences where key=?').get(KEY)?.value;
 const choice=id=>CHOICES.find(c=>c.id===id);
 const registered=id=>shortcuts.isRegistered(choice(id).accelerator);
 const running=()=>{if(stopped||isQuitting())throw Error('QUICK_ACCESS_STOPPED')};
 function release(id){
  if(!owned.has(id))return;
  try{shortcuts.unregister(choice(id).accelerator);if(registered(id))throw Error('Still registered');owned.delete(id)}catch{issue='release_failed'}
 }
 function snapshot(){return {choices:CHOICES.map(c=>({...c})),defaultId:0,savedId:saved,activeId:active!==null&&registered(active)?active:null,issue,attemptedId:attempted,stopped,verification:trial?{...trial}:null}}
 function finish(){const state=snapshot();changed(state);return state}
 function discard(){const old=trial;trial=null;if(timer!==null)timers.clearTimeout(timer);timer=null;if(old&&old.candidateId!==active)release(old.candidateId)}
 function expired(){if(!trial||clock()<trial.expiresAt)return false;issue='verification_timeout';discard();finish();return true}
 function register(id){
  // Electron's macOS registration is non-exclusive. Success is NOT proof of
  // delivery, and must never alone authorize a persisted replacement.
  if(registered(id)&&!owned.has(id)){issue='conflict';return false}
  if(!owned.has(id)){
   let ok;const generation={};
   try{ok=shortcuts.register(choice(id).accelerator,()=>{
    if(stopped||isQuitting()||owned.get(id)!==generation)return;
    if(trial?.candidateId===id){if(expired())return;if(trial.phase==='waiting'){trial.phase='received';finish()}return}
    if(active===id)activate();
   })}catch{issue='registration_failed';return false}
   if(!ok){issue='conflict';return false}owned.set(id,generation);
  }
  if(!registered(id)){issue='registration_failed';release(id);return false}
  if(stopped||isQuitting()){release(id);throw Error('QUICK_ACCESS_STOPPED')}
  return true;
 }
 function validateToken(args){running();if(args.length!==1||typeof args[0]!=='string'||!trial||args[0]!==trial.token)throw Error('INVALID_QUICK_ACCESS_VERIFICATION');if(expired())throw Error('QUICK_ACCESS_EXPIRED');return trial}
 return {
  snapshot,
  start(){
   if(started||stopped)return snapshot();started=true;
   let value;try{value=read()}catch{issue='read_failed';return finish()}
   if(value!==undefined&&!choice(value)){issue='invalid_saved';return finish()}
   saved=value??0;if(register(saved))active=saved;return finish();
  },
  set(...args){
   if(args.length!==1||!Number.isInteger(args[0])||!choice(args[0]))throw Error('INVALID_QUICK_ACCESS');running();
   issue=null;discard();if(issue)return finish();cancel();const id=args[0];attempted=id;
   if(!register(id))return finish();
   trial={token:require('node:crypto').randomUUID(),candidateId:id,phase:'waiting',expiresAt:clock()+timeoutMs};
   timer=timers.setTimeout(()=>{if(!stopped)expired()},timeoutMs);timer?.unref?.();return finish();
  },
  confirm(...args){
   const current=validateToken(args),id=current.candidateId;
   if(current.phase!=='received')throw Error('QUICK_ACCESS_NOT_RECEIVED');
   if(!owned.has(id)||!registered(id)){issue='registration_failed';discard();return finish()}
   try{store.transaction(()=>{running();if(clock()>=current.expiresAt)throw Error('Expired');store.db.prepare('insert or replace into preferences(key,value) values(?,?)').run(KEY,id);if(read()!==id)throw Error('Readback mismatch')})}
   catch{issue='save_failed';discard();return finish()}
   const previous=active;cancel();active=id;saved=id;issue=null;discard();
   if(previous!==null&&previous!==id)release(previous);return finish();
  },
  cancel(...args){validateToken(args);issue=null;discard();return finish()},
  stop(){stopped=true;cancel();discard();active=null;for(const id of owned.keys())release(id)}
 };
}
module.exports={createQuickAccess,CHOICES,KEY};
