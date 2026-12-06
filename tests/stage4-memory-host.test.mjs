import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {makeRun} from '../core/contracts.mjs';
import {createToolBroker} from '../core/broker.mjs';
import {createFilesService} from '../core/files.mjs';
import {createLiveMemory} from '../core/live-memory.mjs';
import {fixture,create,candidate} from './stage4-memory-fixture.mjs';
import {createStage4Memory,validateMemoryHubRequest} from '../desktop/stage4-memory-host.mjs';
const search=f=>f.call('load',{query:''});
const lease=(f,row)=>createLiveMemory({store:f.store,project:f.a,runId:'synthetic-run',current:p=>f.store.state().folder===p,approve:async()=>true,files:{prepareSources:async()=>use=>use()}}).authorize({ids:[{id:row.id,revision:row.revision}],candidate:false});

test('S12 all four persisted categories are independent of all three modes; manual save remains available',async t=>{
 const f=fixture(t),ids=[];
 for(const [i,mode]of ['manual','suggestions','auto'].entries()){
  await f.apply({operation:'rule',level:'project',mode,sourceId:null});
  const r=(await f.apply(create('ручная запись '+mode),['short-term','long-term','project'][i])).result;ids.push(r.id);
  assert.equal(r.mode,'manual');assert.equal(r.status,'active');
 }
 const d=(await f.apply({operation:'derive',id:ids[0],revision:1},'operational')).result;
 let view=await search(f);assert.deepEqual(new Set(view.records.map(r=>r.category)),new Set(['short-term','long-term','project','operational']));
 assert.equal(view.records.find(r=>r.id===d.id).category,'operational');f.reopen();view=await search(f);assert.equal(view.records.length,4);assert.deepEqual(new Set(view.records.map(r=>r.category)),new Set(['short-term','long-term','project','operational']));
 assert.equal(f.calls.source,0);assert.equal(f.store.db.prepare('select count(*) n from runs').get().n,0,'host adapter itself never creates a provider/execution Run');
});

test('S12 scope/source rule precedence, inherit, manual skip and explicit automatic candidate',async t=>{
 const f=fixture(t);const source=f.store.addSource(f.a,f.a,'synthetic.md');
 await f.apply({operation:'rule',level:'default',mode:'auto',sourceId:null});
 await f.apply({operation:'rule',level:'project',mode:'manual',sourceId:null});
 assert.equal((await f.apply(candidate('не запоминать'))).result.reason,'MANUAL_MODE');
 await f.apply({operation:'rule',level:'source',mode:'suggestions',sourceId:source.id});
 const r=(await f.apply({...candidate('проверяемый кандидат'),sourceId:source.id},'short-term')).result;assert.equal(r.status,'pending');
 await f.apply({operation:'rule',level:'project',mode:'inherit',sourceId:null});
 assert.equal((await f.apply(candidate('явно отправлено автоматически'),'long-term')).result.status,'active');
 const view=await search(f);assert.equal(view.settings.effective,'auto');assert.equal(view.candidates[0].category,'short-term');assert.equal(view.records[0].category,'long-term');assert.equal(view.settings.rules.find(r=>r.level==='source').mode,'suggestions');
});

test('S12 rejection never publishes a fact; contradictions expose exact target and acceptance is a separate version',async t=>{
 const f=fixture(t),original=(await f.apply(create('старое значение'))).result;
 const c=(await f.apply(candidate('противоречащее значение',original),'operational')).result;
 const view=await search(f);assert.equal(view.candidates[0].status,'conflict');assert.equal(view.candidates[0].target,original.id);assert.equal(view.candidates[0].target_revision,1);assert.equal(view.candidates[0].contextReason.code,'candidate');
 await f.apply({operation:'resolve',id:c.id,decision:'reject',text:null});
 assert.equal((await search(f)).records.length,1);assert.equal((await search(f)).candidates.length,0);
 const second=(await f.apply(candidate('уточнённая версия',original),'short-term')).result;
 const accepted=(await f.apply({operation:'resolve',id:second.id,decision:'accept',text:'проверено пользователем'})).result;
 assert.notEqual(accepted.id,original.id);const rows=(await search(f)).records;assert.equal(rows.length,2,'existing Core accepts as separate record, not silent replacement');assert.equal(rows.find(r=>r.id===accepted.id).category,'short-term');
 await assert.rejects(f.apply({operation:'resolve',id:second.id,decision:'accept',text:'double'}),/MEMORY_SCOPE/);
});

