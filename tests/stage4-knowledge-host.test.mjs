import {settleFixtures} from './fixture-stability028.mjs';
import {tmpdir} from 'node:os';
// Keep revision-sensitive native fixtures outside synced worktrees.
const temporaryRoot=fs.realpathSync(tmpdir());
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {pdf,zip,docx} from './document-fixtures.mjs';
import {createRunScheduler} from '../desktop/run-queue.mjs';
import {randomUUID} from 'node:crypto';
import {Store} from '../desktop/store.cjs';
import {createToolBroker} from '../core/broker.mjs';
import {makeRun} from '../core/contracts.mjs';
import {createFilesService} from '../core/files.mjs';
import {createStage4Knowledge,createStage4KnowledgeHost,registerStage4Knowledge,validateKnowledgeRequest} from '../desktop/stage4-knowledge-host.mjs';
const lane=fileURLToPath(new URL('../',import.meta.url));let scratch,native,helper;
before(()=>{scratch=fs.mkdtempSync(path.join(temporaryRoot,'stage4-knowledge-tmp-'));helper=path.join(scratch,'files-helper');execFileSync(process.execPath,[path.join(lane,'scripts/build-files.mjs'),helper],{cwd:lane,timeout:60000});native={files:helper,documents:path.join(scratch,'documents-helper')};});
after(()=>{if(scratch)fs.rmSync(scratch,{recursive:true,force:true})});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
function fixture(t,options={}){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(scratch,'s4-knowledge-'))),a=path.join(root,'A'),b=path.join(root,'B');fs.mkdirSync(a);fs.mkdirSync(b);
 fs.writeFileSync(path.join(a,'notes.md'),'# Synthetic\nПроверяемый спутник α\nneedle local source\n<script>globalThis.leaked=true</script>\n');fs.writeFileSync(path.join(a,'second.txt'),'other collection needle\n');fs.writeFileSync(path.join(b,'notes.md'),'needle PRIVATE-B\n');
 const store=new Store(path.join(root,'state.sqlite'));store.createProject(b);const sb=store.addSource(b,b,'notes.md');store.setConnection(b,'fixture');store.createProject(a);const sa=store.addSource(a,a,'notes.md'),s2=store.addSource(a,a,'second.txt');store.setConnection(a,'fixture');
 let reads=0,approvals=0,changed=0;const receipts=[];
 const withFiles=async(project,purpose,use)=>{
  const id=store.begin(purpose,'Core knowledge test','',project),ac=new AbortController();const snapshot=makeRun({runId:id,projectId:project,model:'Core knowledge test',connectionId:'files',...store.epochs(project)});
  const broker=createToolBroker({snapshot,currentEpochs:()=>({...store.epochs(project)}),policy:()=>store.policy(project),signal:ac.signal,journal:m=>{store.record(id,'v1:'+m.kind,JSON.stringify(m));receipts.push(m);if(m.kind==='Receipt'&&m.outcome==='dispatched')reads++;options.journal?.(m)},approve:async preview=>{approvals++;return options.approve?options.approve(preview):true}});
  const files=createFilesService({broker,projectId:project,projectContext:()=>store.project(project),currentEpochs:()=>({...store.epochs(project)}),signal:ac.signal,nativeHelper:helper,documentHelper:native.documents});
  const result=await use(files);await options.afterUse?.(purpose);return result;
 };
 const service=createStage4Knowledge({store,withFiles,currentProject:()=>store.state().folder,changed:()=>changed++});
 t.after(()=>{service.stop();store.db.close();fs.rmSync(root,{recursive:true,force:true})});
 const execute=r=>service.execute(store.state().folder,r),create=(sourceIds=[sa.id],name='Synthetic collection')=>execute({operation:'create',name,sourceIds});
 return {root,a,b,store,sa,s2,sb,service,execute,create,withFiles,stats:()=>({reads,approvals,changed}),receipts,async index(ids){const c=await create(ids);await execute({operation:'rebuild',id:c.id,revision:c.revision});return c},search(query='needle',collectionId=null){return execute({operation:'search',collectionId,query,limit:50})},dialog:()=>store.dialogState(store.state().folder).activeDialogId};
}

