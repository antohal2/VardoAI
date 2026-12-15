import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import http from 'node:http';import {randomUUID,createHash} from 'node:crypto';import {DatabaseSync} from 'node:sqlite';
import selection from '../core/source-selection.cjs';import bindings from '../core/bindings.cjs';import draftsModule from '../desktop/draft-session.cjs';import shell from '../desktop/stage4-shell.js';import {run} from '../core/run.mjs';import {selectedCodexSource} from '../core/codex-selected-source.mjs';import {createToolBroker} from '../core/broker.mjs';import {makeRun} from '../core/contracts.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
function fixture(t){const base=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/source-selection-')),a=path.join(base,'A'),b=path.join(base,'second');for(const r of [a,b])fs.mkdirSync(r);for(const [r,s] of [[a,'NEIGHBOR'],[b,'SELECTED']])fs.writeFileSync(path.join(r,'notes.md'),s);const p={projectId:a,connection:{id:'fixture'},roots:[a,b].map(folder=>({folder,project:a,enabled:1,...bindings.rootIdentity(folder)})),sources:[a,b].map(root=>({id:randomUUID(),project:a,root,file:'notes.md',enabled:1}))};const ref=(root=b)=>({version:1,projectId:a,rootId:root,sourceId:p.sources.find(s=>s.root===root).id,path:'notes.md',revision:sha(fs.readFileSync(path.join(root,'notes.md'))),identity:selection.identity(fs.statSync(path.join(root,'notes.md'),{bigint:true}))});t.after(()=>fs.rmSync(base,{recursive:true,force:true}));return {base,a,b,p,ref}}
test('draft full selector survives SQLite restart; clones, conflicts, legacy and project isolation; metadata only',t=>{const f=fixture(t),db=new DatabaseSync(path.join(f.base,'draft.sqlite')),source=f.ref();const open=()=>draftsModule.createDraftSession({db,validateSource:(p,file,s)=>selection.resolveSourceSelection(f.p,file,s)});let d=open();const target=shell.transferSource({folder:f.a,project:f.p,dialogState:{activeDialogId:'d'},draft:d.read(f.a,'d')},{route:'chat',projectId:f.a,source,launch:false});const original=fs.openSync;let protectedOpens=0;fs.openSync=function(p,...args){if([f.a,f.b].some(root=>String(p)===path.join(root,'notes.md')))protectedOpens++;return original.call(this,p,...args)};try{assert.ok(d.update(f.a,'d',target.request).ok);d.update(f.a,'d',{revision:1,patch:{prompt:'A only'}});d=open();assert.deepEqual(d.read(f.a,'d').source,source);assert.equal(d.read(f.a,'d').prompt,'A only');assert.equal(d.read(f.b,'d').prompt,'');assert.equal(d.read(f.a,'other').source,null);const clone=d.read(f.a,'d');clone.source.rootId=f.a;assert.equal(d.read(f.a,'d').source.rootId,f.b);assert.equal(d.update(f.a,'d',{revision:0,patch:{file:'wrong'}}).code,'DRAFT_CONFLICT');d.update(f.a,'legacy',{revision:0,patch:{file:'notes.md'}});assert.equal(open().read(f.a,'legacy').file,'notes.md');assert.equal(open().read(f.a,'legacy').source,null);f.p.sources[1].enabled=0;assert.match(d.read(f.a,'d').sourceIssue,/Выберите/);assert.equal(protectedOpens,0)}finally{fs.openSync=original;db.close()}});
for(const mutation of ['root','id','project','revision-format','authority','path','same-byte-replace'])test('selector rejects '+mutation,t=>{const f=fixture(t),s=f.ref();if(mutation==='root')s.rootId=f.a;if(mutation==='id')s.sourceId=f.p.sources[0].id;if(mutation==='project')s.projectId=f.b;if(mutation==='revision-format')s.revision='bad';if(mutation==='authority')s.approved=true;if(mutation==='path')s.path='../notes.md';if(mutation==='same-byte-replace'){fs.renameSync(path.join(f.b,'notes.md'),path.join(f.b,'old.md'));fs.writeFileSync(path.join(f.b,'notes.md'),'SELECTED')}assert.throws(()=>selection.resolveSourceSelection(f.p,s.path,s));});
for(const provider of ['lm','codex'])for(const mode of ['allow','deny','cancel','revoke','change','same-byte-replace','wrong-hash','journal-change'])test(provider+' second root '+mode,async t=>{
 const f=fixture(t),s=f.ref(),ac=new AbortController(),events=[],delivered=[],requests=[];let changed=false;
 const mutate=()=>{if(mode==='revoke')f.p.sources[1].enabled=0;if(mode==='change'||mode==='journal-change')fs.writeFileSync(path.join(f.b,'notes.md'),'CHANGED');if(mode==='same-byte-replace'){fs.renameSync(path.join(f.b,'notes.md'),path.join(f.b,'old.md'));fs.writeFileSync(path.join(f.b,'notes.md'),'SELECTED')}if(mode==='cancel')ac.abort()};
 if(mode==='wrong-hash')s.revision='0'.repeat(64);
 const approve=async p=>{if(p.tool==='files_read'&&!changed){changed=true;if(mode!=='journal-change')mutate();return mode!=='deny'}return true};
 const journal=m=>{events.push(m);if(mode==='journal-change'&&m.kind==='Receipt'&&m.outcome==='succeeded'&&!requests.length&&!delivered.length)mutate()};
 const snapshot=makeRun({projectId:f.a,model:'fixture'}),base={folder:f.a,file:'notes.md',sourceSelection:s,prompt:'Return marker',model:{id:'fixture'},signal:ac.signal,approve,projectContext:()=>f.p,policy:()=>({mode:'confirm',rules:[]}),onContract:journal};let result;
 if(provider==='lm'){
  const server=http.createServer(async(req,res)=>{let b='';for await(const c of req)b+=c;const q=JSON.parse(b);requests.push(q);const tool=q.messages.find(m=>m.role==='tool');const msg=tool?{role:'assistant',content:JSON.parse(tool.content).text}:{role:'assistant',content:null,tool_calls:[{id:'one',type:'function',function:{name:'files_read',arguments:'{"path":"notes.md"}'}}]};res.end(JSON.stringify({choices:[{finish_reason:tool?'stop':'tool_calls',message:msg}]}))});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>{server.closeAllConnections();server.close()});base.model.baseURL=`http://127.0.0.1:${server.address().port}/v1`;const task=()=>run(base);if(mode==='allow')result=await task();else await assert.rejects(task());
 }else{
  const broker=createToolBroker({snapshot,signal:ac.signal,currentEpochs:()=>snapshot,policy:base.policy,journal,approve});const lease=selectedCodexSource({snapshot,file:'notes.md',sourceSelection:s,projectContext:()=>f.p,broker,signal:ac.signal,journal});const task=()=>lease.reply({kind:'callback',callId:'one',tool:'files_read',arguments:{path:'source.txt'}},r=>delivered.push(r));if(mode==='allow'){await task();result=await lease.save(delivered[0].result.text)}else await assert.rejects(task());
 }
 if(mode==='allow'){const wire=JSON.stringify(provider==='lm'?requests:delivered);assert.match(wire,/SELECTED/);assert.doesNotMatch(wire,/NEIGHBOR/);assert.equal(path.dirname(result.path),f.a);const markdown=fs.readFileSync(result.path,'utf8');assert.match(markdown,/SELECTED/);assert.ok(markdown.includes('[notes.md](<../second/notes.md>)'));assert.ok(markdown.includes(s.sourceId));assert.ok(events.some(e=>e.kind==='ToolInvocation'&&e.tool==='files_read'&&e.args.path==='notes.md'));assert.ok(events.some(e=>e.kind==='Receipt'&&e.outcome==='succeeded'&&e.detail?.sha256===s.revision&&e.detail.path===path.join(f.b,'notes.md')))}else{assert.equal(requests.length,0);assert.equal(delivered.length,0)}assert.equal(fs.readFileSync(path.join(f.a,'notes.md'),'utf8'),'NEIGHBOR');
});