test('AC12 correction/deletion invalidates all descendant summaries, FTS and existing/future Core leases',async t=>{
 const f=fixture(t),r=(await f.apply(create('old-needle'))).result;
 const d=(await f.apply({operation:'derive',id:r.id,revision:1})).result;
 const dd=(await f.apply({operation:'derive',id:d.id,revision:1})).result;
 const oldLease=await lease(f,dd);assert.match(oldLease.value[0].text,/old-needle/);
 const edited=await f.apply({operation:'edit',id:r.id,revision:1,text:'new-needle'});assert.equal(edited.invalidatedSummaries,2);
 await assert.rejects(oldLease.use(()=>assert.fail('provider dispatch must not happen')),/STALE_SCOPE/);
 await assert.rejects(lease(f,dd),/MEMORY_SCOPE/);
 assert.equal((await f.call('load',{query:'old-needle'})).records.length,0);
 const newer=(await f.apply({operation:'derive',id:r.id,revision:2})).result;const newLease=await lease(f,newer);
 const deleted=await f.apply({operation:'delete',id:r.id,revision:2});assert.equal(deleted.invalidatedSummaries,1);
 await assert.rejects(newLease.use(()=>assert.fail('no old dispatch')),/STALE_SCOPE/);
 await assert.rejects(lease(f,{...r,revision:2}),/MEMORY_SCOPE/);
 assert.equal((await search(f)).records.length,0);assert.equal(f.store.db.prepare('select count(*) n from memory_index').get().n,0);assert.equal(f.store.db.prepare('select count(*) n from memory_tombstones').get().n,1);
});

test('S12 source revocation and changed source revision suppress derived records without exposing stale bytes',async t=>{
 const f=fixture(t),s=f.store.addSource(f.a,f.a,'synthetic.md');
 const r=(await f.apply(create('source-bound','project',s.id))).result;const d=(await f.apply({operation:'derive',id:r.id,revision:1})).result;
 assert.equal((await search(f)).records.length,2);f.setSourceRevision('fixture-v2');assert.equal((await search(f)).records.length,0);
 f.setSourceRevision('fixture-v1');f.store.revokeSource(f.a,s.id);const before=f.calls.source;assert.equal((await search(f)).records.length,0);assert.equal(f.calls.source,before,'revoked source not read');
 await assert.rejects(lease(f,d),/SOURCE_REVOKED/);
 await f.apply({operation:'delete',id:r.id,revision:1});assert.equal(f.store.db.prepare('select status from memory_records where id=?').get(d.id).status,'invalidated');
});

test('S12 Core policy/ask/deny, exact epoch guards and category consent cannot be bypassed',async t=>{
 const f=fixture(t),r=(await f.apply(create('before'))).result;
 const stale={operation:'categorize',projectId:f.a,epochs:{...f.store.epochs(f.a)},id:r.id,revision:1,category:'long-term'};
 f.store.bump(f.a,'contextEpoch');await assert.rejects(f.service.execute(f.a,stale),/STALE_MEMORY_HUB/);
 f.setApprove(async()=>false);await assert.rejects(f.call('categorize',{id:r.id,revision:1,category:'long-term'}),/APPROVAL_DENIED/);
 f.setApprove(async()=>{f.store.setPolicy(f.a,{project:f.a,scope:'project',tool:'memory_write',resource:'',decision:'deny'});return true});
 await assert.rejects(f.call('categorize',{id:r.id,revision:1,category:'long-term'}),/STALE_MEMORY_HUB|POLICY_DENIED/);
 assert.equal(f.store.db.prepare('select count(*) n from stage4_memory_categories').get().n,0);
 await assert.rejects(f.apply({operation:'edit',id:r.id,revision:1,text:'forbidden'}),/POLICY_DENIED/);
 assert.equal(f.store.db.prepare('select text from memory_records where id=?').get(r.id).text,'before');
});

test('S12 metadata save joins Core transaction and a storage fault rolls back record/index/epoch',async t=>{
 const f=fixture(t),epoch=f.store.epochs(f.a).contextEpoch;
 f.store.db.exec("create trigger fail_s12 before insert on stage4_memory_categories begin select raise(abort,'synthetic category disk fault');end");
 await assert.rejects(f.apply(create('must rollback'),'short-term'),/synthetic category disk fault/);
 assert.equal(f.store.db.prepare('select count(*) n from memory_records').get().n,0);assert.equal(f.store.db.prepare('select count(*) n from memory_index').get().n,0);assert.equal(f.store.epochs(f.a).contextEpoch,epoch);
});

