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
import {fixture as server} from './local024.mjs';
const schema={type:'object',properties:{text:{type:'string',maxLength:16},count:{type:'integer'},verbose:{type:'boolean'}},required:['text','count'],additionalProperties:false};
const yes=async()=>true;
async function mcp(t){
 const f=fixture(t),peer=await server();t.after(()=>peer.close());
 peer.pages[0].push({name:'lookup',inputSchema:structuredClone(schema),annotations:{readOnlyHint:true}});
 const scan=await f.c.discover(peer.url,yes,()=>true);
 assert.ok(scan.names.includes('lookup'));
 const id=f.c.chooseMcp(scan.token,'lookup');f.c.set(f.folder,id,true);
 return {...f,peer,id};
}
test('closed MCP schema: validate before consent; compare schema again before the only real call',async t=>{
 const {folder,c,peer,id,propose,steps}=await mcp(t);
 const args={text:'item',count:3,verbose:true};
 for(const bad of [{text:'x'},{...args,extra:1},{...args,count:'3'},{...args,count:1.2},{...args,text:'x'.repeat(17)},{...args,verbose:1}]){
  assert.equal(propose(id,bad)().body.invalid,true);
  await assert.rejects(c.call(folder,id,JSON.stringify(bad),assert.fail));
 }
 assert.equal(peer.calls(),0);
 const cmd=propose(id,args);cmd('save',0,cmd().body);cmd('approve',1);const ticket=cmd('start',2);
 const options={folder,input:ticket.input,catalog:c,check:()=>steps.check(ticket),model:'fixture',gate:(p,k,a,fn)=>fn()};
 const shown=[];await runTool({...options,confirm:async(title,detail)=>{shown.push(detail);return true}});
 assert.ok(shown[0].includes(JSON.stringify(args)));assert.equal(shown.length,2);
 assert.deepEqual(peer.invocations,[{name:'lookup',arguments:args}]);
 peer.pages[0].at(-1).inputSchema.required=['text'];
 await assert.rejects(c.call(folder,id,JSON.stringify(args),yes));assert.equal(peer.calls(),1);
});
import {advance} from '../core/plan-execution.cjs';
import {loadBuiltinText} from '../modules/text/index.mjs';
async function localAuto(t){
 const {folder,c,store,steps,propose}=fixture(t);c.set(folder,'text',true);
 const worker=await loadBuiltinText();await worker.start();await worker.describe();t.after(()=>worker.shutdown());
 let calls=0,grants=0;
 const catalogHost=catalog({store,personal:{connections:()=>[]},textModule:{ready:async()=>{
  options.beforeWorker?.();return {revision:worker.revision,invoke(...args){calls++;return worker.invoke(...args)}};
 }}});
 const cmd=propose('text',{text:'Synthetic 027'});cmd('save',0,cmd().body);const p=cmd('approve',1);
 const rule=decision=>store.setPolicy(folder,{scope:'project',project:folder,resource:'',tool:'text_summarize',decision});
 const options={folder,id:p.id,rev:p.rev,steps,current(){},refresh(){},confirmLocal:async detail=>{
  grants++;assert.ok(detail.includes('Synthetic 027'));return true;
 },execute:async ticket=>{
  const run=store.beginDialogRun(folder,{dialogId:p.route.dialogId,model:'fixture',file:'',prompt:ticket.prompt});
  steps.link(ticket,run);let ok=false;
  try{
   const output=await runTool({folder,catalog:catalogHost,input:ticket.input,check:()=>steps.check(ticket),automatic:ticket.automatic,confirm:assert.fail});
   assert.match(output,/Символов/);steps.recordReview(ticket,run,{pass:true});store.update(run,'Завершено','ok');ok=true;return true;
  }finally{steps.finish(ticket,ok)}
 }};
 return {options,cmd,rule,calls:()=>calls,grants:()=>grants,store};
}
test('auto stops on ask and deny; scoped opt-in runs built-in exactly once',async t=>{
 const {options,rule,calls,grants,store}=await localAuto(t);
 store.setMode(options.folder,'autonomous');
 for(const decision of [null,'deny','ask']){
  if(decision)rule(decision);assert.equal((await advance(options)).state,'ready');
 }
 assert.equal(grants(),0);assert.equal(calls(),0);rule('allow');
 assert.equal((await advance({...options,confirmLocal:undefined})).state,'ready');
 assert.equal((await advance(options)).state,'done');assert.equal(calls(),1);assert.equal(grants(),1);
 await assert.rejects(advance(options));assert.equal(calls(),1);
});
test('after approval, policy revoke and restore at worker acquisition cannot dispatch or auto retry',async t=>{
 const {options,cmd,rule,calls,store}=await localAuto(t);rule('allow');
 options.beforeWorker=()=>{rule('deny');rule('allow')};
 await assert.rejects(advance(options));assert.equal(calls(),0);assert.equal(cmd().state,'interrupted');
 await assert.rejects(advance({...options,rev:cmd().rev}));assert.equal(calls(),0);
 assert.equal(store.db.prepare('SELECT outcome FROM calls023').get().outcome,'unknown');
});
test('no automatic MCP or cloud dispatch even with an allow rule and a read hint',async t=>{
 const {folder,store,steps,propose,id,peer}=await mcp(t);
 store.setPolicy(folder,{scope:'project',project:folder,resource:'',tool:'mcp_call',decision:'allow'});
 const cmd=propose(id,{text:'one',count:1});cmd('save',0,cmd().body);const p=cmd('approve',1);
 const options={folder,id:p.id,rev:p.rev,steps,confirmLocal:assert.fail,execute:assert.fail,current(){},refresh(){}};
 assert.equal((await advance(options)).rev,p.rev);assert.equal(peer.calls(),0);
 const cloud={...p,route:{origin:'codex:subscription'},body:{steps:[{kind:'text'}]}};
 assert.equal(await advance({...options,steps:{command:()=>cloud}}),cloud);
});
test('consent cannot follow edits or a revoked project rule into a dispatch',async t=>{
 const {options,cmd,calls,rule}=await localAuto(t);rule('allow');
 await assert.rejects(advance({...options,confirmLocal:async()=>{
  const p=cmd();p.body.steps[0].argument='changed';cmd('save',p.rev,p.body);return true;
 }}));assert.equal(calls(),0);assert.equal(cmd().state,'draft');
});
test('0.2.6 catalog migration, personal and A/B isolation, global revoke, removal and restart',async t=>{
 const root=fs.realpathSync(fs.mkdtempSync(os.tmpdir()+'/migration027-')),old=root+'/old.sqlite',file=root+'/copy.sqlite';
 const peer=await server();let store=new Store(old);
 t.after(()=>{peer.close();store.close();fs.rmSync(root,{recursive:true,force:true})});
 const a=root+'/A',b=root+'/B';
 for(const folder of [a,b]){fs.mkdirSync(folder);store.createProject(folder);store.setConnection(folder,'fixture')}
 // Only the pre-027 catalog tables exist in this synthetic source database.
 store.db.exec(`CREATE TABLE catalog023(id TEXT PRIMARY KEY,kind TEXT,name TEXT,value TEXT);
 CREATE TABLE access023(scope TEXT,id TEXT,enabled INTEGER,PRIMARY KEY(scope,id));
 INSERT INTO access023 VALUES('','legacy',1);`);
 store.db.prepare("INSERT INTO catalog023 VALUES('legacy','mcp','echo',?)").run(peer.url);
 store.db.prepare("INSERT INTO access023 VALUES(?,'legacy',1)").run(a);
 store.db.exec('DELETE FROM selection');store.close();fs.copyFileSync(old,file);
 const open=()=>{store=new Store(file);return catalog({store,personal:{connections:()=>[]}})};
 let c=open();const invoke=(scope,approve=yes)=>c.call(scope,'legacy','probe',approve);
 assert.equal(store.state().folder,null);assert.equal(await invoke(''),'echo: probe');
 assert.deepEqual(choices(store,c,''),[]);await assert.rejects(invoke(b));assert.equal(peer.calls(),1);
 store.select(a);assert.equal(await invoke(a),'echo: probe');c.set(b,'legacy',true);c.set(a,'legacy',false);
 await assert.rejects(invoke(a));assert.equal(await invoke(b),'echo: probe');
 await assert.rejects(invoke(b,async()=>{c.set(null,'legacy',false);return true}));
 assert.equal(peer.calls(),3);store.close();c=open();
 for(const scope of ['',a,b])await assert.rejects(invoke(scope));assert.equal(peer.calls(),3);
 c.set(null,'legacy',true);await assert.rejects(invoke(a));assert.equal(await invoke(b),'echo: probe');
 c.remove('legacy');store.close();c=open();
 for(const scope of ['',a,b])await assert.rejects(invoke(scope));
 assert.equal(peer.calls(),4);assert.equal(peer.auth,false);
 assert.equal(store.db.prepare("SELECT count(*) n FROM calls023 WHERE outcome='completed'").get().n,4);
});
test('global revoke while listing prevents dispatch; revoke after call records unknown and never retries',async t=>{
 const {folder,c,peer,id,store,propose,steps}=await mcp(t);
 const args={text:'item',count:1};
 const start=()=>{
  const cmd=propose(id,args);cmd('save',0,cmd().body);cmd('approve',1);
  const ticket=cmd('start',2);
  return {cmd,ticket,call:()=>runTool({folder,catalog:c,input:ticket.input,check:()=>steps.check(ticket),
   confirm:yes,gate:(p,k,a,fn)=>fn()})};
 };
 for(const boundary of ['tools/list','tools/call']){
  const {cmd,ticket,call}=start();
  peer.onRequest=method=>{if(method===boundary){c.set(null,id,false);c.set(null,id,true)}};
  await assert.rejects(call());steps.finish(ticket,false);
  assert.equal(peer.calls(),boundary==='tools/list'?0:1);
  const p=cmd();assert.equal(p.state,'interrupted');
  await assert.rejects(advance({folder,id:p.id,rev:p.rev,steps,execute:assert.fail,current(){},refresh(){}}));
 }
 assert.equal(peer.calls(),1);
 assert.equal(store.db.prepare("SELECT count(*) n FROM calls023 WHERE outcome='unknown'").get().n,2);
});