test('S13 real Core index, exact text/version/location, Unicode lookup, no provider or memory writes',async t=>{
 const f=fixture(t),before=f.stats();const c=await f.create();assert.equal(f.service.list(f.a).collections[0].status,'unindexed');assert.deepEqual(f.stats(),{...before,changed:before.changed+1});
 await f.execute({operation:'rebuild',id:c.id,revision:1});const indexed=f.stats();assert.equal(indexed.reads,1);assert.equal(indexed.approvals,1);const results=await f.search();assert.equal(results.items.length,1);assert.equal(results.items[0].text,'needle local source');assert.equal(results.items[0].location.line,3);assert.match(results.items[0].version,/^[a-f0-9]{64}$/);assert.equal(results.items[0].sourceId,f.sa.id);assert.equal(f.stats().reads,indexed.reads,'local index search never rereads source');assert.equal((await f.search('СПУТНИК')).items.length,1);assert.deepEqual((await f.search('no_such_quote')).items,[]);assert.ok(f.receipts.some(m=>m.kind==='Receipt'&&m.outcome==='succeeded'));assert.equal(f.store.db.prepare('select count(*) as n from memory_records').get().n,0);
});
test('S13 collections persist, index bytes do not silently regain authority on restart',async t=>{
 const f=fixture(t),c=await f.index();f.service.stop();const reopened=createStage4Knowledge({store:f.store,withFiles:f.withFiles,currentProject:()=>f.store.state().folder});t.after(()=>reopened.stop());assert.equal(reopened.list(f.a).collections[0].id,c.id);assert.equal(reopened.list(f.a).collections[0].status,'unindexed');assert.equal((await reopened.execute(f.a,{operation:'search',collectionId:null,query:'needle',limit:10})).items.length,0);
});
test('S13 deny is enforced by actual Core broker before read, not bypassed by indexing',async t=>{
 const f=fixture(t);f.store.setPolicy(f.a,{scope:'resource',project:f.a,resource:path.join(f.a,'notes.md'),tool:'files_read_text',decision:'deny'});const c=await f.create();await assert.rejects(f.execute({operation:'rebuild',id:c.id,revision:1}),{code:'POLICY_DENIED'});assert.equal(f.stats().reads,0);assert.equal(f.service.list(f.a).collections[0].status,'error');assert.equal((await f.search()).items.length,0);
});
test('S13 sender scope and exact schema reject foreign projects/sources and forged content/approval',async t=>{
 const f=fixture(t);await assert.rejects(f.create([f.sb.id]),{code:'SOURCE_REVOKED'});await assert.rejects(f.service.execute(f.b,{operation:'list'}),{code:'KNOWLEDGE_PROJECT_CHANGED'});
 for(const r of [{operation:'list',projectId:f.b},{operation:'create',name:'x',sourceIds:[f.sa.id],approved:true},{operation:'search',collectionId:null,query:'needle',limit:1,text:'forged'},{operation:'attach',fragmentId:'x',dialogId:f.dialog()}])assert.throws(()=>validateKnowledgeRequest(r));assert.equal(f.stats().reads,0);
});
test('S13 independent collection/project lookup never leaks source B, stale revisions do not write',async t=>{
 const f=fixture(t),c=await f.index(),d=await f.index([f.s2.id]);assert.equal((await f.search('needle',c.id)).items.length,1);assert.equal((await f.search('needle',d.id)).items.length,1);assert.equal((await f.search()).items.length,2);await assert.rejects(f.execute({operation:'update',id:c.id,revision:2,name:'bad',sourceIds:[f.sa.id]}),{code:'STALE_KNOWLEDGE_REVISION'});f.store.select(f.b);assert.equal((await f.search()).items.length,0);f.store.select(f.a);assert.ok((await f.search()).items.every(x=>x.projectId===f.a&&!x.text.includes('PRIVATE-B')));
});
test('S13 fragments attach as host references, not prompt/memory, and real final source validation protects context',async t=>{
 const f=fixture(t);await f.index();const hit=(await f.search()).items[0],dialogId=f.dialog();const attached=await f.execute({operation:'attach',fragmentId:hit.fragmentId,dialogId});assert.equal(attached.attachments.length,1);assert.equal(attached.attachments[0].text,'needle local source');assert.equal((await f.execute({operation:'attach',fragmentId:hit.fragmentId,dialogId})).attachments.length,1,'deduped');
 let forwarded;await f.withFiles(f.a,'Synthetic provider handoff',async files=>{const use=await f.service.prepareDraft(f.a,dialogId,files);use(entries=>{forwarded=entries});assert.throws(()=>use(()=>{}),{code:'KNOWLEDGE_CONTEXT_REPLAY'})});assert.equal(forwarded[0].version,hit.version);const d=await f.execute({operation:'detach',dialogId,attachmentId:attached.attachments[0].attachmentId});assert.deepEqual(d.attachments,[]);
});
test('S13 source revoke purges lookup/draft immediately even without explicit invalidation hook',async t=>{
 const f=fixture(t);await f.index();const hit=(await f.search()).items[0],dialogId=f.dialog();await f.execute({operation:'attach',fragmentId:hit.fragmentId,dialogId});f.store.revokeSource(f.a,f.sa.id);assert.deepEqual((await f.search()).items,[]);assert.deepEqual(f.service.draft(f.a,dialogId).attachments,[]);await assert.rejects(f.execute({operation:'attach',fragmentId:hit.fragmentId,dialogId}),{code:'KNOWLEDGE_FRAGMENT_UNAVAILABLE'});
});
test('S13 revoke while rebuild awaits host continuation cannot resurrect indexed fragments',async t=>{
 const paused=deferred(),resume=deferred();let hold=false;const f=fixture(t,{afterUse:async purpose=>{if(hold&&purpose.includes('rebuild')){paused.resolve();await resume.promise}}});const c=await f.index();const dialogId=f.dialog(),hit=(await f.search()).items[0];await f.execute({operation:'attach',fragmentId:hit.fragmentId,dialogId});hold=true;const pending=f.execute({operation:'rebuild',id:c.id,revision:1});await paused.promise;f.store.revokeSource(f.a,f.sa.id);f.service.invalidate(f.a,'SOURCE_REVOKED');assert.deepEqual((await f.search()).items,[]);assert.deepEqual(f.service.draft(f.a,dialogId).attachments,[]);f.store.restoreSource(f.a,f.sa.id);resume.resolve();await assert.rejects(pending,{code:'STALE_KNOWLEDGE_BUILD'});assert.deepEqual((await f.search()).items,[],'revoke+restore cannot revive old build');
});
test('S13 late invalidated build cannot overwrite or delete a newer successful generation',async t=>{
 const paused=deferred(),resume=deferred();let hold=true;const f=fixture(t,{afterUse:async purpose=>{if(hold&&purpose.includes('rebuild')){hold=false;paused.resolve();await resume.promise}}});const c=await f.create();const old=f.execute({operation:'rebuild',id:c.id,revision:1});await paused.promise;f.service.invalidate(f.a,'EXPLICIT_REBUILD_CANCEL');fs.writeFileSync(path.join(f.a,'notes.md'),'new_generation needle\n');await f.execute({operation:'rebuild',id:c.id,revision:1});const newHit=(await f.search()).items[0];assert.equal(newHit.text,'new_generation needle');resume.resolve();await assert.rejects(old,{code:'STALE_KNOWLEDGE_BUILD'});assert.equal((await f.search()).items[0].fragmentId,newHit.fragmentId);assert.equal(f.service.list(f.a).collections[0].status,'ready');
});
test('S13 revoked context lease blocks exact source dispatch; zero synthetic provider calls',async t=>{
 const f=fixture(t);await f.index();const hit=(await f.search()).items[0],dialogId=f.dialog();await f.execute({operation:'attach',fragmentId:hit.fragmentId,dialogId});let calls=0;
 await f.withFiles(f.a,'Prepare synthetic provider',async files=>{const use=await f.service.prepareDraft(f.a,dialogId,files);f.store.revokeSource(f.a,f.sa.id);f.service.invalidate(f.a,'SOURCE_REVOKED');assert.throws(()=>use(()=>calls++),e=>['STALE_EPOCH','SCOPE_DENIED','SOURCE_REVOKED'].includes(e.code))});assert.equal(calls,0);
});
test('S13 revoke after read receipt journaling cannot publish a successful stale build',async t=>{
 let f,revoke=false;f=fixture(t,{journal:m=>{if(revoke&&m.kind==='Receipt'&&m.outcome==='succeeded'){revoke=false;f.store.revokeSource(f.a,f.sa.id);f.service.invalidate(f.a)}}});const c=await f.create();revoke=true;await assert.rejects(f.execute({operation:'rebuild',id:c.id,revision:1}),{code:'STALE_KNOWLEDGE_BUILD'});assert.deepEqual((await f.search()).items,[]);
});
test('S13 root revocation / policy changes purge cached results and drafts without file reads',async t=>{
 const f=fixture(t);await f.index();const hit=(await f.search()).items[0];await f.execute({operation:'attach',fragmentId:hit.fragmentId,dialogId:f.dialog()});const before=f.stats().reads;f.store.setPolicy(f.a,{scope:'project',project:f.a,resource:'',tool:'files_read_text',decision:'deny'});assert.deepEqual((await f.search()).items,[]);assert.deepEqual(f.service.draft(f.a,f.dialog()).attachments,[]);assert.equal(f.stats().reads,before);f.store.revokeRoot(f.a,f.a);assert.deepEqual((await f.search()).items,[]);
});
test('S13 source changed on disk blocks reference attachment at Core revision verification',async t=>{
 const f=fixture(t);await f.index();const hit=(await f.search()).items[0];fs.writeFileSync(path.join(f.a,'notes.md'),'different content\n');await assert.rejects(f.execute({operation:'attach',fragmentId:hit.fragmentId,dialogId:f.dialog()}),e=>['REVISION_CONFLICT','STALE_SOURCE'].includes(e.code));assert.deepEqual(f.service.draft(f.a,f.dialog()).attachments,[]);
});
test('S13 unsafe linked source fails closed at Core, with no index text published',async t=>{
 const f=fixture(t),c=await f.create();fs.unlinkSync(path.join(f.a,'notes.md'));fs.symlinkSync(path.join(f.b,'notes.md'),path.join(f.a,'notes.md'));await assert.rejects(f.execute({operation:'rebuild',id:c.id,revision:1}),{code:'SCOPE_DENIED'});assert.deepEqual((await f.search()).items,[]);assert.equal(f.stats().reads,0);
});
test('S13 stale dialog and project switch during async verification do not attach references',async t=>{
 const paused=deferred(),resume=deferred();let hold=false;const f=fixture(t,{approve:async()=>{if(hold){paused.resolve();await resume.promise}return true}});await f.index();const hit=(await f.search()).items[0];await assert.rejects(f.execute({operation:'attach',fragmentId:hit.fragmentId,dialogId:randomUUID()}),{code:'STALE_DIALOG'});hold=true;const pending=f.execute({operation:'attach',fragmentId:hit.fragmentId,dialogId:f.dialog()});await paused.promise;f.store.select(f.b);resume.resolve();await assert.rejects(pending,{code:'KNOWLEDGE_PROJECT_CHANGED'});f.store.select(f.a);assert.deepEqual(f.service.draft(f.a,f.dialog()).attachments,[]);
});
test('S13 concrete production factory uses actual Core scheduler/broker/helper and trusted event approval',async t=>{
 const f=fixture(t),handlers=new Map(),event={syntheticTrustedSender:true},scheduler=createRunScheduler({store:f.store,changed:()=>{},isQuitting:()=>false});let approves=0;
 const bind=(name,handler)=>handlers.set(name,(e,...args)=>{if(e!==event)throw Error('UNTRUSTED_SENDER');return scheduler.scoped(handler)(e,...args)});
 const host=createStage4KnowledgeHost({store:f.store,scheduler,bind,selected:p=>assert.equal(scheduler.project(),p),approve:async(e,preview)=>{assert.equal(e,event);assert.equal(preview.tool,'files_read_text');approves++;return true},filesOptions:{nativeHelper:helper,documentHelper:native.documents}});t.after(()=>host.stop());
 const call=r=>handlers.get('knowledge')(event,r);assert.throws(()=>handlers.get('knowledge')({}, {operation:'list'}),/UNTRUSTED_SENDER/);
 const c=(await call({operation:'create',name:'Factory collection',sourceIds:[f.sa.id]})).result;await call({operation:'rebuild',id:c.id,revision:c.revision});assert.equal(approves,1);const hits=(await call({operation:'search',collectionId:null,query:'needle',limit:10})).result.items;assert.equal(hits[0].text,'needle local source');assert.equal(scheduler.busy(),false);const run=f.store.db.prepare("select id,status from runs where model='Core knowledge v1'").get();assert.equal(run.status,'Завершено');assert.ok(f.store.db.prepare("select 1 from events where run=? and type='v1:Receipt' and json_extract(detail,'$.outcome')='succeeded'").get(run.id));
});
test('S13 complete actual PDF/DOCX extraction retains pointers and partial PDF is rejected',async t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.a,'sample.pdf'),pdf(['PDF needle alpha']));zip(path.join(f.a,'sample.docx'),docx('<w:p><w:r><w:t>Document needle beta</w:t></w:r></w:p>'));fs.writeFileSync(path.join(f.a,'partial.pdf'),pdf(['PDF needle alpha','']));
 await settleFixtures(['sample.pdf','sample.docx','partial.pdf'].map(n=>path.join(f.a,n)));
 const pdfSource=f.store.addSource(f.a,f.a,'sample.pdf'),wordSource=f.store.addSource(f.a,f.a,'sample.docx'),partial=f.store.addSource(f.a,f.a,'partial.pdf');await f.index([pdfSource.id,wordSource.id]);const hits=(await f.search()).items;assert.equal(hits.length,2);assert.equal(hits.find(x=>x.path.endsWith('.pdf')).location.page,1);assert.equal(hits.find(x=>x.path.endsWith('.docx')).location.paragraph,1);const c=await f.create([partial.id],'Partial');await assert.rejects(f.execute({operation:'rebuild',id:c.id,revision:1}),{code:'KNOWLEDGE_PARTIAL_DOCUMENT'});assert.equal((await f.search('needle',c.id)).items.length,0);
});

