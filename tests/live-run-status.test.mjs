import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import {Store} from '../desktop/store.cjs';
const require=createRequire(import.meta.url);
const load=()=>{try{return require('../desktop/live-run-status.cjs')}catch(e){if(e.code==='MODULE_NOT_FOUND')return {};throw e}};
async function setup(t){
 const {createLiveRunStatus}=load();assert.equal(typeof createLiveRunStatus,'function','production live status observer is missing');
 const root=await fs.realpath(await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/live-status-'))),store=new Store(path.join(root,'store.sqlite'));store.createProject(root);
 const id=store.begin('Synthetic MCP','synthetic','source.txt'),ac=new AbortController();let refreshes=0;
 t.after(async()=>{store.db.close();await fs.rm(root,{recursive:true,force:true})});
 return {id,store,ac,observer:createLiveRunStatus({store,id,signal:ac.signal,refresh:()=>refreshes++}),row:()=>store.state().runs.find(r=>r.id===id),refreshes:()=>refreshes};
}
for(const cancelled of [false,true])test(`live trusted reconciliation dominates catch and cancellation: ${cancelled}`,async t=>{
 const s=await setup(t);if(cancelled)s.ac.abort();
 s.observer.onEvent({type:'needs_reconciliation',runId:s.id,code:'EFFECT_UNKNOWN'});
 assert.equal(s.row().status,'Нужна проверка результата');assert.match(s.row().result,/EFFECT_UNKNOWN/);assert.equal(s.refreshes(),1);
 s.observer.failed(Object.assign(Error('late cancellation'),{code:'CANCELLED'}));assert.equal(s.row().status,'Нужна проверка результата');assert.match(s.row().result,/EFFECT_UNKNOWN/);
 s.observer.onEvent({type:'running',runId:s.id});assert.equal(s.row().status,'Нужна проверка результата');
 assert.ok(s.row().events.includes('needs_reconciliation'));
});
test('arbitrary errors or foreign events cannot assert live unknown status',async t=>{
 const s=await setup(t);s.observer.onEvent({type:'needs_reconciliation',runId:'other',code:'EFFECT_UNKNOWN'});assert.equal(s.row().status,'Выполняется');
 s.observer.failed(Object.assign(Error('needs_reconciliation EFFECT_UNKNOWN'),{code:'EFFECT_UNKNOWN'}));assert.equal(s.row().status,'Ошибка');
});
test('normal live progress and proposal terminal status remain visible',async t=>{
 const s=await setup(t);s.observer.onEvent({type:'running',runId:s.id});assert.equal(s.row().status,'Выполняется');
 s.observer.onEvent({type:'proposal_created',runId:s.id,path:'/synthetic/proposal.md'});assert.equal(s.row().status,'Создана предложенная редакция');
});
