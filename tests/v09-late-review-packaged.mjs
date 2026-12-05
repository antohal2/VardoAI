// Two legitimate windows review the same synthetic checkpoint. No native input or model.
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {seedPanelFixture,sha} from './b038-panel-fixture.mjs';
import {launchPanelObserved,until} from './b038-panel-observer.mjs';
import {firstButtons,decisionButtons,inspectCheckpoint} from './checkpoint-disclosure.mjs';
const [bundle,out]=process.argv.slice(2);assert.ok(path.isAbsolute(bundle)&&bundle.endsWith('.app')&&path.isAbsolute(out));await fs.mkdir(out);
const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/ui09-late-'));
let app,db,posts=0;const report={bundle,root,synthetic:'Held native response from panel; keyboard Enter on main decision; injected denial then late allow. No physical native input.'};
const server=http.createServer((req,res)=>{if(req.method==='POST')posts++;res.setHeader('content-type','application/json');res.end(JSON.stringify({data:[{id:'panel-fixture'}]}));});
try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const f=await seedPanelFixture(bundle,root,`http://127.0.0.1:${server.address().port}`);
 report.asar=sha(await fs.readFile(path.join(bundle,'Contents/Resources/app.asar')));db=new DatabaseSync(path.join(f.profile,'vardo.sqlite'),{readOnly:true});db.exec('pragma busy_timeout=5000');
 const checkpoint=()=>db.prepare('select * from background_approvals where id=?').get(f.B.id);
 const payload=checkpoint();report.checkpoint={id:f.B.id,run:f.B.runId,digest:payload.digest};
 app=await launchPanelObserved(bundle,f.profile,[path.join(f.P,'source.txt'),path.join(f.Q,'source.txt')]);
 const main=await until(()=>app.windows().find(p=>p.url().startsWith('file:')&&!p.url().endsWith('#panel')),'main');
 const panel=await until(()=>app.windows().find(p=>p.url().endsWith('#panel')),'panel');await panel.locator('#openTask').click();
 const btn=main.locator('#requestDecision');await btn.waitFor();assert.equal(await main.locator('#requestView').getAttribute('data-checkpoint-id'),payload.id);
 const count=async()=>({...await app.evaluate(()=>{const p=globalThis.__panelProbe;return {opens:p.opens.length,helpers:p.helpers.length,modelPOST:p.fetch.filter(x=>x.method==='POST').length};}),posts,runs:db.prepare('select count(*) n from runs').get().n,policies:db.prepare('select * from tool_policies order by rowid').all(),effects:db.prepare('select type from events').all().filter(e=>/consent|grant|Invocation|Receipt/i.test(e.type)).length});
 report.before=await count();await app.evaluate(({dialog})=>{globalThis.__latePrompts=[];dialog.showMessageBox=async(w,o)=>{const entry={sender:w.webContents.getURL().endsWith('#panel')?'panel':'main',buttons:o.buttons};globalThis.__latePrompts.push(entry);if(o.buttons[1]==='Все параметры…')return {response:entry.response=1};if(entry.sender==='panel')await new Promise(r=>globalThis.__releaseLate=r);entry.response=entry.sender==='panel'?1:0;return {response:entry.response};};});
 const pending=panel.evaluate(async arg=>{try{return await window.vardo.backgroundReview(arg.p,{id:arg.id,digest:arg.digest});}catch(e){return {error:String(e)};}},{p:f.P,id:payload.id,digest:payload.digest});
 report.panelDetails=await inspectCheckpoint(app,payload,panel);await until(()=>app.evaluate(()=>typeof globalThis.__releaseLate==='function'),'held panel decision');assert.equal(checkpoint().state,'waiting_approval');
 await btn.focus();await main.keyboard.press('Enter');report.mainDetails=await inspectCheckpoint(app,payload,main);await until(()=>checkpoint().state==='denied','main denial');const beforeLate=checkpoint();await app.evaluate(()=>globalThis.__releaseLate());report.late=await pending;
 report.prompts=await app.evaluate(()=>globalThis.__latePrompts);assert.deepEqual(report.prompts.map(p=>[p.sender,p.buttons,p.response]),[['panel',firstButtons,1],['panel',decisionButtons,1],['main',firstButtons,1],['main',decisionButtons,0]]);
 assert.deepEqual(checkpoint(),beforeLate);assert.equal(checkpoint().reason,'APPROVAL_DENIED');report.after=await count();assert.deepEqual(report.after,report.before);report.status='PASS_BOUNDED_SYNTHETIC';
}catch(e){report.status='FAIL';report.error=e.stack;process.exitCode=1;}finally{await app?.close();db?.close();server.closeAllConnections();await new Promise(r=>server.close(r));await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(report.status,report.error??'');}