test('S13 trusted sender-bound registration rejects malformed request before any source work',async t=>{
 const f=fixture(t),handlers=new Map();let selects=0;registerStage4Knowledge({bind:(key,handler)=>handlers.set(key,handler),service:f.service,currentProject:()=>f.a,selected:p=>{assert.equal(p,f.a);selects++}});const fn=handlers.get('knowledge');await assert.rejects(fn({}, {operation:'list'},{}),{code:'INVALID_KNOWLEDGE_REQUEST'});await assert.rejects(fn({}, {operation:'list',approved:true}),{code:'INVALID_KNOWLEDGE_REQUEST'});assert.equal(selects,0);assert.equal((await fn({}, {operation:'list'})).ok,true);assert.equal(selects,1);assert.equal(f.stats().reads,0);
});

const topicCorpus=['physician clinic diagnosis','doctor clinic diagnosis','doctor patient treatment','physician patient treatment','astronomer telescope galaxy','observer telescope galaxy','observer orbit planet','astronomer orbit planet'];
function productionKnowledge(t,f,{refresh=()=>{},approve=async()=>true}={}){
 const handlers=new Map(),event={syntheticTrustedSender:true},scheduler=createRunScheduler({store:f.store,changed:refresh,isQuitting:()=>false});
 const bind=(name,handler)=>handlers.set(name,(e,...args)=>{if(e!==event)throw Error('UNTRUSTED_SENDER');return scheduler.scoped(handler)(e,...args)});
 const service=createStage4KnowledgeHost({store:f.store,scheduler,bind,selected:p=>assert.equal(scheduler.project(),p),approve,refresh,filesOptions:{nativeHelper:helper,documentHelper:native.documents}});t.after(()=>service.stop());
 const execute=async r=>(await handlers.get('knowledge')(event,r)).result;
 return {execute,service,scheduler,search:(id,query='physician',mode='semantic')=>execute({operation:'search',collectionId:id,query,mode,limit:50})};
}
const writeTopics=f=>fs.writeFileSync(path.join(f.a,'notes.md'),topicCorpus.join('\n'));
async function buildTopics(t,f,options){writeTopics(f);const host=productionKnowledge(t,f,options),c=await host.execute({operation:'create',name:'Corpus topics',sourceIds:[f.sa.id]});await host.execute({operation:'rebuild',id:c.id,revision:c.revision});return {host,c}}

