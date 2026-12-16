import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {catalog} from '../desktop/catalog023.mjs';
import {choices,selectedTool} from '../desktop/plan-tool026.cjs';

test('plan capabilities separate projects and exclude personal, denied and revoked tools',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 let rules=[];
 const store={db,requireProject:p=>assert.ok(['/A','/B'].includes(p)),policy:()=>({mode:'rules',rules})};
 const open=()=>catalog({store,personal:{connections:()=>[]}});
 let c=open();const list=p=>choices(store,c,p);
 c.set('/A','text',true);c.set('','text',true);
 assert.deepEqual(list(''),[]);assert.deepEqual(list('/B'),[]);
 const [tool]=list('/A');assert.equal(tool.id,'text');
 assert.deepEqual(Object.keys(tool).sort(),['digest','id','kind','name']);
 c.set('/B','text',true);assert.notEqual(list('/B')[0].digest,tool.digest);
 rules=[{project:'/A',scope:'project',resource:'',tool:'text_summarize',decision:'deny'}];
 assert.deepEqual(list('/A'),[]);assert.equal(list('/B').length,1);rules=[];
 for(const scope of ['/A',null]){
  const old=list('/A')[0];c.set(scope,'text',false);assert.deepEqual(list('/A'),[]);
  c.set(scope,'text',true);c=open();
  assert.throws(()=>selectedTool({tool:old,argument:'x'},list('/A')),/отключено/);
 }
});
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {Store} from '../desktop/store.cjs';
import {createFilesService} from '../core/files.mjs';
import {createToolBroker} from '../core/broker.mjs';
import {makeRun} from '../core/contracts.mjs';
function sources(t){
 const temp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'plan027-'))),folder=path.join(temp,'project');
 fs.mkdirSync(folder);const store=new Store(path.join(temp,'db'));
 t.after(()=>{store.close();fs.rmSync(temp,{recursive:true,force:true})});
 store.createProject(folder);store.select(folder);store.setMode(folder,'autonomous');
 for(const name of ['one.md','two.txt','three.csv','other.js']){
  fs.writeFileSync(path.join(folder,name),name+' synthetic');if(name!=='other.js')store.addSource(folder,folder,name);
 }
 fs.writeFileSync(path.join(temp,'outside.md'),'outside');fs.symlinkSync(temp,path.join(folder,'escape'));
 const project=()=>store.project(folder),currentEpochs=()=>store.epochs(folder);
 async function files(request){
  const runId=store.begin('test','Files v1','',folder),signal=new AbortController().signal;
  const snapshot=makeRun({runId,projectId:folder,model:'Files v1',connectionId:'files',...currentEpochs()});
  const broker=createToolBroker({snapshot,signal,currentEpochs,policy:()=>store.policy(folder),journal(){},approve:async()=>true});
  return {ok:true,...await createFilesService({broker,signal,currentEpochs,projectId:folder,projectContext:project}).execute(request)};
 }
 return {folder,store,project,files,currentEpochs};
}
test('plan path search uses Files, excludes symlinks, marks omissions and rejects revocation',async t=>{
 const {findSources}=await import('../core/plan-sources.cjs');
 const f=sources(t),result=await findSources('.',f);
 assert.deepEqual(result.items.map(x=>x.path).sort(),['one.md','three.csv','two.txt']);
 assert.equal(result.partial,true);assert.ok(result.items.every(x=>x.sourceId&&!x.text));
 await assert.rejects(findSources('.',{...f,files:async req=>{
  const page=await f.files(req);f.store.revokeRoot(f.folder,f.folder);return page;
 }}));
});
test('multiple revisions are pinned by project ID only and replacement invalidates the batch',async t=>{
 const {pinSource,bindSources}=await import('../core/plan-sources.cjs');
 const f=sources(t),p=f.project();
 const refs=[];
 for(const row of p.sources.filter(s=>s.file!=='other.js'))refs.push(await pinSource(row.id,f));
 assert.equal(refs.length,3);assert.ok(refs.every(x=>x.identity&&x.revision&&!x.text));
 assert.throws(()=>bindSources([refs[0],refs[0]],p));
 await assert.rejects(pinSource('../outside.md',f));
 assert.deepEqual(bindSources(refs,p).sources,refs);
 const file=path.join(f.folder,refs[0].path);
 fs.renameSync(file,file+'.old');fs.writeFileSync(file,fs.readFileSync(file+'.old'));
 assert.throws(()=>bindSources(refs,p));
 f.store.revokeSource(f.folder,refs[1].sourceId);assert.throws(()=>bindSources(refs.slice(1),f.project()));
});
import {researchSource} from '../desktop/research026.mjs';
import {createSteps} from '../desktop/steps026.cjs';
async function documentStep(t){
 const f=sources(t),{store,folder}=f;
 const {pinSource}=await import('../core/plan-sources.cjs');
 const refs=[];for(const row of f.project().sources)refs.push(await pinSource(row.id,f));
 store.setConnection(folder,'synthetic');const dialogId=store.dialogState(folder).activeDialogId;
 const run=prompt=>store.beginDialogRun(folder,{dialogId,model:'synthetic',file:'',prompt});
 const service=createSteps(store),id=run('goal');store.update(id,'Завершено','1. test | ok');service.tag(id,folder);
 const cmd=(op,rev,body)=>service.command(folder,{id,rev,op,body});
 cmd('save',0,{goal:'test',steps:[{action:'read',expected:'compare',kind:'documents',sources:refs}]});cmd('approve',1);
 const ticket=cmd('start',2),attempt=run(ticket.prompt);service.link(ticket,attempt);
 const options={folder,id:attempt,model:'synthetic',step:ticket.input,projectContext:f.project,signal:new AbortController().signal,
  epochs:f.currentEpochs(),currentEpochs:f.currentEpochs,policy:()=>store.policy(folder),journal(){},check:()=>service.check(ticket)};
 return {...f,refs,options,cmd,attempt,service,ticket};
}
test('manual multi-file step demands each grant; later edits invalidate previously read bytes',async t=>{
 const {options,refs,folder}=await documentStep(t);let approvals=0;
 const study=await researchSource({...options,approve:async()=>{approvals++;return true}});
 assert.equal(approvals,3);for(const ref of refs)assert.ok(study.items.some(item=>item.text===ref.path+' synthetic'));
 fs.writeFileSync(path.join(folder,refs[0].path),'replacement');assert.throws(study.fresh);
});
test('context reserves output and fits escaped UTF-8 fragments including instructions and accepted answers',async()=>{
 const {fitPlan}=await import('../core/plan-context.mjs');
 const {completionBody}=await import('../core/lmstudio.mjs');
 const items=[{name:'a.md',text:'🌏"'.repeat(20000)+'UNSEEN'},{name:'b.csv',text:'short'}];
 const request={items,model:'fixture',system:'project',text:'accepted'.repeat(400),maxTokens:4096,limit:25000};
 const result=fitPlan(request);
 const bytes=Buffer.byteLength(JSON.stringify(completionBody(request.model,result.messages,[],4096)));
 assert.equal(result.usage.input,bytes);assert.ok(bytes+result.usage.reserve<=request.limit);
 assert.ok(result.usage.reserve>=4096);assert.ok(result.usage.sources[0].omitted>0);
 assert.equal(result.usage.sources[1].omitted,0);assert.ok(result.suffix.isWellFormed());
 assert.ok(!result.suffix.includes('UNSEEN'));assert.ok(result.messages.at(-1).content.endsWith(result.suffix));
 assert.throws(()=>fitPlan({...request,system:'x'.repeat(24000)}));
});
import {createReports} from '../desktop/report026.cjs';
import {createHash} from 'node:crypto';
test('export links exact visible quotes, omits invented references and refuses source replacement',async t=>{
 const {fitPlan,ground}=await import('../core/plan-context.mjs');
 const {options,refs,store,attempt,service,ticket,cmd,folder}=await documentStep(t);
 const study=await researchSource({...options,approve:async()=>true});
 const context=fitPlan({items:study.items,text:ticket.text,maxTokens:1024,model:'fixture'});
 const answer=`Match [S1] «${study.items[0].text}»\nInvented [S9] «not present»\nUnseen [S1] «not visible»`;
 service.recordUsage(ticket,attempt,ground(context,answer));
 store.update(attempt,'Завершено',answer);service.finish(ticket,true);
 const p=cmd('accept',ticket.rev+1),q={id:p.id,rev:p.rev};
 const reports=createReports(store,service),doc=reports.preview(folder,q);
 assert.ok(doc.text.includes('Match'));assert.ok(doc.text.includes(refs[0].revision));
 assert.doesNotMatch(doc.text,/Invented|Unseen/);
 assert.equal(doc.digest,createHash('sha256').update(doc.text).digest('hex'));
 fs.writeFileSync(path.join(folder,refs[1].path),'changed');
 await assert.rejects(reports.save(folder,{...q,digest:doc.digest,name:'output.md'},assert.fail));
});
import {withLocalLMRoute} from '../core/lmstudio.mjs';
import {createServer} from 'node:http';
test('LM planning uses only the exact loaded instance at the bound origin; legacy and cloud stay separate',async t=>{
 const {planWindow,fitPlan}=await import('../core/plan-context.mjs');
 const paths=[];let mode='normal';
 const server=createServer((req,res)=>{
  paths.push(req.url);
  if(mode==='legacy'){res.writeHead(404);res.end();return}
  res.end(JSON.stringify({models:[{key:'Q',loaded_instances:[{id:'Q:2',config:{context_length:131072}},
   {id:'Q',config:{context_length:mode==='small'?2048:8192}}]}]}));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>server.close());
 const origin='http://127.0.0.1:'+server.address().port;
 await withLocalLMRoute({model:'Q',connectionId:'test',origin},async()=>{
  assert.equal(await planWindow({cloud:true,model:'Q'}),null);assert.deepEqual(paths,[]);
  const contextLength=await planWindow({model:'Q'});assert.equal(contextLength,8192);
  const options={model:'Q',contextLength,maxTokens:4096,text:'request'};
  const fitted=fitPlan({...options,items:[{name:'a.txt',text:'1 '.repeat(30000)}]});
  assert.ok(fitted.limited);assert.ok(fitted.usage.input+4096+fitted.usage.template<=8192);
  for(const change of [{maxTokens:8192},{text:'1 '.repeat(30000)},{system:'а'.repeat(3000)}])
   assert.throws(()=>fitPlan({...options,...change}),{code:'PLAN_CONTEXT_LIMIT'});
  mode='small';assert.equal(await planWindow({model:'Q'}),2048);
  mode='legacy';assert.equal(await planWindow({model:'Q'}),null);
  assert.deepEqual(paths,Array(3).fill('/api/v1/models'));
 });
});
test('review does not send an oversized answer back or silently reduce output',async()=>{
 const {fitPlan}=await import('../core/plan-context.mjs');
 const {default:review}=await import('../desktop/review026.cjs');
 let posts=0;
 const verdict=await review.assess({},'1 '.repeat(30000),text=>{
  fitPlan({text,model:'fixture',contextLength:8192,maxTokens:4096});posts++;
 });
 assert.equal(posts,0);assert.equal(verdict.pass,false);assert.match(verdict.reason,/окна модели/);
});
