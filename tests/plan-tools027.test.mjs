import test from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../desktop/store.cjs';
import {createSteps} from '../desktop/steps026.cjs';
import {catalog} from '../desktop/catalog023.mjs';
import {choices,runTool} from '../desktop/plan-tool026.cjs';
import {planPrompt} from '../desktop/plan026.cjs';
import fs from 'node:fs';
import os from 'node:os';
function fixture(t){
 const root=fs.realpathSync(fs.mkdtempSync(os.tmpdir()+'/tools027-')),folder=root+'/A',other=root+'/B';
 const store=new Store(root+'/test.sqlite');t.after(()=>{store.close();fs.rmSync(root,{recursive:true,force:true})});
 fs.mkdirSync(folder);fs.mkdirSync(other);
 for(const p of [folder,other]){store.createProject(p);store.setConnection(p,'fixture')}
 store.select(folder);
 const c=catalog({store,personal:{connections:()=>[]}}),list=p=>choices(store,c,p);
 const dialogId=store.dialogState(folder).activeDialogId;
 const steps=createSteps(store,()=>null,list);
 function propose(tool,args,offered=list(folder)){
  const id=store.beginDialogRun(folder,{dialogId,model:'fixture',file:'',prompt:'goal'});
  steps.tag(id,folder,offered);
  const step={id:'a',dependsOn:[],action:'read',expected:'answer',tool,arguments:args,sources:[]};
  store.update(id,'Завершено',JSON.stringify({schema:1,goal:'goal',steps:[step]}));
  return (op='view',rev,body)=>steps.command(folder,{id,op,rev,body});
 }
 return {store,c,steps,folder,list,propose};
}
test('model proposes only run-bound tool ids, never endpoint, rights or fresh replacements',t=>{
 const {store,c,steps,folder,list,propose}=fixture(t);
 const id=c.install('skill','test','private content');c.set(folder,id,true);
 const offered=list(folder),prompt=planPrompt('goal',offered);
 assert.ok(prompt.includes(id));assert.ok(!prompt.includes('private content')&&!prompt.includes(offered[0].digest));
 for(const cmd of [propose(id,{},[]),propose(id,{approved:true}),propose('unknown',{})])assert.equal(cmd().body.invalid,true);
 const cmd=propose(id,{}),p=cmd();assert.equal(p.body.steps[0].tool.id,id);
 assert.equal(p.version,0);assert.throws(()=>cmd('start',0));
 c.set(folder,id,false);c.set(folder,id,true);
 assert.throws(()=>cmd('save',0,cmd().body));
 const fresh=propose(id,{});fresh('save',0,fresh().body);fresh('approve',1);
 const ticket=fresh('start',2);steps.check(ticket);c.remove(id);assert.throws(()=>steps.check(ticket));
 assert.equal(store.db.prepare('SELECT count(*) n FROM calls023').get().n,0);
});
