// Exercise a supplied, unmodified .app. Only new synthetic projects/profile.
import {_electron} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import storage from '../desktop/store.cjs';
const exe=await fs.realpath(process.argv[2]),model=process.argv[3];assert.ok(exe.endsWith('.app/Contents/MacOS/VardoAI')&&model);
const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/background-live-')),hash=b=>createHash('sha256').update(b).digest('hex');
const evidence={root,model,archive:hash(await fs.readFile(path.join(path.dirname(exe),'../Resources/app.asar'))),nativeAnswers:'synthetic; only opt-in and exact review',cases:[]};
const wait=async(fn)=>{const end=Date.now()+240000;while(Date.now()<end){const r=await fn();if(r)return r;await new Promise(r=>setTimeout(r,200))}throw Error('timed out: '+root)};
for(const mode of ['accept','revoke']){
 const project=path.join(root,mode),profile=path.join(root,mode+'-profile');await fs.mkdir(project);await fs.mkdir(profile);const marker='SYNTHETIC_LANTERN_'+mode.toUpperCase();await fs.writeFile(path.join(project,'source.txt'),marker+'\n');
 const filename=path.join(profile,'vardo.sqlite'),store=new storage.Store(filename);store.createProject(project);const source=store.addSource(project,project,'source.txt');store.setConnection(project,model);store.select(project);
 store.setPolicy(project,{project,scope:'project',resource:'',tool:'files_create_markdown',decision:'ask'});
 const t=Date.now(),due=new Date(t-60000).toISOString(),s=store.saveSchedule(project,{id:null,definitionRevision:null,definition:{recurrence:'once',date:due.slice(0,10),time:due.slice(11,16),timezone:'UTC',weekdays:[],enabled:true,prompt:'Read source.txt using files_read. Report its exact synthetic marker in Markdown.',connection:'lmstudio',model,tools:['files_read','files_create_markdown'],missedPolicy:'coalesce_latest',maxLateness:14400000}},t-180000);store.db.close();
 const db=new DatabaseSync(filename,{readOnly:true}),app=await _electron.launch({executablePath:exe,args:['--user-data-dir='+profile]});try{
 await app.firstWindow();await wait(()=>app.windows().length>=2);const w=app.windows().find(p=>!p.url().endsWith('#panel'));
 await app.evaluate(({dialog,Notification})=>{globalThis.obs={notifications:[],requests:[]};const show=Notification.prototype.show;Notification.prototype.show=function(){const entry={called:true,shown:false};globalThis.obs.notifications.push(entry);this.on('show',()=>entry.shown=true);return show.call(this)};dialog.showMessageBox=async(_w,o)=>({response:['Фон · явное включение','Фоновое действие · точное подтверждение'].includes(o.title)?1:0});const send=globalThis.fetch;globalThis.fetch=async(u,o)=>{const url=new URL(u);if(url.origin!=='http://127.0.0.1:1234')throw Error('outside test scope');const r=await send(u,o);if(url.pathname.endsWith('/chat/completions'))globalThis.obs.requests.push(r.status);return r}});
 assert.equal((await w.evaluate(({project,s,source})=>window.vardo.lifecycleConfigure(project,{enabled:true,id:s.id,definitionRevision:s.definitionRevision,sourceId:source.id}),{project,s,source})).enabled,true);
 const row=await wait(async()=>(await w.evaluate(p=>window.vardo.backgroundApprovals(p),project))[0]);assert.ok(row.preview.markdown.includes(marker));assert.equal((await fs.readdir(project)).length,1);
 const status=await w.evaluate(p=>window.vardo.lifecycleStatus(p),project);assert.equal(status.lastEvent.origin,'timer');if(mode==='revoke')await w.evaluate(({project,source})=>window.vardo.revokeSource(project,source.id),{project,source});
 const review=()=>w.evaluate(({project,row})=>window.vardo.backgroundReview(project,{id:row.id,digest:row.digest}),{project,row});
 if(mode==='accept'){assert.equal((await review()).state,'succeeded');assert.equal(hash(await fs.readFile(row.preview.resource)),row.preview.sha256)}else{await assert.rejects(review());assert.deepEqual(await fs.readdir(project),['source.txt'])}
 const occ=db.prepare('select runId,state,deadline,startedAt from schedule_occurrences where id=?').get(row.occurrenceId),receipts=db.prepare("select detail from events where run=? and type='background-v1:Receipt'").all(occ.runId).map(e=>JSON.parse(e.detail));const written=receipts.filter(r=>r.outcome==='succeeded'&&r.detail?.sha256===row.preview.sha256);assert.equal(written.length,mode==='accept'?1:0);const obs=await app.evaluate(()=>globalThis.obs);assert.deepEqual(obs.requests,[200,200]);evidence.cases.push({mode,occ,actionDeadline:row.deadline,path:row.preview.resource,sha256:row.preview.sha256,verifiedWrites:written.length,...obs});
 }finally{db.close();await app.close();await fs.writeFile(path.join(root,'evidence.json'),JSON.stringify(evidence,null,2))}
}console.log(JSON.stringify(evidence,null,2));
