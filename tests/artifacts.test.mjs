import {settleFixtures} from './fixture-stability028.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {renderExtraction,verifyArtifactReceipt} from '../core/artifacts.mjs';

const source={rootId:'/project',path:'partial.xlsx',locator:'/project/partial.xlsx',revision:'a'.repeat(64),sheet:'Sheet',range:'A1'};
const extraction={status:'partial',completeness:'partial',truncated:true,warnings:[{code:'FORMULA_NO_CACHE'}],continuation:null,units:[{source,text:'=1+1',value:'=1+1',formula:'1+1',cached:false},{source:{...source,range:'A2'},text:'\t@SUM(1)',value:'\t@SUM(1)',formula:null,cached:false}]};
test('all exports carry truthful extraction bounds and canonical per-unit lineage',()=>{
 for(const format of ['md','txt','csv']){const text=renderExtraction(extraction,format);assert.match(text,/partial/);assert.match(text,/FORMULA_NO_CACHE/);assert.ok(text.includes(source.revision));assert.ok(text.includes('A1'));assert.ok(text.includes('truncated'));}
});
test('CSV quotes every cell and neutralizes formula/control prefixes, not just computed formulas',()=>{
 const text=renderExtraction(extraction,'csv');assert.ok(text.includes('"\'=1+1"'));assert.ok(text.includes('"\'\t@SUM(1)"'));assert.ok(!text.includes('\r\n"=1+1"'));assert.ok(!text.includes(',"1+1",'));assert.match(text,/safe/);
});
test('receipt verification rejects wrong run/project, missing success and substituted digest',()=>{
 const artifact={creatorRunId:'run',projectId:'/project',path:'/project/out.md',sha256:'b'.repeat(64)};
 const invocation={kind:'ToolInvocation',runId:'run',projectId:'/project',invocationId:'i',tool:'files_write_text',args:{rootId:'/project',path:'out.md',sha256:artifact.sha256}};
 const receipt={kind:'Receipt',runId:'run',projectId:'/project',invocationId:'i',outcome:'succeeded',detail:{path:artifact.path,sha256:artifact.sha256}};
 assert.doesNotThrow(()=>verifyArtifactReceipt(artifact,[invocation,receipt]));
 for(const events of [[],[invocation,{...receipt,outcome:'unknown'}],[invocation,{...receipt,runId:'other'}],[invocation,{...receipt,projectId:'/other'}],[invocation,{...receipt,detail:{...receipt.detail,sha256:'c'.repeat(64)}}],[{...invocation,args:{...invocation.args,sha256:'c'.repeat(64)}},receipt]])assert.throws(()=>verifyArtifactReceipt(artifact,events),{code:'ARTIFACT_UNVERIFIED'});
});
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createArtifacts,safeCSV} from '../core/artifacts.mjs';
import {createFilesService} from '../core/files.mjs';
import {createToolBroker} from '../core/broker.mjs';
import {makeRun} from '../core/contracts.mjs';
import bindings from '../core/bindings.cjs';
import {fixtures,pdf} from './document-fixtures.mjs';
import childProcess from 'node:child_process';
import {verifySnapshotReads,verifyOpenReceipts} from './stage4-artifact-readback.mjs';
async function setup(t){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(process.env.HOME,'.hermes/cache/scratch/b023-unit-')));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));fixtures(root);
 await settleFixtures(fs.readdirSync(root).map(name=>path.join(root,name)));

 const project={projectId:root,roots:[{project:root,folder:root,enabled:1,...bindings.rootIdentity(root)}],sources:[]},runs=new Map(),journal=new Map();let approve=async()=>true,policy={mode:'rules',rules:[]};
 const artifacts=createArtifacts({projectId:root,getRun:id=>runs.get(id),getEvents:id=>journal.get(id),record:(id,e)=>journal.get(id).push(e),projectContext:()=>project});
 const begin=()=>{const snapshot=makeRun({projectId:root,model:'fixture'}),id=snapshot.runId;runs.set(id,{folder:root});journal.set(id,[snapshot]);const broker=createToolBroker({snapshot,currentEpochs:()=>({contextEpoch:1,capabilityEpoch:1}),journal:e=>journal.get(id).push(e),policy:()=>policy,approve:p=>approve(p)});return {id,files:createFilesService({broker,projectId:root,projectContext:()=>project,nativeHelper:artifactBinary,documentHelper:artifactDocumentBinary})}};
 return {root,project,journal,artifacts,begin,approve:fn=>approve=fn,policy:p=>policy=p};
}
const helperDirectory=fs.realpathSync(fs.mkdtempSync(path.join(process.env.HOME,'.hermes/cache/scratch/b023-unit-helpers-'))),artifactBinary=path.join(helperDirectory,'files-helper'),artifactDocumentBinary=path.join(helperDirectory,'documents-helper');
test('B053/B054 explicit artifact opening: exact authorized lineage, ordered native snapshots and verified output',async t=>{
 const f=await setup(t),creator=f.begin(),source={id:creator.id,root:f.root,file:'source.txt',project:f.root,enabled:1},sourceBytes=Buffer.from('synthetic source\n');fs.writeFileSync(path.join(f.root,source.file),sourceBytes);f.project.sources.push(source);
 const sourceHash=createHash('sha256').update(sourceBytes).digest('hex'),content='# Résumé 🧭\n',saved=await creator.files.execute({operation:'write_text',rootId:f.root,path:'result.md',text:content,expectedRevision:null});
 const artifact=f.artifacts.register(creator.id,saved,{lineage:[{sourceId:source.id,rootId:f.root,path:source.file,revision:sourceHash,document:false,readTool:'files_read'}]});
 const opened=f.begin(),requests=[],spawn=childProcess.spawnSync;t.mock.method(childProcess,'spawnSync',function(file,args,opts){if(file===artifactBinary)requests.push(JSON.parse(opts.input));return spawn.call(this,file,args,opts)});
 const result=await f.artifacts.open(creator.id,artifact.id,opened.files);assert.equal(result.text,content);assert.deepEqual(Buffer.from(result.text),fs.readFileSync(artifact.path));assert.equal(createHash('sha256').update(result.text).digest('hex'),artifact.sha256);
 const expected={project:f.root,root:f.project.roots[0],source,sourceHash,artifact};verifySnapshotReads(requests,expected);const events=f.journal.get(opened.id),run={id:opened.id,folder:f.root,file:creator.id,result:artifact.path,status:'Завершено'};verifyOpenReceipts(events,run,artifact);
 for(const change of [r=>r.pop(),r=>r.push(r[0]),r=>{[r[0],r[1]]=[r[1],r[0]]},r=>r[0].operation='read_text',r=>r[3].path='another.md',r=>r[1].root.folder+='/other',r=>r[2].expectedRevision=null]){const rows=structuredClone(requests);change(rows);assert.throws(()=>verifySnapshotReads(rows,expected));}
 assert.throws(()=>verifyOpenReceipts(events.filter(e=>e.outcome!=='authorized'),run,artifact));
});

