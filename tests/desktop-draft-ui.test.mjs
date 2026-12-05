import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import vm from 'node:vm';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{createDraftSession}=require('../desktop/draft-session.cjs'),summary=require('../desktop/result-summary.js');
const source=fs.readFileSync(new URL('../desktop/ui.js',import.meta.url),'utf8');
class Element{
 constructor(){this.value='';this.checked=false;this.children=[];this.dataset={};this.textContent='';this.disabled=false;this.hidden=false;this.open=false;this.id=''}
 replaceChildren(...nodes){this.children=nodes;if(nodes[0]?.value!==undefined)this.value=nodes[0].value}
 append(...nodes){for(const node of nodes)node.parentElement=this;this.children.push(...nodes)}querySelectorAll(){return []}focus(){this.focused=true}scrollIntoView(){this.scrolled=true}
 after(node){this.sibling=node;node.anchor=this}remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(n=>n!==this);if(this.anchor?.sibling===this)this.anchor.sibling=null}
 setAttribute(name,value){this[name]=value}
 setSelectionRange(start,end,direction){this.selectionStart=start;this.selectionEnd=end;this.selectionDirection=direction}
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}}
async function renderer(compact=false){
 const drafts=createDraftSession(),elements=new Map(),listeners=new Map();const get=id=>{if(!elements.has(id)){const e=new Element();e.id=id;elements.set(id,e)}return elements.get(id)};
 const state={folder:'/a',projects:['/a','/b'],project:{roots:[{folder:'/a',enabled:true}],sources:[{root:'/a',file:'brief.txt',enabled:true}]},queue:{limit:1,running:0,jobs:[]},policy:{rules:[]},runs:[],dialogRuns:[],dialogState:{activeDialogId:'d',defaultConnectionId:'lm',dialogs:[{id:'d',connectionId:'lm'}],connections:[{connectionId:'lm',model:'test',origin:'http://127.0.0.1:1234'}]}};
 const snapshot=()=>structuredClone({...state,draft:drafts.read(state.folder,state.dialogState.activeDialogId)});
 let fetch=async()=>snapshot(),write=async(project,dialog,r)=>drafts.update(project,dialog,JSON.parse(JSON.stringify(r)));let changed,composerFocus;const sent=[];
 const api=new Proxy({state:()=>fetch(),models:async()=>[],draftUpdate:(...a)=>write(...a),changed:fn=>{changed=fn},onComposerFocus:fn=>{composerFocus=fn},panel:async()=>sent.push(['panel']),focusRun:async(...a)=>sent.push(['navigation',...a]),backgroundReview:async(...a)=>sent.push(['review',...a]),send:async request=>sent.push(request)},{get:(target,k)=>target[k]??(async()=>{})});
 const context=vm.createContext({window:{vardo:api,vardoResultView:summary,scheduleEditor:{render:()=>{}}},document:{addEventListener:(type,fn)=>{if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn)},getElementById:get,createElement:()=>new Element(),createTextNode:text=>({textContent:text}),querySelector:()=>new Element()},location:{hash:compact?'#panel':''},Option:class extends Element{constructor(text,value){super();this.textContent=text;this.value=value}},console});
 vm.runInContext(source,context);await tick();return {get,drafts,state,snapshot,sent,changed,event:(type,id)=>{for(const fn of listeners.get(type)??[])fn({target:get(id)})},composerFocus:()=>composerFocus(),run:expression=>vm.runInContext(expression,context),setFetch:fn=>{fetch=fn},setWrite:fn=>{write=fn}};
}
test('first-run setup offers one next action without empty dialog navigation',async()=>{
 const ui=await renderer();ui.state.dialogState={activeDialogId:null,defaultConnectionId:null,dialogs:[],connections:[]};await ui.run('draw()');
 assert.equal(ui.get('dialogNavigation').hidden,true);assert.equal(ui.get('setupNext').textContent,'Подключить модель');assert.equal(ui.get('setupNotice').hidden,false);
});
test('renderer ignores a delayed obsolete state response after a newer project render',async()=>{
 const ui=await renderer(),old=deferred(),latest=deferred();let count=0;ui.setFetch(()=>++count===1?old.promise:latest.promise);
 const a=ui.run('draw()'),b=ui.run('draw()');const next=ui.snapshot();next.folder='/b';next.draft={...next.draft,prompt:'project B'};latest.resolve(next);await b;
 const stale=ui.snapshot();stale.draft.prompt='obsolete A';old.resolve(stale);await a;
 assert.equal(ui.get('projects').value,'/b');assert.equal(ui.get('prompt').value,'project B');
});
test('a state redraw cannot erase typing while its draft save is still in flight',async()=>{
 const ui=await renderer(),held=deferred();ui.setWrite(()=>held.promise);
 ui.get('prompt').value='typing, not sent';ui.get('prompt').oninput();await ui.run('draw()');assert.equal(ui.get('prompt').value,'typing, not sent');
 const updated=ui.drafts.update('/a','d',{revision:0,patch:{prompt:'typing, not sent'}});held.resolve(updated);await tick();await tick();
 assert.equal(ui.get('prompt').value,'typing, not sent');assert.equal(ui.drafts.read('/a','d').prompt,'typing, not sent');assert.equal(ui.sent.length,0);
});
test('cross-window draft conflict retains local input and requires explicit resolution',async()=>{
 const ui=await renderer();ui.drafts.update('/a','d',{revision:0,patch:{prompt:'other window'}});
 ui.get('prompt').value='my unsent text';ui.get('prompt').oninput();await tick();await tick();
 assert.equal(ui.get('prompt').value,'my unsent text');assert.equal(ui.drafts.read('/a','d').prompt,'other window');assert.equal(ui.get('draftConflict').hidden,false);assert.equal(ui.get('send').disabled,true);
 await ui.get('keepDraft').onclick();assert.equal(ui.drafts.read('/a','d').prompt,'my unsent text');assert.equal(ui.get('draftConflict').hidden,true);assert.equal(ui.sent.length,0);
});
test('project changes clear the displayed draft and restoring the project restores only its own text',async()=>{
 const ui=await renderer();ui.get('prompt').value='A only';ui.get('prompt').oninput();await tick();await tick();
 ui.state.folder='/b';await ui.run('draw()');assert.equal(ui.get('prompt').value,'');
 ui.get('prompt').value='B only';ui.get('prompt').oninput();await tick();await tick();ui.state.folder='/a';await ui.run('draw()');assert.equal(ui.get('prompt').value,'A only');assert.equal(ui.sent.length,0);
});
const waiting=id=>({id,prompt:'Сводка '+id,status:'Ожидает подтверждения',waitingApproval:{id:'cp-'+id,digest:'digest-'+id,state:'waiting_approval',tool:'files_read',resource:'/a/source.txt'}});
test('compact decision card beats execution, deduplicates history and navigates exact checkpoint without review',async()=>{
 const ui=await renderer(true);ui.get('prompt').value='Сохранить этот черновик';ui.get('prompt').oninput();await tick();await tick();
 const a={id:'a',prompt:'Обычное поручение',status:'Выполняется'},b=waiting('b');ui.state.runs=[a,b];ui.state.dialogRuns=[a,b];ui.state.queue.jobs=[{id:'a',state:'running'}];
 await ui.run('draw()');assert.equal(ui.get('activeTask').dataset.runId,'b');assert.equal(ui.get('activeTask').dataset.checkpointId,'cp-b');assert.equal(ui.get('openTask').textContent,'Посмотреть запрос');assert.equal(ui.get('runs').children.some(r=>r.dataset.runId==='b'),false);assert.equal(ui.get('setupNotice').hidden,true);assert.match(ui.get('composerHint').textContent,/нового поручения/);
 a.status='Завершено';ui.state.queue.jobs=[];await ui.run('draw()');assert.equal(ui.get('activeTask').dataset.runId,'b');
 await ui.get('openTask').onclick();assert.deepEqual(ui.sent,[['navigation','b','cp-b']]);assert.equal(ui.drafts.read('/a','d').prompt,'Сохранить этот черновик');assert.equal(ui.get('prompt').focused,undefined);
});
test('two pending requests are selectable by title and reason, expired selection falls back and project switch clears it',async()=>{
 const ui=await renderer(true);ui.state.runs=[waiting('b'),waiting('c')];await ui.run('draw()');assert.equal(ui.get('pendingChoice').hidden,false);assert.equal(ui.get('pendingCount').textContent,'Ждут решения: 2');assert.match(ui.get('pendingSelect').children[1].textContent,/Сводка c.*source.txt/);
 ui.get('pendingSelect').value='c';await ui.get('pendingSelect').onchange();assert.equal(ui.get('activeTask').dataset.runId,'c');ui.state.runs[1].waitingApproval=null;await ui.run('draw()');assert.equal(ui.get('activeTask').dataset.runId,'b');ui.state.folder='/b';ui.state.runs=[];ui.state.dialogRuns=[];await ui.run('draw()');assert.equal(ui.get('activeTask').hidden,true);assert.equal(ui.get('pendingChoice').hidden,true);
});
test('main navigation shows exact request and current expired outcome with no native consent until separate action',async()=>{
 const ui=await renderer(),b=waiting('b');ui.state.runs=[b];ui.state.backgroundOpen={runId:'b',checkpointId:'cp-b',navigation:1};ui.state.backgroundRequest={id:'cp-b',runId:'b',state:'waiting_approval',digest:'digest-b',preview:{tool:'files_read',resource:'/a/source.txt'}};
 await ui.run('draw()');assert.equal(ui.get('requestView').hidden,false);assert.equal(ui.get('requestView').dataset.runId,'b');assert.equal(ui.get('requestView').dataset.checkpointId,'cp-b');assert.match(ui.get('requestReason').textContent,/прочитать source.txt/);assert.deepEqual(ui.sent,[]);
 ui.state.backgroundRequest.state='invalidated';ui.state.backgroundRequest.reason='DEADLINE_EXPIRED';b.waitingApproval=null;await ui.run('draw()');assert.equal(ui.get('requestDecision').hidden,true);assert.match(ui.get('requestStatus').textContent,/Срок запроса истёк/);assert.match(ui.get('inspectorStatus').textContent,/Срок запроса истёк/);assert.deepEqual(ui.sent,[]);
});
for(const compact of [false,true])test('completion refusal focuses once, never on redraw ('+compact+')',async()=>{
 const ui=await renderer(compact);ui.get('settingsDrawer').hidden=true;
 ui.run("document.body={tagName:'BODY'};document.activeElement=document.body;document.hasFocus=()=>true;window.vardo.claimComposerReturn=async()=>true");
 await ui.run("returnComposer({composerReturn:'one'}, {context:JSON.stringify(draftContext()),intent:composerIntent})");
 assert.equal(ui.get('prompt').focused,true);ui.get('prompt').focused=false;await ui.run('draw()');assert.equal(ui.get('prompt').focused,false);
});
for(const changed of ['intent','settings','control','context','inactive','claim'])test('completion refusal leaves '+changed+' untouched',async()=>{
 const ui=await renderer();ui.get('settingsDrawer').hidden=true;
 ui.run("document.body={tagName:'BODY'};document.activeElement=document.body;document.hasFocus=()=>true;window.vardo.claimComposerReturn=async()=>true;globalThis.ticket={context:JSON.stringify(draftContext()),intent:composerIntent}");
 if(changed==='intent')ui.run('composerIntent++');if(changed==='settings')ui.get('settingsDrawer').hidden=false;
 if(changed==='control')ui.run("document.activeElement={id:'file'}");if(changed==='context')ui.run("state.folder='/b'");
 if(changed==='inactive')ui.run('document.hasFocus=()=>false');if(changed==='claim')ui.run('window.vardo.claimComposerReturn=async()=>false');
 await ui.run("returnComposer({composerReturn:'one'},ticket)");assert.notEqual(ui.get('prompt').focused,true);
});

