import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {createRequire} from 'node:module';
import {RunQueue} from '../core/queue.mjs';
import {createOccurrenceScheduler} from '../core/occurrences.mjs';
import {createBackgroundApproval} from '../core/background-approval.mjs';
const require=createRequire(import.meta.url),{Store}=require('../desktop/store.cjs');
for(const mode of ['ask','allow','deny'])test('LM wire '+mode+': exact output policy, durable ask and no provider replay',async t=>{
 const url=new URL('../core/background-lm.mjs',import.meta.url);assert.ok(fs.existsSync(url),'LM background checkpoint adapter exists');const {createBackgroundLMExecutor}=await import(url);
 const root=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/b044-lm-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));fs.writeFileSync(path.join(root,'source.txt'),'HARMLESS LM FIXTURE');
 const requests=[];const server=http.createServer(async(req,res)=>{let text='';for await(const b of req)text+=b;const body=JSON.parse(text);requests.push(body);const first=body.tools.length>0;res.setHeader('content-type','application/json');res.end(JSON.stringify({choices:[{finish_reason:first?'tool_calls':'stop',message:{role:'assistant',content:first?null:'# LM wire fixture completed',...(first?{tool_calls:[{id:'read',type:'function',function:{name:'files_read',arguments:'{"path":"source.txt"}'}}]}:{})}}]}))});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 let store=new Store(path.join(root,'store.sqlite'));store.createProject(root);store.addSource(root,root,'source.txt');store.setConnection(root,'fixture');
 const clock=()=>Date.parse('2026-12-01T09:00Z'),queue=new RunQueue({limit:1,approvalMs:5});
 if(mode!=='ask')store.setPolicy(root,{project:root,scope:'project',resource:'',tool:'files_create_markdown',decision:mode});
 const d={recurrence:'daily',date:null,time:'08:00',timezone:'UTC',weekdays:[],enabled:true,prompt:'Generate harmless Markdown',connection:'lmstudio',model:'fixture',tools:['files_read','files_create_markdown'],missedPolicy:'coalesce_latest',maxLateness:14400000};store.saveSchedule(root,{id:null,definitionRevision:null,definition:d},Date.parse('2026-12-01T07:00Z'));
 let background=createBackgroundApproval({store,queue,clock});const execute=createBackgroundLMExecutor({store,background,sourceFor:()=> 'source.txt',modelFor:()=>({id:'fixture',baseURL:`http://127.0.0.1:${server.address().port}/v1`})});
 let scheduler=createOccurrenceScheduler({store,queue,clock,authorize:()=> 'allow',execute});scheduler.tick();await scheduler.settled();
 assert.equal(requests.length,2);
 function verifyArtifact(){const [r]=store.db.prepare("select run,detail from events where type='artifact:Artifact'").all();const a=JSON.parse(r.detail);assert.equal(a.creatorRunId,r.run);assert.equal(a.projectId,root);assert.equal(a.lineage.length,1);const [s]=a.lineage;assert.equal(s.path,'source.txt');assert.equal(s.sourceId,store.project(root).sources[0].id);assert.equal(s.readTool,'files_read');assert.equal(s.revision,require('node:crypto').createHash('sha256').update('HARMLESS LM FIXTURE').digest('hex'));}
 if(mode!=='ask'){
  assert.deepEqual(background.list(root),[]);const files=fs.readdirSync(root).filter(n=>n.endsWith('.md'));assert.equal(files.length,mode==='allow'?1:0);
  assert.equal(store.db.prepare("select count(*) n from events where type='background-lm:waiting_approval'").get().n,0,'allow/deny must not ask again');
  if(mode==='allow'){assert.match(fs.readFileSync(path.join(root,files[0]),'utf8'),/# LM wire fixture completed/);assert.equal(scheduler.occurrences(root)[0].state,'succeeded');verifyArtifact()}
  else assert.equal(scheduler.occurrences(root)[0].state,'failed','known write denial is not an unknown effect');
  await scheduler.stop();store.db.close();return;
 }
 const [pending]=background.list(root);assert.ok(pending);assert.match(pending.preview.markdown,/# LM wire fixture completed/);assert.match(pending.preview.markdown,/sha256:/);assert.equal(fs.existsSync(pending.preview.resource),false);assert.equal(queue.state().jobs.length,0);
 await scheduler.stop();store.db.close();store=new Store(path.join(root,'store.sqlite'));background=createBackgroundApproval({store,queue,clock});scheduler=createOccurrenceScheduler({store,queue,clock,authorize:()=> 'allow',execute});
 await background.respond(root,{id:pending.id,digest:pending.digest,accept:true});assert.equal(fs.readFileSync(pending.preview.resource,'utf8'),pending.preview.markdown);assert.equal(requests.length,2);assert.equal(scheduler.occurrences(root)[0].state,'succeeded');
 verifyArtifact();const receipts=store.db.prepare("select detail from events where type='background-v1:Receipt'").all().map(r=>JSON.parse(r.detail));assert.ok(receipts.some(r=>r.outcome==='succeeded'&&r.detail.sha256===pending.preview.sha256));
 await scheduler.stop();store.db.close();
});