test('S13 real factory: semantic-only no-token match, opposite-topic/mixed/OOV counterexamples; no provider, memory or hidden rereads',async t=>{
 t.mock.method(globalThis,'fetch',()=>{assert.fail('Knowledge must never contact any service')});
 const f=fixture(t),{host,c}=await buildTopics(t,f),state=await host.execute({operation:'list'});assert.equal(state.collections[0].semantic.status,'ready');assert.equal(state.collections[0].semantic.rank,2);
 const receipts=()=>f.store.db.prepare("select count(*) as n from events where type='v1:Receipt'").get().n,before=receipts();
 const lexical=await host.search(c.id,'physician','lexical'),semantic=await host.search(c.id);assert.equal(lexical.items.length,2);assert.equal(semantic.engine,'local-corpus-lsi-v1');assert.equal(semantic.status,'ready');assert.equal(semantic.items.length,4);
 const only=semantic.items.find(x=>x.text==='doctor patient treatment');assert.ok(only);assert.equal(only.match.tokenOverlap,0);assert.ok(only.match.score>=0.8);assert.ok(!lexical.items.some(x=>x.fragmentId===only.fragmentId));assert.ok(semantic.items.every(x=>!x.text.includes('telescope')&&!x.text.includes('orbit')));
 const phrase=await host.search(c.id,'clinic diagnosis');assert.equal(phrase.items.find(x=>x.fragmentId===only.fragmentId).match.tokenOverlap,0,'two-token topic query also reaches a related fragment without either token');assert.ok(!(await host.search(c.id,'clinic diagnosis','lexical')).items.some(x=>x.fragmentId===only.fragmentId));
 assert.deepEqual((await host.search(c.id,'physician telescope')).items,[]);const opposite=await host.search(c.id,'astronomer');assert.equal(opposite.items.length,4);assert.ok(opposite.items.every(x=>!x.text.includes('doctor')&&!x.text.includes('physician')));
 for(const query of ['unknownquery','physician unknownquery']){const result=await host.search(c.id,query);assert.equal(result.status,'unavailable');assert.equal(result.diagnostics[0].reason,'QUERY_OUT_OF_VOCABULARY');assert.deepEqual(result.items,[])}
 assert.equal(receipts(),before);assert.equal(f.store.db.prepare('select count(*) as n from memory_records').get().n,0);assert.equal(host.scheduler.busy(),false);
 const hit=only,attached=await host.execute({operation:'attach',fragmentId:hit.fragmentId,dialogId:f.dialog()});assert.equal(attached.attachments[0].text,hit.text);assert.equal(attached.attachments[0].match,undefined,'ranking metadata never becomes source authority');
});
test('S13 semantic unavailable is not lexical fallback; default lexical remains compatible',async t=>{
 const f=fixture(t),host=productionKnowledge(t,f),c=await host.execute({operation:'create',name:'Small corpus',sourceIds:[f.s2.id]});await host.execute({operation:'rebuild',id:c.id,revision:1});
 const semantic=await host.search(c.id,'needle');assert.equal(semantic.status,'unavailable');assert.equal(semantic.diagnostics[0].reason,'CORPUS_TOO_SMALL');assert.deepEqual(semantic.items,[]);
 const lexical=await host.execute({operation:'search',collectionId:c.id,query:'needle',limit:10});assert.equal(lexical.engine,'local-token-index-v1');assert.equal(lexical.mode,'lexical');assert.equal(lexical.items.length,1);
 for(const mode of [null,'hybrid','embedding',true])await assert.rejects(host.search(c.id,'needle',mode),{code:'INVALID_KNOWLEDGE_QUERY'});
 await assert.rejects(host.execute({operation:'search',collectionId:c.id,query:'needle',limit:1,mode:'semantic',approved:true}),{code:'INVALID_KNOWLEDGE_REQUEST'});
});
test('S13 semantic source revoke removes derived vectors/draft; restore alone cannot revive old index',async t=>{
 const f=fixture(t),{host,c}=await buildTopics(t,f),hit=(await host.search(c.id)).items.find(x=>x.match.tokenOverlap===0);await host.execute({operation:'attach',fragmentId:hit.fragmentId,dialogId:f.dialog()});
 f.store.revokeSource(f.a,f.sa.id);const stale=await host.search(c.id);assert.deepEqual(stale.items,[]);assert.equal(stale.status,'unavailable');assert.equal((await host.execute({operation:'list'})).collections[0].semantic.reason,'UNINDEXED');assert.deepEqual((await host.execute({operation:'draft',dialogId:f.dialog()})).attachments,[]);
 f.store.restoreSource(f.a,f.sa.id);assert.deepEqual((await host.search(c.id)).items,[]);await assert.rejects(host.execute({operation:'attach',fragmentId:hit.fragmentId,dialogId:f.dialog()}),{code:'KNOWLEDGE_FRAGMENT_UNAVAILABLE'});
 await host.execute({operation:'rebuild',id:c.id,revision:1});assert.equal((await host.search(c.id)).items.length,4);
});
test('S13 semantic project switch and collection revision purge; restart never restores vectors',async t=>{
 const f=fixture(t),{host,c}=await buildTopics(t,f);f.store.select(f.b);assert.deepEqual((await host.search(null)).items,[]);f.store.select(f.a);assert.deepEqual((await host.search(c.id)).items,[]);
 await host.execute({operation:'rebuild',id:c.id,revision:1});const updated=await host.execute({operation:'update',id:c.id,revision:1,name:'New version',sourceIds:[f.sa.id]});assert.deepEqual((await host.search(c.id)).items,[]);
 await assert.rejects(host.execute({operation:'rebuild',id:c.id,revision:1}),{code:'STALE_KNOWLEDGE_REVISION'});await host.execute({operation:'rebuild',id:c.id,revision:updated.revision});assert.equal((await host.search(c.id)).items.length,4);
 host.service.stop();const reopened=productionKnowledge(t,f);assert.equal((await reopened.execute({operation:'list'})).collections[0].semantic.reason,'UNINDEXED');assert.deepEqual((await reopened.search(c.id)).items,[]);
});
test('S13 semantic snapshot changed on disk cannot attach; actual Core version failure purges derivatives',async t=>{
 const f=fixture(t),{host,c}=await buildTopics(t,f),hit=(await host.search(c.id)).items.find(x=>x.match.tokenOverlap===0);fs.writeFileSync(path.join(f.a,'notes.md'),'unrelated replacement');
 const snapshot=await host.search(c.id);assert.equal(snapshot.snapshot,true,'search is an explicit old snapshot, not an unannounced reread');assert.ok(snapshot.items.some(x=>x.fragmentId===hit.fragmentId));
 await assert.rejects(host.execute({operation:'attach',fragmentId:hit.fragmentId,dialogId:f.dialog()}),e=>['REVISION_CONFLICT','STALE_SOURCE'].includes(e.code));assert.deepEqual((await host.search(c.id)).items,[]);assert.deepEqual((await host.execute({operation:'draft',dialogId:f.dialog()})).attachments,[]);
});
test('S13 semantic factorization yields to revoke during build and cannot reinstall stale model',async t=>{
 const f=fixture(t);writeTopics(f);let revoked=false;const record=f.store.record.bind(f.store);
 const host=productionKnowledge(t,f),c=await host.execute({operation:'create',name:'Interrupted corpus',sourceIds:[f.sa.id]});
 t.mock.method(f.store,'record',(run,type,detail)=>{record(run,type,detail);if(!revoked&&type==='v1:Receipt'&&JSON.parse(detail).outcome==='succeeded'){revoked=true;setImmediate(()=>{f.store.revokeSource(f.a,f.sa.id);host.service.invalidate(f.a,'SOURCE_REVOKED')})}});
 await assert.rejects(host.execute({operation:'rebuild',id:c.id,revision:1}),e=>['STALE_KNOWLEDGE_BUILD','STALE_SCOPE','STALE_EPOCH','SOURCE_REVOKED'].includes(e.code));assert.ok(revoked);assert.deepEqual((await host.search(c.id)).items,[]);assert.equal(host.scheduler.busy(),false);
});
test('S13 real factory Stop interrupts yielded semantic build and publishes neither index',async t=>{
 const f=fixture(t);writeTopics(f);let stopped=false;const record=f.store.record.bind(f.store),host=productionKnowledge(t,f),c=await host.execute({operation:'create',name:'Stopped corpus',sourceIds:[f.sa.id]});
 t.mock.method(f.store,'record',(run,type,detail)=>{record(run,type,detail);if(!stopped&&type==='v1:Receipt'&&JSON.parse(detail).outcome==='succeeded'){stopped=true;setImmediate(()=>host.scheduler.abort(f.a))}});
 await assert.rejects(host.execute({operation:'rebuild',id:c.id,revision:1}),{code:'CANCELLED'});assert.ok(stopped);assert.deepEqual((await host.search(c.id)).items,[]);assert.deepEqual((await host.search(c.id,'physician','lexical')).items,[]);assert.equal(host.scheduler.busy(),false);
});
test('S13 real factory semantic caps retain complete lexical index without a hidden semantic subset',async t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.a,'notes.md'),Array.from({length:257},(_,i)=>'needle bounded fragment '+i).join('\n'));
 const host=productionKnowledge(t,f),c=await host.execute({operation:'create',name:'Over semantic cap',sourceIds:[f.sa.id]});await host.execute({operation:'rebuild',id:c.id,revision:1});
 const row=(await host.execute({operation:'list'})).collections[0];assert.equal(row.fragmentCount,257);assert.equal(row.semantic.reason,'FRAGMENT_LIMIT');assert.equal(row.status,'ready');
 assert.deepEqual((await host.search(c.id,'needle')).items,[]);const lexical=await host.search(c.id,'needle','lexical');assert.equal(lexical.items.length,50);assert.equal(lexical.truncated,true);
});
test('S13 corpus training is collection-scoped; all-collection partial result never uses lexical fallback',async t=>{
 const f=fixture(t),{host,c}=await buildTopics(t,f),other=await host.execute({operation:'create',name:'Separate source',sourceIds:[f.s2.id]});await host.execute({operation:'rebuild',id:other.id,revision:1});
 const outside=await host.search(c.id,'needle');assert.equal(outside.diagnostics[0].reason,'QUERY_OUT_OF_VOCABULARY');assert.deepEqual(outside.items,[]);
 const all=await host.search(null);assert.equal(all.status,'partial');assert.equal(all.diagnostics.length,2);assert.equal(all.items.length,4);assert.ok(all.items.every(x=>x.collectionId===c.id));assert.equal(all.diagnostics.find(d=>d.collectionId===other.id).reason,'CORPUS_TOO_SMALL');
});

