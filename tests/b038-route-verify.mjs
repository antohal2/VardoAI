// Offline read-only verification of the preserved packaged navigation attempt.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),asar=require('@electron/asar');
const filename=path.resolve(process.argv[2]??'');assert.ok(filename.endsWith('/report.json'));
const r=JSON.parse(await fs.readFile(filename,'utf8')),sha=b=>createHash('sha256').update(b).digest('hex'),hash=async p=>sha(await fs.readFile(p));
assert.equal(r.verdict,'PASS_BOUNDED');assert.equal(r.checks.length,11);assert.ok(r.checks.every(c=>c.status==='PASS'));
assert.equal(await hash(r.source),r.before.source);assert.deepEqual(r.before,r.after);
const archive=path.join(r.bundle,'Contents/Resources/app.asar');assert.equal(await hash(archive),r.before.archive);assert.equal(await hash(path.join(r.bundle,'Contents/MacOS/VardoAI')),r.before.executable);
for(const [f,h]of Object.entries(r.runtimeHashes))assert.equal(sha(asar.extractFile(archive,f)),h,f);
assert.equal(await hash(r.frozenDatabase),r.frozenDatabaseHash);
const db=new DatabaseSync(r.frozenDatabase,{readOnly:true}),read=t=>db.prepare('select * from '+t).all(),plain=x=>JSON.parse(JSON.stringify(x));
assert.equal(db.prepare('pragma quick_check').get().quick_check,'ok');assert.equal(db.prepare('pragma foreign_key_check').all().length,0);
const target=r.fixture.target,row=db.prepare('select * from background_approvals where id=?').get(target.id),payload=JSON.parse(row.payload);
assert.equal(row.state,'waiting_approval');assert.equal(row.reason,'RESTART_REVALIDATED_NO_GRANT');assert.equal(row.digest,target.digest);assert.equal(sha(row.payload),row.digest);assert.equal(row.payload,r.seed.background_approvals.find(a=>a.id===target.id).payload);assert.equal(payload.readConsent,null);assert.equal(payload.preview.tool,'files_read');assert.equal(payload.runId,target.runId);
const occurrence=db.prepare('select * from schedule_occurrences where id=?').get(target.occurrenceId);assert.equal(occurrence.state,'waiting_approval');assert.equal(occurrence.runId,target.runId);
assert.equal(read('run_dialog_bindings').filter(b=>b.run===target.runId).length,0,'scheduled Run must not invent a dialog binding');
const runs=read('runs'),events=read('events');assert.equal(runs.length,r.seed.runs.length+2);assert.deepEqual(plain(read('tool_policies')),r.seed.tool_policies);
for(const e of r.seed.events)assert.deepEqual(plain(events.find(n=>n.run===e.run&&n.seq===e.seq)),e);
for(const id of [r.parallelA.id,r.denial.run.id]){const run=runs.find(x=>x.id===id);assert.ok(['Отклонено','Остановлено'].includes(run.status));assert.equal(run.folder,r.fixture.A);assert.equal(runs.filter(x=>x.prompt===run.prompt).length,1)}
assert.equal(events.filter(e=>e.run===target.runId&&/consent|ToolInvocation|Receipt|dispatch/i.test(e.type)).length,0,'waiting B has no consent or dispatch');
for(const p of r.probes){assert.equal(p.opens.length,0);assert.equal(p.helpers.length,0);assert.equal(p.fetch.filter(f=>f.method==='POST').length,0)}assert.equal(r.requests.filter(q=>q.method==='POST').length,0);
for(const key of ['B-notification','B-restart']){const s=r.states[key],route=r.fixture.routes[r.fixture.B];assert.equal(s.folder,r.fixture.B);assert.equal(s.dialogState.activeDialogId,route.dialog.id);assert.equal(s.dialogState.connections.find(c=>c.connectionId===route.connection.connectionId).origin,r.origin);assert.equal(s.backgroundOpen.runId,target.runId);assert.deepEqual(s.dialogRuns.map(x=>x.id),[r.fixture.bid]);assert.equal(s.runs.find(x=>x.id===target.runId).route,null)}
assert.equal(r.boundNavigationViaUI,true);const input=r.uiEvents.flatMap(x=>x.events);assert.equal(input.filter(e=>e.type==='click'&&e.runId===r.fixture.bid&&e.trusted).length,1);assert.equal(input.filter(e=>e.type==='key'&&e.key==='Enter'&&e.meta&&e.trusted).length,2);
assert.equal(r.denial.rendererFocusAfterInjectedDeny,'prompt');assert.equal(r.denial.nativeOptions.defaultId,0);assert.equal(r.denial.nativeOptions.cancelId,0);assert.equal(r.denial.nativeOptions.buttons[0],'Отклонить');
for(const s of r.sourceFiles){assert.deepEqual(s.entries,['source.txt']);assert.equal(await hash(path.join(s.project,'source.txt')),s.sha256)}
db.close();const result={verdict:'PASS_BOUNDED_OFFLINE',report:filename,reportSHA256:await hash(filename),archiveSHA256:r.before.archive,databaseSHA256:r.frozenDatabaseHash,originalSnapshotUnchanged:true,providerPOSTs:0,protectedSourceOpens:0,newRuns:2,notification:'Current packaged callback simulated; historical real native click is explicitly separate',nativeKeys:'NOT_RUN; native option config captured, denial injected',finalCandidate:false};
await fs.writeFile(path.join(path.dirname(filename),'independent-verification.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
