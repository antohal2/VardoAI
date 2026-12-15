import test from 'node:test';
import assert from 'node:assert/strict';
import {realpathSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../desktop/store.cjs';
import {catalog} from '../desktop/catalog023.mjs';
import {createPersonal} from '../desktop/personal.mjs';
import {providers} from '../desktop/providers026.mjs';
import {codexScheduleRoute} from '../desktop/background-codex.mjs';

function fixture(t){
 const dir=realpathSync(mkdtempSync(join(tmpdir(),'registry026-')));
 let store,now=1000;
 t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true})});
 const calls=[],adapter={list:async()=>['new-model','new-model','text-embedding-q','x-rerank'],test:async id=>{calls.push(id);return 'OK'}};
 function open(){
  store?.close();store=new Store(join(dir,'db'));
  const personal=createPersonal({db:store.db,userData:dir,guard:(...args)=>store.providerGuard(...args)});
  const c=catalog({store,personal});
  const reg=providers({store,personal,catalog:c,adapters:{lm:adapter,codex:adapter},admit:()=>{},now:()=>now});
  store.providerGuard=reg.guard;
  return {store,personal,c,reg,req:(op,args={})=>reg.request({op,id:'codex',...args})};
 }
 return {open,dir,adapter,calls,expire:()=>now+=61000};
}
const model='new-model',on={model,enabled:true};
test('catalogue, probe, default, disabled provider and pinned project survive reopen',async t=>{
 const f=fixture(t),a=f.open(),{req,store}=a;
 store.createProject(f.dir);
 const p=(await req('list')).providers[1];
 assert.deepEqual(p.models.map(m=>m.id),[model]);assert(!p.models[0].enabled);
 await req('model',on);await req('default',{model});await req('test',{model});assert.deepEqual(f.calls,[model]);
 store.addCodexConnection(f.dir,model);const d=store.createDialog(f.dir);
 const id=a.personal.state().defaultId;
 await req('toggle',{enabled:false});
 const b=f.open(),s=b.reg.snapshot();
 assert.equal(s.providers[1].phase,'off');assert.equal(s.defaultId,id);
 assert.equal(s.providers[1].models[0].test.ok,1);
 assert.equal(b.store.dialogRoute(f.dir,d.id).model,model);
 assert.throws(()=>b.store.createDialog(f.dir),{code:'PROVIDER_DISABLED'});
 assert.throws(()=>codexScheduleRoute(b.store,{projectId:f.dir,definition:{model,connection:'codex:subscription'}},()=>({isAuthenticated:()=>true})),{code:'PROVIDER_DISABLED'});
 await assert.rejects(b.req('test',{model}));await assert.rejects(b.req('list'));assert.equal(f.calls.length,1);
 await b.req('toggle',{enabled:true});assert(b.reg.allowed('codex',model));
 b.c.set('',id,false);await assert.rejects(b.req('default',{model}));assert.doesNotThrow(()=>b.store.createDialog(f.dir));
 await b.req('model',{model,enabled:false});
 const next=f.open();assert(!next.reg.allowed('codex',model));assert(next.reg.allowed('lm',model));assert.equal(next.personal.state().defaultId,id);
 assert.equal(next.reg.snapshot().providers[1].phase,'unknown');
});
test('failed and late checks cannot resurrect stale catalogue or expose provider details',async t=>{
 const f=fixture(t),{req,reg}=f.open();
 await req('list');f.expire();assert.equal(reg.snapshot().providers[1].phase,'unknown');
 f.adapter.list=async()=>{throw Object.assign(Error('sensitive-raw-body'),{code:'CODEX_AUTH'})};
 const s=await req('check');assert.equal(s.providers[1].phase,'auth');assert(!JSON.stringify(s).includes('sensitive-raw-body'));
 let release;f.adapter.list=()=>new Promise(r=>release=r);
 const wait=req('check');assert.equal(reg.snapshot().providers[1].phase,'checking');
 await req('toggle',{enabled:false});release([model]);await wait;
 assert.equal(reg.snapshot().providers[1].models.length,0);
});
test('strict IPC, no test or default for stale or unapproved models',async t=>{
 const f=fixture(t),{req}=f.open();
 for(const bad of [{...on,token:'secret'},{model:'unlisted',enabled:true},{...on,enabled:1},{...on,id:'__proto__'}])await assert.rejects(req('model',bad));
 await req('list');await assert.rejects(req('test',{model}));await req('model',on);
 f.adapter.list=async()=>[];await req('list');
 await assert.rejects(req('default',{model}));await assert.rejects(req('test',{model}));assert.equal(f.calls.length,0);
});
