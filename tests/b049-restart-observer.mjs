import assert from 'node:assert/strict';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {launchSecretIsolated} from './secret-isolated-launch.mjs';

// Keep the original MCP listener alive across process death. Never submit the Run again.
export async function checkRestart({executablePath,root,namespace,fixture,runId}) {
 const read=()=>{const db=new DatabaseSync(path.join(root,'profile/vardo.sqlite'),{readOnly:true});try{return {run:db.prepare('select status,result from runs where id=?').get(runId),events:db.prepare('select type,detail from events where run=? order by seq').all(runId),invocations:db.prepare("select count(*) n from events where type='mcp:MCPInvocation'").get().n};}finally{db.close()}};
 const before=read(),calls=()=>fixture.requests.filter(r=>r.rpc==='tools/call').length,delivered=calls(),starts=[];
 const expected='Нужна проверка результата';assert.equal(before.run.status,expected);assert.equal(before.run.result,'EFFECT_UNKNOWN');assert.ok(before.events.some(e=>e.type==='needs_reconciliation'));assert.ok(!before.events.some(e=>e.type==='failed'));
 for(let i=0;i<2;i++){
  const app=await launchSecretIsolated({executablePath,root,namespace});try{
   const main=await app.firstWindow();await main.locator('#runs article').filter({hasText:'EFFECT_UNKNOWN'}).filter({hasText:expected}).first().waitFor({state:'attached'});
   const row=await main.evaluate(async id=>(await window.vardo.state()).runs.find(r=>r.id===id),runId);assert.equal(row.status,expected);assert.equal(row.result,'EFFECT_UNKNOWN');assert.equal(row.artifacts.length,0);
  }finally{await app.close()}
  assert.deepEqual(read(),before);assert.equal(calls(),delivered);starts.push({status:expected,additionalToolCalls:calls()-delivered,unchangedRunJournal:true});
 }
 return {runId,priorToolCalls:delivered,starts};
}
