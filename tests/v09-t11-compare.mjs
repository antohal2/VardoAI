// Deterministic A/B comparison. Both inputs must be executed reports, not mock data.
// node tests/v09-t11-compare.mjs /absolute/baseline /absolute/candidate /absolute/new-comparison.json
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
assert.equal(process.argv.length,5);assert.ok(process.argv.slice(2).every(path.isAbsolute));
const [baseDir,candidateDir,out]=process.argv.slice(2),sha=b=>createHash('sha256').update(b).digest('hex');
async function read(dir){const bytes=await fs.readFile(path.join(dir,'report.json')),r=JSON.parse(bytes);return {r,sha256:sha(bytes)};}
const base=await read(baseDir),candidate=await read(candidateDir);
const comparison={schema:'v09-t11-compare-v1',baseline:{dir:baseDir,sha256:base.sha256},candidate:{dir:candidateDir,sha256:candidate.sha256},checks:[]};
async function check(name,fn){try{const facts=await fn();comparison.checks.push({name,status:'PASS',facts:facts??null});}catch(e){comparison.checks.push({name,status:'FAIL',error:String(e)});}}
await check('same actual harness/observer/fixture bytes in both runs',async()=>{const hashes={};for(const f of ['v09-t11-packaged.mjs','v09-t11-observer.mjs','b038-panel-fixture.mjs']){const a=sha(await fs.readFile(path.join(baseDir,f))),b=sha(await fs.readFile(path.join(candidateDir,f)));assert.equal(a,b,f);hashes[f]=a;}return hashes;});
await check('same matrix, check names and long Unicode input fixture',()=>{assert.deepEqual(base.r.matrix.map(x=>x.key),candidate.r.matrix.map(x=>x.key));assert.deepEqual(base.r.checks.map(x=>x.name),candidate.r.checks.map(x=>x.name));assert.equal(base.r.creator.prompt,candidate.r.creator.prompt);const resource=r=>path.isAbsolute(r.checkpointBefore.resource)?path.relative(r.creator.folder,r.checkpointBefore.resource):r.checkpointBefore.resource;assert.equal(resource(base.r),resource(candidate.r));});
function summary(r){const themes={};for(const t of ['light','dark']){const rows=r.matrix.filter(x=>x.key.startsWith(t)),colors=rows.flatMap(x=>x.colors??[]);themes[t]={minimumTextContrast:Math.min(...colors.map(c=>c.textContrast)),minimumBActionBoundary:Math.min(...colors.filter(c=>c.selector==='#otherPending button').map(c=>c.border.contrast)),focusOutline:r.focus[t]?.colors.map(c=>({selector:c.selector,ratio:c.outline.contrast,width:c.outline.width,style:c.outline.style})),matrixRows:rows.length};}return {productVerdict:r.verdict,totals:r.totals,themes,package:r.packageAfter,screenshots:r.screenshots.length,stop:r.stop?{first:r.stop.first,second:r.stop.second}:null,unknown:r.unknown?.scope,notRun:r.notRun};}
comparison.baseline.summary=summary(base.r);comparison.candidate.summary=summary(candidate.r);
comparison.outcomes=base.r.checks.map((b,i)=>({name:b.name,baseline:b.status,candidate:candidate.r.checks[i]?.status??'MISSING'}));
comparison.regressions=comparison.outcomes.filter(c=>c.baseline==='PASS'&&c.candidate!=='PASS');comparison.improvements=comparison.outcomes.filter(c=>c.baseline==='FAIL'&&c.candidate==='PASS');
comparison.verdict=comparison.checks.some(c=>c.status==='FAIL')?'FAIL_COMPARABILITY':comparison.regressions.length?'FAIL_REGRESSION':candidate.r.verdict==='PASS_BOUNDED_SYNTHETIC'?'PASS_BOUNDED_SYNTHETIC':'FAIL_CANDIDATE';
await fs.writeFile(out,JSON.stringify(comparison,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({verdict:comparison.verdict,baseline:comparison.baseline.summary,candidate:comparison.candidate.summary,regressions:comparison.regressions,improvements:comparison.improvements.length},null,2));if(comparison.verdict!=='PASS_BOUNDED_SYNTHETIC')process.exitCode=1;
