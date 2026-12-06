import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import storeModule from '../desktop/store.cjs';
import {createRecoveryHost} from '../desktop/stage4-recovery-host.mjs';
const {Store}=storeModule;
const sha=data=>createHash('sha256').update(data).digest('hex');
function fixture(t){const base=fs.realpathSync(fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/s18-'))),file=path.join(base,'vardo.sqlite'),store=new Store(file),directory=path.join(base,'copies');
 const f={base,file,store,directory,epoch:'project-A:1',answer:()=>true,reviews:[]};f.host=createRecoveryHost({store,directory,scope:()=>f.epoch,confirm:r=>{f.reviews.push(r);return f.answer(r)}});f.call=(op,args={})=>f.host.handle({op,...args});f.create=async()=> (await f.call('create')).id;f.preview=id=>f.call('preview',{id});f.apply=p=>f.call('apply',{token:p.token});
 t.after(()=>{if(store.db.isOpen)store.db.close();fs.rmSync(base,{recursive:true,force:true})});return f}
const rows=(db,table)=>db.prepare('select * from '+table+' order by rowid').all();
function read(file,fn){const db=new DatabaseSync(file,{readOnly:true});try{return fn(db)}finally{db.close()}}
function editManaged(f,id,edit){const dir=path.join(f.directory,id),file=path.join(dir,'store.sqlite'),mfile=file+'.json';let m=JSON.parse(fs.readFileSync(mfile));edit(file,m);m.sha256=sha(fs.readFileSync(file));fs.writeFileSync(mfile,JSON.stringify(m));const newId=id.slice(0,-64)+sha(fs.readFileSync(mfile));fs.renameSync(dir,path.join(f.directory,newId));return newId}

test('online WAL snapshot, cancelled preview, verified one-row transaction and inverse restore do not resurrect access',async t=>{
 const f=fixture(t),s=f.store,project=path.join(f.base,'project');fs.mkdirSync(project);s.createProject(project);s.db.exec('pragma journal_mode=WAL');
 assert.deepEqual(await f.call('list'),{backups:[]});assert.ok(!fs.existsSync(f.directory));s.setPreference('parallelLimit',3);
 const id=await f.create();assert.equal((await f.call('list')).backups[0].status,'created');assert.deepEqual(fs.readdirSync(path.join(f.directory,id)).sort(),['store.sqlite','store.sqlite.json']);
 s.revokeRoot(project,project);s.setPreference('historyLimit',121);s.setPreference('parallelLimit',7);const scope=s.epochs(project);
 const p=await f.preview(id);assert.equal(p.status,'verified');assert.ok(p.compatible);assert.ok(Date.parse(p.createdAt));assert.equal(p.before,121);assert.equal(p.after,null);assert.equal(p.affectedRows,1);assert.equal(p.tables.find(r=>r.name==='project_roots').rows,1);assert.ok(!JSON.stringify(p).includes(project));
 assert.deepEqual(await f.call('cancel',{token:p.token}),{status:'cancelled'});assert.equal(s.preference('historyLimit'),121);assert.equal((await f.call('list')).backups.length,1);await assert.rejects(f.apply(p),/STALE_PREVIEW/);
 const result=await f.apply(await f.preview(id));assert.equal(result.status,'applied');assert.equal(s.preference('historyLimit'),50);assert.deepEqual(rows(s.db,'preferences').map(r=>r.key),['parallelLimit']);
 assert.equal(f.reviews.at(-1).sha256,p.sha256);assert.equal(f.reviews.at(-1).affectedRows,1);assert.ok(Object.isFrozen(f.reviews.at(-1)));
 assert.equal((await f.apply(await f.preview(result.undoId))).status,'applied');assert.deepEqual(read(f.file,db=>rows(db,'preferences').map(r=>[r.key,r.value])),[['parallelLimit',7],['historyLimit',121]]);assert.equal(s.project(project).roots[0].enabled,0);assert.deepEqual(s.epochs(project),scope);
});
test('separate exact native decision; no affirmative renderer flags or paths; stale, revoked, cancelled and replayed consent',async t=>{
 const f=fixture(t);f.answer=()=>false;assert.equal((await f.call('create')).status,'cancelled');assert.ok(!fs.existsSync(f.directory));f.answer=()=>true;
 const id=await f.create();f.store.setPreference('historyLimit',20);
 for(const args of [{op:'preview',id:'../else'},{op:'apply',approved:true,token:'x'},{op:'create',directory:'/tmp'},{op:'restore',id}])await assert.rejects(f.host.handle(args),/INVALID_/);
 for(const change of ['denied','truthy','scope','invalidate','cancel','value','bytes']){
  const p=await f.preview(id);let resolve;f.answer=()=>new Promise(r=>resolve=r);const task=f.apply(p);await assert.rejects(f.apply(p),/RECOVERY_BUSY/);
  if(change==='scope')f.epoch+='x';if(change==='invalidate')f.host.invalidate();if(change==='cancel')await f.call('cancel',{token:p.token});if(change==='value')f.store.setPreference('historyLimit',19);
  if(change==='bytes')fs.appendFileSync(path.join(f.directory,id,'store.sqlite'),'x');resolve(change==='truthy'?1:change!=='denied');
  if(['denied','truthy'].includes(change))assert.equal((await task).status,'cancelled');else await assert.rejects(task,/STALE_|CHECKSUM_MISMATCH/);
  assert.equal(f.store.preference('historyLimit'),change==='value'?19:20);assert.equal((await f.call('list')).backups.length,1);f.store.setPreference('historyLimit',20);await assert.rejects(f.apply(p),/STALE_PREVIEW/);
 }
});
test('incompatible catalog, ledger, version and FK integrity are independently refused even with matching checksums',async t=>{
 const f=fixture(t);for(const [sql,code] of [['create table unexpected(x)','INCOMPATIBLE_SCHEMA'],["update migrations set checksum='changed' where version=1",'INCOMPATIBLE_SCHEMA'],['pragma user_version=999','INCOMPATIBLE_VERSION'],["pragma foreign_keys=off; insert into project_connections values('orphan','model')",'INTEGRITY_FAILED'],["insert into preferences values('historyLimit',700)",'INVALID_HISTORY_LIMIT']]){
  const id=editManaged(f,await f.create(),file=>{const db=new DatabaseSync(file);try{db.exec(sql)}finally{db.close()}});await assert.rejects(f.preview(id),new RegExp(code));assert.deepEqual(rows(f.store.db,'preferences'),[]);
 }
});
test('sidecars, linked members and changed manifests are not accepted; no-op does not create inverse copy',async t=>{
 const f=fixture(t),id=await f.create(),dir=path.join(f.directory,id),file=path.join(dir,'store.sqlite');const p=await f.preview(id);assert.equal(p.affectedRows,0);assert.equal((await f.apply(p)).status,'unchanged');assert.equal(f.reviews.length,1);
 fs.writeFileSync(file+'-wal','synthetic');await assert.rejects(f.preview(id),/UNEXPECTED_MEMBERS/);fs.unlinkSync(file+'-wal');
 fs.renameSync(file,path.join(f.base,'other'));fs.symlinkSync(path.join(f.base,'other'),file);await assert.rejects(f.preview(id),/UNSAFE_MEMBER/);fs.unlinkSync(file);fs.renameSync(path.join(f.base,'other'),file);fs.appendFileSync(file+'.json',' ');await assert.rejects(f.preview(id),/MANIFEST_CHANGED/);
});
test('post-write failure inside Store.transaction rolls back, undo remains independently readable',async t=>{
 const f=fixture(t);f.store.setPreference('historyLimit',67);const id=await f.create();f.store.setPreference('historyLimit',5);const p=await f.preview(id),set=f.store.setPreference.bind(f.store);f.store.setPreference=(...args)=>{set(...args);throw Error('synthetic fault with sensitive detail')};await assert.rejects(f.apply(p),/^Error: RECOVERY_FAILED$/);assert.equal(read(f.file,db=>rows(db,'preferences')[0].value),5);const undo=(await f.call('list')).backups.find(x=>x.id!==id);assert.equal((await f.preview(undo.id)).after,5);
});
test('one-row budget rejects an unexpected second write by a host extension; both roll back',async t=>{
 const f=fixture(t),s=f.store;s.db.exec("create trigger limit_side_effect after insert on preferences when new.key='historyLimit' begin insert or replace into preferences values ('parallelLimit',16); end");
 s.setPreference('historyLimit',30);const id=await f.create();s.setPreference('historyLimit',45);s.setPreference('parallelLimit',2);await assert.rejects(f.apply(await f.preview(id)),/READBACK_FAILED/);assert.equal(s.preference('historyLimit'),45);assert.equal(s.preference('parallelLimit'),2);
});
test('B034/QA05 closed DB into separate fresh profile: exact historical rows, stale access stays offline, current profile and external objects unchanged',async t=>{
 const f=fixture(t),s=f.store,project=path.join(f.base,'project'),external=path.join(project,'artifact.md');fs.mkdirSync(project);s.createProject(project);fs.writeFileSync(external,'synthetic result');const r=s.begin('fixture history','fixture-model',external,project);s.record(r,'fixture:receipt','synthetic observation');s.update(r,'Завершено',external);s.setConnection(project,'fixture-model');
 const marker=Buffer.from(randomUUID()),secretFile=path.join(f.base,'outside-credential-fixture');fs.writeFileSync(secretFile,marker,{mode:0o600});const pre=await f.create();assert.equal((await f.preview(pre)).status,'verified');
 s.db.close();const src=read(f.file,db=>Store.prototype.snapshot.call({db},path.join(f.base,'closed-source-snapshot')));assert.deepEqual(fs.readFileSync(src),fs.readFileSync(path.join(f.directory,pre,'store.sqlite')));
 for(const n of [src,src+'.json']){const bytes=fs.readFileSync(n);for(const b of [marker,Buffer.from(marker.toString(),'utf16le'),Buffer.from(marker.toString('base64'))])assert.equal(bytes.includes(b),false)}
 const active=new Store(f.file);try{active.revokeRoot(project,project);active.begin('new task after backup','fixture',null,project)}finally{active.db.close()}fs.appendFileSync(external,' changed after backup');const current=sha(fs.readFileSync(f.file)),effect=fs.statSync(external,{bigint:true}),externalSHA=sha(fs.readFileSync(external));
 const destdir=path.join(f.base,'closed-rollback-profile');fs.mkdirSync(destdir,{mode:0o700});const dest=path.join(destdir,'vardo.sqlite');Store.restore(src,dest);assert.deepEqual(fs.readFileSync(dest),fs.readFileSync(src));assert.throws(()=>Store.restore(src,dest),/EEXIST/);
 const exported=file=>read(file,db=>Object.fromEntries(['runs','events','dialogs','local_connections','project_roots','epochs'].map(n=>[n,rows(db,n)])));
 const old=exported(dest),live=exported(f.file);assert.deepEqual(old,exported(src));assert.equal(old.runs.length,1);assert.equal(old.runs[0].id,r);assert.equal(live.runs.length,2);assert.equal(old.project_roots[0].enabled,1);assert.equal(live.project_roots[0].enabled,0);assert.equal(old.dialogs.length,1);assert.equal(old.events.length,1);
 assert.equal(sha(fs.readFileSync(f.file)),current);assert.equal(sha(fs.readFileSync(external)),externalSHA);assert.equal(fs.statSync(external,{bigint:true}).ino,effect.ino);assert.equal(fs.statSync(external,{bigint:true}).mtimeNs,effect.mtimeNs);
 t.diagnostic(JSON.stringify({run:r,snapshotSHA256:sha(fs.readFileSync(src)),closedCurrentSHA256:current,restoredRuns:old.runs.length,currentRuns:live.runs.length,restoredRootEnabled:1,currentRootEnabled:0,restoredProfileLaunched:false}));
});
