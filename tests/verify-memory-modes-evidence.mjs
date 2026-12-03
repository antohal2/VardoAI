// Saved-evidence validation only: no app launch, native answers or provider calls.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
const sha=b=>createHash('sha256').update(b).digest('hex');
const file='docs/reports/B025_PACKAGED_EVIDENCE.json',bytes=await fs.readFile(file),e=JSON.parse(bytes);
assert.equal(e.status,'PASS');assert.equal(e.modelRequests,0);assert.equal(e.observed.requests.length,0);assert.equal(e.counts.cases,e.cases.length);
assert.equal(new Set(e.cases.map(c=>c.label)).size,e.cases.length);
const archive=path.resolve(path.dirname(e.executablePath),'../Resources/app.asar');assert.equal(sha(await fs.readFile(archive)),e.archiveHash);
for(const [file,hash]of Object.entries(e.packaged))assert.equal(sha(await fs.readFile(file)),hash,file);
const db=new DatabaseSync(path.join(e.root,'profile/vardo.sqlite'),{readOnly:true});
try{
 assert.equal(db.prepare('pragma quick_check').get().quick_check,'ok');assert.equal(db.prepare('pragma foreign_key_check').all().length,0);
 const normalized=rows=>JSON.parse(JSON.stringify(rows)).sort((a,b)=>a.id?.localeCompare(b.id)??JSON.stringify(a).localeCompare(JSON.stringify(b)));
 for(const [table,key]of [['memory_records','records'],['memory_index','index'],['memory_candidates','candidates'],['memory_rules','rules']]){const rows=db.prepare('select * from '+table).all();assert.deepEqual(normalized(rows),normalized(e[key]),table);assert.equal(rows.length,e.counts[key],key)}
 const edited=e.cases.find(c=>c.label==='manual-edit-wins-auto-conflict-separate-explicit-version');const r=db.prepare('select * from memory_records where id=?').get(edited.edit.id);assert.equal(r.text,'manually corrected priority');assert.equal(r.revision,2);assert.equal(r.acquisition,null);assert.notEqual(edited.version.id,r.id);
 const src=e.cases.find(c=>c.label==='source-over-project-over-default-inherit-manual-suppresses-reads-source-revision-pinned').source;
 assert.equal(db.prepare('select enabled from project_sources where id=?').get(src.id).enabled,0);
 for(const row of e.records.filter(r=>JSON.parse(r.evidence).kind==='source'))assert.equal(sha(await fs.readFile(path.join(JSON.parse(row.evidence).root,JSON.parse(row.evidence).path))),JSON.parse(row.evidence).sourceRevision);
}finally{db.close()}
if(process.env.B025_BASELINE){
 const baseline=JSON.parse(await fs.readFile(process.env.B025_BASELINE)),allowed=new Set(['core/memory.mjs','desktop/index.html','desktop/main.cjs','desktop/storage-schema.cjs','desktop/ui.js','scripts/package.mjs']),changed=[];
 for(const [file,hash]of Object.entries(baseline)){if(sha(await fs.readFile(file))!==hash){assert.ok(allowed.has(file),'Unrelated existing file changed: '+file);changed.push(file)}}
 console.log(JSON.stringify({baselinePreserved:true,changedExisting:changed}));
}
console.log(JSON.stringify({status:'PASS',kind:'independent-saved-evidence-validation',evidenceSha256:sha(bytes),archiveSha256:e.archiveHash,counts:e.counts,sourceHashes:Object.keys(e.packaged).length,newProviderRequests:0}));