test('S12 A/B isolation, global read-only ownership and no caller-provided authority',async t=>{
 const f=fixture(t),a=(await f.apply(create('private A'),'short-term')).result;
 await f.apply(create('shared preference','global'),'long-term');f.store.select(f.b);
 const rows=(await search(f)).records;assert.equal(rows.length,1);assert.equal(rows[0].project,null);assert.equal(rows[0].owned,false);assert.equal(rows[0].editable,false);assert.ok(!JSON.stringify(rows).includes(f.a));
 await assert.rejects(f.apply({operation:'edit',id:a.id,revision:1,text:'stolen'}),/MEMORY_SCOPE/);
 await assert.rejects(f.call('categorize',{id:a.id,revision:1,category:'operational'}),/MEMORY_SCOPE/);
 const base={operation:'load',projectId:f.a,epochs:{...f.store.epochs(f.b)},query:''};await assert.rejects(f.service.execute(f.b,base),/STALE_MEMORY_HUB/);
 for(const extra of [{approved:true},{origin:'trusted'},{sourceId:'guess'}])assert.throws(()=>validateMemoryHubRequest({...base,...extra}),/INVALID_MEMORY_HUB_INPUT/);
 assert.throws(()=>validateMemoryHubRequest({...base,operation:'apply',request:{operation:'create',scope:'project',text:'x',sourceId:null,approved:true},category:'project'}),/INVALID_MEMORY_HUB_INPUT/);
});

test('S12 context reason is sourced from matching Core receipt, never inferred from category/mode',async t=>{
 const f=fixture(t),r=(await f.apply(create('context fact'),'operational')).result;
 assert.equal((await search(f)).records[0].contextReason.code,'not-selected');
 const run=f.store.begin('synthetic','test',null,f.a);const epochs={...f.store.epochs(f.a)};
 f.store.record(run,'memory:LiveMemoryReceipt',JSON.stringify({kind:'LiveMemoryReceipt',version:1,projectId:f.a,runId:run,selection:[{id:r.id,revision:1}],outcome:'authorized',authority:'untrusted-data-only',epochs,purpose:'provider send'}));
 const reason=(await search(f)).records[0].contextReason;assert.equal(reason.code,'explicit-selection');assert.equal(reason.runId,run);assert.equal(reason.purpose,'provider send');assert.match(reason.text,/не доказательство передачи/);
 await f.apply({operation:'edit',id:r.id,revision:1,text:'new version'});assert.equal((await search(f)).records[0].contextReason.code,'not-selected');
});

test('AC12 real Files broker verifies synthetic source bytes/revision and blocks future use after an on-disk change',async t=>{
 const f=fixture(t),s=f.store.addSource(f.a,f.a,'synthetic.md');let dispatchedReads=0;
 function run(){
  const runId=f.store.begin('S12 synthetic Files verification','Core memory v1',null,f.a),snapshot=makeRun({runId,projectId:f.a,model:'Core memory v1',connectionId:'files',...f.store.epochs(f.a)});
  f.store.record(runId,'v1:Run',JSON.stringify(snapshot));
  const broker=createToolBroker({snapshot,currentEpochs:()=>f.store.epochs(f.a),policy:()=>f.store.policy(f.a),approve:async()=>true,journal:m=>{f.store.record(runId,'v1:'+m.kind,JSON.stringify(m));if(m.kind==='Receipt'&&m.outcome==='dispatched')dispatchedReads++}});
  const files=createFilesService({broker,projectId:f.a,projectContext:()=>f.store.project(f.a)});
  const current=p=>f.store.state().folder===p;
  return {runId,files,current,hub:createStage4Memory({store:f.store,runId,files,current,approve:async()=>true,readSource:(_p,source)=>files.execute({operation:'read_text',rootId:source.root,path:source.file})})};
 }
 async function call(operation,extra){const r=run();return r.hub.execute(f.a,{operation,projectId:f.a,epochs:{...f.store.epochs(f.a)},...extra})}
 const r=(await call('apply',{request:create('сведение из синтетического файла','project',s.id),category:'project'})).result;
 assert.match(r.evidence.sourceRevision,/^[a-f0-9]{64}$/);assert.ok(dispatchedReads>0);
 const d=(await call('apply',{request:{operation:'derive',id:r.id,revision:1},category:'operational'})).result;
 const live=run(),lease=await createLiveMemory({store:f.store,project:f.a,runId:live.runId,current:live.current,approve:async()=>true,files:live.files}).authorize({ids:[{id:d.id,revision:1}],candidate:false});
 fs.writeFileSync(path.join(f.a,'synthetic.md'),'Different synthetic file bytes, changed on disk');
 let providerSends=0;await assert.rejects(lease.use(()=>{providerSends++}),error=>{assert.match(error.code,/REVISION_CONFLICT|STALE_SOURCE/);return true});assert.equal(providerSends,0);
 const view=await call('load',{query:''});assert.equal(view.records.length,0);assert.ok(dispatchedReads>1);
});

test('S12 cancellation / project switch during consent fails before publication or source disclosure',async t=>{
 const f=fixture(t);f.setApprove(async()=>{f.store.select(f.b);return true});await assert.rejects(f.apply(create('A must not appear in B'),'project'),/STALE_SCOPE/);assert.equal(f.store.db.prepare('select count(*) n from memory_records').get().n,0);assert.equal(f.calls.source,0);
 f.store.select(f.a);f.setActive(false);await assert.rejects(search(f),/STALE_MEMORY_HUB/);
});
