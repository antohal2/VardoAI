// Real packaged historical-journal screenshots; zero new OAuth/LM/tool calls.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {_electron} from 'playwright-core';
import {shellWindow} from './desktop-smoke-window.mjs';
import {cleanupSyntheticSecret} from './secret-isolated-launch.mjs';
const file=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]),e=JSON.parse(await fs.readFile(file,'utf8'));await fs.mkdir(out,{recursive:false});const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/b040-oauth-journal-')),profile=path.join(root,'profile');await fs.mkdir(profile);await fs.copyFile(path.join(path.dirname(file),'vardo.sqlite'),path.join(profile,'vardo.sqlite'));
const archive=path.join(e.build.app,'Contents/Resources/app.asar');assert.equal(createHash('sha256').update(await fs.readFile(archive)).digest('hex'),e.archiveAfter);
let app;const result={scope:'Historical SQLite journal UI on exact packaged QA candidate; no new successful actions',archive:e.archiveAfter,screenshots:[]};
try{
 app=await _electron.launch({executablePath:path.join(e.build.app,'Contents/MacOS/VardoAI'),args:['--user-data-dir='+profile],timeout:30000});await app.evaluate(async({safeStorage})=>{for(const key of ['encryptStringAsync','decryptStringAsync'])safeStorage[key]=async()=>{throw Error('SECRET_OPERATION_FORBIDDEN_DURING_READBACK')};for(let n=0;n<100&&!globalThis.__oauthQA?.fixture;n++)await new Promise(r=>setTimeout(r,50))});
 const w=await shellWindow(app,false);await w.waitForFunction(()=>!!window.vardo);
 for(const label of ['ask-allow','refresh-allow','reflected-refresh']){
  const c=e.cases.find(c=>c.label===label);await w.evaluate(id=>window.vardo.focusRun(id),c.run.id);const article=w.locator(`article[data-run-id="${c.run.id}"]`);await article.waitFor();const details=article.locator('details.run-technical');if(!await details.evaluate(d=>d.open))await details.locator('summary').click();await article.locator('.run-output').scrollIntoViewIfNeeded();
  const name=label+'-journal.png';await w.screenshot({path:path.join(out,name)});result.screenshots.push({name,sha256:createHash('sha256').update(await fs.readFile(path.join(out,name))).digest('hex'),runId:c.run.id});
  const name2=label+'-output.png';await article.locator('.run-output').screenshot({path:path.join(out,name2)});result.screenshots.push({name:name2,sha256:createHash('sha256').update(await fs.readFile(path.join(out,name2))).digest('hex'),runId:c.run.id});
 }
 result.fixture=await app.evaluate(()=>({requests:globalThis.__oauthQA.fixture.rows.length,deliveries:globalThis.__oauthQA.fixture.deliveries.length}));assert.deepEqual(result.fixture,{requests:0,deliveries:0});result.status='PASS_PACKAGED_JOURNAL_REPLAY';
}finally{if(app){await app.evaluate(async()=>globalThis.__oauthQA?.fixture.close()).catch(()=>{});await app.close()}result.cleanup=cleanupSyntheticSecret(e.build.namespace);assert.equal(createHash('sha256').update(await fs.readFile(archive)).digest('hex'),result.archive);assert.equal(result.cleanup.status,'ABSENT_VERIFIED');await fs.writeFile(path.join(out,'journal-replay.json'),JSON.stringify(result,null,2),{flag:'wx'})}
console.log(JSON.stringify(result));
