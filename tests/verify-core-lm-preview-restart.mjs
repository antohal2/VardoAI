// Re-open the exact packaged app and isolated profile from a live acceptance run.
// This does not start inference or submit a second run.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {_electron} from 'playwright-core';

const [input,output]=process.argv.slice(2);
assert.ok(input&&output&&path.isAbsolute(input)&&path.isAbsolute(output),'Usage: node tests/verify-core-lm-preview-restart.mjs /absolute/live.json /absolute/restart.json');
const bytes=await fs.readFile(input),e=JSON.parse(bytes),sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(e.status,'PASS');assert.ok(e.runs.length);
const scratch=await fs.realpath(path.join(os.homedir(),'.hermes/cache/scratch'));
const profile=await fs.realpath(e.profile),root=await fs.realpath(e.root);
assert.ok(root.startsWith(scratch+path.sep+'interactive-lane-'));assert.equal(profile,path.join(root,'profile'));
const archive=path.resolve(path.dirname(e.executablePath),'../Resources/app.asar');
assert.equal(sha(await fs.readFile(archive)),e.archiveHash);
const project=await fs.realpath(e.project);assert.equal(project,path.join(root,'Synthetic'));
const sourcePath=path.join(project,'source.txt');
const sourceIdentity=async()=>{const s=await fs.stat(sourcePath),source=await fs.readFile(sourcePath,'utf8');assert.equal(source,e.source);return {dev:s.dev,ino:s.ino,size:s.size,mtimeMs:s.mtimeMs,sha256:sha(source)}};
const originalSource=await sourceIdentity();
const database=()=>{const db=new DatabaseSync(path.join(profile,'vardo.sqlite'),{readOnly:true});try{return JSON.parse(JSON.stringify({journal:db.prepare('select run,type,detail from events order by seq').all(),runs:db.prepare('select * from runs order by created').all(),rules:db.prepare('select * from policy_action_scopes order by id').all()}))}finally{db.close()}};
const before=database(),originalIds=new Set(e.durable.map(r=>r.id));
const originalJournal=journal=>journal.filter(j=>originalIds.has(j.run));
const originalRuns=runs=>runs.filter(row=>originalIds.has(row.id));
assert.deepEqual(originalRuns(before.runs),e.durable,'original Run state changed after previous restart');
assert.deepEqual(originalJournal(before.journal),e.journal,'original Run journal changed after previous restart');
const app=await _electron.launch({executablePath:e.executablePath,args:['--user-data-dir='+profile],timeout:30000});
const wait=async(fn,label)=>{const end=Date.now()+15000;while(Date.now()<end){const result=await fn();if(result)return result;await new Promise(r=>setTimeout(r,40))}throw Error('Timed out: '+label)};
let report;
try{
 const runtime=await app.evaluate(()=>{const original=globalThis.fetch;globalThis.__restartPOST=[];globalThis.fetch=(url,options)=>{if(options?.method==='POST'||options?.body){globalThis.__restartPOST.push(String(url));throw Error('POST forbidden during restart readback');}return original(url,options)};return {electron:process.versions.electron,node:process.versions.node,chrome:process.versions.chrome}});
 const main=await wait(()=>app.windows().find(w=>w.url().endsWith('index.html')),'main'),panel=await wait(()=>app.windows().find(w=>w.url().endsWith('#panel')),'panel');
 await main.locator('#swap').click();
 const runs=[];
 for(const row of e.runs){const id=row.run.id;
  for(const w of [main,panel]){const s=await w.evaluate(()=>window.vardo.state());assert.equal(s.folder,project);assert.equal(s.project.connection.id,e.model);const restored=s.runs.find(r=>r.id===id);assert.equal(restored?.status,'Завершено');assert.equal(restored.result,row.run.result);assert.equal(restored.artifacts[0].sha256,row.artifact.sha256);}
  await panel.locator(`[data-artifact-id="${row.artifact.id}"]`).click();await wait(async()=>await panel.locator('#artifactText').textContent()===row.markdown,'panel Markdown');
  const b=await fs.readFile(row.run.result);assert.equal(sha(b),row.artifact.sha256);runs.push({id,path:row.run.result,sha256:sha(b)});
 }
 const post=await app.evaluate(()=>globalThis.__restartPOST);assert.deepEqual(post,[]);assert.deepEqual(await sourceIdentity(),originalSource);
 report={status:'PASS',input,inputSHA256:sha(bytes),profile,archiveHash:e.archiveHash,model:e.model,runtime,runs,attemptedProviderPOSTAfterProbe:post,source:originalSource};
}finally{await app.close()}
const after=database(),newRuns=after.runs.filter(r=>!before.runs.some(b=>b.id===r.id));
assert.deepEqual(originalRuns(after.runs),e.durable,'restart changed a completed Run or an exact policy Run');
assert.deepEqual(originalJournal(after.journal),e.journal);
assert.deepEqual(after.rules,before.rules);
assert.equal(newRuns.length,e.runs.length);assert.ok(newRuns.every(r=>r.prompt==='Artifact · open'&&r.status==='Завершено'));
for(const row of newRuns){const tools=after.journal.filter(j=>j.run===row.id&&j.type==='v1:ToolInvocation').map(j=>JSON.parse(j.detail).tool);assert.ok(tools.length&&tools.every(t=>['files_read','files_read_text'].includes(t)));}
report.artifactReadRuns=newRuns.map(r=>r.id);
assert.equal(sha(await fs.readFile(archive)),e.archiveHash);
await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:report.status,output,runs:report.runs}));