// B052: renderer-only navigation; a consent operation must remain separate.
test('B052 exact navigation automatically exposes a contextual Inspector outside the main card',async()=>{
 const ui=await renderer(),b=waiting('b');ui.state.runs=[b];ui.state.dialogRuns=[b];ui.state.backgroundOpen={runId:'b',checkpointId:'cp-b',navigation:1};ui.state.backgroundRequest={id:'cp-b',runId:'b',state:'waiting_approval',preview:b.waitingApproval};
 await ui.run('draw()');assert.equal(ui.get('taskInspector').hidden,false);assert.equal(ui.get('taskInspector').dataset.runId,'b');assert.equal(ui.get('taskInspector').dataset.checkpointId,'cp-b');assert.match(ui.get('inspectorRunId').textContent,/b/);assert.match(ui.get('inspectorReason').textContent,/source.txt/);assert.equal(ui.get('returnToDraft').hidden,false);assert.deepEqual(ui.sent,[]);
 const html=fs.readFileSync(new URL('../desktop/index.html',import.meta.url),'utf8');assert.match(html,/<main id="mainCard"/);assert.match(html,/<\/main>\s*<aside id="taskInspector"/);
 await ui.get('returnToDraft').onclick();assert.deepEqual(ui.sent,[['panel']]);
});
test('B052 stale or mismatched checkpoints cannot show another request in Inspector or decision card',async()=>{
 const ui=await renderer();ui.state.runs=[waiting('b')];ui.state.backgroundOpen={runId:'b',checkpointId:'cp-b',navigation:1};ui.state.backgroundRequest={id:'cp-c',runId:'b',state:'waiting_approval',preview:{tool:'files_read',resource:'/wrong/secret.txt'}};
 await ui.run('draw()');assert.equal(ui.get('taskInspector').hidden,false);assert.match(ui.get('inspectorStatus').textContent,/недоступ|больше не|измен/i);assert.equal(ui.get('inspectorReason').textContent.includes('secret.txt'),false);assert.equal(ui.get('requestView').hidden,true);
 ui.state.backgroundOpen=null;await ui.run('draw()');assert.equal(ui.get('taskInspector').hidden,true);assert.equal(ui.get('taskInspector').dataset.runId,undefined);assert.equal(ui.get('inspectorReason').textContent,'');
});
test('B052 compact navigation captures exact draft selection before flush and restores it on return without sending',async()=>{
 const ui=await renderer(true);ui.get('prompt').value='Мой исходный черновик';ui.get('prompt').oninput();await tick();await tick();ui.state.runs=[waiting('b')];await ui.run('draw()');
 ui.get('prompt').setSelectionRange(4,12,'backward');ui.event('select','prompt');assert.equal(ui.run('draftBookmark.start'),4);await ui.get('openTask').onclick();ui.get('prompt').setSelectionRange(0,0,'none');await ui.composerFocus();
 assert.equal(ui.get('prompt').value,'Мой исходный черновик');assert.equal(ui.get('prompt').selectionStart,4);assert.equal(ui.get('prompt').selectionEnd,12);assert.equal(ui.get('prompt').selectionDirection,'backward');assert.equal(ui.get('prompt').focused,true);assert.deepEqual(ui.sent,[['navigation','b','cp-b']]);assert.equal(ui.get('taskInspector').hidden,true);
});
test('B052 return does not restore an obsolete selection over another project or edited draft',async()=>{
 const ui=await renderer(true);ui.get('prompt').value='Original';ui.get('prompt').oninput();await tick();await tick();ui.state.runs=[waiting('b')];await ui.run('draw()');ui.get('prompt').setSelectionRange(2,5,'forward');await ui.get('openTask').onclick();
 ui.state.folder='/b';await ui.run('draw()');ui.get('prompt').setSelectionRange(0,0,'none');await ui.composerFocus();assert.equal(ui.get('prompt').value,'');assert.equal(ui.get('prompt').selectionStart,0);assert.equal(ui.get('prompt').selectionEnd,0);
});

