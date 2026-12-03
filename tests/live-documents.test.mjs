// Local HTTP fixture + actual native extraction/Core; NOT live inference.
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {nativeHarness} from './native-harness.mjs';
import {fixtures,pdf} from './document-fixtures.mjs';
import bindings from '../core/bindings.cjs';
let native,execute;
after(()=>native?.cleanup());
async function setup(t,phase){
 if(!native){native=nativeHarness({runtime:true});execute=(await import(native.runURL)).run}
 const folder=fs.realpathSync(fs.mkdtempSync(path.join(process.env.HOME,'.hermes/cache/scratch/b047-unit-')));fixtures(folder);
 const requests=[],journal=[];let epoch=1;
 const project={projectId:folder,connection:{id:'fixture'},roots:[{project:folder,folder,enabled:1,...bindings.rootIdentity(folder)}],sources:['text.pdf','mixed.pdf','table.docx','text.xlsx','empty.pdf'].map(file=>({id:file,project:folder,root:folder,file,enabled:1}))};
 const mutate=()=>{if(phase?.includes('stale'))fs.writeFileSync(path.join(folder,'text.pdf'),pdf(['REVISED']));if(phase?.includes('revoke')){project.sources[0].enabled=0;epoch++}if(phase?.includes('cross'))project.projectId='/other'};
 const server=http.createServer(async(req,res)=>{let b='';for await(const c of req)b+=c;requests.push(JSON.parse(b));if(phase==='provider-stale')mutate();res.setHeader('content-type','application/json');res.end(JSON.stringify({choices:[{finish_reason:'stop',message:{role:'assistant',content:'# Synthetic analysis\nOnly emitted units, see verified source locators.'}}]}))});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));fs.rmSync(folder,{recursive:true,force:true})});
 return {folder,requests,journal,project,run:(file='text.pdf')=>execute({folder,file,prompt:'Analyze only selected extracted units and cite locators',model:{id:'fixture',baseURL:`http://127.0.0.1:${server.address().port}/v1`},projectContext:()=>project,currentEpochs:()=>({contextEpoch:epoch,capabilityEpoch:epoch}),onContract:m=>{journal.push(m);if(['async-revoke','async-stale'].includes(phase)&&m.kind==='Receipt'&&m.outcome==='succeeded'&&journal.some(j=>j.kind==='ExtractionSnapshot')&&!requests.length)queueMicrotask(()=>queueMicrotask(mutate))},onEvent:e=>{if(e.type==='document_extracted'&&phase?.startsWith('extraction-'))mutate()},approve:p=>{if(p.tool==='files_write_text'&&phase?.startsWith('write-'))mutate();return true}})};
}
for(const file of ['text.pdf','mixed.pdf','table.docx','text.xlsx'])test('selected '+file+' uses actual extraction, bounded model data and sourced artifact',async t=>{
 const f=await setup(t),out=await f.run(file);assert.equal(f.requests.length,1);const q=f.requests[0];assert.equal(q.max_tokens,8192);assert.deepEqual(q.tools,[]);const data=JSON.parse(q.messages[1].content);assert.equal(data.document.path,path.join(f.folder,file));assert.ok(data.document.units.length);assert.equal(data.document.revision,out.document.lineage[0].revision);assert.equal(out.document.lineage[0].document,true);assert.equal(fs.readFileSync(out.path,'utf8'),out.markdown);assert.ok(out.markdown.includes('not proof the entire document was studied'));assert.ok(out.markdown.includes(JSON.stringify(data.document.units[0].source)));assert.deepEqual(out.document.warnings,data.document.warnings);assert.equal(out.document.completeness,data.document.completeness);assert.ok(f.journal.some(e=>e.kind==='Receipt'&&e.outcome==='succeeded'&&e.detail?.sha256===out.sha256));
});
test('no supported text refuses inference and artifact rather than claiming unread contents',async t=>{const f=await setup(t);await assert.rejects(f.run('empty.pdf'),{code:'DOCUMENT_NO_CONTENT'});assert.equal(f.requests.length,0);assert.ok(!fs.readdirSync(f.folder).some(x=>x.endsWith('.md')))});
for(const phase of ['extraction-stale','extraction-revoke','extraction-cross','provider-stale','write-stale','write-revoke','write-cross'])test(phase+' denies before provider or write',async t=>{const f=await setup(t,phase);await assert.rejects(f.run(),e=>['REVISION_CONFLICT','STALE_EPOCH','SCOPE_DENIED','SOURCE_REVOKED'].includes(e.code));assert.equal(f.requests.length,phase.startsWith('extraction-')?0:1);assert.ok(!fs.readdirSync(f.folder).some(x=>x.endsWith('.md')))});
test('revocation queued across final async verification boundary prevents first provider send',async t=>{const f=await setup(t,'async-revoke');await assert.rejects(f.run(),{code:'STALE_EPOCH'});assert.equal(f.requests.length,0)});
test('source revision queued across final async verification boundary prevents first provider send',async t=>{const f=await setup(t,'async-stale');await assert.rejects(f.run(),{code:'REVISION_CONFLICT'});assert.equal(f.requests.length,0)});
test('document sources can be explicitly bound without enabling unsupported executable formats',async t=>{const f=await setup(t),root=f.project.roots[0];for(const file of ['text.pdf','table.docx','text.xlsx'])assert.equal(bindings.sourcePath(root,file),path.join(f.folder,file));fs.writeFileSync(path.join(f.folder,'unsafe.xlsm'),'inert');assert.throws(()=>bindings.sourcePath(root,'unsafe.xlsm'),/Unsupported source/)});
test('cross-project selected source is not inferred even when root exists',async t=>{const f=await setup(t);f.project.sources[0].project='/other';await assert.rejects(f.run(),{code:'SCOPE_DENIED'});assert.equal(f.requests.length,0)});
