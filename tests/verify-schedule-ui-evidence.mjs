// Independent saved-evidence check. No app launch, network or provider requests.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {execFileSync} from 'node:child_process';
import * as asar from '@electron/asar';
const file='docs/reports/B031_PACKAGED_EVIDENCE.json',bytes=await fs.readFile(file),e=JSON.parse(bytes),sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(e.status,'PASS');assert.equal(e.caseCount,e.cases.length);
const archive=path.join(path.dirname(e.executablePath),'../Resources/app.asar');assert.equal(sha(await fs.readFile(archive)),e.archiveHash);
for(const [f,h]of Object.entries(e.packaged)){assert.equal(sha(await fs.readFile(f)),h,'current source '+f);assert.equal(sha(asar.extractFile(archive,f)),h,'archive '+f)}
const build=JSON.parse(asar.extractFile(archive,'core/documents-build.json'));
for(const [f,h]of Object.entries(build.sources))assert.equal(sha(await fs.readFile(f)),h,f);
const native={};for(const name of ['files-helper','documents-helper']){assert.equal(asar.statFile(archive,'core/'+name).unpacked,true,'native helper physically unpacked');const target=archive+'.unpacked/core/'+name;native[name]=sha(await fs.readFile(target));assert.equal(native[name],build.binaries[name]);execFileSync('codesign',['--verify','--strict',target]);}
execFileSync('codesign',['--verify','--deep','--strict',path.join(path.dirname(e.executablePath),'../..')]);
assert.equal(sha(await fs.readFile(e.screenshot)),e.screenshotHash);
const db=new DatabaseSync(path.join(e.root,'profile/vardo.sqlite'),{readOnly:true});let manual;
try{assert.equal(db.prepare('pragma quick_check').get().quick_check,'ok');const occurrences=db.prepare('select * from schedule_occurrences order by id').all();assert.deepEqual(JSON.parse(JSON.stringify(occurrences)),e.durable.occurrences);manual=db.prepare("select r.*,e.detail from events e join runs r on r.id=e.run where e.type='schedule:manual_origin' order by r.created,r.id").all();assert.equal(manual.length,e.durable.manualOrigins.length);for(const r of manual){const origin=JSON.parse(r.detail);assert.equal(origin.origin,'manual');assert.equal(origin.projectId,r.folder);assert.equal(origin.scheduledForUTC,null);assert.ok(!['Выполняется','В очереди','Ожидает подтверждения'].includes(r.status));}}
finally{db.close()}
const verifiedFiles=[];for(const c of e.cases){if(c.label==='UI-Run-Now-real-local-file-exact-broker-receipt-independent-readback'){const actual=sha(await fs.readFile(c.run.result));assert.equal(actual,c.sha256);assert.equal(actual,c.receipt.detail.sha256);verifiedFiles.push({path:c.run.result,sha256:actual,outcome:'succeeded'})}if(c.label==='real-write-lost-success-receipt-truthful-unknown-no-manual-replay'){assert.equal(c.run.state,'Нужна проверка результата');assert.equal(c.unknownReceipt.outcome,'unknown');const actual=sha(await fs.readFile(c.path));assert.equal(actual,c.sha256);verifiedFiles.push({path:c.path,sha256:actual,outcome:'unknown despite existing local file; no inferred success'})}}
assert.equal(verifiedFiles.length,2);assert.equal(e.wire.requests.length,6);assert.ok(e.wire.requests.every(r=>r.body.model==='b031-model'));assert.equal(e.build.sharedArchiveBefore,e.build.sharedArchiveAfter);assert.equal(sha(await fs.readFile(e.build.sharedArchive)),e.build.sharedArchiveBefore);
const result={status:'PASS',observedAt:new Date().toISOString(),artifact:file,evidenceHash:sha(bytes),archiveHash:e.archiveHash,sourceFilesChecked:Object.keys(e.packaged).length,native,caseCount:e.caseCount,manualRuns:manual.length,recordedSyntheticProviderRequests:e.wire.requests.length,newProviderRequests:0,verifiedFiles,sharedArchiveUnchanged:true};
await fs.writeFile('docs/reports/B031_PACKAGED_VERIFICATION.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