for(const nextRun of ['a','b'])test('B053 in-flight file waits for newer selection state: '+nextRun,async()=>{
 const ui=await renderer(),a={id:'a',prompt:'Earlier',status:'Завершено'},b={id:'b',prompt:'Later',status:'Завершено'};
 ui.state.runs=[b,a];ui.state.dialogRuns=[b,a];ui.state.backgroundOpen={projectId:'/a',runId:'a'};ui.state.artifactEpochs={context:1};await ui.run('draw()');
 const old=deferred(),latest=deferred();let count=0;
 ui.setFetch(()=>++count===1?old.promise:latest.promise);
 ui.run("window.vardo.artifact=async()=>({ok:true,artifact:{projectId:'/a'},epochs:{context:1},text:'exact A'})");
 const open=ui.run("artifactCall({operation:'open',runId:'a',artifactId:'x'},()=>state.backgroundOpen.runId==='a')");await tick();assert.equal(count,1);
 const newer=ui.run('draw()');assert.equal(count,2);old.resolve(ui.snapshot());await tick();
 assert.equal(ui.get('artifactViewer').hidden,true,'superseded draw must not publish the older file');
 ui.state.backgroundOpen.runId=nextRun;latest.resolve(ui.snapshot());await Promise.all([newer,open]);
 assert.equal(ui.get('artifactViewer').hidden,nextRun!=='a');
 assert.equal(ui.get('artifactText').textContent,nextRun==='a'?'exact A':'');
 if(nextRun==='a'){
  ui.setFetch(async()=>ui.snapshot());ui.state.backgroundOpen.runId='b';await ui.run('draw()');
  assert.equal(ui.get('artifactViewer').hidden,true);assert.equal(ui.get('artifactText').textContent,'');
 }
});