import {researchSource} from '../desktop/research026.mjs';
function studyFixture(t){
 const {a,b,p,ref}=fixture(t),events=[],ac=new AbortController();
 const epochs={contextEpoch:1,capabilityEpoch:1};
 const args={folder:a,model:'fixture',id:randomUUID(),source:ref(),projectContext:()=>p,signal:ac.signal,
  epochs,currentEpochs:()=>epochs,policy:()=>({mode:'confirm',rules:[]}),journal:m=>events.push(m),check:()=>{}};
 return {a,b,p,ac,events,args};
}
test('research reads only selected revision in second root and never writes',async t=>{
 const {a,b,events,args}=studyFixture(t);
 let count=0;
 const study=await researchSource({...args,approve:async preview=>{
  count++;assert.equal(preview.resource,path.join(b,'notes.md'));assert.equal(preview.tool,'files_read');return true;
 }});
 assert.equal(count,1);
 assert.match(study.suffix,/SELECTED/);assert(!study.suffix.includes('NEIGHBOR'));
 assert(!study.suffix.includes(b));assert(!JSON.stringify(events).includes('SELECTED'));
 for(const root of [a,b])assert.deepEqual(fs.readdirSync(root),['notes.md']);
 study.fresh();
 fs.writeFileSync(path.join(b,'notes.md'),'new version');
 assert.throws(study.fresh);
});
for(const scenario of ['deny','cancel','replace','revoke','badHash','policy'])test('research stops on '+scenario,async t=>{
 const {args,b,ac,p}=studyFixture(t);
 if(scenario==='badHash')args.source.revision='0'.repeat(64);
 if(scenario==='policy')args.policy=()=>({mode:'rules',rules:[{scope:'global',resource:'',tool:'files_read',decision:'deny',project:null}]});
 let count=0;
 await assert.rejects(researchSource({...args,approve:async()=>{
  count++;
  if(scenario==='cancel')ac.abort();
  if(scenario==='replace')fs.writeFileSync(path.join(b,'notes.md'),'new version');
  if(scenario==='revoke')p.sources[1].enabled=0;
  return scenario!=='deny';
 }}),{code:({deny:'APPROVAL_DENIED',cancel:'CANCELLED',policy:'POLICY_DENIED'})[scenario]??'STALE_SOURCE_SELECTION'});
 assert.equal(count,scenario==='policy'?0:1);
});

