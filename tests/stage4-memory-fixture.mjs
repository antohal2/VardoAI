import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import {Store} from '../desktop/store.cjs';
import {createStage4Memory} from '../desktop/stage4-memory-host.mjs';

// Synthetic directories and real Core SQLite. No browser, GUI, network, secrets
// or personal-file reads. Source reading is an explicit counted fixture hook.
export function fixture(t){
 const directory=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/stage4-memory-'));
 const a=path.join(directory,'A'),b=path.join(directory,'B'),file=path.join(directory,'test.sqlite');fs.mkdirSync(a);fs.mkdirSync(b);fs.writeFileSync(path.join(a,'synthetic.md'),'Only synthetic source');
 let store=new Store(file);store.createProject(a);store.createProject(b);store.select(a);
 const calls={source:0,approval:0};let approve=async()=>true,sourceRevision='fixture-v1',active=true;
 const files={prepareSources:async()=>use=>use()};
 const host=()=>createStage4Memory({store,current:p=>active&&store.state().folder===p,approve:async preview=>{calls.approval++;return approve(preview)},readSource:async()=>{calls.source++;return {text:'Only synthetic source',revision:sourceRevision}},files});
 let service=host();
 t.after(()=>{store.close();fs.rmSync(directory,{recursive:true,force:true})});
 return {a,b,file,calls,get store(){return store},get service(){return service},setApprove:fn=>{approve=fn},setActive:v=>{active=v},setSourceRevision:v=>{sourceRevision=v},reopen(){store.close();store=new Store(file);service=host()},async call(operation,extra={},project=store.state().folder){return service.execute(project,{operation,projectId:project,epochs:{...store.epochs(project)},...extra})},async apply(request,category=null){return this.call('apply',{request,category})}};
}
export const create=(text='Синтетическое утверждение',scope='project',sourceId=null)=>({operation:'create',text,scope,sourceId});
export const candidate=(text,target=null)=>({operation:'candidate',text,sourceId:null,assertion:'inference',targetId:target?.id??null,targetRevision:target?.revision??null});
export const snapshot=f=>({folder:f.store.state().folder,project:f.store.project(f.store.state().folder),artifactEpochs:{...f.store.epochs(f.store.state().folder)},core:{available:true}});
export const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
export const tick=()=>new Promise(r=>setImmediate(r));

class Element{
 constructor(tag,document){this.tagName=tag.toUpperCase();this.ownerDocument=document;this.children=[];this.attributes={};this.dataset={};this._text='';this.value='';this.disabled=false;this.hidden=false;this._selectInitialized=false}
 set textContent(v){this._text=String(v);for(const n of this.children)n.parentElement=null;this.children=[]}
 get textContent(){return this._text+this.children.map(n=>n.textContent).join('')}
 append(...nodes){for(const node of nodes){node.parentElement=this;this.children.push(node);if(this.tagName==='SELECT'&&!this._selectInitialized&&node.tagName==='OPTION'){this.value=node.value;this._selectInitialized=true}}}
 replaceChildren(...nodes){this.textContent='';this._selectInitialized=false;this.append(...nodes)}
 setAttribute(k,v){this.attributes[k]=String(v)}getAttribute(k){return this.attributes[k]??null}
 contains(node){return this===node||this.children.some(c=>c.contains(node))}
 get isConnected(){return this.ownerDocument.body.contains(this)}
 focus(){this.ownerDocument.activeElement=this}
 querySelectorAll(selector){const selectors=selector.split(','),out=[];function matches(n,s){s=s.trim();const attr=s.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);return attr?n.getAttribute(attr[1])!==null&&(attr[2]===undefined||n.getAttribute(attr[1])===attr[2]):n.tagName.toLowerCase()===s}function walk(n){for(const c of n.children){if(selectors.some(s=>matches(c,s)))out.push(c);walk(c)}}walk(this);return out}
 querySelector(s){return this.querySelectorAll(s)[0]??null}
}
export function renderer(){
 const document={createElement:tag=>new Element(tag,document)};document.body=document.createElement('body');document.activeElement=document.body;
 const window={};vm.runInNewContext(fs.readFileSync(new URL('../desktop/stage4-memory.js',import.meta.url),'utf8'),{window,console,JSON,Date,structuredClone});
 const container=document.createElement('main');document.body.append(container);
 return {document,container,mount:(state,helpers)=>window.Stage4Memory.mount(container,state,helpers),api:window.Stage4Memory};
}
export const action=(ui,key)=>ui.container.querySelectorAll('button').find(n=>n.dataset.memoryAction===key);
export const field=(ui,label)=>ui.container.querySelectorAll('input,textarea,select').find(n=>n.getAttribute('aria-label')===label);
export const click=(ui,key)=>{const n=action(ui,key);if(!n)throw Error('Missing '+key);if(!n.disabled)return n.onclick()};
export const load=ui=>ui.container.querySelector('form').onsubmit({preventDefault(){}});
export function bridge(f){const calls=[];return {calls,async memoryHub(r){calls.push(structuredClone(r));try{return {ok:true,result:await f.service.execute(f.store.state().folder,r)}}catch(e){return {ok:false,code:e.code??'MEMORY_HUB_FAILED'}}}}}
