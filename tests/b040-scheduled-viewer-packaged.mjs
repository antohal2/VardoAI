// Offline viewer check against a copy of a CLOSED synthetic database. No inference or login.
import {_electron} from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {shellWindow} from './desktop-smoke-window.mjs';
const [appPath,dbPath,runId,out,mode]=process.argv.slice(2);assert.ok(['legacy','registered'].includes(mode));
await fs.mkdir(out);const profile=path.join(out,'profile');await fs.mkdir(profile);
const source=new DatabaseSync(dbPath,{readOnly:true});source.prepare('vacuum into ?').run(path.join(profile,'vardo.sqlite'));source.close();
const hash=b=>createHash('sha256').update(b).digest('hex');const db=new DatabaseSync(path.join(profile,'vardo.sqlite'),{readOnly:true});
const run=db.prepare('select * from runs where id=?').get(runId);assert.ok(run);assert.equal(db.prepare('select state from schedule_occurrences where runId=?').get(runId)?.state,'succeeded');const report={mode,runId,archive:hash(await fs.readFile(path.join(appPath,'Contents/Resources/app.asar'))),project:run.folder};let app;
try{app=await _electron.launch({executablePath:path.join(appPath,'Contents/MacOS/VardoAI'),args:['--user-data-dir='+profile]});const page=await shellWindow(app,false),compact=await shellWindow(app,true);
 await app.evaluate(({dialog})=>{globalThis.reviews=[];globalThis.blockedPosts=0;const real=globalThis.fetch;globalThis.fetch=(u,o)=>{if(o?.method==='POST'){blockedPosts++;throw Error('Viewer must not send requests')}return real(u,o)};dialog.showMessageBox=async(_p,o)=>{reviews.push({message:o.message,buttons:o.buttons});return {response:1}}});
 app.on('window',w=>{void (async()=>{try{await w.waitForURL(/review-details\.html/,{timeout:3500});await w.waitForFunction(()=>typeof document.querySelector('button').onclick==='function');await w.locator('button').click()}catch{}})()});
 await page.evaluate(async folder=>{if((await window.vardo.state()).folder!==folder)await window.vardo.select(folder)},run.folder);
 await app.evaluate((_,folder)=>{const fs=process.getBuiltinModule('node:fs'),cp=process.getBuiltinModule('node:child_process');globalThis.opens=[];globalThis.helpers=[];const open=fs.openSync,spawn=cp.spawnSync;fs.openSync=function(p,...a){if(typeof p==='string'&&p.startsWith(folder+'/'))opens.push(p);return open.call(this,p,...a)};cp.spawnSync=function(p,...a){if(String(p).endsWith('/files-helper'))helpers.push(p);return spawn.call(this,p,...a)};process.getBuiltinModule('node:module').syncBuiltinESMExports()},run.folder);
 const count=()=>db.prepare('select count(*) n from runs').get().n;const before=count();await page.evaluate(()=>window.vardo.panel());await compact.locator('#swap').click();report.route='compact → main window → project history → exact Run';const panel=page;await panel.locator('#openSettings').click();await panel.locator('#dialogHistory').evaluate(e=>{e.closest('details').open=true});await panel.locator('#dialogHistory').selectOption('project');await panel.locator('#closeSettings').click();
 const card=panel.locator('[data-run-id="'+runId+'"]:visible').first();await card.waitFor();const command=card.locator('button[data-artifact-id]');report.buttons=await command.count();assert.equal(count(),before);assert.equal(await app.evaluate(()=>reviews.length),0);
 report.listing=await app.evaluate(()=>({opens:opens.length,helpers:helpers.length}));assert.deepEqual(report.listing,{opens:0,helpers:0});
 if(mode==='legacy'){assert.equal(report.buttons,0);report.status='REPRODUCED_MISSING_COMMAND';}
 else{assert.equal(report.buttons,1);const id=await command.getAttribute('data-artifact-id');const a=JSON.parse(db.prepare("select detail from events where run=? and type='artifact:Artifact'").get(runId).detail);assert.equal(a.id,id);assert.ok(a.lineage.length);await command.click();await panel.locator('#artifactViewer:visible').waitFor();report.opened=hash(Buffer.from(await panel.locator('#artifactText').textContent()));assert.equal(report.opened,a.sha256);assert.equal(count(),before+1);await panel.screenshot({path:path.join(out,'opened.png')});await panel.locator('#artifactBack').click();
  const [s]=a.lineage;await panel.evaluate(async({project,s})=>window.vardo.revokeSource(project,s.sourceId),{project:run.folder,s});const rejected=await panel.evaluate(q=>window.vardo.artifact(q),{operation:'open',runId,artifactId:id});assert.equal(rejected.ok,false);assert.ok(['SOURCE_REVOKED','POLICY_DENIED','SCOPE_DENIED'].includes(rejected.code),JSON.stringify(rejected));assert.equal(await panel.locator('#artifactText').textContent(),'');report.denied=rejected.code;report.lineage=a.lineage;report.status='PASS_EXPLICIT_OPEN_AND_REVOKE';}
 report.blockedPosts=await app.evaluate(()=>blockedPosts);assert.equal(report.blockedPosts,0);await panel.screenshot({path:path.join(out,'panel.png')});
}catch(error){report.status='FAIL';report.error=error.stack;process.exitCode=1}finally{await app?.close();db.close();await fs.writeFile(path.join(out,'verified.json'),JSON.stringify(report,null,2));console.log(report.status,report.error??'')}