test('B053 ignores a duplicate pending click and a retained button from an older Inspector',async()=>{
 const ui=await renderer(),sha256='a'.repeat(64),path='/a/result.md',a={id:'a',folder:'/a',prompt:'Earlier',status:'Завершено',
  artifacts:[{id:'one',kind:'Artifact',creatorRunId:'a',projectId:'/a',path,format:'md',sha256}],
  technicalEvidence:[{kind:'Receipt',outcome:'succeeded',runId:'a',projectId:'/a',detail:{path,sha256}}]};
 ui.state.runs=[a,{id:'b',prompt:'No file',status:'Завершено'}];ui.state.backgroundOpen={projectId:'/a',runId:'a'};await ui.run('draw()');
 const button=ui.get('inspectorReason').sibling.children[0].children[1];
 ui.run('globalThis.opens=[];window.vardo.artifact=req=>{opens.push(req);return new Promise(resolve=>globalThis.finishOpen=resolve)}');
 const pending=button.onclick();await button.onclick();assert.equal(ui.run('opens.length'),1);assert.equal(button.disabled,true);
 ui.state.backgroundOpen.runId='b';await ui.run('draw()');await button.onclick();assert.equal(ui.run('opens.length'),1);
 ui.run("finishOpen({ok:true,artifact:{projectId:'/a'},text:'not selected'})");await pending;
 assert.equal(ui.get('artifactViewer').hidden,true);assert.equal(ui.get('artifactText').textContent,'');
});

