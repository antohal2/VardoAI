// Migrate only a disposable copy of the historical SQLite evidence.
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {launchSecretIsolated,cleanupSyntheticSecret} from './secret-isolated-launch.mjs';
const [app,snapshot,output]=process.argv.slice(2),id='4d57f999-c44c-4b4f-be34-3434d0c25e62';
const hash=async p=>createHash('sha256').update(await fs.readFile(p)).digest('hex');
const root=await fs.mkdtemp(path.join(process.env.TMPDIR,'b049-legacy-')),profile=path.join(root,'profile'),dbFile=path.join(profile,'vardo.sqlite');
await fs.mkdir(profile);await fs.copyFile(snapshot,dbFile);const original=await hash(snapshot);
function read(){const db=new DatabaseSync(dbFile,{readOnly:true});try{return {run:db.prepare('select status,result from runs where id=?').get(id),events:db.prepare('select type,detail from events where run=? order by seq').all(id),mcp:db.prepare("select run,type,detail from events where type like 'mcp:%' order by seq").all(),others:db.prepare('select id,status,result from runs where id<>? order by id').all(id)}}finally{db.close()}}
const before=read();assert.equal(before.run.status,'Ошибка');assert.ok(before.events.some(e=>e.type==='failed'));const namespace='VardoAI Protected Diagnostic Synthetic '+randomUUID(),starts=[];let prior;
try{for(let i=0;i<2;i++){const a=await launchSecretIsolated({executablePath:path.join(app,'Contents/MacOS/VardoAI'),root,namespace});try{const w=await a.firstWindow();await w.locator('#runs article').filter({hasText:'Нужна проверка результата'}).first().waitFor({state:'attached'});assert.equal((await w.evaluate(async id=>(await window.vardo.state()).runs.find(r=>r.id===id),id)).status,'Нужна проверка результата')}finally{await a.close()}
const after=read();assert.deepEqual(after.mcp,before.mcp);assert.deepEqual(after.others,before.others);assert.deepEqual(after.events.slice(0,before.events.length),before.events);assert.equal(after.run.status,'Нужна проверка результата');if(prior)assert.deepEqual(after,prior);prior=after;starts.push({status:after.run.status,result:after.run.result,addedEvents:after.events.slice(before.events.length).map(e=>e.type),unchangedMCPJournal:true});}}finally{cleanupSyntheticSecret(namespace)}
assert.equal(await hash(snapshot),original);const report={status:'PASS',id,snapshot,original,archive:await hash(path.join(app,'Contents/Resources/app.asar')),before:before.run,starts};await fs.writeFile(output,JSON.stringify(report,null,2));console.log(JSON.stringify(report));
