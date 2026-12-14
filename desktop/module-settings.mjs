import {settingValues} from '../sdk/settings.mjs';
import {check,exact} from '../sdk/protocol.mjs';
import policy from '../core/policy.cjs';
export function readSettings(store,p,rec){store.requireProject(p);const row=store.db.prepare('select payload from installed_settings where project=? and installation=? and revision=?').get(p,rec.installationId,rec.revision);return row?settingValues(rec.settings,JSON.parse(row.payload)):settingValues(rec.settings)}
function fresh(store,p,expected){const actual=store.epochs(p);check(exact(expected,['contextEpoch','capabilityEpoch'])&&Object.keys(actual).every(k=>actual[k]===expected[k]),'STALE_SETTINGS')}
export function saveSettings(store,p,rec,expected,input){const values=settingValues(rec.settings,input);store.requireProject(p);return store.transaction(()=>{fresh(store,p,expected);store.db.prepare('insert or replace into installed_settings values (?,?,?,?)').run(p,rec.installationId,rec.revision,JSON.stringify(values));store.bump(p,'contextEpoch');store.bump(p,'capabilityEpoch');return values})}
export function registerSettings({installer,store,bind,selected,refresh,approval,windowFor}){
 const record=async(p,id,revision)=>{const rec=(await installer.list()).find(r=>r.id===id);selected(p);check(store.state().folder===p,'STALE_SETTINGS');check(rec?.revision===revision&&!rec.pendingRevision&&rec.settings?.length,'STALE_SETTINGS');return rec};
 bind('moduleSettings',async(e,...args)=>{check(args.length===1,'INVALID_INPUT');const [q]=args;const edit=exact(q,['project','id','revision','installationId','epochs','values']);check(edit||exact(q,['project','id','revision']),'INVALID_INPUT');const p=q.project;selected(p);const rec=await record(p,q.id,q.revision);
  if(!edit)return {installationId:rec.installationId,values:readSettings(store,p,rec),fields:rec.settings,epochs:{...store.epochs(p)}};
  check(q.installationId===rec.installationId,'STALE_SETTINGS');const decision=()=>policy.effectivePermission({projectId:p,tool:'module_settings',resource:p,policy:store.policy(p)});fresh(store,p,q.epochs);check(decision()!=='deny','POLICY_DENIED');const values=settingValues(rec.settings,q.values);
  const answer=await approval(windowFor(e),{type:'question',title:'Применить настройки модуля',message:rec.id,detail:JSON.stringify({project:p,installationId:rec.installationId,revision:q.revision,values},null,2),buttons:['Отмена','Применить один раз'],defaultId:0,cancelId:0});check(answer.response===1,'APPROVAL_DENIED');const now=await record(p,q.id,q.revision);check(now.installationId===rec.installationId&&decision()!=='deny','STALE_SETTINGS');saveSettings(store,p,rec,q.epochs,values);refresh();return {saved:true};
 });
}
