import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,ids,project,state,documentRow,version,openFixture,deferred,tick} from './stage4-doc-ui-fixture.mjs';

test('mount/update/route navigation are inert; only explicit version open reads source',async()=>{
 const f=fixture();assert.equal(f.calls.length,0);f.ui.update(state());assert.equal(f.calls.length,0);await f.click('route-files');await f.click('route-docs');assert.deepEqual(f.calls.splice(0),['files','docs'].map(route=>({name:'navigate',target:{route,projectId:project}})));
 await f.click('document-'+ids.document);assert.deepEqual(f.calls.map(x=>x.request.operation),['metadata']);assert.doesNotMatch(f.text(),/ORIGINAL/);await f.click('version-'+ids.version);assert.deepEqual(f.calls.map(x=>x.request.operation),['metadata','open']);assert.match(f.text(),/ORIGINAL/);
});
test('Markdown, HTML, links and source metadata are literal inert text; exact creator return is navigation only',async()=>{
 const f=fixture();await openFixture(f);assert.equal(f.container.querySelectorAll('img').length,0);assert.equal(f.container.querySelectorAll('script').length,0);assert.equal(f.container.querySelectorAll('a').length,0);assert.match(f.text(),/<img/);assert.match(f.text(),/javascript:never/);await f.click('creator');assert.deepEqual(f.calls.at(-1),{name:'navigate',target:{route:'runs',projectId:project,runId:ids.run,focusRunId:ids.run,artifactId:ids.artifact}});assert.equal(f.calls.filter(x=>x.name==='docs').length,2);
});
test('editor immediately persists Unicode draft, saves a separate immutable version and never overwrites source',async()=>{
 const f=fixture();await openFixture(f);await f.click('edit');await f.input('editor','Черновик 🌍\n<script>never()</script>');await f.ui.flush();assert.equal(f.draft.text,'Черновик 🌍\n<script>never()</script>');assert.equal(f.key('draft-status').textContent,'Черновик сохранён на диске');
 await f.click('save-version');const call=f.calls.find(x=>x.request?.operation==='save');assert.deepEqual(call.request,{operation:'save',documentId:ids.document,draftId:ids.draft,revision:2});assert.equal(f.key('editor'),undefined);assert.ok(f.key('version-'+ids.version));assert.ok(f.key('version-'+ids.next));assert.match(f.text(),/не заменены/);assert.equal(f.calls.filter(x=>x.name==='files').length,0);
});
test('rapid edit queue preserves final input order and explicit save waits for disk draft',async()=>{
 const f=fixture();await openFixture(f);await f.click('edit');const original=f.handlers.docs,wait=deferred();let count=0;f.handlers.docs=async(p,r)=>{if(r.operation==='draft'&&++count===1)await wait.promise;return original(p,r);};const first=f.input('editor','one'),second=f.input('editor','two');await tick();const save=f.click('save-version');await tick();assert.equal(f.calls.filter(x=>x.request?.operation==='save').length,0);wait.resolve();await Promise.all([first,second,save]);assert.equal(f.draft.text,'two');assert.equal(f.calls.filter(x=>x.request?.operation==='save').length,1);
});
test('version conflict retains durable text and compare/rebase never auto-saves another version',async()=>{
 const f=fixture();await openFixture(f);await f.click('edit');await f.input('editor','MY DRAFT');const original=f.handlers.docs;f.handlers.docs=(p,r)=>r.operation==='save'?{ok:false,code:'VERSION_CONFLICT',document:documentRow({headVersionId:ids.next,versions:[version(),version({id:ids.next,ordinal:2})]})}:original(p,r);
 await f.click('save-version');assert.equal(f.key('editor').value,'MY DRAFT');assert.match(f.text(),/Версия изменилась/);await f.click('compare');assert.match(f.text(),/CURRENT/);assert.match(f.text(),/MY DRAFT/);await f.click('rebase');assert.equal(f.draft.baseVersionId,ids.next);assert.equal(f.draft.text,'MY DRAFT');assert.equal(f.calls.filter(x=>x.request?.operation==='save').length,1);
});
test('unknown version outcome keeps editor and blocks repeat; failed draft is not labelled saved',async()=>{
 const f=fixture();await openFixture(f);await f.click('edit');const original=f.handlers.docs;f.handlers.docs=(p,r)=>r.operation==='save'?Promise.reject(Error('transport disconnected')):original(p,r);await f.click('save-version');assert.equal(f.key('save-version').disabled,true);await f.click('save-version');assert.equal(f.calls.filter(x=>x.request?.operation==='save').length,1);assert.ok(f.key('editor'));
 const g=fixture();await openFixture(g);await g.click('edit');g.handlers.docs=async()=>({ok:false,code:'DISK_FULL'});await assert.rejects(g.input('editor','not durable'));assert.match(g.key('draft-status').textContent,/Не сохранено/);await assert.rejects(g.ui.flush());
});
test('revocation, project switch, offline and explicit clear remove snapshots/drafts and suppress late open',async()=>{
 for(const next of [state({folder:'/synthetic/docs-B',stage4Documents:[]}),state({artifactEpochs:{contextEpoch:2,capabilityEpoch:1}}),state({core:{available:false}})]){const f=fixture();await openFixture(f);await f.click('edit');await f.input('editor','PRIVATE DRAFT');f.setState(next);f.ui.update(next);assert.doesNotMatch(f.text(),/ORIGINAL|PRIVATE DRAFT|javascript:never/);assert.equal(f.key('editor'),undefined);}
 const f=fixture();await f.click('document-'+ids.document);const wait=deferred();const original=f.handlers.docs;f.handlers.docs=async(p,r)=>{if(r.operation==='open')await wait.promise;return original(p,r);};const pending=f.click('version-'+ids.version);await tick();f.window.Stage4Docs.clear(f.container,'Access revoked');wait.resolve();await pending;assert.doesNotMatch(f.text(),/ORIGINAL/);assert.match(f.text(),/Access revoked/);
});
test('fresh state mismatch prevents dispatch from stale project and no silent file reread occurs on redraw',async()=>{
 const f=fixture();await openFixture(f);const count=f.calls.length;f.ui.update(state());assert.equal(f.calls.length,count);f.setState(state({folder:'/synthetic/docs-B'}));await f.click('creator');assert.equal(f.calls.length,count);assert.match(f.text(),/Контекст/);
});
test('files tree, explicit preview, pagination and search show bounded snapshots without unsafe types',async()=>{
 const f=fixture(state(),{route:'files'});assert.equal(f.calls.length,0);await f.click('list');assert.equal(f.calls[0].request.operation,'list');assert.equal(f.key('file-2').disabled,true);await f.click('file-0');assert.equal(f.calls[1].request.operation,'read_text');assert.match(f.text(),/<script>/);assert.equal(f.container.querySelectorAll('script').length,0);const n=f.calls.length;f.ui.update(state());assert.equal(f.calls.length,n);
 await f.input('query','needle');assert.equal(f.key('search-text').disabled,false);await f.click('search-text');assert.deepEqual(f.calls.at(-1).request,{operation:'search_text',rootId:project,query:'needle',limit:50,cursor:null});
 const original=f.handlers.files;let page=0;f.handlers.files=async(p,r)=>r.operation==='list'?{ok:true,items:[{name:'part-'+(++page)+'.md',type:'file'}],completeness:'partial',warnings:[{code:'LIMIT'}],truncated:true,continuation:page===1?'cursor-fixture':null}:original(p,r);await f.click('list');await f.click('more');assert.match(f.text(),/part-1.md/);assert.match(f.text(),/part-2.md/);assert.match(f.text(),/LIMIT/);assert.equal(f.calls.at(-1).request.cursor,'cursor-fixture');
});
test('write invalidates cached tree; only explicit refresh reads the original anchor',async()=>{
 const f=fixture(state(),{route:'files'});await f.input('folder','sub');await f.click('list');await f.input('folder','other');
 await f.click('new-file');await f.input('new-path','sub/new.md');await f.input('new-text','text');await f.click('create');
 assert.equal(f.calls.at(-1).request.operation,'write_text');assert.equal(f.key('file-0'),undefined);assert.ok(f.key('refresh-stale'));
 await f.click('refresh-stale');assert.equal(f.calls.at(-1).request.path,'sub');assert.equal(f.key('refresh-stale'),undefined);assert.ok(f.key('file-0'));
});
test('file create and exact-revision move never request replacement; conflicting name keeps form',async()=>{
 const f=fixture(state(),{route:'files'});await f.click('new-file');await f.input('new-path','separate.md');await f.input('new-text','new text');const original=f.handlers.files;f.handlers.files=async(p,r)=>r.operation==='write_text'?{ok:false,code:'DESTINATION_EXISTS'}:original(p,r);await f.click('create');assert.ok(f.key('new-text'));assert.equal(f.key('new-text').value,'new text');assert.equal(f.calls.at(-1).request.expectedRevision,null);assert.match(f.text(),/DESTINATION_EXISTS/);
 await f.click('cancel-create');await f.click('list');await f.click('file-0');await f.click('move-form');await f.input('destination','moved.md');await f.click('move');assert.deepEqual(f.calls.at(-1).request,{operation:'move',rootId:project,path:'original.md',destinationRootId:project,destination:'moved.md',expectedRevision:'b'.repeat(64)});
});
test('partial document extraction retains exact pointers, inert formulas and warnings',async()=>{
 const f=fixture(state(),{route:'files'});f.handlers.files=async(p,r)=>r.operation==='list'?{ok:true,items:[{name:'cells.xlsx',type:'file'}],warnings:[],truncated:false,completeness:'complete'}:{ok:true,path:project+'/cells.xlsx',revision:'a'.repeat(64),sha256:'a'.repeat(64),completeness:'partial',status:'partial',truncated:true,warnings:[{code:'FORMULA_NO_CACHE'}],units:[{source:{sheet:'Data',range:'A1'},text:'=unsafe()',formula:'HYPERLINK("javascript:never()")'}]};await f.click('list');await f.click('file-0');assert.equal(f.calls.at(-1).request.operation,'extract_document');assert.equal(f.calls.at(-1).request.expectedRevision,null);assert.match(f.text(),/FORMULA_NO_CACHE/);assert.match(f.text(),/A1/);assert.match(f.text(),/не выполняется/);assert.equal(f.container.querySelectorAll('a').length,0);assert.equal(f.key('move-form'),undefined);
});
test('Core transport loss hides cached content and mutation transport loss never replays automatically',async()=>{
 const f=fixture();await openFixture(f);f.setRead(async()=>{throw Error('offline')});await f.click('refresh');assert.doesNotMatch(f.text(),/ORIGINAL|javascript:never/);assert.match(f.text(),/Core недоступен/);
 const g=fixture(state(),{route:'files'});await g.click('new-file');await g.input('new-path','uncertain.md');await g.input('new-text','keep text');g.handlers.files=async()=>{throw Error('IPC lost after dispatch')};await g.click('create');await g.click('create');assert.equal(g.calls.filter(x=>x.name==='files').length,1);assert.equal(g.key('new-text').value,'keep text');assert.match(g.text(),/Исход записи неизвестен/);
});
test('passing a file to chat transfers reference only, explicitly without launching',async()=>{
 const f=fixture(state(),{route:'files'});await f.click('list');await f.click('file-0');await f.click('attach');assert.deepEqual(f.calls.at(-1),{name:'navigate',target:{route:'chat',projectId:project,source:{rootId:project,path:'original.md',revision:'b'.repeat(64),sourceId:ids.source,identity:'1:2:26:1:0:1:0'},launch:false}});assert.equal(f.calls.filter(x=>x.name==='files').length,2);
});

test('file screen offers only the other route and waits for explicit listing',()=>{
 const f=fixture({route:'files'});
 f.ui.update(state({route:'files'}));
 assert.ok(f.key('route-docs'));assert.ok(!f.key('route-files'));
 assert.equal(f.key('list').textContent,'Показать папку');assert.deepEqual(f.calls,[]);
});
