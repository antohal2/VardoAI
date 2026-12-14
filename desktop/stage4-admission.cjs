'use strict';
// Global new-agent-work switch; does not cancel leases, change policy, or approve work.
const key='stage4.agentAdmission';
function admission(store){const revision=store.db.prepare('select value from preferences where key=?').get(key)?.value??0;return {paused:revision%2===1,revision,scope:'all-projects'}}
function requireAdmission(store){if(admission(store).paused)throw Object.assign(Error('Новые поручения приостановлены'),{code:'NEW_WORK_PAUSED'})}
function changeAdmission(store,request){return store.transaction(()=>{const state=admission(store);if(!request||Object.keys(request).sort().join()!=='paused,revision'||typeof request.paused!=='boolean'||request.revision!==state.revision)throw Error('STALE_ADMISSION');if(state.paused!==request.paused)store.db.prepare('insert or replace into preferences(key,value) values(?,?)').run(key,state.revision+1);return admission(store)})}
module.exports={admission,requireAdmission,changeAdmission};