test('one comparison binds distinct authorized PDF, DOCX and XLSX units; stale inputs cannot be republished',async t=>{
 const f=await setup(t),ids=[],names=['mixed.pdf','text.docx','text.xlsx'];fs.writeFileSync(path.join(f.root,names[0]),pdf(['Document alpha','']));
 for(const name of names){const s=f.begin(),request={operation:'extract_document',rootId:f.root,path:name,expectedRevision:null};f.project.sources.push({id:s.id,enabled:true,root:f.root,file:name});const r=await s.files.execute(request);f.artifacts.captureExtraction(s.id,request,r);ids.push(s.id)}
 const c=f.begin(),compare=sourceRunIds=>f.artifacts.compare({sourceRunIds},c.id,c.files);await assert.rejects(compare([ids[0],ids[0]]),{code:'INVALID_INPUT'});const a=await compare(ids),o=f.begin(),text=(await f.artifacts.open(c.id,a.id,o.files)).text;
 assert.equal(a.lineage.length,3);assert.equal(a.completeness,'partial');for(const key of ['page','paragraph','range','warnings','Document alpha'])assert.ok(text.includes(key),key);assert.match(text,/совпадение/);assert.match(text,/только в одном/);for(const s of a.lineage)assert.equal(createHash('sha256').update(fs.readFileSync(path.join(s.rootId,s.path))).digest('hex'),s.revision);
 f.project.sources[2].enabled=false;await assert.rejects(compare(ids),{code:'SOURCE_REVOKED'});f.project.sources[2].enabled=true;fs.appendFileSync(path.join(f.root,names[1]),'changed');await assert.rejects(f.artifacts.open(c.id,a.id,o.files));
});
execFileSync(process.execPath,['scripts/build-files.mjs',artifactBinary]);
process.on('exit',()=>fs.rmSync(helperDirectory,{recursive:true,force:true}));
test('export binds real document receipt, creator run, per-unit lineage and current source revision',async t=>{
 const f=await setup(t),source=f.begin(),request={operation:'extract_document',rootId:f.root,path:'mixed.pdf',expectedRevision:null},result=await source.files.execute(request);f.artifacts.captureExtraction(source.id,request,result);
 for(const format of ['md','txt','csv']){const c=f.begin(),a=await f.artifacts.exportExtraction({sourceRunId:source.id,format},c.id,c.files);assert.equal(a.creatorRunId,c.id);if(format==='csv')assert.deepEqual(a.csv,{delimiter:',',encoding:'UTF-8',newline:'CRLF',formulaPolicy:'leading-apostrophe',quoting:'all-cells'});assert.equal(a.completeness,'partial');assert.equal(a.lineage[0].sourceRunId,source.id);assert.equal(a.lineage[0].units[0].page,1);const disk=fs.readFileSync(a.path,'utf8');assert.equal(a.sha256,createHash('sha256').update(disk).digest('hex'));const o=f.begin();assert.equal((await f.artifacts.open(c.id,a.id,o.files)).text,disk);assert.throws(()=>f.artifacts.get(source.id,a.id),{code:'ARTIFACT_SCOPE'});
  fs.writeFileSync(a.path,'changed');await assert.rejects(f.artifacts.open(c.id,a.id,o.files),{code:'ARTIFACT_CHANGED'});
 }
 fs.writeFileSync(path.join(f.root,'mixed.pdf'),pdf(['new']));const c=f.begin();await assert.rejects(f.artifacts.exportExtraction({sourceRunId:source.id,format:'md'},c.id,c.files),{code:'REVISION_CONFLICT'});
});
test('changed or revoked source while write approval held blocks derived creation',async t=>{
 for(const fault of ['change','revoke']){const f=await setup(t),s=f.begin(),request={operation:'extract_document',rootId:f.root,path:'text.pdf',expectedRevision:null};f.artifacts.captureExtraction(s.id,request,await s.files.execute(request));const c=f.begin();f.approve(async preview=>{if(preview.tool==='files_write_text'){if(fault==='change')fs.writeFileSync(path.join(f.root,'text.pdf'),pdf(['changed']));else f.project.sources.push({root:f.root,file:'text.pdf',enabled:0})}return true});await assert.rejects(f.artifacts.exportExtraction({sourceRunId:s.id,format:'md'},c.id,c.files));assert.equal(fs.readdirSync(f.root).filter(p=>p.startsWith('extraction-')).length,0);}
});
test('CSV editor normalizes RFC4180 quoting and rejects malformed quotes',()=>{assert.equal(safeCSV('name,value\n"x,y",=1+1\n'), '"name","value"\r\n"x,y","\'=1+1"\r\n');for(const input of ['"unclosed','a"b','"a"junk'])assert.throws(()=>safeCSV(input),{code:'INVALID_CSV'});});
test('plain Files CSV writer persists escaped data and receipt hashes exact saved bytes',async t=>{const f=await setup(t),c=f.begin();const r=await c.files.execute({operation:'write_text',rootId:f.root,path:'safe.csv',text:'label,value\nalpha,=1+1\n',expectedRevision:null});assert.equal(fs.readFileSync(r.path,'utf8'),'"label","value"\r\n"alpha","\'=1+1"\r\n');assert.equal(r.sha256,createHash('sha256').update(fs.readFileSync(r.path)).digest('hex'));});
test('artifact registration refuses same-byte destination replacement after writer receipt',async t=>{const f=await setup(t),c=f.begin(),r=await c.files.execute({operation:'write_text',rootId:f.root,path:'replace.txt',text:'same',expectedRevision:null});fs.renameSync(r.path,r.path+'.old');fs.writeFileSync(r.path,'same');assert.throws(()=>f.artifacts.register(c.id,r));});
test('source revision change during final target read consent cannot publish artifact bytes',async t=>{const f=await setup(t),s=f.begin(),request={operation:'extract_document',rootId:f.root,path:'text.pdf',expectedRevision:null};f.artifacts.captureExtraction(s.id,request,await s.files.execute(request));const c=f.begin(),a=await f.artifacts.exportExtraction({sourceRunId:s.id,format:'txt'},c.id,c.files),o=f.begin();let targetReads=0;f.approve(async preview=>{if(preview.tool==='files_read_text'&&preview.resource===a.path&&++targetReads===2)fs.writeFileSync(path.join(f.root,'text.pdf'),pdf(['changed']));return true});await assert.rejects(f.artifacts.open(c.id,a.id,o.files),{code:'REVISION_CONFLICT'});});
test('exported bytes include trusted creator and source run, not only UI metadata',async t=>{const f=await setup(t),s=f.begin(),request={operation:'extract_document',rootId:f.root,path:'text.pdf',expectedRevision:null};f.artifacts.captureExtraction(s.id,request,await s.files.execute(request));const c=f.begin(),a=await f.artifacts.exportExtraction({sourceRunId:s.id,format:'csv'},c.id,c.files),text=fs.readFileSync(a.path,'utf8');assert.ok(text.includes(c.id));assert.ok(text.includes(s.id));assert.ok(text.includes(f.root));});
test('artifact provenance persistence failure keeps created candidate UNKNOWN without retry',async t=>{const f=await setup(t),c=f.begin(),r=await c.files.execute({operation:'write_text',rootId:f.root,path:'unknown.txt',text:'candidate',expectedRevision:null}),broken=createArtifacts({projectId:f.root,getRun:()=>({folder:f.root}),getEvents:id=>f.journal.get(id),record:()=>{throw Error('synthetic journal fault')},projectContext:()=>f.project});assert.throws(()=>broken.register(c.id,r),e=>e.code==='WRITE_UNKNOWN'&&e.path===r.path);assert.equal(fs.readFileSync(r.path,'utf8'),'candidate');assert.equal(f.journal.get(c.id).filter(e=>e.kind==='Artifact').length,0);});
test('CSV emits global extraction warnings once rather than multiplying them per unit',()=>{const r={...extraction,warnings:Array.from({length:256},()=>({code:'OMITTED_PART',part:'synthetic-part-name'.repeat(4)})),units:Array.from({length:50},()=>extraction.units[0])},text=renderExtraction(r,'csv');assert.ok(Buffer.byteLength(text)<100000);assert.equal(text.match(/OMITTED_PART/g).length,256);});
