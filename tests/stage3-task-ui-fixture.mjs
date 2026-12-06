import fs from 'node:fs';
import vm from 'node:vm';

// Synthetic renderer boundary, deliberately no Electron/provider/native prompts.
class Element {
  constructor(tag, document) {this.tagName=tag.toUpperCase();this.ownerDocument=document;this.children=[];this.attributes={};this.dataset={};this.value='';this.disabled=false;this.checked=false;this._text='';}
  set textContent(value) {this._text=String(value);this.children=[];}
  get textContent() {return this._text+this.children.map(n=>n.textContent).join('');}
  append(...nodes) {for(const node of nodes){node.parentElement=this;this.children.push(node);}}
  replaceChildren(...nodes) {this._text='';this.children=[];this.append(...nodes);}
  setAttribute(name,value) {this.attributes[name]=String(value);if(name.startsWith('data-'))this.dataset[name.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=String(value);}
  getAttribute(name) {return this.attributes[name]??null;}
  focus() {this.ownerDocument.activeElement=this;}
  contains(node) {return this===node||this.children.some(child=>child.contains(node));}
  querySelectorAll(selector) {const result=[];for(const child of this.children){const a=selector.match(/^([a-z]+)?\[([^=\]]+)(?:="([^"]*)")?\]$/);if(a?(!a[1]||child.tagName.toLowerCase()===a[1])&&child.getAttribute(a[2])!==null&&(a[3]===undefined||child.getAttribute(a[2])===a[3]):child.tagName.toLowerCase()===selector)result.push(child);result.push(...child.querySelectorAll(selector));}return result;}
  querySelector(selector) {return this.querySelectorAll(selector)[0]??null;}
}
export const ids={task:'00000000-0000-4000-8000-000000000001',other:'00000000-0000-4000-8000-000000000002',source:'00000000-0000-4000-8000-000000000003',run:'00000000-0000-4000-8000-000000000004',next:'00000000-0000-4000-8000-000000000005',checkpoint:'00000000-0000-4000-8000-000000000006'};
export const project='/synthetic/task-A';
export const task=(patch={})=>({id:ids.task,projectId:project,revision:1,title:'Синтетическая задача',prompt:'Составить синтетический отчёт',sourceIds:[ids.source],connectionId:'fixture-local',priority:'normal',dueDate:'2026-12-06',boardStatus:'todo',created:1,updated:1,latestRunId:null,executionStatus:null,attempts:[],...patch});
export const attempt=(patch={})=>({runId:ids.run,taskId:ids.task,projectId:project,previousRunId:null,taskRevision:1,created:2,snapshot:{prompt:'Изначальное поручение',sourceIds:[ids.source],route:{connectionId:'fixture-local',origin:'http://127.0.0.1:1234',model:'fixture-model'}},status:'Ошибка',result:'SYNTHETIC_FAILED',checkpoint:null,artifacts:[],events:[],...patch});
export const checkpoint=(patch={})=>({id:ids.checkpoint,runId:ids.run,taskId:ids.task,projectId:project,origin:'task',digest:'a'.repeat(64),state:'waiting_approval',preview:{tool:'files_read',resource:project+'/fixture.txt',sourcePath:'fixture.txt',purpose:'Synthetic input review',sources:[{sourceId:ids.source,rootId:project,path:'fixture.txt',metadata:{dev:'1',ino:'2'}}]},recipient:{connectionId:'fixture-local',origin:'http://127.0.0.1:1234',model:'fixture-model'},deadline:9999999999999,definitionRevision:1,...patch});
export const state=(tasks=[task()])=>({folder:project,projects:[project,'/synthetic/task-B'],project:{roots:[{folder:project,enabled:true}],sources:[{id:ids.source,file:'fixture.txt',root:project,enabled:true}]},dialogState:{defaultConnectionId:'fixture-local',connections:[{connectionId:'fixture-local',model:'fixture-model',origin:'http://127.0.0.1:1234'}]},tasks,runs:[]});
export function load() {
  const document={createElement:tag=>new Element(tag,document)};document.body=document.createElement('body');document.activeElement=document.body;
  const window={};const source=new URL('../desktop/stage3-task-ui.js',import.meta.url);
  if(fs.existsSync(source))vm.runInNewContext(fs.readFileSync(source,'utf8'),{window,console,Date,JSON,structuredClone},{filename:source.pathname});
  return {api:window.stage3Tasks,document};
}
export function fixture(snapshot=state()) {
  const {api,document}=load();if(!api?.create)throw Error('stage3Tasks.create export missing');
  const mount=document.createElement('main');document.body.append(mount);let current=snapshot,read=async()=>structuredClone(current),refreshFn=async()=>undefined;const calls=[];
  const handlers={taskCreate:async()=>{const row=task({id:ids.other,title:'Новая задача'});current={...current,tasks:[...current.tasks,row]};return row;},taskUpdate:async(p,request)=>{const index=current.tasks.findIndex(t=>t.id===request.id);current.tasks[index]={...current.tasks[index],...request.patch,revision:request.revision+1};return current.tasks[index];},taskStart:async()=>({taskId:ids.task,runId:ids.run,reused:false}),taskCancel:async()=>({runId:ids.run,cancelled:true}),taskReview:async()=>({state:'waiting_approval'})};
  const bridge=Object.fromEntries(Object.keys(handlers).map(name=>[name,async(...args)=>{calls.push({name,args:structuredClone(args)});return handlers[name](...args);} ]));
  const ui=api.create({mount,getState:()=>read(),refresh:()=>refreshFn(),navigate:async target=>{calls.push({name:'navigate',target:structuredClone(target)});},api:bridge});
  const key=name=>mount.querySelectorAll('[data-task-key]').find(el=>el.dataset.taskKey===name);
  const click=async name=>{const el=key(name);if(!el)throw Error('Missing button '+name);if(!el.disabled)return el.onclick?.({preventDefault(){}});};
  const change=async(name,value)=>{const el=key(name);if(!el)throw Error('Missing control '+name);el.value=value;return el.onchange?.({target:el});};
  const input=(name,value)=>{const el=key(name);if(!el)throw Error('Missing input '+name);el.value=value;return el.oninput?.({target:el});};
  ui.render(snapshot);
  return {ui,mount,document,calls,handlers,key,click,change,input,text:()=>mount.textContent,setState:s=>{current=s;},getState:()=>current,setRead:fn=>{read=fn;},setRefresh:fn=>{refreshFn=fn;}};
}
export const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
export const tick=()=>new Promise(resolve=>setImmediate(resolve));
