import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {createHash,randomUUID} from 'node:crypto';import {execFileSync} from 'node:child_process';
import {fixture} from './b041-managed-fixture.mjs';import {createStage4Documents,validateStage4DocRequest} from '../desktop/stage4-documents.mjs';import {fixture as uiFixture} from './stage4-doc-ui-fixture.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex'),save=(f,d,dr)=>f.exec({operation:'save',documentId:d.id,draftId:dr.id,revision:dr.revision});
test('managed apply is one bound SQLite version and receipt; external bytes never change; exact retry survives reopen',async t=>{
 const f=fixture(t),files=fs.readdirSync(f.project),{document:d}=await f.create(),dr=(await f.draft(d,'new 🌍')).draft,r=await save(f,d,dr);
 assert.equal(r.version.ordinal,2);assert.equal(r.receipt.projectId,f.project);assert.equal(r.receipt.documentId,d.id);assert.equal(r.receipt.parentVersionId,d.headVersionId);assert.equal(r.receipt.sha256,sha(dr.text));assert.equal(r.version.creatorRunId,r.receipt.runId);assert.deepEqual(fs.readdirSync(f.project),files);
 assert.equal(f.reviews.length,2,'autonomous still asks each mutation');assert.equal(f.reviews[1].before,'base');assert.equal(f.reviews[1].after,dr.text);
 f.reopen();const count=f.reviews.length,again=await save(f,d,dr);assert.equal(again.version.id,r.version.id);assert.equal(again.receipt.receiptId,r.receipt.receiptId);assert.equal(f.reviews.length,count);assert.equal(f.service.metadata(f.project,d.id).versions.length,2);
 const old=await f.exec({operation:'open',documentId:d.id,versionId:d.headVersionId});assert.equal(old.text,'base');
});
test('explicit import owns a snapshot, not an external pathname; legacy remains separate; request replay cannot alter bytes',async t=>{
 const f=fixture(t),original=fs.readFileSync(path.join(f.project,'original.md')),r={operation:'importManaged',requestId:randomUUID(),rootId:f.project,path:'original.md',expectedRevision:sha(original)};
 const imported=await f.exec(r);assert.equal(imported.document.kind,'managed');assert.deepEqual(fs.readdirSync(f.project),['original.md']);assert.deepEqual(fs.readFileSync(path.join(f.project,'original.md')),original);
 assert.equal((await f.exec(r)).version.id,imported.version.id);await assert.rejects(f.exec({...r,expectedRevision:'a'.repeat(64)}),{code:'REQUEST_CONFLICT'});
 const legacy=await f.exec({operation:'import',rootId:f.project,path:'original.md'});assert.notEqual(legacy.document.id,imported.document.id);assert.ok(legacy.version.path);assert.notEqual(legacy.document.kind,'managed');
 fs.writeFileSync(path.join(f.project,'original.md'),'external writer');const dr=(await f.draft(imported.document,'internal edit')).draft;await save(f,imported.document,dr);assert.equal(fs.readFileSync(path.join(f.project,'original.md'),'utf8'),'external writer');assert.deepEqual(fs.readFileSync(legacy.version.path),original);
});
test('two services/editors: stale base conflicts, both drafts retained; head changes during exact review are rejected',async t=>{
 const f=fixture(t),{document:d}=await f.create(),a=(await f.draft(d,'A')).draft,b=(await f.draft(d,'B')).draft;
 const second=createStage4Documents({store:f.store});let release;f.setAnswer(()=>new Promise(r=>release=r));const pending=save(f,d,a);while(!release)await new Promise(r=>setImmediate(r));f.setAnswer(async()=>true);await second.execute(f.project,{operation:'save',documentId:d.id,draftId:b.id,revision:b.revision},f.io());release(true);await assert.rejects(pending,{code:'VERSION_CONFLICT'});
 assert.equal(f.service.metadata(f.project,d.id).versions.length,2);const again=await save(f,d,a);assert.equal(again.code,'VERSION_CONFLICT');f.reopen();assert.equal((await f.exec({operation:'drafts',documentId:d.id})).drafts.find(x=>x.id===a.id).text,'A');
});
for(const mode of ['deny','cancel','revoke','project','policy','draft-change'])test('managed '+mode+' while consent held has no version/effect and retains draft',async t=>{
 const f=fixture(t),{document:d}=await f.create(),dr=(await f.draft(d,'kept text')).draft,io=f.io();
 f.setAnswer(async()=>{if(mode==='cancel')io.ac.abort();if(mode==='revoke')f.store.revokeRoot(f.project,f.project);if(mode==='project')f.store.select(f.other);if(mode==='policy')f.store.setPolicy(f.project,{scope:'project',project:f.project,resource:'',tool:'managed_document_write',decision:'deny'});if(mode==='draft-change')await f.service.execute(f.project,{operation:'draft',documentId:d.id,draftId:dr.id,revision:dr.revision,baseVersionId:d.headVersionId,text:'newer text'});return mode!=='deny'});
 await assert.rejects(f.service.execute(f.project,{operation:'save',documentId:d.id,draftId:dr.id,revision:dr.revision},io));assert.equal(f.store.db.prepare('select count(*) n from stage4_document_versions where document=?').get(d.id).n,1);const saved=JSON.parse(f.store.db.prepare('select payload from stage4_document_drafts where id=?').get(dr.id).payload);assert.equal(saved.text,mode==='draft-change'?'newer text':'kept text');
});
test('receipt persistence fault rolls back bytes/head/draft/receipt/command atomically',async t=>{
 const f=fixture(t),{document:d}=await f.create(),dr=(await f.draft(d,'retained after rollback')).draft;
 f.store.db.exec("create trigger b041_fail before insert on events when NEW.type='managed:Receipt' begin select raise(ABORT,'synthetic receipt failure'); end");
 await assert.rejects(save(f,d,dr),/synthetic receipt failure/);assert.equal(f.service.metadata(f.project,d.id).headVersionId,d.headVersionId);assert.equal(f.store.db.prepare('select count(*) n from stage4_managed_text').get().n,1);assert.equal(f.service.metadata(f.project,d.id).drafts[0].state,'editing');f.store.db.exec('drop trigger b041_fail');assert.equal((await save(f,d,dr)).version.ordinal,2);
});
test('cross project, metadata/read revocation, strict schemas and receipt tampering are fail closed',async t=>{
 const f=fixture(t),{document:d}=await f.create();await assert.rejects(f.service.execute(f.other,{operation:'metadata',documentId:d.id}),{code:'DOCUMENT_SCOPE'});
 for(const r of [{operation:'createManaged',title:'x',text:'x',requestId:randomUUID(),approved:true},{operation:'importManaged',rootId:f.project,path:'../x.md',expectedRevision:'a'.repeat(64),requestId:randomUUID()}])assert.throws(()=>validateStage4DocRequest(r));
 f.store.setPolicy(f.project,{scope:'project',project:f.project,resource:'',tool:'managed_document_read',decision:'deny'});assert.equal(f.service.list(f.project)[0].title,undefined);await assert.rejects(f.exec({operation:'open',documentId:d.id,versionId:d.headVersionId}),{code:'POLICY_DENIED'});
 for(const r of f.store.policy(f.project).rules)f.store.removePolicy(f.project,r.id);f.store.db.prepare('update stage4_managed_text set text=?').run('tampered');await assert.rejects(f.exec({operation:'open',documentId:d.id,versionId:d.headVersionId}),{code:'MANAGED_INTEGRITY'});
});
test('managed renderer requires displayed exact-base comparison again after any edit',async t=>{
 const f=fixture(t),{document:d}=await f.create(),snapshot={folder:f.project,artifactEpochs:f.store.epochs(f.project),project:f.store.project(f.project),stage4Documents:f.service.list(f.project)},ui=uiFixture(snapshot);ui.handlers.docs=(p,r)=>f.service.execute(p,r,f.io());
 await ui.click('document-'+d.id);await ui.click('version-'+d.headVersionId);await ui.click('edit');await ui.input('editor','changed');assert.equal(ui.key('save-version').disabled,true);await ui.click('compare');assert.equal(ui.key('save-version').disabled,false);assert.match(ui.text(),/Базовая версия 1/);await ui.input('editor','changed again');assert.equal(ui.key('save-version').disabled,true);await ui.click('compare');await ui.click('save-version');assert.equal(f.service.metadata(f.project,d.id).versions.length,2);assert.match(ui.text(),/Редакция применена/);
});
for(const cut of ['before','after'])test('real SIGKILL '+cut+' transaction commit: recovery and retry never duplicate',async t=>{
 const f=fixture(t),{document:d}=await f.create(),dr=(await f.draft(d,'crash text')).draft;
 assert.throws(()=>execFileSync(process.execPath,[new URL('./b041-managed-crash.mjs',import.meta.url).pathname,f.dbPath,f.project,d.id,dr.id,String(dr.revision),cut],{timeout:15000,stdio:'pipe'}),e=>e.signal==='SIGKILL');
 f.reopen();assert.equal(f.service.metadata(f.project,d.id).versions.length,cut==='before'?1:2);const result=await save(f,d,dr);assert.equal(result.reused,cut==='after');assert.equal(f.service.metadata(f.project,d.id).versions.length,2);assert.equal((await save(f,d,dr)).version.id,result.version.id);
});
