// Test-only verifier. Restart may append exactly one no-grant event per pending checkpoint.
import assert from 'node:assert/strict';
export function verifyRestartAudit(before,after){
 for(const table of ['runs','background_approvals','tool_policies'])assert.deepEqual(after[table],before[table],table);
 assert.deepEqual(after.events.slice(0,before.events.length),before.events,'Existing audit history must remain unchanged');
 const expected=before.background_approvals.filter(row=>row.state==='waiting_approval').map(row=>{
  const run=JSON.parse(row.payload).runId;
  const seq=Math.max(0,...before.events.filter(event=>event.run===run).map(event=>event.seq))+1;
  return {run,seq,type:'background:waiting_approval',detail:{id:row.id,occurrenceId:row.occurrenceId,digest:row.digest,reason:'RESTART_REVALIDATED_NO_GRANT'}};
 });
 const added=after.events.slice(before.events.length);
 assert.deepEqual(added.map(event=>({...event,detail:JSON.parse(event.detail)})),expected,'Only exact restart revalidation events, without a grant or dispatch');
 return added;
}
