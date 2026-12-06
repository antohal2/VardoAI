import fs from 'node:fs';
import vm from 'node:vm';
import {load as domFixture} from './stage3-task-ui-fixture.mjs';
export const ids={document:'10000000-0000-4000-8000-000000000001',version:'10000000-0000-4000-8000-000000000002',draft:'10000000-0000-4000-8000-000000000003',run:'10000000-0000-4000-8000-000000000004',artifact:'10000000-0000-4000-8000-000000000005',source:'10000000-0000-4000-8000-000000000006',next:'10000000-0000-4000-8000-000000000007'};
export const project='/synthetic/docs-A';
export const version=(patch={})=>({id:ids.version,documentId:ids.document,projectId:project,ordinal:1,parentVersionId:null,creatorRunId:ids.run,artifactId:ids.artifact,rootId:project,relativePath:'version-1.md',path:project+'/version-1.md',sha256:'a'.repeat(64),created:1,...patch});
export const documentRow=(patch={})=>({id:ids.document,projectId:project,title:'Synthetic.md',source:{rootId:project,path:'original.md',revision:'b'.repeat(64),sourceId:ids.source},lineage:[],headVersionId:ids.version,available:true,versions:[version()],drafts:[],...patch});
export const state=(patch={})=>({folder:project,artifactEpochs:{contextEpoch:1,capabilityEpoch:1},project:{roots:[{folder:project,enabled:1}],sources:[{id:ids.source,root:project,file:'original.md',enabled:1}]},stage4Documents:[documentRow()],...patch});
export function fixture(snapshot=state(),options={}){
 const {document}=domFixture(),window={};vm.runInNewContext(fs.readFileSync(new URL('../desktop/stage4-doc-ui.js',import.meta.url),'utf8'),{window,console,structuredClone,Date,JSON,WeakMap,Promise});
 const container=document.createElement('main');document.body.append(container);let current=snapshot,getState=async()=>current;const calls=[];let draft=null;
 const handlers={
  docs:async(p,r)=>{const d=documentRow({drafts:draft?[draft]:[]});if(r.operation==='list')return {ok:true,documents:[d]};if(r.operation==='metadata')return {ok:true,document:d};if(r.operation==='open')return {ok:true,document:d,version:version({id:r.versionId}),text:'# ORIGINAL\n<img src=x onerror=never()>\n[link](javascript:never())',epochs:current.artifactEpochs};if(r.operation==='draft'){draft={id:r.draftId??ids.draft,documentId:r.documentId,projectId:p,revision:r.revision+1,baseVersionId:r.baseVersionId,text:r.text,state:'editing',updated:1};return {ok:true,draft};}if(r.operation==='drafts')return {ok:true,drafts:draft?[draft]:[]};if(r.operation==='compare')return {ok:true,draft,currentText:'CURRENT',currentVersion:version({id:ids.next,ordinal:2}),baseVersion:version(),different:true,epochs:current.artifactEpochs};if(r.operation==='save')return {ok:true,document:documentRow({headVersionId:ids.next,versions:[version(),version({id:ids.next,ordinal:2})]}),version:version({id:ids.next,ordinal:2}),epochs:current.artifactEpochs};if(r.operation==='import')return {ok:true,document:d,version:version()};throw Error('Unhandled doc request '+r.operation);},
  files:async(p,r)=>r.operation==='list'||r.operation.startsWith('search')?{ok:true,items:[{name:'original.md',type:'file'},{name:'nested',type:'directory'},{name:'unsafe.md',type:'symlink'}],warnings:[],truncated:false,completeness:'complete',continuation:null}:{ok:true,path:p+'/'+r.path,text:'<script>never()</script>',sha256:'b'.repeat(64),revision:'b'.repeat(64),completeness:'complete',fileIdentity:'1:2',identity:'1:2:26:1:0:1:0',epochs:current.artifactEpochs}
 };
 const helpers={route:options.route,api:{stage4Docs:async(p,r)=>{calls.push({name:'docs',project:p,request:structuredClone(r)});return handlers.docs(p,r);}},files:async(p,r)=>{calls.push({name:'files',project:p,request:structuredClone(r)});return handlers.files(p,r);},getState:()=>getState(),navigate:target=>{calls.push({name:'navigate',target:structuredClone(target)});if(['files','docs'].includes(target.route))ui.update({...current,route:target.route});}};
 const ui=window.Stage4Docs.mount(container,snapshot,helpers),key=name=>container.querySelectorAll('[data-doc-key]').find(x=>x.getAttribute('data-doc-key')===name);
 const click=async name=>{const el=key(name);if(!el)throw Error('No control '+name);if(!el.disabled)return el.onclick?.();};
 const input=async(name,value)=>{const el=key(name);if(!el)throw Error('No input '+name);if(el.disabled)return;el.value=value;return el.oninput?.();};
 return {window,container,ui,calls,handlers,helpers,key,click,input,text:()=>container.textContent,setState:s=>current=s,setRead:f=>getState=f,get draft(){return draft}};
}
export const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
export const tick=()=>new Promise(r=>setImmediate(r));
export async function openFixture(f){await f.click('document-'+ids.document);await f.click('version-'+ids.version);}
