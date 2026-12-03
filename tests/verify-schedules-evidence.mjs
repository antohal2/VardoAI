import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
const sha=b=>createHash('sha256').update(b).digest('hex');
const e=JSON.parse(await fs.readFile('docs/reports/B029_PACKAGED_EVIDENCE.json'));
assert.equal(e.status,'PASS');assert.equal(e.caseCount,e.cases.length);assert.equal(new Set(e.cases.map(c=>c.label)).size,e.caseCount);
for(const [f,h]of Object.entries(e.packaged))assert.equal(sha(await fs.readFile(f)),h,'source drift: '+f);
assert.equal(sha(await fs.readFile(path.resolve(e.executablePath,'../../Resources/app.asar'))),e.archiveHash);
assert.equal(sha(await fs.readFile(e.screenshot)),e.screenshotHash);
const db=new DatabaseSync(path.join(e.root,'profile/vardo.sqlite'),{readOnly:true});
try{
 assert.equal(db.prepare('pragma quick_check').get().quick_check,'ok');
 const rows=db.prepare('select * from schedules').all(),revisions=db.prepare('select * from schedule_revisions order by schedule,revision').all();
 assert.deepEqual(rows.map(r=>({...r})),e.durable.rows);assert.deepEqual(revisions.map(r=>({...r})),e.durable.revisions);assert.equal(db.prepare('select count(*) n from runs').get().n,0);
 for(const row of rows){const p=JSON.parse(row.payload),history=revisions.filter(r=>r.schedule===row.id);assert.equal(history.length,row.revision);assert.equal(history.at(-1).payload,row.payload);assert.equal(p.id,row.id);assert.equal(p.projectId,row.project);assert.equal(p.definitionRevision,row.revision);for(const [i,r]of history.entries()){assert.equal(r.revision,i+1);assert.equal(r.project,row.project)}}
 console.log(JSON.stringify({status:'PASS',caseCount:e.caseCount,schedules:rows.length,revisions:revisions.length,runs:0,sourceHashes:Object.keys(e.packaged).length,archiveHash:e.archiveHash}));
}finally{db.close()}
