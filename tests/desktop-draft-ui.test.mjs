import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import vm from 'node:vm';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{createDraftSession}=require('../desktop/draft-session.cjs'),summary=require('../desktop/result-summary.js');
const source=fs.readFileSync(new URL('../desktop/ui.js',import.meta.url),'utf8');
class Element{
 constructor(){this.value='';this.checked=false;this.children=[];this.dataset={};this.textContent='';this.disabled=false;this.hidden=false;this.open=false;this.id=''}
 replaceChildren(...nodes){this.children=nodes;if(nodes[0]?.value!==undefined)this.value=nodes[0].value}
 append(...nodes){this.children.push(...nodes)}querySelectorAll(){return []}
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}}
async function renderer(){
 const drafts=createDraftSession(),elements=new Map();const get=id=>{if(!elements.has(id)){const e=new Element();e.id=id;elements.set(id,e)}return elements.get(id)};
 const state={folder:'/a',projects:['/a','/b'],project:{roots:[{folder:'/a',enabled:true}],sources:[{root:'/a',file:'brief.txt',enabled:true}]},queue:{limit:1,running:0,jobs:[]},policy:{rules:[]},runs:[],dialogRuns:[],dialogState:{activeDialogId:'d',defaultConnectionId:'lm',dialogs:[{id:'d',connectionId:'lm'}],connections:[{connectionId:'lm',model:'test',origin:'http://127.0.0.1:1234'}]}};
 const snapshot=()=>structuredClone({...state,draft:drafts.read(state.folder,state.dialogState.activeDialogId)});
 let fetch=async()=>snapshot(),write=async(project,dialog,r)=>drafts.update(project,dialog,JSON.parse(JSON.stringify(r)));let changed;const sent=[];
 const api=new Proxy({state:()=>fetch(),models:async()=>[],draftUpdate:(...a)=>write(...a),changed:fn=>{changed=fn},send:async request=>sent.push(request)},{get:(target,k)=>target[k]??(async()=>{})});
 const context=vm.createContext({window:{vardo:api,vardoResultView:summary,scheduleEditor:{render:()=>{}}},document:{getElementById:get,createElement:()=>new Element(),createTextNode:text=>({textContent:text}),querySelector:()=>new Element()},location:{hash:''},Option:class extends Element{constructor(text,value){super();this.textContent=text;this.value=value}},console});
 vm.runInContext(source,context);await tick();return {get,drafts,state,snapshot,sent,changed,run:expression=>vm.runInContext(expression,context),setFetch:fn=>{fetch=fn},setWrite:fn=>{write=fn}};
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