async function b054Visit(memoryLineage=[]){
 const ui=await renderer(),artifact={kind:'Artifact',id:'file-a',creatorRunId:'a',projectId:'/a',path:'/a/report.md',format:'md',identity:'1:2',sha256:'a'.repeat(64),memoryLineage};
 const a={id:'a',folder:'/a',prompt:'A',status:'Завершено',artifacts:[artifact]},b={id:'b',folder:'/a',prompt:'B',waitingApproval:{id:'cp',state:'waiting_approval'}};
 ui.state.runs=[b,a];ui.state.artifactEpochs={contextEpoch:4,capabilityEpoch:5};ui.state.backgroundOpen={projectId:'/a',runId:'a'};
 ui.run('globalThis.navigate=null;window.vardo.focusRun=async(...a)=>navigate(...a)');
 const navigate=(runId,checkpointId)=>{ui.sent.push(['navigation',runId,checkpointId]);ui.state.backgroundOpen={projectId:'/a',runId,...(checkpointId?{checkpointId}:{})}};
 ui.run('globalThis.setNavigate=fn=>navigate=fn')(navigate);await ui.run('draw()');
 ui.run('globalThis.testOpen=artifact=>publishArtifact({project:"/a",runId:"a",artifact,title:"A",current:()=>state.backgroundOpen.runId==="a"},"authorized A")')(artifact);
 ui.get('artifactViewer').scrollTop=254;ui.get('artifactText').scrollTop=127;
 await ui.get('otherPending').children[0].children.find(el=>el.textContent==='Перейти к поручению').onclick();assert.equal(ui.get('artifactText').textContent,'');
 assert.deepEqual(ui.sent,[['navigation','b','cp']]);return {ui,a};
}
test('B054 rejected state refresh cannot use the old selection to navigate',async()=>{
 const {ui}=await b054Visit();ui.setFetch(async()=>{throw Error('offline state')});
 await ui.get('resultReturnButton').onclick();assert.deepEqual(ui.sent,[['navigation','b','cp']]);assert.equal(ui.get('artifactText').textContent,'');assert.match(ui.get('msg').textContent,/доступ/i);
});
test('B054 new settings intent supersedes a delayed return',async()=>{
 const {ui}=await b054Visit(),held=deferred();ui.setFetch(()=>held.promise);
 const returning=ui.get('resultReturnButton').onclick();ui.run('openSettings()');held.resolve(ui.snapshot());await returning;
 assert.deepEqual(ui.sent,[['navigation','b','cp']]);assert.equal(ui.get('settingsDrawer').hidden,false);assert.equal(ui.get('artifactText').textContent,'');
});
test('B054 return restores both viewer scroll containers',async()=>{
 const {ui}=await b054Visit();ui.get('artifactViewer').scrollTop=0;ui.get('artifactText').scrollTop=0;
 await ui.get('resultReturnButton').onclick();assert.equal(ui.get('artifactViewer').scrollTop,254);assert.equal(ui.get('artifactText').scrollTop,127);
});
test('B054 restored text clears if the exact Core artifact goes missing without an epoch change',async()=>{
 const {ui,a}=await b054Visit();await ui.get('resultReturnButton').onclick();assert.equal(ui.get('artifactText').textContent,'authorized A');
 a.artifacts=[];await ui.run('draw()');assert.equal(ui.get('artifactText').textContent,'');assert.equal(ui.get('artifactViewer').hidden,true);
});

test('UI v0.9 refuses cached text when the result depends on memory authorization',async()=>{
 const {ui}=await b054Visit([{id:'memory',revision:1}]);let writes=[];const text=ui.get('artifactText');
 Object.defineProperty(text,'textContent',{get:()=>writes.at(-1)??'',set:value=>writes.push(value)});
 await ui.get('resultReturnButton').onclick();assert.ok(!writes.some(Boolean));assert.equal(ui.get('artifactViewer').hidden,true);
});