test('file step asks once even with allow, sends only matching numbered lines',async t=>{
 const {args,b}=studyFixture(t);
 const file=path.join(b,'notes.md');
 const text='private\nMatch 123\nmatch lower\r\nMatch 789';
 fs.writeFileSync(file,text);
 args.source.revision=sha(text);args.source.identity=selection.identity(fs.statSync(file,{bigint:true}));
 let asks=0;
 const options={...args,step:{kind:'search',query:'Match'},policy:()=>({mode:'autonomous',rules:[]}),approve:async()=>{asks++;return true}};
 const study=await researchSource(options);
 assert.equal(asks,1);
 assert.deepEqual(JSON.parse(study.suffix.split('\n').at(-1))[0].matches,[{line:2,text:'Match 123'},{line:4,text:'Match 789'}]);
 assert(!study.suffix.includes('private'));
 await assert.rejects(researchSource({...options,step:{kind:'search',query:'absent'}}),{code:'STEP_NO_MATCH'});
 await assert.rejects(researchSource({...options,step:{kind:'read'},approve:async()=>false}),{code:'APPROVAL_DENIED'});
});
for(const tool of ['files_read','files_read_text','files_search_text'])test('step respects denial for '+tool,async t=>{
 const {args}=studyFixture(t);
 const rules=[{scope:'global',resource:'',tool,decision:'deny',project:null}];
 await assert.rejects(researchSource({...args,step:{kind:'search',query:'S'},policy:()=>({mode:'rules',rules}),approve:async()=>assert.fail()}),{code:'POLICY_DENIED'});
});
test('file step honours policy changes during consent and after reading',async t=>{
 const {args}=studyFixture(t);
 const rules=[];
 const deny={scope:'global',resource:'',tool:'files_search_text',decision:'deny',project:null};
 const options={...args,step:{kind:'search',query:'SELECTED'},policy:()=>({mode:'rules',rules})};
 await assert.rejects(researchSource({...options,approve:async()=>{rules.push(deny);return true}}),{code:'POLICY_DENIED'});
 rules.pop();
 const approved=await researchSource({...options,approve:async()=>true});
 rules.push(deny);
 assert.throws(approved.fresh,{code:'POLICY_DENIED'});
});
for(const [name,text] of [['rows','MATCH\n'.repeat(101)],['size','MATCH'+'я'.repeat(6200)]])test('no partial search output on excessive '+name,async t=>{
 const {args,b}=studyFixture(t);
 const file=path.join(b,'notes.md');
 fs.writeFileSync(file,text);
 args.source.revision=sha(text);args.source.identity=selection.identity(fs.statSync(file,{bigint:true}));
 await assert.rejects(researchSource({...args,step:{kind:'search',query:'MATCH'},approve:async()=>true}),{code:'STEP_MATCH_LIMIT'});
});