test('bounded LSI residency leaves lexical available; releasing a collection allows explicit rebuild',async t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.a,'notes.md'),'physician clinic diagnosis\ndoctor clinic diagnosis\ndoctor patient treatment\nphysician patient treatment\nastronomer telescope galaxy\nobserver telescope galaxy\nobserver orbit planet\nastronomer orbit planet');
 const {LSI_LIMITS}=await import('../desktop/stage4-knowledge-semantic.mjs');const rows=[];for(let i=0;i<=LSI_LIMITS.residentModels;i++)rows.push(await f.index());
 const [first]=rows,last=rows.at(-1),list=()=>f.service.list(f.a).collections,status=id=>list().find(c=>c.id===id).semantic;assert.equal(list().filter(c=>c.semantic.status==='ready').length,LSI_LIMITS.residentModels);assert.equal(status(last.id).reason,'RESIDENT_MODEL_LIMIT');assert.ok((await f.search('physician',last.id)).items.length);
 await f.execute({operation:'remove',id:first.id,revision:first.revision});await f.execute({operation:'rebuild',id:last.id,revision:last.revision});assert.equal(status(last.id).status,'ready');
});
test('rebuild admission budgets live and draining generations, without starting an extra read',async t=>{
 const release=deferred(),started=[deferred(),deferred()];let calls=0;const f=fixture(t,{afterUse:async()=>{if(calls<2){started[calls++].resolve();await release.promise}}});const a=await f.create(),b=await f.create(),c=await f.create();const build=row=>f.execute({operation:'rebuild',id:row.id,revision:row.revision});
 const old=build(a);await started[0].promise;await assert.rejects(build(b),{code:'KNOWLEDGE_BUSY'});f.service.invalidate(f.a);const replacement=build(b);await started[1].promise;f.service.invalidate(f.a);
 try{const before=f.stats().reads;await assert.rejects(build(c),{code:'KNOWLEDGE_BUSY'});assert.equal(f.stats().reads,before)}finally{release.resolve()};await Promise.all([old,replacement].map(p=>assert.rejects(p,{code:'STALE_KNOWLEDGE_BUILD'})));await build(c);
});
