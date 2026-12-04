// Offline primary-evidence verification. Node >=24; no Electron, npm, network or app launch.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const plain=x=>JSON.parse(JSON.stringify(x));
export function readDB(file){
 const db=new DatabaseSync(file,{readOnly:true});
 try{
  const schema=db.prepare("select type,name,tbl_name,sql from sqlite_schema where name not like 'sqlite_%' order by type,name").all(),tables={};
  for(const r of schema.filter(x=>x.type==='table')){
   const name='"'+r.name.replaceAll('"','""')+'"';
   try{tables[r.name]=db.prepare('select * from '+name+' order by rowid').all()}
   catch(e){if(!/no such column: rowid/.test(e.message))throw e;tables[r.name]=db.prepare('select * from '+name+' order by 1').all()}
  }
  return plain({version:db.prepare('pragma user_version').get().user_version,quickCheck:db.prepare('pragma quick_check').get().quick_check,foreignKeys:db.prepare('pragma foreign_key_check').all(),schema,tables});
 }finally{db.close()}
}
export function delta(before,after){
 return Object.fromEntries(Object.entries(before.tables).map(([table,rows])=>{
  const current=after.tables[table]??[];
  return [table,{removed:rows.filter(r=>!current.some(c=>JSON.stringify(c)===JSON.stringify(r))),added:current.filter(r=>!rows.some(c=>JSON.stringify(c)===JSON.stringify(r)))}];
 }));
}
function journalPrefix(before,after){
 for(const row of before)assert.deepEqual(after.find(r=>r.run===row.run&&r.seq===row.seq),row,'original journal row changed');
}
export function verifyIdle(r,idle,original,baseline,directory){
 const {probe:p,db,state}=idle,f=r.recoveryFixture;
 assert.equal(p.beforeReady,true);assert.equal(p.execPath,path.join(r.appPath,'Contents/MacOS/VardoAI'));
 assert.ok(p.databases.includes(path.join(directory,'vardo.sqlite')),'actual opened SQLite path');
 assert.ok(p.argv.includes('--user-data-dir='+directory));
 assert.equal(p.dialogs.length,0);assert.equal(p.native.length,0);assert.equal(p.processes.length,0);
 // The v2 output checkpoint revalidates its explicitly allowed source. This is a
 // real protected open, NOT zero opens, and NOT an execution/replayed write.
 assert.deepEqual(p.opens.map(o=>o.path),[f.source.path]);
 assert.deepEqual(r.expectedOldRecoveryOpens,[f.source.path]);
 assert.equal(p.fetch.filter(x=>x.method==='POST').length,0);
 assert.equal(db.version,14);assert.equal(db.quickCheck,'ok');assert.deepEqual(db.foreignKeys,[]);
 assert.equal(state.queue.running,0);assert.equal(state.queue.locks,0);assert.deepEqual(state.queue.jobs,[]);
 assert.equal(state.dialogState.activeDialogId,r.originalDialogId);
 for(const [table,rows]of Object.entries(baseline.tables))if(!['events','background_approvals'].includes(table))assert.deepEqual(db.tables[table],rows,'old recovery baseline: '+table);
 journalPrefix(original.tables.events,db.tables.events);
 const added=db.tables.events.filter(e=>!original.tables.events.some(o=>o.run===e.run&&o.seq===e.seq));assert.equal(added.length,2);
 for(const [kind,type,reason]of [['pending','background:waiting_approval','RESTART_REVALIDATED_NO_GRANT'],['unknown','background:unknown','RESTART_NO_REPLAY']]){
  const expected=f[kind],old=original.tables.background_approvals.find(x=>x.id===expected.id),current=db.tables.background_approvals.find(x=>x.id===expected.id);
  assert.deepEqual(current,{...old,reason});assert.equal(sha(current.payload),current.digest);
  const e=added.find(e=>e.run===expected.runId);assert.ok(e);assert.equal(e.type,type);
  assert.deepEqual(JSON.parse(e.detail),{id:expected.id,occurrenceId:expected.occurrenceId,digest:expected.digest,reason});
 }
 assert.equal(db.tables.background_approvals.find(x=>x.id===f.pending.id).state,'waiting_approval');
 assert.equal(db.tables.background_approvals.find(x=>x.id===f.unknown.id).state,'unknown');
 const counters={grants:added.filter(e=>JSON.parse(e.detail).outcome==='authorized').length,protectedOpens:p.opens.length,helperDispatches:p.native.length,spawnedProcesses:p.processes.length,nativePrompts:p.dialogs.length,providerPOSTs:p.fetch.filter(x=>x.method==='POST').length,newRuns:db.tables.runs.filter(x=>!original.tables.runs.some(o=>o.id===x.id)).length,modelDiscoveryGETs:p.fetch.filter(x=>x.method==='GET').length};
 assert.deepEqual(idle.counters,counters);assert.equal(counters.grants,0);assert.equal(counters.newRuns,0);
}
function successfulArtifact(rows,run,artifact){
 const events=rows.tables.events.filter(e=>e.run===run).map(e=>JSON.parse(e.detail));
 const receipt=events.find(e=>e.kind==='Receipt'&&e.outcome==='succeeded'&&e.detail?.path===artifact.path&&e.detail?.sha256===artifact.sha256);
 assert.ok(receipt,'successful actual artifact receipt');assert.equal(receipt.runId,run);
 assert.ok(events.some(e=>e.kind==='ToolInvocation'&&e.invocationId===receipt.invocationId&&e.tool==='files_create_markdown'),'bound Markdown create invocation');
 return receipt;
}
export function verifyReport(r,root,{live=false}={}){
 assert.equal(r.status,'PASS');assert.equal(r.originalIdentities.new.archive,'394dbc228f9c39654574f24a9950d328cebd3227481c00de4160c5dde2feab5e');
 assert.equal(r.originalIdentities.old.archive,'2eb4e6edb214d981678fd99769adfe97d4675a577193919c7dd7cbc364aa3b09');
 for(const [tag,commit,count]of [['old','2105b0fea968de11bec1c3e720bbe4f38036c957',72],['new','bfd2641ba8b3c37a4be17c42d50fd301e0557911',78]]){
  assert.equal(r.provenance[tag].revision,commit);assert.equal(r.provenance[tag].matches.length,count);
  assert.equal(r.schemas[tag].version,14);assert.equal(JSON.parse(r.schemas[tag].stdout).version,14);
  assert.equal(r.originalIdentities[tag].codesign.verifyStatus,0);assert.match(r.originalIdentities[tag].codesign.display,/Signature=adhoc/);
  for(const file of r.provenance[tag].matches)if(r.originalIdentities[tag].modules[file.path])assert.equal(r.originalIdentities[tag].modules[file.path],file.sha256);
 }
 assert.deepEqual(r.originalIdentitiesAfter,r.originalIdentities);
 for(const [entry,tag]of [['installedOld','old'],['installedNew','new'],['rollbackInstalled','old'],['finalInstalled','old']]){
  const actual=r[entry],expected=r.originalIdentities[tag];for(const k of ['archive','executable','modules','physical'])assert.deepEqual(actual[k],expected[k]);assert.equal(actual.codesign.verifyStatus,0);
 }
 const original=json(path.join(root,'old-profile-before-update.json')),baseline=json(path.join(root,'old-constructor-baseline.json'));
 assert.deepEqual(json(path.join(root,'migration-only.json')),original);
 for(const key of ['originalFrozen','restoreBeforeLaunch','migratedFrozen','rollbackFrozen']){
  const copy=r[key],file=path.join(root,path.basename(copy.file));assert.equal(sha(fs.readFileSync(file)),copy.sha256);assert.deepEqual(readDB(file),copy.rows);
 }
 assert.deepEqual(r.originalFrozen.rows,original);assert.deepEqual(r.restoreBeforeLaunch.rows,original);
 const snapshot=path.join(root,'old-supported-snapshot',path.basename(r.snapshot.path));assert.equal(sha(fs.readFileSync(snapshot)),r.snapshot.sha256);assert.deepEqual(readDB(snapshot),original);
 assert.equal(r.snapshot.manifest.scope,'database-only');assert.equal(r.snapshot.manifest.version,14);assert.equal(r.snapshot.manifest.sha256,r.snapshot.sha256);
 verifyIdle(r,r.upgradedIdle,original,baseline,r.profile);verifyIdle(r,r.rollbackIdle,original,baseline,r.rollback);
 assert.deepEqual(delta(original,r.upgradedIdle.db),r.upgradeDelta);assert.deepEqual(delta(original,r.rollbackIdle.db),r.rollbackDelta);
 assert.deepEqual(json(path.join(root,'upgrade-row-delta.json')),r.upgradeDelta);assert.deepEqual(json(path.join(root,'rollback-row-delta.json')),r.rollbackDelta);
 const target=r.migratedFrozen.rows,rollback=r.rollbackFrozen.rows;
 journalPrefix(original.tables.events,target.tables.events);journalPrefix(original.tables.events,rollback.tables.events);
 assert.equal(r.targetHashBeforeRollback,r.targetHashAfterRollback);assert.equal(r.migratedFrozen.sha256,r.targetHashBeforeRollback);
 assert.equal(r.fixture.binding.dialog,r.originalDialogId);
 for(const key of ['dialog','connection','model','origin'])assert.equal(r.fixture.binding[key],r.newSubmission.binding[key]);
 const originalIds=new Set(original.tables.runs.map(x=>x.id));
 const newTarget=target.tables.runs.filter(x=>!originalIds.has(x.id)),newRollback=rollback.tables.runs.filter(x=>!originalIds.has(x.id));
 assert.equal(newTarget.length,2);assert.equal(newRollback.length,1);
 assert.ok(newTarget.some(x=>x.id===r.newSubmission.completed.id));assert.ok(!rollback.tables.runs.some(x=>x.id===r.newSubmission.completed.id));
 for(const t of ['run_dialog_bindings','dialogs','dialog_selection','local_connections','project_dialog_defaults','tool_policies','policy_action_scopes']){
  for(const row of original.tables[t])assert.ok(target.tables[t].some(x=>JSON.stringify(x)===JSON.stringify(row)),'original '+t+' row missing');
  assert.deepEqual(rollback.tables[t],original.tables[t],t+' restored exactly');
 }
 for(const [task,db]of [[r.fixture,original],[r.newSubmission,target]]){
  assert.equal(task.completed.status,'Завершено');assert.deepEqual(successfulArtifact(db,task.completed.id,task.artifact),task.receipt);
  assert.deepEqual(db.tables.run_dialog_bindings.find(x=>x.run===task.completed.id),task.binding);
  assert.equal(task.posts.length,2);for(const post of task.posts){assert.equal(sha(post.raw),post.sha256);assert.deepEqual(JSON.parse(post.raw),post.body)}
  const [a,b]=task.posts;assert.equal(a.response.choices[0].finish_reason,'tool_calls');assert.equal(b.response.choices[0].finish_reason,'stop');
  const tool=a.response.choices[0].message.tool_calls[0];assert.equal(tool.function.name,'files_read');assert.ok(b.body.messages.some(m=>m.role==='tool'&&m.tool_call_id===tool.id&&m.content.includes('UPGRADE_SELECTED_SYNTHETIC_SOURCE')));
 }
 assert.equal(r.provider.requests.filter(x=>x.method==='POST').length,4);
 const viewers=Object.entries(r.viewers);assert.equal(viewers.length,2);
 for(const [label,v]of viewers){
  const db=label.startsWith('upgraded')?target:rollback;assert.notEqual(v.viewerRun.id,r.fixture.completed.id);assert.equal(v.providerPostDelta,0);
  assert.ok(db.tables.runs.some(x=>x.id===v.viewerRun.id));assert.equal(sha(Buffer.from(v.bytesBase64,'base64')),r.fixture.artifact.sha256);assert.equal(v.sha256,r.fixture.artifact.sha256);assert.equal(v.text,Buffer.from(v.bytesBase64,'base64').toString());
  assert.match(v.meta,new RegExp(r.fixture.completed.id));assert.match(v.meta,new RegExp(r.fixture.artifact.sha256));
  assert.deepEqual(db.tables.events.filter(x=>x.run===v.viewerRun.id),v.events);
  const invocations=v.events.map(e=>JSON.parse(e.detail)).filter(e=>e.kind==='ToolInvocation');assert.deepEqual(invocations.map(e=>({tool:e.tool,path:e.args.path})),[{tool:'files_read_text',path:path.basename(r.fixture.artifact.path)},{tool:'files_read',path:'source.txt'},{tool:'files_read',path:'source.txt'},{tool:'files_read_text',path:path.basename(r.fixture.artifact.path)}],'integrity read, source validation/freshness, final artifact read only');
  assert.ok(v.events.some(e=>{const d=JSON.parse(e.detail);return d.kind==='Receipt'&&d.outcome==='succeeded'&&d.detail?.sha256===v.sha256}));
  for(const suffix of ['.png','-exact-text.png','-receipt.png'])assert.ok(fs.statSync(path.join(root,label+suffix)).size>100);
 }
 const external=json(path.join(root,'external-final.json')),before=json(path.join(root,'external-before.json')),after=json(path.join(root,'external-after-update.json'));
 assert.deepEqual(external,after);for(const file of before)assert.deepEqual(external.find(x=>x.path===file.path),file);
 for(const file of r.externalBytes){const bytes=Buffer.from(file.base64,'base64');assert.equal(bytes.length,file.bytes);assert.equal(sha(bytes),file.sha256);assert.deepEqual(external.find(x=>x.path===file.path),Object.fromEntries(Object.entries(file).filter(([k])=>k!=='base64')));
  const portable=path.join(root,'external-bytes',file.sha256);assert.equal(sha(fs.readFileSync(portable)),file.sha256);
  if(live){assert.equal(sha(fs.readFileSync(file.path)),file.sha256);const stat=fs.statSync(file.path,{bigint:true});for(const key of ['dev','ino','mtimeNs','ctimeNs'])assert.equal(String(stat[key]),file[key])}
 }
 assert.ok(external.some(x=>x.path===r.newSubmission.artifact.path));assert.ok(!external.some(x=>x.path===r.recoveryFixture.pending.preview.resource));
 assert.equal(external.find(x=>x.path===r.recoveryFixture.unknown.preview.resource).sha256,r.recoveryFixture.effectSentinel.sha256);
 const f=r.recoveryFixture;assert.equal(f.pending.receiptCounts.dispatched,0);assert.equal(f.unknown.receiptCounts.dispatched,1);assert.equal(f.unknown.receiptCounts.unknown,1);assert.equal(f.unknown.receiptCounts.succeeded,0);
 assert.equal(r.launches.length,3);assert.equal(r.closed.length,3);
 for(const [i,directory]of [r.profile,r.profile,r.rollback].entries()){
  const l=r.launches[i];assert.equal(l.directory,directory);assert.equal(l.executablePath,path.join(r.appPath,'Contents/MacOS/VardoAI'));assert.ok(l.process.includes(l.executablePath));assert.ok(l.openFiles.includes(path.join(directory,'vardo.sqlite')));assert.ok(r.closed.some(c=>c.pid===l.pid&&c.absent));
 }
 if(live){assert.equal(sha(fs.readFileSync(path.join(r.profile,'vardo.sqlite'))),r.targetHashBeforeRollback);assert.ok(!fs.existsSync(f.pending.preview.resource))}
 return {status:'PASS',schema:[14,14,14],originalRuns:original.tables.runs.length,originalEvents:original.tables.events.length,targetRuns:target.tables.runs.length,rollbackRuns:rollback.tables.runs.length,oldRunId:r.fixture.completed.id,newRunId:r.newSubmission.completed.id,dialogId:r.originalDialogId,viewerRunIds:viewers.map(([,v])=>v.viewerRun.id),startupCounters:{target:r.upgradedIdle.counters,rollback:r.rollbackIdle.counters},protectedOpenNote:'one explicitly allowed v2-checkpoint source revalidation per startup; old-runtime baseline agrees; NOT zero opens',providerLabel:'four deterministic loopback POSTs, no live inference',liveExternalReadback:live};
}
export function verifyDirectory(root,options={}){
 const manifestPath=path.join(root,'portable-manifest.json');
 if(fs.existsSync(manifestPath))for(const item of json(manifestPath).files){assert.equal(sha(fs.readFileSync(path.join(root,item.path))),item.sha256,'portable evidence hash: '+item.path)}
 return verifyReport(json(path.join(root,'evidence.json')),root,options);
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 try{console.log(JSON.stringify(verifyDirectory(path.resolve(process.argv[2]??'.'),{live:process.argv.includes('--live-readback')}),null,2))}
 catch(e){console.error(JSON.stringify({status:'FAIL',firstFailedAssertion:e.message,stack:e.stack},null,2));process.exitCode=1}
}
