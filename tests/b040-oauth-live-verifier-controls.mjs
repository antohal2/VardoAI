// Mutation checks of the offline verifier; never launches app/provider.
import fs from 'node:fs/promises';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {verifyCaptured} from './b040-oauth-live-readback.mjs';
const dir=process.argv[2],e=JSON.parse(await fs.readFile(dir+'/evidence.json')),artifact=await fs.readFile(dir+'/artifact.md'),sha=s=>createHash('sha256').update(s).digest('hex'),verify=(v,bytes=artifact)=>verifyCaptured(v,v.durable.events,v.durable.runs,v.durable.bindings,bytes),rows=[];
verify(e);rows.push({case:'unchanged complete capture',outcome:'accepted'});
const cases=[
 ['TLS bypass accepted',v=>{v.browser.acceptInsecureCerts=true}],
 ['delivery while approval held',v=>{v.whileHeld.deliveries=1}],
 ['missing successful MCP receipt',v=>{v.durable.events=v.durable.events.filter(r=>{const d=JSON.parse(r.detail);return !(r.run===v.runId&&d.kind==='MCPReceipt'&&d.outcome==='succeeded')})}],
 ['foreign project action with matching digest',v=>{for(const r of v.durable.events){const d=JSON.parse(r.detail);if(r.run===v.runId&&d.kind==='MCPInvocation'){d.action.projectId='/foreign';d.actionDigest=sha(JSON.stringify(d.action));r.detail=JSON.stringify(d)}}}],
 ['final length with recomputed wire hash',v=>{const w=v.wire.filter(q=>q.body)[1],response=JSON.parse(w.response);response.choices[0].finish_reason='length';w.response=JSON.stringify(response);w.responseHash=sha(w.response)}],
 ['Keychain item left behind',v=>{v.keychainCleanup.after=0}],
 ['browser consent not reached',v=>{v.issuerRows.find(r=>r.path==='/authorize'&&r.browserConsent).browserConsent=false}],
 ['full Markdown not reviewed',v=>{v.reviews.find(r=>r.title==='Разрешение VardoAI'&&r.stage==='decision').full='only filename'}],
];
for(const [name,mutate]of cases){const copy=structuredClone(e);mutate(copy);assert.throws(()=>verify(copy),undefined,name);rows.push({case:name,outcome:'rejected'})}
assert.throws(()=>verify(e,Buffer.concat([artifact,Buffer.from('corruption')])));rows.push({case:'changed artifact bytes',outcome:'rejected'});
const result={status:'PASS_OFFLINE_VERIFIER_CONTROLS',newProviderRequests:0,checks:rows.length,accepted:rows.filter(r=>r.outcome==='accepted').length,rejected:rows.filter(r=>r.outcome==='rejected').length,rows};await fs.writeFile(process.argv[3],JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
