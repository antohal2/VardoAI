import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {makeRun} from '../core/contracts.mjs';
import {createToolBroker} from '../core/broker.mjs';
import bindings from '../core/bindings.cjs';
import * as files from '../core/files.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
let helper;
function setup(t,options={}){
 assert.equal(typeof files.createFilesService,'function','B012 Files service must exist');
 const root=fs.realpathSync(fs.mkdtempSync(path.join(process.env.HOME,'.hermes/cache/scratch','b012-unit-')));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 if(!helper){helper=path.join(root,'helper');execFileSync('/usr/bin/clang',['-x','objective-c','-framework','Foundation','native/files-helper.m','-o',helper]);}
 // Every fixture owns a helper: prior test cleanup must not remove a shared binary.
 const binary=path.join(root,'native-helper');if(fs.existsSync(helper))fs.copyFileSync(helper,binary);else execFileSync('/usr/bin/clang',['-x','objective-c','-framework','Foundation','native/files-helper.m','-o',binary]);
 fs.writeFileSync(path.join(root,'a.txt'),'Привет\nneedle\n');fs.mkdirSync(path.join(root,'sub'));
 const receipts=[],ac=new AbortController();let epoch=1,policy={mode:'rules',rules:[]};
 const project={projectId:root,roots:[{project:root,folder:root,enabled:1,...bindings.rootIdentity(root)}]};
 const broker=createToolBroker({snapshot:makeRun({projectId:root,model:'files'}),currentEpochs:()=>({contextEpoch:1,capabilityEpoch:epoch}),signal:ac.signal,policy:()=>policy,journal:m=>{receipts.push(m);options.journal?.(m,{ac,project})},singleSearch:options.singleSearch,approve:options.approve??(()=>true)});
 const service=files.createFilesService({broker,projectId:root,projectContext:()=>project,signal:ac.signal,nativeHelper:binary});
 return {root,project,service,receipts,ac,binary,setPolicy:p=>policy=p,revoke:()=>epoch++};
}
const req=(root,operation,args)=>({operation,rootId:root,...args});
test('B095: a scoped search asks once for four checked actions; no sibling, reuse or mutation grant',async t=>{
 const prompts=[],f=setup(t,{singleSearch:true,approve:p=>{prompts.push(p);return true}});fs.writeFileSync(path.join(f.root,'sub/b.txt'),'needle');
 const search=req(f.root,'search_text',{path:'sub',query:'needle',limit:50,cursor:null});
 const result=await f.service.execute(search);assert.deepEqual(result.items.map(x=>x.path),['sub/b.txt']);
 assert.deepEqual(f.receipts.filter(m=>m.kind==='ToolInvocation').map(m=>m.tool),['files_search_text','files_list','files_search_text','files_read_text']);
 assert.equal(prompts.length,1);assert.equal(prompts[0].resource,path.join(f.root,'sub'));assert.match(prompts[0].summary,/needle/);
 await f.service.execute(search);await f.service.execute(req(f.root,'read_text',{path:'sub/b.txt'}));await f.service.execute(req(f.root,'write_text',{path:'sub/out.md',text:'new',expectedRevision:null}));assert.equal(prompts.length,4);
 await assert.rejects(f.service.execute({...search,path:'../sub'}),{code:'INVALID_INPUT'});
 f.project.sources=[{root:f.root,file:'sub/b.txt',enabled:0}];assert.equal((await f.service.execute(search)).warnings[0].code,'SOURCE_REVOKED');f.project.sources=[];
 f.setPolicy({mode:'confirm',rules:[{scope:'resource',project:f.root,resource:f.root,tool:'files_list',decision:'deny'}]});assert.equal((await f.service.execute(search)).warnings[0].code,'POLICY_DENIED');
 for(const tool of ['files_list','files_search_text','files_read_text']){
  f.setPolicy({mode:'confirm',rules:[{scope:'resource',project:f.root,resource:path.join(f.root,tool==='files_list'?'sub':'sub/b.txt'),tool,decision:'deny'}]});
  const blocked=await f.service.execute(search);assert.equal(blocked.items.length,0);assert.equal(blocked.warnings[0].code,'POLICY_DENIED');
 }
});
test('B095: refusal, cancellation and revocation interrupt scoped search',async t=>{
 for(const fault of ['refuse','stop','epoch']){
  const f=setup(t,{singleSearch:true,approve:()=>fault!=='refuse',journal:m=>{if(m.tool==='files_list'){if(fault==='stop')f.ac.abort();if(fault==='epoch')f.revoke()}}});
  await assert.rejects(f.service.execute(req(f.root,'search_text',{path:'sub',query:'needle',limit:50,cursor:null})),{code:({refuse:'APPROVAL_DENIED',stop:'CANCELLED',epoch:'STALE_EPOCH'})[fault]});assert(!f.receipts.some(m=>m.outcome==='dispatched'));
 }
});
test('B012 read returns exact UTF-8 bytes, hash/revision and completeness',async t=>{const f=setup(t);const r=await f.service.execute(req(f.root,'read_text',{path:'a.txt'}));assert.equal(r.text,'Привет\nneedle\n');assert.equal(r.sha256,sha(r.text));assert.equal(r.revision,r.sha256);assert.equal(r.completeness,'complete');assert.ok(f.receipts.some(m=>m.kind==='Receipt'&&m.outcome==='succeeded'));});
test('B012 staged create publishes no-clobber and verifies content',async t=>{const f=setup(t);const r=await f.service.execute(req(f.root,'write_text',{path:'sub/new.md',text:'created\n',expectedRevision:null}));assert.equal(fs.readFileSync(path.join(f.root,'sub/new.md'),'utf8'),'created\n');assert.equal(r.sha256,sha('created\n'));await assert.rejects(f.service.execute(req(f.root,'write_text',{path:'sub/new.md',text:'clobber',expectedRevision:null})),{code:'DESTINATION_EXISTS'});assert.equal(fs.readFileSync(r.path,'utf8'),'created\n');});
test('B012 stale revision fails with current revision; unsafe conditional replacement fails closed',async t=>{const f=setup(t);const before=fs.readFileSync(path.join(f.root,'a.txt'),'utf8');await assert.rejects(f.service.execute(req(f.root,'write_text',{path:'a.txt',text:'replacement',expectedRevision:sha('old')})),e=>e.code==='REVISION_CONFLICT'&&e.currentRevision===sha(before));await assert.rejects(f.service.execute(req(f.root,'write_text',{path:'a.txt',text:'replacement',expectedRevision:sha(before)})),{code:'UNSUPPORTED_ATOMIC_REPLACE'});assert.equal(fs.readFileSync(path.join(f.root,'a.txt'),'utf8'),before);});
test('B012 same-volume move never overwrites destination and confirms source absence',async t=>{const f=setup(t),before=fs.readFileSync(path.join(f.root,'a.txt'),'utf8');const r=await f.service.execute(req(f.root,'move',{path:'a.txt',destinationRootId:f.root,destination:'sub/moved.txt',expectedRevision:sha(before)}));assert.equal(fs.existsSync(path.join(f.root,'a.txt')),false);assert.equal(fs.readFileSync(r.path,'utf8'),before);assert.equal(r.sha256,sha(before));fs.writeFileSync(path.join(f.root,'a.txt'),before);await assert.rejects(f.service.execute(req(f.root,'move',{path:'a.txt',destinationRootId:f.root,destination:'sub/moved.txt',expectedRevision:sha(before)})),{code:'DESTINATION_EXISTS'});assert.equal(fs.readFileSync(path.join(f.root,'a.txt'),'utf8'),before);});
test('B012 rejects foreign roots, traversal, extra args and symlink paths',async t=>{const f=setup(t);for(const request of [req('/foreign','read_text',{path:'a.txt'}),req(f.root,'read_text',{path:'../a.txt'}),req(f.root,'read_text',{path:'a.txt',approved:true})])await assert.rejects(f.service.execute(request));fs.symlinkSync(path.join(f.root,'sub'),path.join(f.root,'link'));fs.symlinkSync(path.join(f.root,'a.txt'),path.join(f.root,'alias.txt'));await assert.rejects(f.service.execute(req(f.root,'read_text',{path:'alias.txt'})),{code:'SCOPE_DENIED'});await assert.rejects(f.service.execute(req(f.root,'write_text',{path:'link/escape.txt',text:'no',expectedRevision:null})),{code:'SCOPE_DENIED'});assert.equal(fs.existsSync(path.join(f.root,'sub/escape.txt')),false);});
test('B012 search pages and line pointers are bounded and cancellation guards extraction',async t=>{const f=setup(t);fs.writeFileSync(path.join(f.root,'sub/b.txt'),'needle twice\nneedle');const first=await f.service.execute(req(f.root,'search_text',{query:'needle',limit:1,cursor:null}));assert.equal(first.items.length,1);assert.equal(first.items[0].line,2);assert.ok(first.continuation);const second=await f.service.execute(req(f.root,'search_text',{query:'needle',limit:1,cursor:first.continuation}));assert.equal(second.items.length,1);assert.notDeepEqual(first.items,second.items);await assert.rejects(f.service.execute(req(f.root,'search_paths',{query:'needle',limit:1,cursor:first.continuation})),{code:'INVALID_CURSOR'});f.ac.abort();await assert.rejects(f.service.execute(req(f.root,'read_text',{path:'a.txt'})),{code:'CANCELLED'});});
test('B012 deny destination blocks move; revoke/cancel during dispatched journal blocks mutation',async t=>{const f=setup(t);f.setPolicy({mode:'rules',rules:[{scope:'resource',project:f.root,resource:path.join(f.root,'sub/moved.txt'),tool:'files_move',decision:'deny'}]});await assert.rejects(f.service.execute(req(f.root,'move',{path:'a.txt',destinationRootId:f.root,destination:'sub/moved.txt',expectedRevision:sha('Привет\nneedle\n')})),{code:'POLICY_DENIED'});assert.ok(fs.existsSync(path.join(f.root,'a.txt')));const g=setup(t,{journal:(m,{ac})=>{if(m.kind==='Receipt'&&m.outcome==='dispatched')ac.abort()}});await assert.rejects(g.service.execute(req(g.root,'write_text',{path:'no.txt',text:'no',expectedRevision:null})),{code:'CANCELLED'});assert.equal(fs.existsSync(path.join(g.root,'no.txt')),false);});
test('B012 read denies invalid UTF-8 and linked files',async t=>{const f=setup(t);fs.writeFileSync(path.join(f.root,'bad.txt'),Buffer.from([255]));await assert.rejects(f.service.execute(req(f.root,'read_text',{path:'bad.txt'})),{code:'UNSUPPORTED_FILE'});fs.linkSync(path.join(f.root,'a.txt'),path.join(f.root,'hard.txt'));await assert.rejects(f.service.execute(req(f.root,'read_text',{path:'hard.txt'})),{code:'SCOPE_DENIED'});});
test('B012 incomplete helper success is not a verified result',async t=>{const f=setup(t);fs.writeFileSync(f.binary,"#!/bin/sh\nprintf '{\"ok\":true}\\n'\n",{mode:0o700});await assert.rejects(f.service.execute(req(f.root,'read_text',{path:'a.txt'})),{code:'FILE_IO'});await assert.rejects(f.service.execute(req(f.root,'write_text',{path:'unverified.txt',text:'not actually saved',expectedRevision:null})),{code:'WRITE_UNKNOWN'});assert.ok(!f.receipts.some(m=>m.kind==='Receipt'&&m.outcome==='succeeded'));});
test('B012 read-denied search is partial, not silent empty success; no-match is complete',async t=>{const f=setup(t);f.setPolicy({mode:'rules',rules:[{scope:'resource',project:f.root,resource:path.join(f.root,'a.txt'),tool:'files_read_text',decision:'deny'}]});const r=await f.service.execute(req(f.root,'search_text',{query:'needle',limit:10,cursor:null}));assert.deepEqual(r.items,[]);assert.equal(r.completeness,'partial');assert.ok(r.warnings.some(w=>w.code==='POLICY_DENIED'));f.setPolicy({mode:'rules',rules:[]});const absent=await f.service.execute(req(f.root,'search_paths',{query:'NOT_PRESENT',limit:10,cursor:null}));assert.equal(absent.completeness,'complete');assert.deepEqual(absent.items,[]);});
test('B012 successful write with failed durable receipt stays unknown and is not retried',async t=>{const f=setup(t,{journal:m=>{if(m.kind==='Receipt'&&m.outcome==='succeeded')throw Error('SYNTHETIC_RECEIPT_FAULT')}});await assert.rejects(f.service.execute(req(f.root,'write_text',{path:'receipt.txt',text:'saved once',expectedRevision:null})),{code:'WRITE_UNKNOWN'});assert.equal(fs.readFileSync(path.join(f.root,'receipt.txt'),'utf8'),'saved once');assert.ok(f.receipts.some(m=>m.kind==='Receipt'&&m.outcome==='unknown'));});
test('B012 root revocation and epoch invalidation during approval block create',async t=>{let f;f=setup(t,{approve:()=>{f.project.roots[0].enabled=0;return true}});await assert.rejects(f.service.execute(req(f.root,'write_text',{path:'revoked.txt',text:'no',expectedRevision:null})),{code:'SCOPE_DENIED'});assert.ok(!fs.existsSync(path.join(f.root,'revoked.txt')));const g=setup(t,{approve:()=>{g.revoke();return true}});await assert.rejects(g.service.execute(req(g.root,'write_text',{path:'epoch.txt',text:'no',expectedRevision:null})),{code:'STALE_EPOCH'});assert.ok(!fs.existsSync(path.join(g.root,'epoch.txt')));});
test('B012 move preserves executable bits and xattrs; rejected replacement leaves metadata intact',async t=>{const f=setup(t),source=path.join(f.root,'a.txt'),destination=path.join(f.root,'sub/meta.txt');fs.chmodSync(source,0o750);execFileSync('/usr/bin/xattr',['-w','com.vardo.b012','synthetic-metadata',source]);const before=fs.readFileSync(source,'utf8');await assert.rejects(f.service.execute(req(f.root,'write_text',{path:'a.txt',text:'replace',expectedRevision:sha(before)})),{code:'UNSUPPORTED_ATOMIC_REPLACE'});assert.equal(fs.statSync(source).mode&0o777,0o750);assert.equal(execFileSync('/usr/bin/xattr',['-p','com.vardo.b012',source],{encoding:'utf8'}).trim(),'synthetic-metadata');await f.service.execute(req(f.root,'move',{path:'a.txt',destinationRootId:f.root,destination:'sub/meta.txt',expectedRevision:sha(before)}));assert.equal(fs.statSync(destination).mode&0o777,0o750);assert.equal(execFileSync('/usr/bin/xattr',['-p','com.vardo.b012',destination],{encoding:'utf8'}).trim(),'synthetic-metadata');});
test('B012 case aliases cannot bypass exact-resource deny on case-insensitive macOS volumes',async t=>{const f=setup(t);if(!fs.existsSync(path.join(f.root,'A.TXT'))){t.skip('Fixture volume is case-sensitive');return;}f.setPolicy({mode:'rules',rules:[{scope:'resource',project:f.root,resource:path.join(f.root,'a.txt'),tool:'files_read_text',decision:'deny'}]});await assert.rejects(f.service.execute(req(f.root,'read_text',{path:'A.TXT'})),e=>['SCOPE_DENIED','POLICY_DENIED'].includes(e.code));});
test('B102: directory read refusal is explicit for list and partial for search, then recovers',{skip:process.getuid?.()===0},async t=>{
 const f=setup(t),sub=path.join(f.root,'sub');
 fs.writeFileSync(path.join(sub,'result.txt'),'needle');
 const list=req(f.root,'list',{path:'sub',limit:50,cursor:null});
 const search=req(f.root,'search_text',{path:'sub',query:'needle',limit:50,cursor:null});
 fs.chmodSync(sub,0);
 try{
  await assert.rejects(f.service.execute(list),{code:'FILE_ACCESS_DENIED'});
  const partial=await f.service.execute(search);
  assert.equal(partial.completeness,'partial');
  assert(partial.warnings.some(w=>w.code==='FILE_ACCESS_DENIED'));
 }finally{fs.chmodSync(sub,0o700)}
 assert.equal((await f.service.execute(list)).items[0].name,'result.txt');
 assert.equal((await f.service.execute(search)).items.length,1);
});
