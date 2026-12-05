// Offline independent readback; no app launch, inference, or synthetic data changes.
// node tests/v09-cache-verify.mjs /absolute/cache/{historical,final}-confirmed
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {sha} from './b038-panel-fixture.mjs';
const token='UI09_CACHE_FORBIDDEN_TRANSIENT_CANARY';
const names=['T04-control-cache-return','T04-memoryLineage-nonempty','T04-exact-artifact-removed','T04-exact-artifact-removed-after-restore','T05-failed-Core-state','T05-delayed-superseded-settings','T05-superseded-state-retained','T05-superseded-state-removed'];
function noForbidden(o,{initialClear=false}={}){
 assert.equal(o.hidden,true);assert.equal(o.text,'');let cleared=false;
 for(const row of o.mutations){
  const allowed=initialClear&&!cleared&&row.type==='childList'&&row.removed.join('').includes(token)&&row.added.length===0&&row.current==='';
  if(allowed){cleared=true;assert.equal(row.authorizedInitialRemoval,true);continue;}
  assert.ok(![row.oldValue,row.current,...row.added,...row.removed].some(t=>t?.includes(token)),'transient forbidden bytes including oldValue');
 }
 if(initialClear)assert.equal(cleared,true);
}
function validate(d){
 assert.equal(d.verdict,'PASS_BOUNDED_SYNTHETIC');assert.equal(d.fatal,undefined);assert.deepEqual(d.errors,[]);
 assert.deepEqual(d.checks.map(c=>c.name),names);assert.deepEqual(d.totals,{PASS:8,FAIL:0});assert.deepEqual(d.packageBefore,d.packageAfter);assert.deepEqual(d.pendingBefore,d.pendingAfter);
 assert.ok(d.observerSelfTest.some(m=>m.oldValue===token));assert.equal(d.parkingIntervals.length,8);
 for(const c of d.checks){assert.equal(c.status,'PASS');for(const [k,v]of Object.entries(c.delta))assert.equal(v,k==='focusRun'&&![3,4,5].includes(names.indexOf(c.name))?1:0,c.name+' '+k);}
 for(const delta of d.parkingIntervals)for(const[k,v]of Object.entries(delta))assert.equal(v,k==='focusRun'?1:0);
 const by=Object.fromEntries(d.checks.map(c=>[c.name,c]));
 assert.equal(sha(Buffer.from(by[names[0]].facts.text)),d.creator.artifacts[0].sha256);
 for(const n of names.slice(1,6))noForbidden(by[n].facts,{initialClear:n===names[3]});
 for(const n of names.slice(6)){noForbidden(by[n].facts.gap);if(n===names[7])noForbidden(by[n].facts.final);else assert.equal(sha(Buffer.from(by[n].facts.final.text)),d.creator.artifacts[0].sha256);}
 assert.equal(by[names[5]].facts.settings,true);
 assert.equal(by[names[4]].facts.creator,d.pending.runId);
 assert.ok(d.faultObservations.some(o=>o.channel==='v:artifact'&&o.lineage?.length));
 assert.ok(d.faultObservations.some(o=>o.removed));assert.ok(d.faultObservations.some(o=>o.rejected));assert.ok(d.faultObservations.filter(o=>o.held&&o.released).length>=5);
 const epochs=d.faultObservations.filter(o=>o.epochs).map(o=>JSON.stringify(o.epochs));assert.equal(new Set(epochs).size,1,'artifact deletion tests retain identical epochs');
 return by;
}
assert.ok(process.argv.length>=3&&process.argv.slice(2).every(path.isAbsolute));
const output={schema:'v09-cache-offline-verification-v1',newProviderRequests:0,results:[],negativeControls:[]};
for(const dir of process.argv.slice(2)){
 const raw=await fs.readFile(path.join(dir,'report.json')),d=JSON.parse(raw);validate(d);
 // Recompute canary matches rather than trusting serialized forbidden flags.
 for(const field of ['oldValue','current','added','removed']){
  const bad=structuredClone(d),m={type:field==='oldValue'?'characterData':'childList',oldValue:null,current:'',added:[],removed:[],forbidden:false};m[field]=['added','removed'].includes(field)?[token]:token;bad.checks[1].facts.mutations.push(m);assert.throws(()=>validate(bad),/transient forbidden/);output.negativeControls.push({report:dir,field,rejected:true});
 }
 const badDelta=structuredClone(d);badDelta.checks[0].delta.artifactIPC=1;assert.throws(()=>validate(badDelta));output.negativeControls.push({report:dir,field:'extra-artifact-IPC',rejected:true});
 const archive=path.join(d.bundle,'Contents/Resources/app.asar'),asar=createRequire(import.meta.url)('@electron/asar');
 for(const[f,h]of Object.entries(d.packageBefore))assert.equal(sha(await fs.readFile(path.join(d.bundle,'Contents',f))),h);
 for(const[f,h]of Object.entries(d.runtimeHashes))assert.equal(sha(asar.extractFile(archive,f)),h);
 execFileSync('codesign',['--verify','--deep','--strict',d.bundle]);
 const db=new DatabaseSync(path.join(dir,'frozen.sqlite'),{readOnly:true});let durable;
 try{
  db.exec('pragma busy_timeout=5000');const creator=db.prepare('select * from runs where id=?').get(d.creator.id);assert.equal(creator.status,'Завершено');assert.equal(creator.folder,d.creator.artifacts[0].projectId);
  const events=db.prepare('select * from events where run=? order by seq').all(d.creator.id).map(e=>JSON.parse(e.detail));const artifact=d.creator.artifacts[0];
  const receipt=events.find(e=>e.kind==='Receipt'&&e.outcome==='succeeded'&&e.runId===creator.id&&e.detail?.path===artifact.path&&e.detail?.sha256===artifact.sha256);assert.ok(receipt,'independent durable creator receipt');
  assert.ok(events.some(e=>e.kind==='Artifact'&&e.id===artifact.id&&e.creatorRunId===creator.id&&e.sha256===artifact.sha256));
  const bytes=await fs.readFile(artifact.path),savedBytes=await fs.readFile(path.join(dir,'artifact.md')),stat=await fs.stat(artifact.path,{bigint:true});assert.equal(sha(savedBytes),artifact.sha256);assert.deepEqual(savedBytes,bytes);assert.equal(sha(bytes),artifact.sha256);assert.equal(`${stat.dev}:${stat.ino}`,artifact.identity);
  const pending=db.prepare('select * from background_approvals where id=?').get(d.pending.id);assert.equal(pending.state,'waiting_approval');assert.equal(pending.digest,d.pendingBefore.digest);assert.deepEqual({...pending},d.coreRows.approvals.find(r=>r.id===pending.id));
  durable={creator:creator.id,artifactId:artifact.id,artifactSHA256:sha(bytes),identity:artifact.identity,checkpointId:pending.id,checkpointDigest:pending.digest,state:pending.state};
 }finally{db.close();}
 output.results.push({dir,verdict:'PASS_BOUNDED_SYNTHETIC',reportSHA256:sha(raw),sqliteSHA256:sha(await fs.readFile(path.join(dir,'frozen.sqlite'))),package:d.packageBefore,runtimeHashes:d.runtimeHashes,historicalRendererMatches575284b:d.runtimeHashes['desktop/ui.js']===d.historicalHEADRenderer,checks:d.checks.length,durable});
}
assert.equal(output.results.length,2,'Compare one historical and one final execution');assert.equal(output.results[0].historicalRendererMatches575284b,true);assert.notEqual(output.results[0].package['Resources/app.asar'],output.results[1].package['Resources/app.asar']);assert.notEqual(output.results[0].runtimeHashes['desktop/ui.js'],output.results[1].runtimeHashes['desktop/ui.js']);
output.comparison='Both exact archives pass 8/8 bounded synthetic cache cases; distinct archives/renderers, no behavioral regression in this matrix.';
const target=path.join(path.dirname(process.argv[2]),'verification.json');await fs.writeFile(target,JSON.stringify(output,null,2)+'\n');console.log(JSON.stringify({verdict:'PASS',reports:output.results.length,checks:output.results.reduce((n,r)=>n+r.checks,0),negativeControls:output.negativeControls.length,target},null,2));
