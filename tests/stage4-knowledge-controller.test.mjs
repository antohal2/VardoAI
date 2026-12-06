// Node-only controller check. The small DOM double does not establish layout,
// accessibility, Chromium/GUI or packaged acceptance. No browser is started.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const script=fs.readFileSync(new URL('../desktop/stage4-knowledge.js',import.meta.url),'utf8');
class Element{
 constructor(tag,doc){this.tagName=tag;this.ownerDocument=doc;this.children=[];this.attributes={};this.dataset={};this.value='';this._text='';this.disabled=false}
 set textContent(value){this._text=String(value);this.children=[]}get textContent(){return this._text+this.children.map(c=>c.textContent).join('')}
 append(...nodes){this.children.push(...nodes)}replaceChildren(...nodes){this.children=nodes;this._text=''}
 setAttribute(key,value){this.attributes[key]=String(value)}getAttribute(key){return this.attributes[key]??null}
 querySelectorAll(selector){const match=e=>selector.split(',').some(s=>s==='[data-knowledge-action="attach"]'?e.dataset.knowledgeAction==='attach':s==='input:checked'?e.tagName==='input'&&e.checked:s.startsWith('.')?e.className===s.slice(1):e.tagName===s);const result=[];for(const child of this.children){if(match(child))result.push(child);result.push(...child.querySelectorAll(selector))}return result}
}
function controller(knowledge){
 const doc={createElement(tag){return new Element(tag,doc)},createTextNode(text){const node=new Element('#text',doc);node.textContent=text;return node}},container=doc.createElement('main'),module={exports:{}};
 vm.runInNewContext(script,{module},{filename:'stage4-knowledge.js',timeout:1000});const api=module.exports;
 const state={folder:'/synthetic/A',epochs:{contextEpoch:1,capabilityEpoch:1},core:{available:true},project:{roots:[],sources:[]},dialogState:{activeDialogId:'synthetic-dialog'}};
 const view=api.mount(container,state,{api:{knowledge},refresh:async()=>{}}),label=name=>container.querySelectorAll('select,input,div,section').find(e=>e.getAttribute('aria-label')===name);
 const settled=async()=>{for(let i=0;i<50&&label('Знания · локальный индекс').getAttribute('aria-busy')==='true';i++)await new Promise(setImmediate);assert.equal(label('Знания · локальный индекс').getAttribute('aria-busy'),'false')};
 const submit=()=>container.querySelectorAll('form')[0].onsubmit({preventDefault(){}});
 return {container,view,state,label,settled,submit};
}
const clone=value=>JSON.parse(JSON.stringify(value));
test('S13 controller mount/update/mode navigation never searches, indexes, reads, loads models or runs AI',async()=>{
 const calls=[],ui=controller(async request=>{calls.push(clone(request));return request.operation==='list'?{collections:[]}:{attachments:[]}});await ui.settled();assert.deepEqual(calls.map(r=>r.operation),['list','draft']);
 const mode=ui.label('Режим поиска знаний');assert.equal(mode.value,'lexical');mode.value='semantic';mode.onchange();ui.view.update(ui.state);await ui.settled();assert.deepEqual(calls.map(r=>r.operation),['list','draft']);
 ui.state.epochs.contextEpoch++;ui.view.update(ui.state);await ui.settled();assert.deepEqual(calls.map(r=>r.operation),['list','draft','list','draft']);ui.view.destroy();
});
test('S13 controller explicit semantic payload; unavailable differs from no matches and never retries lexical',async()=>{
 const calls=[],ui=controller(async request=>{calls.push(clone(request));if(request.operation==='search')return {mode:'semantic',status:'unavailable',diagnostics:[{reason:'CORPUS_TOO_SMALL'}],items:[]};return request.operation==='list'?{collections:[]}:{attachments:[]}});await ui.settled();
 const mode=ui.label('Режим поиска знаний');mode.value='semantic';mode.onchange();ui.label('Локальный поиск по знаниям').value='physician';ui.submit();await ui.settled();assert.deepEqual(calls.at(-1),{operation:'search',collectionId:null,query:'physician',limit:30,mode:'semantic'});assert.equal(calls.filter(r=>r.operation==='search').length,1);assert.match(ui.container.textContent,/CORPUS_TOO_SMALL/);assert.match(ui.label('Результаты поиска').textContent,/Поиск LSI не выполнен/);assert.doesNotMatch(ui.label('Результаты поиска').textContent,/Совпадений нет/);ui.view.destroy();
});
test('S13 controller hides racing semantic response on project change; no automatic replacement search',async()=>{
 const calls=[];let resume;const gate=new Promise(resolve=>{resume=resolve}),ui=controller(async request=>{calls.push(clone(request));if(request.operation==='search'){await gate;return {status:'ready',items:[{projectId:'/synthetic/A',text:'SYNTHETIC_OLD_TEXT',path:'old.md',version:'a'.repeat(64),location:{line:1},match:{kind:'semantic',score:0.9,tokenOverlap:0}}]}}return request.operation==='list'?{collections:[]}:{attachments:[]}});await ui.settled();
 ui.label('Режим поиска знаний').value='semantic';ui.label('Локальный поиск по знаниям').value='physician';ui.submit();ui.state.folder='/synthetic/B';ui.state.epochs.contextEpoch++;ui.view.update(ui.state);resume();await ui.settled();assert.doesNotMatch(ui.container.textContent,/SYNTHETIC_OLD_TEXT/);assert.equal(calls.filter(r=>r.operation==='search').length,1);
 ui.state.core.available=false;ui.view.update(ui.state);assert.equal(ui.label('Режим поиска знаний').disabled,true);assert.doesNotMatch(ui.container.textContent,/SYNTHETIC_OLD_TEXT/);ui.view.destroy();
});

test('same filename in two granted roots has distinguishable labels and exact source IDs',async()=>{
 const ui=controller(async r=>r.operation==='list'?{collections:[]}:{attachments:[]});await ui.settled();const roots=['/synthetic/A','/synthetic/B','/synthetic/revoked'];ui.state.project={roots:roots.map((folder,i)=>({folder,enabled:i!==2})),sources:roots.map((root,i)=>({root,id:'source'+i,file:'same.md',enabled:true}))};ui.state.epochs.capabilityEpoch++;ui.view.update(ui.state);await ui.settled();const fields=()=>ui.container.querySelectorAll('fieldset')[0].querySelectorAll('label').map(n=>[n.textContent,n.querySelectorAll('input')[0].value]);assert.deepEqual(fields(),[['/synthetic/A/same.md','source0'],['/synthetic/B/same.md','source1']]);ui.state.project.roots[0].enabled=false;ui.state.epochs.capabilityEpoch++;ui.view.update(ui.state);await ui.settled();assert.deepEqual(fields(),[['same.md','source1']]);ui.view.destroy();
});
