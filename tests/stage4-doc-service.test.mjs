import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {fixture as rendererFixture} from './stage4-doc-ui-fixture.mjs';
import {Store} from '../desktop/store.cjs';
import {createStage4Documents,registerStage4Documents,validateStage4DocRequest} from '../desktop/stage4-documents.mjs';
import {createFilesService} from '../core/files.mjs';
import {createToolBroker} from '../core/broker.mjs';
import {makeRun} from '../core/contracts.mjs';
import {createArtifacts} from '../core/artifacts.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
function fixture(t){
 const temp=fs.realpathSync(fs.mkdtempSync(path.join(process.env.HOME,'.hermes/cache/scratch/stage4-doc-'))),project=path.join(temp,'project'),other=path.join(temp,'other');fs.mkdirSync(project);fs.mkdirSync(other);fs.writeFileSync(path.join(project,'original.md'),'# Synthetic original\n<script>never()</script>\n');
 let store=new Store(path.join(temp,'test.sqlite'));store.createProject(project);store.createProject(other);store.select(project);store.addSource(project,project,'original.md');store.setMode(project,'autonomous');let service=createStage4Documents({store}),approve=async()=>true,hook=()=>{};
 t.after(()=>{store.db.close();fs.rmSync(temp,{recursive:true,force:true})});
 const events=id=>store.db.prepare('select detail from events where run=? order by seq').all(id).map(e=>{try{return JSON.parse(e.detail)}catch{return {}}});
 function io(){const id=store.begin('synthetic document test','Files v1','original.md',project),ac=new AbortController(),initial=store.epochs(project);const run=makeRun({runId:id,projectId:project,model:'Files v1',connectionId:'files',...initial});store.record(id,'v1:Run',JSON.stringify(run));const broker=createToolBroker({snapshot:run,currentEpochs:()=>store.epochs(project),policy:()=>store.policy(project),signal:ac.signal,journal:m=>{hook(m);store.record(id,'v1:'+m.kind,JSON.stringify(m))},approve:p=>approve(p)});const files=createFilesService({broker,projectId:project,projectContext:()=>store.project(project),currentEpochs:()=>store.epochs(project),signal:ac.signal});const artifacts=createArtifacts({projectId:project,getRun:id=>store.db.prepare('select * from runs where id=?').get(id),getEvents:events,record:(id,e)=>{hook(e);store.record(id,'artifact:'+e.kind,JSON.stringify(e))},projectContext:()=>store.project(project)});return {files,artifacts,runId:id,fresh:broker.fresh,ac};}
 const exec=r=>service.execute(project,r,io());
 const draft=(d,text='Edited synthetic\n',baseVersionId=d.headVersionId)=>service.execute(project,{operation:'draft',documentId:d.id,draftId:null,revision:0,baseVersionId,text});
 return {project,other,temp,exec,io,draft,events,get store(){return store},get service(){return service},setApprove:f=>approve=f,setHook:f=>hook=f,reopen(){store.db.close();store=new Store(path.join(temp,'test.sqlite'));service=createStage4Documents({store});return service;},import:()=>exec({operation:'import',rootId:project,path:'original.md'})};
}
const save=(f,d,dr)=>f.exec({operation:'save',documentId:d.id,draftId:dr.id,revision:dr.revision});
test('renderer → trusted service → actual native Files → SQLite versions completes without GUI or provider',async t=>{
 const f=fixture(t),{document:d}=await f.import();
 const view={folder:f.project,artifactEpochs:f.store.epochs(f.project),project:f.store.project(f.project),stage4Documents:f.service.list(f.project)};
 const ui=rendererFixture(view);ui.handlers.docs=(p,r)=>f.service.execute(p,r,['open','save','import','compare'].includes(r.operation)?f.io():{});
 const before=f.store.db.prepare('select count(*) n from runs').get().n;
 await ui.click('document-'+d.id);assert.equal(f.store.db.prepare('select count(*) n from runs').get().n,before);await ui.click('version-'+d.headVersionId);await ui.click('edit');await ui.input('editor','# Actual native end-to-end 🌍\n');await ui.click('save-version');
 const current=f.service.metadata(f.project,d.id);assert.equal(current.versions.length,2);assert.equal(fs.readFileSync(current.versions[1].path,'utf8'),'# Actual native end-to-end 🌍\n');assert.match(ui.text(),/не заменены/);assert.equal(fs.readFileSync(path.join(f.project,'original.md'),'utf8'),'# Synthetic original\n<script>never()</script>\n');
});
test('reopened durable draft is recovered through the renderer without rereading a source or creating a Run',async t=>{
 const f=fixture(t),{document:d}=await f.import(),dr=(await f.draft(d,'Durable recovered 🌍')).draft;f.reopen();
 const view={folder:f.project,artifactEpochs:f.store.epochs(f.project),project:f.store.project(f.project),stage4Documents:f.service.list(f.project)},ui=rendererFixture(view);
 ui.handlers.docs=(p,r)=>f.service.execute(p,r);const before=f.store.db.prepare('select count(*) n from runs').get().n;
 await ui.click('document-'+d.id);await ui.click('recover-'+dr.id);assert.equal(ui.key('editor').value,'Durable recovered 🌍');assert.equal(f.store.db.prepare('select count(*) n from runs').get().n,before);assert.equal(ui.calls.filter(x=>x.name==='files').length,0);
});
test('immutable Markdown import/save retains bytes, lineage, receipt, versions and exact creator',async t=>{
 const f=fixture(t),original=fs.readFileSync(path.join(f.project,'original.md')),first=await f.import(),d=first.document,v1=first.version;
 assert.equal(first.ok,true);assert.equal(v1.ordinal,1);assert.notEqual(v1.path,path.join(f.project,'original.md'));assert.equal(fs.readFileSync(v1.path,'utf8'),original.toString());
 const dr=(await f.draft(d,'# New version\n')).draft,result=await save(f,d,dr),v2=result.version;
 assert.equal(v2.ordinal,2);assert.equal(v2.parentVersionId,v1.id);assert.notEqual(v2.path,v1.path);assert.equal(result.document.versions.length,2);assert.equal(fs.readFileSync(v1.path,'utf8'),original.toString());assert.deepEqual(fs.readFileSync(path.join(f.project,'original.md')),original);assert.equal(fs.readFileSync(v2.path,'utf8'),'# New version\n');
 assert.ok(result.artifact.lineage.some(x=>x.path==='original.md'&&x.revision===sha(original)));assert.ok(result.artifact.lineage.some(x=>x.path===v1.relativePath&&x.revision===v1.sha256));
 assert.equal(result.artifact.creatorRunId,v2.creatorRunId);assert.ok(f.events(v2.creatorRunId).some(e=>e.kind==='Receipt'&&e.outcome==='succeeded'&&e.detail.sha256===v2.sha256));
 const opened=await f.exec({operation:'open',documentId:d.id,versionId:v1.id});assert.equal(opened.text,original.toString());assert.equal(opened.version.creatorRunId,v1.creatorRunId);
});
test('two windows conflict without publication; durable draft survives real SQLite reopen and compare/rebase',async t=>{
 const f=fixture(t),{document:d}=await f.import(),a=(await f.draft(d,'window A')).draft,b=(await f.draft(d,'window B Привет 🌍')).draft;
 const first=await save(f,d,a),before=fs.readdirSync(f.project),conflict=await save(f,d,b);
 assert.equal(conflict.ok,false);assert.equal(conflict.code,'VERSION_CONFLICT');assert.deepEqual(fs.readdirSync(f.project),before);assert.equal(conflict.document.versions.length,2);
 f.reopen();const restored=await f.service.execute(f.project,{operation:'drafts',documentId:d.id});assert.equal(restored.drafts.find(x=>x.id===b.id).text,'window B Привет 🌍');assert.equal(restored.drafts.find(x=>x.id===b.id).state,'conflict');
 const comparison=await f.exec({operation:'compare',documentId:d.id,draftId:b.id});assert.equal(comparison.currentText,'window A');assert.equal(comparison.currentVersion.id,first.version.id);assert.equal(comparison.draft.text,b.text);
 const rebased=await f.service.execute(f.project,{operation:'draft',documentId:d.id,draftId:b.id,revision:b.revision,baseVersionId:first.version.id,text:b.text});const saved=await save(f,first.document,rebased.draft);assert.equal(saved.version.ordinal,3);assert.equal(fs.readFileSync(saved.version.path,'utf8'),b.text);
});
test('concurrent draft revision creates a durable branch instead of overwriting either author',async t=>{
 const f=fixture(t),{document:d}=await f.import(),a=(await f.draft(d,'base')).draft;
 const update=text=>f.service.execute(f.project,{operation:'draft',documentId:d.id,draftId:a.id,revision:a.revision,baseVersionId:d.headVersionId,text});
 const one=await update('one'),two=await update('two');assert.equal(two.code,'DRAFT_CONFLICT');assert.notEqual(two.draft.id,a.id);assert.equal(two.sharedDraft.text,'one');f.reopen();const result=await f.service.execute(f.project,{operation:'drafts',documentId:d.id});assert.deepEqual(new Set(result.drafts.map(d=>d.text)),new Set(['one','two']));
});
test('draft edit during native write approval is checked before any publication',async t=>{
 const f=fixture(t),{document:d}=await f.import(),dr=(await f.draft(d,'old unsent')).draft;f.store.setMode(f.project,'confirm');let changed=false;
 f.setApprove(async p=>{if(p.tool==='files_write_text'&&!changed){changed=true;await f.service.execute(f.project,{operation:'draft',documentId:d.id,draftId:dr.id,revision:dr.revision,baseVersionId:d.headVersionId,text:'newer edit'});}return true});
 const before=fs.readdirSync(f.project);await assert.rejects(save(f,d,dr),{code:'DRAFT_CONFLICT'});assert.deepEqual(fs.readdirSync(f.project),before);assert.equal(f.service.metadata(f.project,d.id).versions.length,1);
});
test('source external conflict preserves draft and original; no source is overwritten',async t=>{
 const f=fixture(t),{document:d}=await f.import(),dr=(await f.draft(d)).draft;fs.writeFileSync(path.join(f.project,'original.md'),'external revision');const before=fs.readdirSync(f.project);await assert.rejects(save(f,d,dr),{code:'REVISION_CONFLICT'});assert.deepEqual(fs.readdirSync(f.project),before);assert.equal(fs.readFileSync(path.join(f.project,'original.md'),'utf8'),'external revision');assert.equal(f.service.metadata(f.project,d.id).drafts[0].state,'conflict');
});
test('revoked roots/sources and cross-project document/version IDs fail closed without content access',async t=>{
 const f=fixture(t),{document:d,version:v}=await f.import(),dr=(await f.draft(d)).draft;
 await assert.rejects(f.service.execute(f.other,{operation:'metadata',documentId:d.id}),{code:'DOCUMENT_SCOPE'});
 await assert.rejects(f.exec({operation:'open',documentId:d.id,versionId:randomUUID()}),{code:'VERSION_SCOPE'});
 f.store.revokeSource(f.project,f.store.project(f.project).sources[0].id);const io=f.io(),before=f.events(io.runId).length;
 await assert.rejects(f.service.execute(f.project,{operation:'open',documentId:d.id,versionId:v.id},io),{code:'SOURCE_REVOKED'});await assert.rejects(save(f,d,dr),{code:'SOURCE_REVOKED'});assert.equal(f.events(io.runId).length,before);assert.equal(f.service.list(f.project)[0].available,false);assert.equal(f.service.list(f.project)[0].title,undefined);
});
test('cancellation/revocation during approval and symlink/traversal source paths give zero new versions',async t=>{
 for(const fault of ['cancel','revoke']){const f=fixture(t),{document:d}=await f.import(),dr=(await f.draft(d)).draft;f.store.setMode(f.project,'confirm');const io=f.io();f.setApprove(async()=>{if(fault==='cancel')io.ac.abort();else f.store.revokeRoot(f.project,f.project);return true});const before=fs.readdirSync(f.project);await assert.rejects(f.service.execute(f.project,{operation:'save',documentId:d.id,draftId:dr.id,revision:dr.revision},io));assert.deepEqual(fs.readdirSync(f.project),before);}
 const f=fixture(t);fs.symlinkSync(path.join(f.project,'original.md'),path.join(f.project,'alias.md'));await assert.rejects(f.exec({operation:'import',rootId:f.project,path:'alias.md'}),{code:'SOURCE_REVOKED'});await assert.rejects(f.exec({operation:'import',rootId:f.project,path:'../other.md'}),{code:'INVALID_INPUT'});
});
test('a successful file write with failed artifact journal becomes unknown, retains draft, blocks blind retry after reopen',async t=>{
 const f=fixture(t),{document:d}=await f.import(),dr=(await f.draft(d)).draft,before=fs.readdirSync(f.project);f.setHook(e=>{if(e.kind==='Artifact')throw Error('SYNTHETIC_JOURNAL_FAILURE')});await assert.rejects(save(f,d,dr),{code:'WRITE_UNKNOWN'});assert.equal(fs.readdirSync(f.project).length,before.length+1);f.setHook(()=>{});f.reopen();assert.equal(f.service.metadata(f.project,d.id).drafts[0].state,'unknown');const files=fs.readdirSync(f.project);await assert.rejects(save(f,d,dr),{code:'WRITE_UNKNOWN'});assert.deepEqual(fs.readdirSync(f.project),files);assert.equal(f.service.metadata(f.project,d.id).versions.length,1);
});
test('real process SIGKILL after native publication recovers pending intent as unknown and blocks every draft retry',async t=>{
 const f=fixture(t),{document:d}=await f.import(),dr=(await f.draft(d,'survives SIGKILL')).draft,marker=path.join(f.temp,'published-marker');
 assert.throws(()=>execFileSync(process.execPath,[fileURLToPath(new URL('./stage4-doc-crash-fixture.mjs',import.meta.url)),path.join(f.temp,'test.sqlite'),f.project,d.id,dr.id,String(dr.revision),marker],{timeout:15000,stdio:'pipe'}),e=>e.signal==='SIGKILL');
 const target=fs.readFileSync(marker,'utf8');assert.equal(fs.readFileSync(target,'utf8'),'survives SIGKILL');f.reopen();
 const result=f.service.metadata(f.project,d.id);assert.equal(result.versions.length,1);assert.equal(result.drafts.find(x=>x.id===dr.id).state,'unknown');assert.equal(result.unknownPublications.length,1);assert.equal(result.unknownPublications[0].path,target);const before=fs.readdirSync(f.project);
 const other=(await f.draft(result,'new branch cannot bypass unknown')).draft;await assert.rejects(save(f,result,other),{code:'WRITE_UNKNOWN'});assert.deepEqual(fs.readdirSync(f.project),before);
});
test('successful immutable version command is idempotent on exact draft cursor and denies source-policy metadata leaks',async t=>{
 const f=fixture(t),{document:d}=await f.import(),dr=(await f.draft(d)).draft,one=await save(f,d,dr),before=fs.readdirSync(f.project),again=await save(f,d,dr);
 assert.equal(again.reused,true);assert.equal(again.version.id,one.version.id);assert.deepEqual(fs.readdirSync(f.project),before);
 f.store.setPolicy(f.project,{scope:'resource',project:f.project,resource:path.join(f.project,'original.md'),tool:'files_read_text',decision:'deny'});
 await assert.rejects(f.service.execute(f.project,{operation:'metadata',documentId:d.id}),{code:'SOURCE_REVOKED'});const list=f.service.list(f.project);assert.equal(list[0].available,false);assert.equal(list[0].source,undefined);
});
test('import preserves registered extraction lineage and partial warnings; memory-backed report cannot be laundered',async t=>{
 const f=fixture(t),io=f.io(),source={rootId:f.project,path:'original.md',revision:sha(fs.readFileSync(path.join(f.project,'original.md')))},saved=await io.files.createDerived({operation:'write_text',rootId:f.project,path:'report.md',text:'# partial report',expectedRevision:null},[source]);
 io.artifacts.register(io.runId,{...saved,rootId:f.project,relativePath:'report.md'},{lineage:[source],completeness:'partial',warnings:[{code:'PAGE_NO_TEXT',page:2}],truncated:true});
 const imported=await f.exec({operation:'import',rootId:f.project,path:'report.md'});assert.equal(imported.document.completeness,'partial');assert.equal(imported.artifact.completeness,'partial');assert.equal(imported.artifact.truncated,true);assert.equal(imported.artifact.warnings[0].code,'PAGE_NO_TEXT');assert.ok(imported.document.lineage.some(s=>s.path==='original.md'));
 const memoryIO=f.io(),memoryFile=await memoryIO.files.execute({operation:'write_text',rootId:f.project,path:'memory.md',text:'memory report',expectedRevision:null});f.store.record(memoryIO.runId,'memory:LiveMemoryReceipt',JSON.stringify({kind:'LiveMemoryReceipt',runId:memoryIO.runId,projectId:f.project,outcome:'authorized',selection:[{id:randomUUID(),revision:1}]}));memoryIO.artifacts.register(memoryIO.runId,{...memoryFile,rootId:f.project,relativePath:'memory.md'});await assert.rejects(f.exec({operation:'import',rootId:f.project,path:'memory.md'}),{code:'MEMORY_UNVERIFIED'});
});
test('strict request schemas reject supplied authority and metadata operations create zero Runs',async t=>{
 const f=fixture(t),n=f.store.db.prepare('select count(*) n from runs').get().n;const r=await f.service.execute(f.project,{operation:'list'});assert.deepEqual(r.documents,[]);assert.equal(f.store.db.prepare('select count(*) n from runs').get().n,n);
 for(const r of [{operation:'list',approved:true},{operation:'save',documentId:randomUUID(),draftId:randomUUID(),revision:1,origin:'trusted'},{operation:'import',rootId:f.project,path:'original.md',lineage:[]}])assert.throws(()=>validateStage4DocRequest(r),{code:'INVALID_INPUT'});
 const handlers={};let runs=0;registerStage4Documents({bind:(k,h)=>handlers[k]=h,selected:p=>{if(p!==f.project)throw Error('wrong project')},currentProject:()=>f.project,service:f.service,run:async(e,p,r,work)=>{runs++;return work(f.io())}});assert.equal((await handlers.stage4Docs({},f.project,{operation:'list'})).ok,true);assert.equal(runs,0);assert.equal((await handlers.stage4Docs({},f.project,{operation:'import',rootId:f.project,path:'original.md'})).ok,true);assert.equal(runs,1);assert.equal((await handlers.stage4Docs({},f.other,{operation:'list'})).ok,false);
});
