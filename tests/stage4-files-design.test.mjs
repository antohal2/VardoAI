import {tmpdir} from 'node:os';
// Keep revision-sensitive native fixtures outside synced worktrees.
const temporaryRoot=fs.realpathSync(tmpdir());
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {createFilesService} from '../core/files.mjs';
import {createToolBroker} from '../core/broker.mjs';
import {makeRun,validateFilesRequest} from '../core/contracts.mjs';
import {validateTextComparison} from '../core/stage4-file-compare.mjs';
import {selectedCodexSource} from '../core/codex-selected-source.mjs';
import {run} from '../core/run.mjs';
import bindings from '../core/bindings.cjs';
import {fixture as uiFixture,state,project,deferred,tick} from './stage4-doc-ui-fixture.mjs';
const require=createRequire(import.meta.url),{createDraftSession}=require('../desktop/draft-session.cjs'),shell=require('../desktop/stage4-shell.js');
const lane=fileURLToPath(new URL('../',import.meta.url)),sha=x=>createHash('sha256').update(x).digest('hex');
let nativeTemp,binary;
before(()=>{
 nativeTemp=fs.mkdtempSync(path.join(temporaryRoot,'stage4-native-'));binary=path.join(nativeTemp,'stage4-files-helper');
 execFileSync('/usr/bin/clang',['-x','objective-c','-framework','Foundation',path.join(lane,'native/files-helper.m'),'-o',binary],{cwd:lane,stdio:'pipe'});
});
after(()=>fs.rmSync(nativeTemp,{recursive:true,force:true}));
function fixture(t){
 const temp=fs.mkdtempSync(path.join(temporaryRoot,'stage4-files-case-')),a=path.join(temp,'stage4-A'),b=path.join(temp,'stage4-B');fs.mkdirSync(a);fs.mkdirSync(b);
 fs.writeFileSync(path.join(a,'stage4-common.txt'),'ALPHA 🌍\n<script>never()</script>\n');fs.writeFileSync(path.join(b,'stage4-common.txt'),'BETA 🌍\n<img src=x onerror=never()>\n');
 const project={projectId:a,connection:{id:'fixture-model'},roots:[a,b].map(folder=>({project:a,folder,enabled:1,...bindings.rootIdentity(folder)})),sources:[a,b].map((root,i)=>({project:a,root,id:'stage4-source-'+i,file:'stage4-common.txt',enabled:1}))};
 let epochs={contextEpoch:1,capabilityEpoch:1},policy={mode:'autonomous',rules:[]},hook=()=>{},approve=async()=>true;const cursors=new Map(),all=[];
 const begin=()=>{const events=[],ac=new AbortController(),snapshot=makeRun({projectId:a,model:'files',connectionId:'files',...epochs});const broker=createToolBroker({snapshot,signal:ac.signal,currentEpochs:()=>epochs,policy:()=>policy,journal:m=>{events.push(m);all.push(m);hook(m,{ac,project})},approve:p=>approve(p)});return {broker,events,ac,snapshot,files:createFilesService({broker,projectId:a,projectContext:()=>project,currentEpochs:()=>epochs,signal:ac.signal,nativeHelper:binary,cursors})};};
 const read=async(root=a,file='stage4-common.txt')=>{const r=await begin().files.execute({operation:'read_text',rootId:root,path:file});return {rootId:root,path:file,revision:r.revision,identity:r.identity};};
 const pair=async()=>({operation:'compare_text',left:await read(a),right:await read(b)});
 const view=()=>({folder:a,artifactEpochs:{...epochs},core:{available:true},project:structuredClone(project),stage4Documents:[]});
 const ui=()=>{const u=uiFixture(view(),{route:'files'});u.setRead(async()=>view());u.handlers.files=async(p,r)=>{assert.equal(p,a);try{const io=begin(),result=r.operation==='compare_text'?await io.files.compareText(r):await io.files.execute(r);return {ok:true,...result,epochs:{...epochs},receipts:io.events.filter(e=>e.kind==='Receipt')};}catch(e){return {ok:false,code:e.code??e.message};}};return u;};
 t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
 return {temp,a,b,project,begin,read,pair,view,ui,all,bump(){epochs.contextEpoch++},policy:p=>policy=p,hook:f=>hook=f,approve:f=>approve=f};
}
const select=async(u,key,value)=>{const n=u.key(key);n.value=value;await n.onchange();};
const treeKey=(root,p)=>'tree-file-'+JSON.stringify([root,p]);
const listing=items=>({ok:true,items,warnings:[],truncated:false,completeness:'complete',continuation:null});

