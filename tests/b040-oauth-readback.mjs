// Provider-free verifier. Reads closed SQLite and immutable capture only.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
const sha=b=>createHash('sha256').update(b).digest('hex');
export async function verifyOAuthEvidence(filename){
 const e=JSON.parse(await fs.readFile(filename,'utf8')),root=path.dirname(filename);assert.equal(e.status,'PASS_BOUNDED_PACKAGED_OAUTH');assert.equal(e.archiveBefore,e.archiveAfter);assert.equal(e.archiveAfter,e.build.archiveSHA256);assert.deepEqual(e.connection.configuration,e.configuration);assert.equal(sha(JSON.stringify(e.configuration)),e.connection.configurationDigest);assert.notEqual(e.archiveAfter,'cbea2799457172ff0c91806fa313781a657aae907f4c19d3f38af73adc0e86c1');
 assert.equal(e.configuration.auth.type,'oauth');assert.equal(e.configuration.auth.issuer,new URL(e.configuration.url).origin);assert.equal(e.configuration.auth.scope,'echo');assert.equal(e.configuration.protocolVersion,'2025-11-25');
 assert.equal(e.capture.isolation.beforeReady,true);assert.equal(e.capture.actualName,e.build.namespace);assert.equal(e.syntheticKeyExists,true);assert.equal(e.keychainCleanup.before,0);assert.equal(e.keychainCleanup.after,44);assert.equal(e.keychainCleanup.status,'ABSENT_VERIFIED');
 assert.equal(e.revoked.local,'revoked');assert.equal(e.revoked.remote,'acknowledged');assert.equal(e.scan.matches,0);assert.ok(e.scan.profileFiles>=1);assert.equal(e.scan.capture,true);assert.equal(e.scan.processOutput,true);
 const cases=new Map(e.cases.map(c=>[c.label,c]));assert.equal(cases.size,e.cases.length);assert.equal(cases.size,9);
 for(const [label,code] of [['oauth-native-deny','APPROVAL_DENIED'],['connection-trust-deny','HOST_TRUST_DENIED'],['ask-deny','APPROVAL_DENIED'],['reflected-refresh','EFFECT_UNKNOWN'],['held-revoke','CANCELLED'],['revoked-reconnect','MCP_CREDENTIAL_DENIED'],['oauth-cancel','CANCELLED']])assert.equal((cases.get(label)?.response??cases.get(label)?.result)?.code,code,label);
 for(const [label,text] of [['ask-allow','B040_OAUTH_ALLOW'],['refresh-allow','B040_OAUTH_REFRESH']]){assert.equal(cases.get(label).response.ok,true);assert.deepEqual(cases.get(label).response.result.structuredContent,{text});assert.equal(cases.get(label).deliveries,1)}
 assert.equal(cases.get('ask-deny').deliveries,0);assert.equal(cases.get('held-revoke').deliveries,0);assert.equal(cases.get('reflected-refresh').deliveries,1);
 assert.equal(e.rows.filter(r=>r.rotationValidated).length,1);assert.equal(e.rows.filter(r=>r.pkceValidated).length,2);assert.equal(e.rows.filter(r=>r.rpc==='tools/call').length,3);assert.ok(e.rows.filter(r=>r.path==='/mcp').every(r=>r.authenticated));
 assert.deepEqual(e.deliveries.map(d=>d.arguments.text),['B040_OAUTH_ALLOW','B040_OAUTH_REFRESH','B040_OAUTH_PUBLIC']);
 const db=new DatabaseSync(path.join(root,'vardo.sqlite'),{readOnly:true});let runs,events;
 try{assert.deepEqual({...db.prepare('pragma quick_check').get()},{quick_check:'ok'});runs=db.prepare('select id,status,result from runs order by created').all();events=db.prepare('select run,type,detail from events order by seq').all()}finally{db.close()}
 assert.equal(runs.length,11);assert.deepEqual(JSON.parse(JSON.stringify(runs)),e.readback.runs);assert.deepEqual(JSON.parse(JSON.stringify(events)),e.readback.events);
 const decoded=events.map(r=>({...r,value:JSON.parse(r.detail)})),invocations=decoded.filter(r=>r.type==='mcp:MCPInvocation'),receipts=decoded.filter(r=>r.type==='mcp:MCPReceipt');assert.equal(invocations.length,5);
 const outcomes={B040_OAUTH_DENY:['prepared','cancelled_before_dispatch'],B040_OAUTH_ALLOW:['prepared','dispatched','succeeded'],B040_OAUTH_REFRESH:['prepared','dispatched','succeeded'],B040_OAUTH_PUBLIC:['prepared','dispatched','unknown'],B040_OAUTH_REVOKED:['prepared','cancelled_before_dispatch']};
 for(const row of invocations){const {action,actionDigest}=row.value;assert.equal(sha(JSON.stringify(action)),actionDigest);assert.equal(action.projectId,e.project);assert.equal(action.runId,row.run);assert.equal(action.connectionId,e.connection.id);assert.equal(action.configurationDigest,e.connection.configurationDigest);assert.equal(action.protocolVersion,'2025-11-25');assert.equal(action.catalogueRevision,e.connection.catalogueRevision);const rr=receipts.filter(r=>r.run===row.run);assert.ok(outcomes[action.args.text]);assert.deepEqual(rr.map(r=>r.value.outcome),outcomes[action.args.text]);for(const receipt of rr){assert.equal(receipt.value.operationId,action.operationId);assert.equal(receipt.value.actionDigest,actionDigest)}}
 const granted=decoded.filter(r=>r.type==='mcp:OAuthCredential');assert.equal(granted.length,1);assert.deepEqual(granted[0].value.configuration,e.configuration);assert.equal(decoded.some(r=>r.type.includes('ModelToolResult')),false);
 assert.equal(e.screenshots.length,9);for(const shot of e.screenshots)assert.equal(sha(await fs.readFile(path.join(root,shot.name))),shot.sha256);
 assert.ok(e.capture.native.some(r=>r.name==='encryptStringAsync'&&r.ok));assert.ok(e.capture.native.some(r=>r.name==='decryptStringAsync'&&r.ok));
 return {status:'PASS_BOUNDED_OAUTH_READBACK',archiveSHA256:e.archiveAfter,evidenceSHA256:sha(await fs.readFile(filename)),sqliteSHA256:sha(await fs.readFile(path.join(root,'vardo.sqlite'))),cases:cases.size,runs:runs.length,events:events.length,invocations:invocations.length,successfulActions:receipts.filter(r=>r.value.outcome==='succeeded').length,handlerDeliveries:e.deliveries.length,screenshots:e.screenshots.length,providerRequests:0,scope:e.scope};
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.resolve(new URL(import.meta.url).pathname)){const result=await verifyOAuthEvidence(path.resolve(process.argv[2]));if(process.argv[3])await fs.writeFile(process.argv[3],JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result))}
