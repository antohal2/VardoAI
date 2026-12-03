// Independent validation of saved B023 evidence, current synthetic disk state,
// durable SQLite provenance/receipts, and the final packaged runtime bytes.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {verifyArtifactReceipt} from '../core/artifacts.mjs';
const filename=process.argv[2]??'docs/reports/B023_PACKAGED_EVIDENCE.json',bytes=fs.readFileSync(filename),e=JSON.parse(bytes),sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(e.status,'PASS');assert.equal(e.liveInference,'NOT_RUN');assert.equal(e.counts.cases,e.cases.length);assert.equal(e.counts.artifacts,e.artifacts.length);assert.equal(e.counts.deterministicModelRequests,e.observed.requests.length);assert.equal(e.observed.requests.length,4);
assert.ok(e.root.startsWith(path.join(process.env.HOME,'.hermes/cache/scratch/b023-packaged-')));
assert.equal(sha(fs.readFileSync(path.join(path.dirname(e.executablePath),'../Resources/app.asar'))),e.archiveHash);
for(const [f,h]of Object.entries(e.packaged.hashes))assert.equal(sha(fs.readFileSync(f)),h,f);
for(const [f,h]of Object.entries(e.packaged.build.sources))assert.equal(sha(fs.readFileSync(f)),h,f);
assert.deepEqual(e.packaged.binaries,e.packaged.build.binaries);
const db=new DatabaseSync(path.join(e.root,'profile/vardo.sqlite'),{readOnly:true});let rows;try{rows=db.prepare("select run,type,detail from events where type like 'artifact:%' or type like 'v1:%' order by seq").all().map(row=>({...row,payload:JSON.parse(row.detail)}))}finally{db.close()}
const actual=rows.filter(r=>r.payload.kind==='Artifact').map(r=>r.payload);assert.deepEqual(actual,e.artifacts);const checked=[];
const changed=e.cases.find(c=>c.label==='same-byte-replaced-and-content-changed-target-refused');assert.equal(changed.changed.code,'ARTIFACT_CHANGED');assert.equal(changed.replacement.code,'ARTIFACT_CHANGED');
const intentionallyChanged=e.cases.find(c=>c.label==='MD-TXT-CSV-disk-hashes-unit-source-revisions-completeness').artifacts.find(a=>a.format==='txt').id;
for(const a of actual){assert.ok(a.path.startsWith(e.root+'/'));assert.equal(a.path,path.join(a.rootId,a.relativePath));const events=rows.filter(r=>r.run===a.creatorRunId).map(r=>r.payload);verifyArtifactReceipt(a,events);const stat=fs.lstatSync(a.path);assert.equal(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1,true);assert.equal(`${stat.dev}:${stat.ino}`,a.identity);const actualHash=sha(fs.readFileSync(a.path));if(a.id===intentionallyChanged)assert.notEqual(actualHash,a.sha256);else assert.equal(actualHash,a.sha256);if(a.basis.startsWith('deterministic')){const text=fs.readFileSync(a.path,'utf8');if(a.id!==intentionallyChanged){assert.ok(text.includes(a.creatorRunId));assert.ok(text.includes(a.lineage[0].sourceRunId));assert.ok(text.includes(a.lineage[0].revision));}assert.equal(a.completeness,a.lineage[0].completeness)}if(a.format==='csv')assert.equal(a.csv.formulaPolicy,'leading-apostrophe');checked.push({id:a.id,creatorRunId:a.creatorRunId,path:a.path,sha256:actualHash,state:a.id===intentionallyChanged?'INTENTIONALLY_CHANGED_TARGET':'MATCHES_RECEIPT'});}
console.log(JSON.stringify({status:'PASS_SAVED_EVIDENCE_AND_DISK',evidence:filename,evidenceSHA256:sha(bytes),archiveSHA256:e.archiveHash,counts:e.counts,checked,newProviderRequests:0,liveInference:'NOT_RUN'},null,2));