test('native compare: two explicitly selected identities across roots, exact bytes and zero writes',async t=>{
 const f=fixture(t),r=await f.pair(),before=[f.a,f.b].map(x=>fs.readdirSync(x));const io=f.begin(),out=await io.files.compareText(r);
 assert.equal(out.readOnly,true);assert.equal(out.different,true);assert.equal(out.left.source.rootId,f.a);assert.equal(out.right.source.rootId,f.b);assert.equal(out.left.identity,r.left.identity);assert.equal(out.right.identity,r.right.identity);
 assert.equal(out.left.text,fs.readFileSync(path.join(f.a,r.left.path),'utf8'));assert.equal(out.right.sha256,sha(out.right.text));assert.deepEqual([f.a,f.b].map(x=>fs.readdirSync(x)),before);
 const tools=io.events.filter(x=>x.kind==='ToolInvocation');assert.equal(tools.length,2);assert.ok(tools.every(x=>x.tool==='files_read_text'));assert.equal(io.events.filter(x=>x.kind==='Receipt'&&x.outcome==='succeeded').length,2);
});
test('native compare: identical texts are equal, different text paths in one root also compare',async t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.a,'stage4-second.md'),fs.readFileSync(path.join(f.a,'stage4-common.txt')));const r={operation:'compare_text',left:await f.read(),right:await f.read(f.a,'stage4-second.md')};
 assert.equal((await f.begin().files.compareText(r)).different,false);fs.writeFileSync(path.join(f.a,'stage4-second.md'),'changed');r.right=await f.read(f.a,'stage4-second.md');assert.equal((await f.begin().files.compareText(r)).different,true);
});
test('native compare: same-byte replacement, in-place change and removed source reject selected identities',async t=>{
 for(const fault of ['replace','modify','remove']){const f=fixture(t),r=await f.pair(),target=path.join(f.b,r.right.path);if(fault==='replace'){const replacement=path.join(f.b,'stage4-replacement.txt');fs.writeFileSync(replacement,fs.readFileSync(target));fs.renameSync(replacement,target);}else if(fault==='modify')fs.appendFileSync(target,'changed');else fs.unlinkSync(target);await assert.rejects(f.begin().files.compareText(r),e=>['STALE_SOURCE','FILE_IO'].includes(e.code));}
});
test('native compare: source/root revocation, foreign project/root and exact-resource deny fail closed',async t=>{
 for(const fault of ['source','root','foreign','project','policy']){const f=fixture(t),r=await f.pair();if(fault==='source')f.project.sources[1].enabled=0;if(fault==='root')f.project.roots[1].enabled=0;if(fault==='foreign')r.right.rootId=f.temp;if(fault==='project')f.project.projectId=f.b;if(fault==='policy')f.policy({mode:'autonomous',rules:[{scope:'resource',project:f.a,resource:path.join(f.b,r.right.path),tool:'files_read_text',decision:'deny'}]});const io=f.begin();await assert.rejects(io.files.compareText(r),e=>['SOURCE_REVOKED','SCOPE_DENIED','POLICY_DENIED'].includes(e.code));assert.equal(io.events.filter(x=>x.kind==='Receipt'&&x.outcome==='succeeded').length,0);}
});
test('native compare: revoke, deny, cancel and epoch changes during approval suppress the entire result',async t=>{
 for(const fault of ['revoke','deny','cancel','epoch']){const f=fixture(t),r=await f.pair();f.policy({mode:'confirm',rules:[]});let n=0;const io=f.begin();f.approve(()=>{if(++n===2){if(fault==='revoke')f.project.roots[0].enabled=0;if(fault==='epoch')f.bump();if(fault==='cancel')io.ac.abort();if(fault==='deny')f.policy({mode:'confirm',rules:[{scope:'resource',project:f.a,resource:path.join(f.a,r.left.path),tool:'files_read_text',decision:'deny'}]});}return true});await assert.rejects(io.files.compareText(r),e=>['SCOPE_DENIED','POLICY_DENIED','CANCELLED','STALE_EPOCH'].includes(e.code));assert.equal(io.events.filter(x=>x.kind==='Receipt'&&x.outcome==='succeeded').length,0);}
});
test('native compare: post-read journal changes cannot publish stale left/right text',async t=>{
 for(const fault of ['replace','revoke','deny','cancel']){const f=fixture(t),r=await f.pair();let n=0;f.hook((m,{ac})=>{if(m.kind==='Receipt'&&m.outcome==='succeeded'&&++n===2){if(fault==='replace'){const target=path.join(f.a,r.left.path),p=path.join(f.a,'stage4-substitute.txt');fs.writeFileSync(p,fs.readFileSync(target));fs.renameSync(p,target);}if(fault==='revoke')f.project.sources[0].enabled=0;if(fault==='cancel')ac.abort();if(fault==='deny')f.policy({mode:'autonomous',rules:[{scope:'resource',project:f.a,resource:path.join(f.a,r.left.path),tool:'files_read_text',decision:'deny'}]});}});await assert.rejects(f.begin().files.compareText(r),e=>['STALE_SOURCE','SOURCE_REVOKED','POLICY_DENIED','CANCELLED'].includes(e.code));}
});
test('native compare: strict pair schemas, traversal, extra authority, duplicate canonical source and unsupported format',async t=>{
 const f=fixture(t),r=await f.pair();for(const forged of [{...r,approved:true},{...r,left:{...r.left,path:'../stage4-common.txt'}},{...r,right:{...r.right,text:'never transmit text'}},{...r,left:{...r.left,identity:'1:2'}},{...r,left:{...r.left,revision:null}}])assert.throws(()=>validateTextComparison(forged),{code:'INVALID_INPUT'});
 assert.throws(()=>validateFilesRequest(r),{code:'INVALID_INPUT'},'comparison is not a new generic/provider Files tool');await assert.rejects(f.begin().files.compareText({...r,right:r.left}),{code:'SAME_SOURCE'});
 await assert.rejects(f.begin().files.compareText({...r,right:{...r.right,path:'stage4-binary.pdf'}}),{code:'UNSUPPORTED_FILE'});
});
test('stable native text reads retain BOM/Unicode byte identity and reject symlink, hardlink, invalid UTF-8, NUL, oversize',async t=>{
 const f=fixture(t),target=path.join(f.a,'stage4-common.txt');fs.writeFileSync(target,'\uFEFFПривет 🌍\r\n');const r=await f.begin().files.execute({operation:'read_text',rootId:f.a,path:'stage4-common.txt'});assert.equal(r.text,'\uFEFFПривет 🌍\r\n');assert.equal(r.sha256,sha(r.text));assert.match(r.identity,/^\d+:\d+:\d+:\d+:\d+:\d+:\d+$/);
 for(const [name,data] of [['stage4-bad.txt',Buffer.from([255])],['stage4-nul.txt','x\0y'],['stage4-large.txt',Buffer.alloc(1024*1024+1,65)]]){fs.writeFileSync(path.join(f.a,name),data);await assert.rejects(f.begin().files.execute({operation:'read_text',rootId:f.a,path:name}),e=>['UNSUPPORTED_FILE','FILE_TOO_LARGE'].includes(e.code));}
 fs.symlinkSync(target,path.join(f.a,'stage4-link.txt'));await assert.rejects(f.begin().files.execute({operation:'read_text',rootId:f.a,path:'stage4-link.txt'}),{code:'SCOPE_DENIED'});fs.linkSync(target,path.join(f.a,'stage4-hard.txt'));await assert.rejects(f.begin().files.execute({operation:'read_text',rootId:f.a,path:'stage4-hard.txt'}),{code:'SCOPE_DENIED'});
});
test('native tree: bounded directory pages are explicit, root/path-bound and epoch-revoked',async t=>{
 const f=fixture(t);for(let i=0;i<61;i++)fs.writeFileSync(path.join(f.a,'stage4-page-'+String(i).padStart(2,'0')+'.txt'),'fixture');const q={operation:'list',rootId:f.a,path:'',limit:50,cursor:null},first=await f.begin().files.execute(q);assert.equal(first.items.length,50);assert.ok(first.continuation);assert.equal(f.all.filter(x=>x.kind==='ToolInvocation').length,1);
 await assert.rejects(f.begin().files.execute({...q,rootId:f.b,cursor:first.continuation}),{code:'INVALID_CURSOR'});const last=await f.begin().files.execute({...q,cursor:first.continuation});assert.equal(last.items.length,12);assert.equal(last.continuation,null);
 const again=await f.begin().files.execute(q);f.bump();await assert.rejects(f.begin().files.execute({...q,cursor:again.continuation}),{code:'INVALID_CURSOR'});f.project.roots[0].enabled=0;await assert.rejects(f.begin().files.execute(q),{code:'SCOPE_DENIED'});
});
test('renderer + actual Core/native: nested tree stays expanded; cross-root compare has no provider, writes or text payload',async t=>{
 const f=fixture(t);fs.mkdirSync(path.join(f.a,'stage4-nested'));fs.writeFileSync(path.join(f.a,'stage4-nested/stage4-child.md'),'child');const u=f.ui();assert.equal(u.calls.length,0);await u.click('list');await u.click('file-1');assert.equal(u.key('file-1').getAttribute('aria-expanded'),'true');assert.ok(u.key(treeKey(f.a,'stage4-nested/stage4-child.md')));assert.ok(u.key('file-0'));const n=u.calls.length;u.ui.update(f.view());assert.equal(u.calls.length,n);
 await u.click('file-0');assert.equal(u.key('file-0').getAttribute('aria-current'),'true');assert.notEqual(u.key(treeKey(f.a,'stage4-nested/stage4-child.md')).getAttribute('aria-current'),'true');await u.click('compare-a');assert.equal(u.key('compare-files').disabled,true);
 await select(u,'root',f.b);assert.equal(u.calls.length,n+1);await u.click('list');assert.notEqual(u.key('file-0').getAttribute('aria-current'),'true');await u.click('file-0');assert.equal(u.key('file-0').getAttribute('aria-current'),'true');assert.deepEqual(u.calls.slice(n).map(x=>[x.request.operation,x.request.rootId]),[['read_text',f.a],['list',f.b],['read_text',f.b]]);await u.click('compare-b');await u.click('compare-files');
 assert.match(u.text(),/Тексты различаются/);assert.match(u.text(),/ALPHA/);assert.match(u.text(),/BETA/);assert.equal(u.container.querySelectorAll('script').length,0);assert.equal(u.container.querySelectorAll('img').length,0);assert.equal(u.key('attach').disabled,false);
 const call=u.calls.at(-1);assert.equal(call.request.operation,'compare_text');assert.equal(call.request.left.rootId,f.a);assert.equal(call.request.right.rootId,f.b);assert.deepEqual(Object.keys(call.request.left).sort(),['identity','path','revision','rootId']);assert.equal(u.calls.filter(x=>['write_text','move'].includes(x.request?.operation)||x.name==='navigate').length,0);
 const count=u.calls.length;await select(u,'root',f.a);assert.equal(u.key('file-1').getAttribute('aria-expanded'),'true');await u.click('file-1');assert.equal(u.key('file-1').getAttribute('aria-expanded'),'false');await u.click('file-1');assert.equal(u.calls.length,count,'cached collapse/expand never rereads');
});
test('renderer: child continuation preserves ancestors and exact path even after folder input edits',async()=>{
 const u=uiFixture(state(),{route:'files'}),requests=[];u.handlers.files=async(p,r)=>{requests.push(r);if(r.path==='')return listing([{name:'nested',type:'directory'},{name:'sibling.md',type:'file'}]);if(!r.cursor)return {...listing([{name:'first.md',type:'file'}]),continuation:'child-cursor',completeness:'partial'};return listing([{name:'second.md',type:'file'}]);};
 await u.click('list');await u.click('file-0');await u.input('folder','unrelated');await u.click('tree-more-'+JSON.stringify([project,'nested']));assert.deepEqual(structuredClone(requests.at(-1)),{operation:'list',rootId:project,path:'nested',limit:50,cursor:'child-cursor'});assert.ok(u.key('file-1'));assert.ok(u.key(treeKey(project,'nested/first.md')));assert.ok(u.key(treeKey(project,'nested/second.md')));assert.equal(u.key('file-0').getAttribute('aria-expanded'),'true');
});
test('renderer: revocation, offline and stale callbacks clear tree, cursors and compare selection without rereads',async t=>{
 const f=fixture(t),u=f.ui();await u.click('list');await u.click('file-0');await u.click('compare-a');assert.ok(u.key('compare-clear-0'));f.project.sources[0].enabled=0;const n=u.calls.length;u.ui.update(f.view());assert.equal(u.key('file-0'),undefined);assert.equal(u.key('compare-clear-0'),undefined);assert.doesNotMatch(u.text(),/ALPHA/);assert.equal(u.calls.length,n);
 const v=f.ui(),wait=deferred();v.handlers.files=async()=>{await wait.promise;return listing([{name:'PRIVATE-LATE.md',type:'file'}]);};const pending=v.click('list');await tick();v.ui.update({...f.view(),core:{available:false}});wait.resolve();await pending;assert.doesNotMatch(v.text(),/PRIVATE-LATE/);assert.equal(v.key('more'),undefined);
});
test('renderer: stale selected native identity suppresses comparison and requires explicit reselection',async t=>{
 const f=fixture(t),u=f.ui();await u.click('list');await u.click('file-0');await u.click('compare-a');await select(u,'root',f.b);await u.click('list');await u.click('file-0');await u.click('compare-b');const target=path.join(f.a,'stage4-common.txt'),p=path.join(f.a,'stage4-replace.txt');fs.writeFileSync(p,fs.readFileSync(target));fs.renameSync(p,target);await u.click('compare-files');assert.match(u.text(),/Откройте и выберите оба файла заново/);assert.equal(u.key('compare-clear-0'),undefined);assert.equal(u.key('compare-files').disabled,true);assert.doesNotMatch(u.text(),/ALPHA/);
});
test('renderer: directory depth bound does not dispatch recursion and unsafe types cannot expand',async()=>{
 const u=uiFixture(state(),{route:'files'});u.handlers.files=async()=>listing([{name:'nested',type:'directory'},{name:'stage4-link',type:'symlink'}]);await u.click('list');assert.equal(u.key('file-1').disabled,true);await u.click('file-0');for(let depth=2;depth<=8;depth++)await u.click(treeKey(project,Array(depth).fill('nested').join('/')));const ninth=u.key(treeKey(project,Array(9).fill('nested').join('/')));assert.equal(ninth.disabled,true);const n=u.calls.length;await u.click(treeKey(project,Array(9).fill('nested').join('/')));assert.equal(u.calls.length,n);
});
test('renderer: 32 cached-folder bound is enforced and explicit reset frees the budget without reading',async()=>{
 const u=uiFixture(state(),{route:'files'});u.handlers.files=async(p,r)=>r.path===''?listing(Array.from({length:34},(_,i)=>({name:'stage4-dir-'+i,type:'directory'}))):listing([]);await u.click('list');for(let i=0;i<31;i++)await u.click('file-'+i);const n=u.calls.length;await u.click('file-31');assert.equal(u.calls.length,n);assert.match(u.text(),/TREE_NODE_LIMIT/);await u.click('tree-reset');assert.equal(u.calls.length,n);assert.equal(u.key('file-0'),undefined);await u.click('list');await u.click('file-31');assert.equal(u.key('file-31').getAttribute('aria-expanded'),'true');
});
test('native directory truncation is disclosed, never presented as a complete recursive tree',async t=>{
 const f=fixture(t);for(let i=0;i<520;i++)fs.writeFileSync(path.join(f.a,'stage4-cap-'+String(i).padStart(3,'0')+'.txt'),'fixture');const io=f.begin(),r=await io.files.execute({operation:'list',rootId:f.a,path:'',limit:50,cursor:null});assert.equal(r.items.length,50);assert.equal(r.truncated,true);assert.equal(r.completeness,'partial');const u=f.ui();await u.click('list');assert.match(u.text(),/предел снимка Core/);assert.equal(u.calls.length,1);
});
test('native comparison rejects duplicate targets through overlapping granted roots and root identity swaps',async t=>{
 const f=fixture(t),s=await f.read();fs.mkdirSync(path.join(f.a,'stage4-sub'));fs.writeFileSync(path.join(f.a,'stage4-sub/stage4-copy.txt'),'overlap');const sub=path.join(f.a,'stage4-sub');f.project.roots.push({project:f.a,folder:sub,enabled:1,...bindings.rootIdentity(sub)});const a=await f.read(f.a,'stage4-sub/stage4-copy.txt'),b=await f.read(sub,'stage4-copy.txt');await assert.rejects(f.begin().files.compareText({operation:'compare_text',left:a,right:b}),{code:'SAME_SOURCE'});
 const r={operation:'compare_text',left:s,right:await f.read(f.b)};fs.renameSync(f.b,f.b+'-old');fs.mkdirSync(f.b);fs.writeFileSync(path.join(f.b,'stage4-common.txt'),'replacement root');await assert.rejects(f.begin().files.compareText(r),{code:'SCOPE_DENIED'});
});
test('renderer: a delayed comparison reply after root revocation cannot restore either text or selection',async t=>{
 const f=fixture(t),u=f.ui();await u.click('list');await u.click('file-0');await u.click('compare-a');await select(u,'root',f.b);await u.click('list');await u.click('file-0');await u.click('compare-b');const original=u.handlers.files,wait=deferred();u.handlers.files=async(p,r)=>{const response=await original(p,r);if(r.operation==='compare_text')await wait.promise;return response;};const pending=u.click('compare-files');await tick();f.project.roots[1].enabled=0;u.ui.update(f.view());wait.resolve();await pending;assert.doesNotMatch(u.text(),/ALPHA|BETA/);assert.equal(u.key('compare-clear-0'),undefined);assert.equal(u.key('compare-files').disabled,true);
});
test('renderer: project switch clears both root trees, selections and continuation handles',async t=>{
 const f=fixture(t),u=f.ui();await u.click('list');await u.click('file-0');await u.click('compare-a');const next={...f.view(),folder:f.b,project:{...f.project,projectId:f.b,roots:[],sources:[]}};u.ui.update(next);assert.equal(u.key('file-0'),undefined);assert.equal(u.key('compare-clear-0'),undefined);assert.doesNotMatch(u.text(),/ALPHA/);
});
test('S06→S02 validates typed identity; primary binding is complete; unregistered secondary never aliases it',async()=>{
 const drafts=createDraftSession(),d='stage4-dialog',before=drafts.read(project,d),source={rootId:project,path:'original.md',revision:'a'.repeat(64),identity:'1:2:4:1:0:1:0'};
 for(const patch of [{source},{rootId:project,file:'original.md'},{file:'original.md',revision:source.revision},{file:'original.md',identity:source.identity}])assert.throws(()=>drafts.update(project,d,{revision:0,patch}),/INVALID_DRAFT/);assert.deepEqual(drafts.read(project,d),before);
 const target=rootId=>shell.transferSource({...state(),dialogState:{activeDialogId:d},draft:before},{route:'chat',projectId:project,source:{...source,rootId},launch:false});assert.deepEqual(target(project).request.patch,{file:'original.md',source:{...source,version:1,projectId:project,sourceId:state().project.sources.find(s=>s.root===project&&s.file==='original.md').id}});assert.throws(()=>target('/synthetic/other-root'),/разрешённый источник/);
});
test('both current provider selectors reject an otherwise allowed second-root selected source (no network)',async t=>{
 const f=fixture(t);f.project.sources[0].enabled=0;const io=f.begin();assert.throws(()=>selectedCodexSource({snapshot:io.snapshot,file:'stage4-common.txt',projectContext:()=>f.project,broker:io.broker,signal:io.ac.signal,journal:()=>{}}),{code:'SCOPE_DENIED'});
 await assert.rejects(run({folder:f.a,file:'stage4-common.txt',prompt:'synthetic source selection only',model:{id:'fixture-model',baseURL:'http://127.0.0.1:1/v1'},approve:async()=>true,projectContext:()=>f.project,policy:()=>({mode:'autonomous',rules:[]})}),{code:'SCOPE_DENIED'});
});
test('package runtime includes comparison dependency without running packaging',()=>{
 const pack=fs.readFileSync(path.join(lane,'scripts/package.mjs'),'utf8');assert.match(pack,/fs\.copyFile\('core\/stage4-file-compare\.mjs',path\.join\(stage,'core','stage4-file-compare\.mjs'\)\)/);
});

test('current permitted root wins when primary is revoked; no fallback to same-name file',async t=>{
 const f=fixture(t),u=f.ui();await u.click('list');await u.click('file-0');assert.match(u.text(),/ALPHA/);assert.equal(u.key('file-0').getAttribute('aria-current'),'true');f.project.roots[0].enabled=0;const n=u.calls.length;u.ui.update(f.view());assert.equal(u.key('root').value,f.b);assert.doesNotMatch(u.text(),/ALPHA/);assert.equal(u.calls.length,n);
 await u.click('list');assert.notEqual(u.key('file-0').getAttribute('aria-current'),'true');await u.click('file-0');assert.equal(u.key('file-0').getAttribute('aria-current'),'true');assert.deepEqual(u.calls.slice(n).map(x=>[x.request.operation,x.request.rootId]),[['list',f.b],['read_text',f.b]]);assert.match(u.text(),/BETA/);assert.equal(u.key('attach').disabled,false);
});
