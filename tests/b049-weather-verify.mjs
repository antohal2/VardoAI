// Offline only. Usage: node tests/b049-weather-verify.mjs /absolute/dist/b049-weather-ATTEMPT
// Always creates a fresh sidecar directory; never changes original captured evidence.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createRequire} from 'node:module';
import {sha,parseStdio,verifyEvidence} from './b049-weather-evidence.mjs';
const require=createRequire(import.meta.url),asar=require('@electron/asar');
if(process.argv.length!==3||!path.isAbsolute(process.argv[2]))throw Error('Usage: node tests/b049-weather-verify.mjs /absolute/dist/b049-weather-ATTEMPT');
const dir=process.argv[2],sidecar=await fs.mkdtemp(path.join(dir,'verification-'));
const summary={verification:'RUNNING',acceptance:'BLOCKED',newProviderRequests:0,sidecar,checks:[],errors:[]};
const check=async(name,fn)=>{try{await fn();summary.checks.push(name)}catch(error){summary.errors.push({check:name,message:error.message});process.exitCode=1}};
let e,rows;
await check('original immutable evidence',async()=>{const bytes=await fs.readFile(path.join(dir,'evidence.json'));summary.evidenceSHA256=sha(bytes);e=JSON.parse(bytes);summary.originalStatus=e.status;summary.originalBlocker=e.blocker??e.collectionError??null;});
if(e){
 await check('exact app/server/observer identity',async()=>{
  assert.equal(sha(await fs.readFile(e.archive)),e.archiveBefore);assert.equal(e.archiveBefore,e.archiveAfter);assert.equal(sha(await fs.readFile(e.executablePath)),e.executableSHA256);assert.equal(e.signatureVerified,true);assert.equal(e.provenance.sdkVersion,'1.32.1');assert.equal(e.provenance.unchanged,true);
  for(const [f,h]of Object.entries(e.provenance.files))assert.equal(sha(await fs.readFile(f)),h,'unchanged '+f);
  const entry=e.provenance.entry;assert.ok(entry.endsWith('/@modelcontextprotocol/sdk/dist/esm/examples/server/mcpServerOutputSchema.js'));
  assert.deepEqual(e.configuration.args,[e.provenance.observer,'weather',e.root,entry]);assert.equal(e.configuration.transport,'stdio');assert.equal(e.configuration.cwd,e.root);
  const runtimeFiles=['core/model-tools.mjs','core/mcp.mjs','core/mcp-client.mjs','core/run.mjs','core/lmstudio.mjs','desktop/main.cjs','desktop/ui.js','desktop/index.html'];
  summary.packagedSources=Object.fromEntries(runtimeFiles.map(f=>[f,sha(asar.extractFile(e.archive,f))]));
  if(e.physical){const resources=path.resolve(path.dirname(e.executablePath),'../Resources');for(const [f,h]of Object.entries(e.physical))assert.equal(sha(await fs.readFile(path.join(resources,f))),h)}
 });
 await check('retained SQLite independent readonly readback',async()=>{
  const file=path.join(dir,'profile/vardo.sqlite');assert.equal(sha(await fs.readFile(file)),e.databaseSHA256);
  const db=new DatabaseSync(file,{readOnly:true});try{
   assert.equal(db.prepare('pragma quick_check').get().quick_check,'ok');const journal=db.prepare('select * from events order by seq').all(),runs=db.prepare('select * from runs order by created').all();
   assert.deepEqual(JSON.parse(JSON.stringify(journal)),e.journal);assert.deepEqual(JSON.parse(JSON.stringify(runs)),e.durableRuns);
   for(const c of e.cases){const row=runs.find(r=>r.id===c.id);assert.ok(row,'durable Run exists');for(const key of ['id','folder','status','result','prompt','model'])assert.equal(row[key],c.run[key],key+' bound to exact durable Run');
    const binding=db.prepare('select dialog as dialogId,connection as connectionId,model,origin from run_dialog_bindings where run=?').get(c.id);assert.deepEqual(JSON.parse(JSON.stringify(binding)),c.route,'independent durable QA05 binding');
   }
   assert.equal(db.prepare('select count(*) as n from run_dialog_bindings').get().n,2,'exactly two interactive Sends in separate synthetic profile');
   summary.durable={runs:runs.length,events:journal.length,quickCheck:'ok'};
  }finally{db.close()}
 });
 await check('retained screenshot integrity',async()=>{
  assert.ok(e.screenshots?.length);for(const s of e.screenshots){assert.equal(path.basename(s.file),s.file);const b=await fs.readFile(path.join(dir,s.file));assert.equal(sha(b),s.sha256);assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a')}
  for(const label of ['ready-selected-weather','deny-terminal','allow-once-terminal','final-ui'])assert.ok(e.screenshots.some(s=>s.file===label+'.png'),label);
  assert.ok(e.screenshots.filter(s=>/^review-/.test(s.file)).length>=2);
 });
 await check('raw pipe bytes and SDK discovery linkage',async()=>{
  const raw=await fs.readFile(path.join(dir,'weather-stdio.jsonl'),'utf8');summary.stdioSHA256=sha(raw);rows=raw.split('\n').filter(Boolean).map(JSON.parse);const wire=parseStdio(rows);
  const spawns=rows.filter(r=>r.event==='spawn');assert.equal(spawns.length,1);assert.deepEqual(spawns[0].args,[e.provenance.entry]);assert.equal(spawns[0].cwd,e.root);assert.deepEqual(Object.keys(spawns[0].env).sort(),['HOME','LANG','PATH','TMPDIR']);assert.equal(spawns[0].env.HOME,e.root);
  const initialized=wire.requests.filter(r=>r.method==='initialize');assert.equal(initialized.length,1);const response=wire.responses.find(r=>r.id===initialized[0].id);assert.deepEqual(response.result.serverInfo,{name:'mcp-output-schema-high-level-example',version:'1.0.0'});assert.equal(response.result.protocolVersion,e.connection.protocolVersion);
  const listed=wire.requests.filter(r=>r.method==='tools/list');assert.equal(listed.length,1);const tools=wire.responses.find(r=>r.id===listed[0].id).result.tools;assert.equal(tools.length,1);assert.equal(tools[0].name,'get_weather');const expectedInput=structuredClone(tools[0].inputSchema),expectedOutput=structuredClone(tools[0].outputSchema);assert.equal(expectedInput.$schema,'http://json-schema.org/draft-07/schema#');assert.equal(expectedOutput.$schema,'http://json-schema.org/draft-07/schema#');expectedInput.$schema=expectedOutput.$schema='https://json-schema.org/draft/2020-12/schema';if(!Object.hasOwn(expectedInput,'additionalProperties'))expectedInput.additionalProperties=false;assert.deepEqual(e.connection.tools[0].inputSchema,expectedInput,'only explicit dialect/closed-input compatibility changes');assert.deepEqual(e.connection.tools[0].outputSchema,expectedOutput,'output constraints and descriptions preserved');
  assert.ok(wire.requests.every(r=>['initialize','notifications/initialized','tools/list','tools/call','notifications/cancelled'].includes(r.method)),'no unrelated RPCs');
 });
 await check('two live Runs / exact asks / denied zero / allowed one / correlated result',async()=>{assert.ok(rows);summary.verdict=verifyEvidence(e,rows)});
 await check('actual artifact, real dialog and final structured weather agree',async()=>{
  const c=e.cases[1];assert.ok(c.artifact);const file=path.join(dir,'allow-once-artifact.md'),bytes=await fs.readFile(file),savedProject=path.join(dir,'project',path.basename(c.artifact.path));assert.equal(sha(bytes),c.artifact.sha256);assert.equal(bytes.toString(),c.artifactUI);assert.equal(bytes.toString(),c.artifactMarkdown);assert.equal(sha(await fs.readFile(savedProject)),c.artifact.sha256);assert.equal(c.artifact.projectId,e.project);assert.equal(c.artifact.creatorRunId,c.id);
  const records=e.journal.filter(r=>r.run===c.id).map(r=>{try{return JSON.parse(r.detail)}catch{return null}}).filter(Boolean);
  const receipt=records.find(r=>r.kind==='Receipt'&&r.outcome==='succeeded'&&r.runId===c.id&&r.projectId===e.project&&r.detail?.path===c.artifact.path&&r.detail?.sha256===c.artifact.sha256);assert.ok(receipt,'durable successful file receipt');
  assert.ok(records.some(i=>i.kind==='ToolInvocation'&&i.runId===c.id&&i.projectId===e.project&&i.invocationId===receipt.invocationId&&i.sessionId===receipt.sessionId&&i.tool==='files_create_markdown'&&i.args.sha256===c.artifact.sha256&&path.join(e.project,i.args.name)===c.artifact.path),'exact output invocation bound to receipt');
  // The actual source/project copy contains only synthetic data and generated outputs.
  assert.equal(await fs.readFile(path.join(dir,'project/source.txt'),'utf8'),'B049_SYNTHETIC_WEATHER_ONLY. No personal data. Weather is randomly generated by the official SDK example, not real weather.\n');
  const dialog=e.finalState.dialogState.dialogs.find(d=>d.id===e.dialogId);assert.equal(dialog.projectId,e.project);const route=e.finalState.dialogState.connections.find(r=>r.connectionId===dialog.connectionId);assert.equal(route.model,e.model);assert.equal(route.origin,'http://127.0.0.1:1234');
  for(const c of e.cases){assert.equal(c.route.dialogId,e.dialogId);assert.equal(c.route.connectionId,route.connectionId);assert.equal(c.route.origin,route.origin);assert.equal(c.route.model,e.model)}
 });
 await check('lifecycle and explicit warnings',async()=>{
  assert.equal(e.lifecycle.gracefulClose,true);assert.ok(e.lifecycle.children.length===1);assert.ok(e.lifecycle.children.every(c=>c.alive===false),'SDK children reaped');assert.ok(e.lifecycle.stdioEvents.some(r=>r.event==='exit'),'observed SDK server exit');
  summary.lifecycle=e.lifecycle;summary.warnings={harness:e.warnings,runs:e.cases.map(c=>({id:c.id,status:c.run.status,warnings:c.warnings}))};assert.equal(e.warnings.length,0);
 });
}
summary.verification=summary.errors.length?'FAIL_OR_BLOCKED':'PASS';if(!summary.errors.length)summary.acceptance='PASS';
await fs.writeFile(path.join(sidecar,'verification.json'),JSON.stringify(summary,null,2),{flag:'wx'});console.log(JSON.stringify({verification:summary.verification,acceptance:summary.acceptance,sidecar,errors:summary.errors,newProviderRequests:0}));
