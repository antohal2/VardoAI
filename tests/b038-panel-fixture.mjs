// Synthetic Core checkpoints from the exact supplied archive; no production bypass.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
const require=createRequire(import.meta.url),asar=require('@electron/asar');
export const sha=b=>createHash('sha256').update(b).digest('hex');
// Add a real Core checkpoint while the packaged renderer is typing. Deliberately
// skip Store construction: startup recovery must not touch the live A Run.
export async function appendPanelWaiting(f,prompt='Проверка заметок'){
 const {Store}=require(path.join(f.staged,'desktop/store.cjs'));
 const {RunQueue}=await import(pathToFileURL(path.join(f.staged,'core/queue.mjs')));
 const {createOccurrenceScheduler}=await import(pathToFileURL(path.join(f.staged,'core/occurrences.mjs')));
 const {createBackgroundApproval}=await import(pathToFileURL(path.join(f.staged,'core/background-approval.mjs')));
 const store=Object.create(Store.prototype);store.db=new DatabaseSync(path.join(f.profile,'vardo.sqlite'));store.db.exec('pragma busy_timeout=5000');
 const queue=new RunQueue({limit:2}),now=Date.now(),due=Math.floor(now/60000)*60000,iso=new Date(due).toISOString(),bg=createBackgroundApproval({store,queue,clock:()=>now});
 const s=store.saveSchedule(f.P,{id:null,definitionRevision:null,definition:{recurrence:'once',date:iso.slice(0,10),time:iso.slice(11,16),timezone:'UTC',weekdays:[],enabled:true,prompt,connection:'lmstudio',model:'panel-fixture',tools:['files_read','files_create_markdown'],missedPolicy:'coalesce_latest',maxLateness:14400000}},due-1);
 let result;const scheduler=createOccurrenceScheduler({store,queue,clock:()=>now,eligibleSchedule:x=>x.id===s.id,authorize:()=> 'allow',execute:async({occurrence,beforeDispatch})=>{beforeDispatch();result=bg.prepareRead({occurrenceId:occurrence.id,sourcePath:'source.txt'});return {outcome:'waiting_approval'}}});
 scheduler.tick();await scheduler.settled();await scheduler.stop();bg.stop();store.db.close();assertCheckpoint(result);return result;
}
function assertCheckpoint(result){if(!result?.id)throw Error('Missing appended Core checkpoint')}

export async function seedPanelFixture(bundle,root,origin,{withPending=true}={}){
 const archive=path.join(bundle,'Contents/Resources/app.asar');
 const staged=await fs.mkdtemp('/Users/apetrenko/.hermes/cache/scratch/b038-panel-runtime-');
 asar.extractAll(archive,staged);
 const {Store}=require(path.join(staged,'desktop/store.cjs'));
 const {RunQueue}=await import(pathToFileURL(path.join(staged,'core/queue.mjs')));
 const {createOccurrenceScheduler}=await import(pathToFileURL(path.join(staged,'core/occurrences.mjs')));
 const {createBackgroundApproval}=await import(pathToFileURL(path.join(staged,'core/background-approval.mjs')));
 const profile=path.join(root,'profile'),P=path.join(root,'Проект обзора'),Q=path.join(root,'Другой проект');
 for(const d of [profile,P,Q])await fs.mkdir(d,{recursive:true});
 for(const p of [P,Q])await fs.writeFile(path.join(p,'source.txt'),'SYNTHETIC_PANEL_SOURCE_ONLY\n');
 const store=new Store(path.join(profile,'vardo.sqlite')),routes={};
 for(const p of [P,Q]){
  store.createProject(p);store.addSource(p,p,'source.txt');store.setConnection(p,'panel-fixture');
  const connection=store.addLocalConnection(p,{model:'panel-fixture',origin}),dialog=store.createDialog(p);
  routes[p]={connection,dialog};
  // Synthetic A is authorized before the navigation interval. B still has an exact durable checkpoint, never accepted by this harness.
  for(const tool of ['files_read','files_create_markdown'])store.setPolicy(p,{project:p,tool,scope:'project',resource:'',decision:'allow'});
 }
 const queue=new RunQueue({limit:2}),now=Date.now(),due=Math.floor(now/60000)*60000,iso=new Date(due).toISOString();
 const bg=createBackgroundApproval({store,queue,clock:()=>now});
 async function waiting(p,prompt){
  const s=store.saveSchedule(p,{id:null,definitionRevision:null,definition:{recurrence:'once',date:iso.slice(0,10),time:iso.slice(11,16),timezone:'UTC',weekdays:[],enabled:true,prompt,connection:'lmstudio',model:'panel-fixture',tools:['files_read','files_create_markdown'],missedPolicy:'coalesce_latest',maxLateness:14400000}},due-1);
  let checkpoint;const scheduler=createOccurrenceScheduler({store,queue,clock:()=>now,eligibleSchedule:x=>x.id===s.id,authorize:()=> 'allow',execute:async({occurrence,beforeDispatch})=>{beforeDispatch();checkpoint=bg.prepareRead({occurrenceId:occurrence.id,sourcePath:'source.txt'});return {outcome:'waiting_approval'}}});
  scheduler.tick();await scheduler.settled();await scheduler.stop();if(!checkpoint)throw Error('Missing fixture checkpoint');return checkpoint;
 }
 const B=withPending?await waiting(P,'Сводка по проекту'):null,C=null,D=withPending?await waiting(Q,'Обзор другого проекта'):null;
 store.select(P);bg.stop();store.db.close();
 const runtimeHashes=Object.fromEntries(await Promise.all(['desktop/store.cjs','core/background-approval.mjs','core/queue.mjs','core/occurrences.mjs'].map(async f=>[f,sha(await fs.readFile(path.join(staged,f)))])));
 return {profile,P,Q,routes,B,C,D,runtimeHashes,staged};
}
