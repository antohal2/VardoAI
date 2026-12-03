import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createRunScheduler,fileResource,filesResources} from '../desktop/run-queue.mjs';
const {Store}=createRequire(import.meta.url)('../desktop/store.cjs');
test('host queue pins project/epochs across cross-context dispatch and persists only valid limits',async()=>{
 const root=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/b027-unit-')),store=new Store(path.join(root,'state.sqlite'));
 try{
  assert.equal(store.preference('parallelLimit'),2);store.setPreference('parallelLimit',1);assert.throws(()=>store.setPreference('parallelLimit',17));
  const a=path.join(root,'A'),b=path.join(root,'B');fs.mkdirSync(a);fs.mkdirSync(b);store.createProject(a);store.createProject(b);store.select(a);
  const q=createRunScheduler({store,changed:()=>{},isQuitting:()=>false});let release;const blocker=new Promise(r=>release=r),seen=[];
  const operation=q.scoped(async()=>{const project=q.project(),id=store.begin('local','fixture','',project),ac=new AbortController();q.activate({id,ac});try{await q.start();seen.push(q.project());if(project===a)await blocker;return project}finally{q.finish()}});
  const ap=operation();store.select(b);const bp=operation();await new Promise(r=>setImmediate(r));assert.equal(q.queue.state().running,1);release();assert.deepEqual(await Promise.all([ap,bp]),[a,b]);assert.deepEqual(seen,[a,b]);assert.equal(q.queue.state().jobs.length,0);
  const target=path.join(a,'target.txt');fs.writeFileSync(target,'fixture');assert.equal(fileResource(a,'target.txt').key,fileResource(a,'TARGET.txt').key);assert.equal(filesResources({operation:'move',rootId:a,path:'target.txt',destinationRootId:b,destination:'new.txt'},{roots:[{folder:a,enabled:true},{folder:b,enabled:true}]}).length,2);
  assert.throws(()=>fileResource(a,'../escape.txt'));assert.throws(()=>fileResource(a,'x/../../escape.txt'));
 }finally{store.db.close();fs.rmSync(root,{recursive:true,force:true})}
});
test('restart does not replay queue entries or mislabel never-dispatched waiters as effect unknown',()=>{
 const root=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/b027-recovery-')),file=path.join(root,'state.sqlite');let store=new Store(file);
 try{store.createProject(root);const ids=['В очереди','Ожидает ресурс','Выполняется'].map(status=>{const id=store.begin('local','fixture','');store.update(id,status);return id});store.close();store=new Store(file);assert.deepEqual(ids.map(id=>store.db.prepare('select status from runs where id=?').get(id).status),['Прервано','Прервано','Нужна проверка результата']);assert.equal(store.db.prepare('select count(*) as n from events').get().n,0)}finally{store.close();fs.rmSync(root,{recursive:true,force:true})}
});
