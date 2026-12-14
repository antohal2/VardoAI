import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,symlinkSync,realpathSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Store} from '../desktop/store.cjs';
import {catalog} from '../desktop/catalog023.mjs';
import {routeDialogSend} from '../desktop/dialog-host.mjs';
import {createInstalledModelModules} from '../desktop/installed-model-modules.mjs';
import {ModuleInstaller} from '../sdk/install.mjs';
import {manifest} from '../modules/text/index.mjs';
const temp=()=>mkdtempSync(join(realpathSync(tmpdir()),'catalog-review-'));
const personal={state:()=>({connections:[{id:'local',provider:'lm',model:'Qwen'},{id:'remote',provider:'codex',model:'gpt-6.2-sol'}]})};
test('saved routes: project denial, independent peer and global denial survive restart',async()=>{
 const dir=temp(),file=join(dir,'db');let store=new Store(file);
 const [a,b]=['A','B'].map(n=>{const p=join(dir,n);mkdirSync(p);store.createProject(p);store.setConnection(p,'Qwen');return p});
 const prior=[a,b].map(p=>store.dialogState(p));let c=catalog({store,personal});
 const calls=[];const send=p=>routeDialogSend({store,project:()=>p,withRoute:(_,fn)=>fn(),send:()=>calls.push(p)})({}, {folder:p,dialogId:store.dialogState(p).activeDialogId,model:'Qwen'});
 const textA=c.textLease(a),textB=c.textLease(b);c.set(a,'text',false);assert(!textA());assert(textB());c.set(a,'text',true);assert(!textA());assert(c.textLease(a)());
 await send(a);c.set(a,'local',false);await assert.rejects(send(a),/Недоступно/);await send(b);c.check('','local');
 c.set(null,'local',false);c.set(null,'remote',false);store.db.close();store=new Store(file);c=catalog({store,personal});
 for(const p of [a,b]){await assert.rejects(send(p),/Недоступно/);assert.throws(()=>c.model(p,{origin:'codex:subscription',model:'gpt-6.2-sol'}));}
 assert.deepEqual(calls,[a,b]);assert.deepEqual([a,b].map(p=>store.dialogState(p)),prior);store.db.close();
});
test('legacy SDK activation and live selection honour scope, removal and restart',async t=>{
 const dir=temp(),p=join(dir,'project'),src=join(dir,'src');mkdirSync(src);mkdirSync(p);
 writeFileSync(join(src,'vardo.module.json'),JSON.stringify({...manifest,id:'test.review.stats'}));copyFileSync('modules/text/worker.mjs',join(src,'worker.mjs'));
 const installer=await ModuleInstaller.open(join(dir,'managed')),review=await installer.stageLocal(src);
 const rec=await installer.commit({reviewId:review.reviewId,revision:review.revision,trust:true});
 const store=new Store(join(dir,'db'));store.createProject(p);const c=catalog({store,personal});c.register(rec);
 const id='sdk:'+rec.revision,service=createInstalledModelModules({installer,currentProject:()=>p,transport:'node',access:c.packageAllowed});
 t.after(()=>service.shutdown());const start=()=>service.activate(p,rec.id,async()=>true);
 await assert.rejects(start());c.set(p,id,true);await start();const lease=service.selected(p,rec.id);
 c.set(null,id,false);assert.throws(lease.fresh);await service.revoke(p,rec.id);await assert.rejects(start());
 c.remove(id);await assert.rejects(start());assert.equal(catalog({store,personal}).packageAllowed(p,rec.id,rec.revision),false);store.db.close();
});
test('SKILL.md is inert data, no siblings or implicit grants',async()=>{
 const dir=temp(),file=join(dir,'SKILL.md'),store=new Store(join(dir,'db')),c=catalog({store,personal});
 const body='---\nname: style\ndescription: Plain\n---\nКратко';writeFileSync(file,body);writeFileSync(join(dir,'side.txt'),'private');
 const skill=await c.readSkill(file);assert.deepEqual(skill,{name:'style',content:'Кратко'});
 const id=c.install('skill',skill.name,skill.content);const call=p=>c.call(p,id,'',async()=>true);
 await assert.rejects(call(''));c.set('',id,true);assert.equal(await call(''),'Кратко');assert.deepEqual(store.state().projects,[]);
 const [a,b]=['A','B'].map(n=>{const p=join(dir,n);mkdirSync(p);store.createProject(p);return p});c.set(a,id,true);assert.equal(await c.call(a,id,'',async()=>{c.set(b,id,false);return true}),'Кратко');await assert.rejects(call(b));assert.equal(await call(a),'Кратко');c.set(a,id,false);assert.equal(await call(''),'Кратко');
 for(const x of ['','x\0x',Buffer.from([255]),'x'.repeat(9000),'---\nname: X\nallowed-tools: shell\n---\nX','api_key=synthetic','```sh\nexit\n```']){writeFileSync(file,x);await assert.rejects(c.readSkill(file))}
 const link=join(a,'SKILL.md');symlinkSync(file,link);writeFileSync(file,body);await assert.rejects(c.readSkill(link));store.db.close();
});
