import test from 'node:test';import assert from 'node:assert/strict';
import {verifyRestartAudit} from './b056-audit-helper.mjs';
const before=()=>({runs:[{id:'run-a',state:'waiting_approval'}],tool_policies:[],background_approvals:[{id:'approval-a',occurrenceId:'occurrence-a',digest:'digest-a',state:'waiting_approval',payload:JSON.stringify({runId:'run-a'})}],events:[{run:'run-a',seq:5,type:'background:waiting_approval',detail:'{}'}]});
function pair(){const a=before(),b=structuredClone(a);b.events.push({run:'run-a',seq:6,type:'background:waiting_approval',detail:JSON.stringify({id:'approval-a',occurrenceId:'occurrence-a',digest:'digest-a',reason:'RESTART_REVALIDATED_NO_GRANT'})});return [a,b]}
test('restart audit allows only an exact no-grant revalidation of the existing checkpoint',()=>{const [a,b]=pair();assert.equal(verifyRestartAudit(a,b).length,1)});
test('restart audit rejects hidden effects, changed checkpoint and rewritten history',()=>{
 for(const mutate of [b=>b.runs.push({id:'new-run'}),b=>b.tool_policies.push({allow:true}),b=>b.background_approvals[0].digest='changed',b=>b.events[0].detail='{"changed":true}',b=>b.events.push({run:'run-a',seq:7,type:'tool:dispatch',detail:'{}'})]){const [a,b]=pair();mutate(b);assert.throws(()=>verifyRestartAudit(a,b))}
});
test('restart audit rejects omitted, duplicate, foreign or mismatched revalidation events',()=>{
 for(const mutate of [b=>b.events.pop(),b=>b.events.push({...b.events.at(-1),seq:7}),b=>b.events.at(-1).run='foreign',b=>b.events.at(-1).seq=8,b=>{const e=b.events.at(-1);e.detail=e.detail.replace('digest-a','foreign')},b=>{const e=b.events.at(-1);e.detail=e.detail.replace('RESTART_REVALIDATED_NO_GRANT','GRANTED')}]){const [a,b]=pair();mutate(b);assert.throws(()=>verifyRestartAudit(a,b))}
});
