import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';
import {verifyCaptured,verifyRevokeCaptured} from './b040-protected-mcp-readback.mjs';
const file=process.env.B040_MCP_EVIDENCE??path.join(process.env.HOME,'VardoAI-QA-evidence/b040-ui09/mcp/attempt-02/evidence.json');
let original,artifact;try{original=JSON.parse(await fs.readFile(file,'utf8'));artifact=await fs.readFile(path.join(path.dirname(file),'allow-artifact.md'))}catch(error){if(error.code!=='ENOENT')throw error}
const run=e=>verifyCaptured(e,e.durable.events,e.durable.runs,artifact);
test('B040 preserved real wire, SQLite joins and artifact pass independently',{skip:!original&&'explicit protected MCP evidence unavailable'},()=>{assert.equal(run(structuredClone(original)).status,'PASS_BOUNDED_STATIC_BEARER')});
for(const [name,mutate] of [
 ['provider body digest corruption',e=>{e.wire.find(q=>q.body).body+=' '}],
 ['denied server delivery',e=>{const c=e.cases.find(c=>c.label==='deny');c.deliveries=1;e.deliveries.push({name:'echo',arguments:{text:c.text},secretReflectionInjected:false})}],
 ['missing actual succeeded receipt',e=>{const id=e.cases.find(c=>c.label==='allow').id;e.durable.events=e.durable.events.filter(r=>!(r.run===id&&r.type==='mcp:MCPReceipt'&&JSON.parse(r.detail).outcome==='succeeded'))}],
 ['missing pre-readiness isolation',e=>{e.isolation.beforeReady=false}],
 ['false completed provider finish',e=>{const q=e.wire.find(q=>q.label==='allow'&&q.body&&JSON.parse(q.response).choices[0].finish_reason==='stop');q.response=q.response.replace('"stop"','"length"')}],
 ['reused trusted native review ID',e=>{const d=e.reviews.filter(r=>r.stage==='disclosure');d[1].requestId=d[0].requestId}],
 ])test('B040 verifier rejects '+name,{skip:!original&&'explicit protected MCP evidence unavailable'},()=>{const e=structuredClone(original);mutate(e);assert.throws(()=>run(e))});
const negativeFile=process.env.B040_MCP_REVOKE_EVIDENCE??path.join(path.dirname(path.dirname(file)),'attempt-03-revoke-only/evidence.json');let negative;try{negative=JSON.parse(await fs.readFile(negativeFile,'utf8'))}catch(error){if(error.code!=='ENOENT')throw error}
const verifyNegative=e=>verifyRevokeCaptured(e,e.durable.events,e.durable.runs);
test('B040 immutable observer proves real packaged revoke before late affirmative',{skip:!negative&&'explicit negative capture unavailable'},()=>assert.equal(verifyNegative(structuredClone(negative)).status,'PASS_REVOKE_BEFORE_LATE_AFFIRMATIVE'));
for(const [name,mutate] of [
 ['affirmative before revocation',e=>{e.cases[0].answerAttempt.at=e.cases[0].answerAttempt.revocationStartedAt-1}],
 ['hidden revoked delivery',e=>{e.deliveries.push({name:'echo',arguments:{text:e.cases[0].text}})}],
 ['overwritten native answer',e=>{e.reviews.find(r=>r.title==='Разрешение MCP'&&r.stage==='decision').answer=0}],
])test('B040 revoke verifier rejects '+name,{skip:!negative&&'explicit negative capture unavailable'},()=>{const e=structuredClone(negative);mutate(e);assert.throws(()=>verifyNegative(e))});
