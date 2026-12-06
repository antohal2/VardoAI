import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import {Store} from '../desktop/store.cjs';
import {ModuleInstaller} from '../sdk/install.mjs';
import {Skills} from '../core/skills.mjs';
import {MCPService} from '../core/mcp.mjs';
import {makeInstalledFixture} from './installed-module-fixture.mjs';
import {load} from './stage3-task-ui-fixture.mjs';
import {createStage4Extensions,registerStage4Extensions} from '../desktop/stage4-extensions-host.mjs';

export async function fixture(t){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/stage4-extensions-'))),a=path.join(root,'A'),b=path.join(root,'B'),managedRoot=path.join(root,'Managed'),pkg=path.join(root,'Package'),skillPkg=path.join(root,'Skill');
 fs.mkdirSync(a);fs.mkdirSync(b);fs.mkdirSync(skillPkg);fs.mkdirSync(path.join(skillPkg,'scripts'));fs.mkdirSync(path.join(skillPkg,'references'));
 fs.writeFileSync(path.join(skillPkg,'SKILL.md'),'---\nname: synthetic-review\ndescription: Synthetic inspection and missing dependency\n---\nInstructions are data, not rights.\n');
 fs.writeFileSync(path.join(skillPkg,'references','template.md'),'# Synthetic template\n');
 fs.writeFileSync(path.join(skillPkg,'scripts','diagnostic.sh'),'vardo_synthetic_missing_command_94c13\n');
 const store=new Store(path.join(root,'core.sqlite'));store.createProject(a);store.createProject(b);store.select(a);
 const installer=await ModuleInstaller.open(managedRoot),manifest=await makeInstalledFixture(pkg),executionMarker=path.join(root,'worker-executed.synthetic');
 await fsp.appendFile(path.join(pkg,'worker.mjs'),'\nimport {writeFileSync} from "node:fs";writeFileSync('+JSON.stringify(executionMarker)+',"SYNTHETIC_STARTED");\n');
 const stage=await installer.stageLocal(pkg);await installer.commit({reviewId:stage.reviewId,revision:stage.revision,trust:true});
 let readPermission='allow',trusts=0,approvals=0,policy='ask';const records=[];
 const skills=new Skills(path.join(root,'Skills'),{permission:()=>readPermission}),skill=skills.importLocal(skillPkg);
 const mcp=new MCPService({current:p=>({active:p===store.state().folder,...store.epochs(p)}),policy:p=>({mode:'rules',rules:[{scope:'project',project:p,tool:'mcp_call',resource:'',decision:policy}]}),trust:async()=>{trusts++;return true},approve:async()=>{approvals++;return true},journal:r=>records.push(r)});
 const service=createStage4Extensions({store,installer,managedRoot,skills,mcp});
 t.after(async()=>{await mcp.close();store.close();await fsp.rm(root,{recursive:true,force:true})});
 const handlers={};registerStage4Extensions({bind:(key,handler)=>handlers[key]=handler,selected:p=>{if(p!==store.state().folder)throw Object.assign(Error('STALE_SCOPE'),{code:'STALE_SCOPE'})},service});
 const api={calls:[],async inspect(q){api.calls.push(structuredClone(q));return handlers.extensionsInspect({sender:'synthetic-trusted-main'},structuredClone(q))}};
 return {root,a,b,pkg,managedRoot,executionMarker,store,installer,manifest,skills,skill,mcp,service,api,handlers,records,get trusts(){return trusts},get approvals(){return approvals},permission:v=>readPermission=v,policy:v=>policy=v,
  async snapshot(){const folder=store.state().folder;return {folder,artifactEpochs:{...store.epochs(folder)},core:{available:true},modules:await installer.list(),skills:skills.list(folder),mcp:mcp.list(folder),moduleUI:[],moduleModel:[]}},
  async request(kind,id){const s=await this.snapshot(),row=s[kind].find(r=>r.id===id);return {projectId:s.folder,kind,id,revision:kind==='mcp'?row.catalogueRevision:row.revision,epochs:s.artifactEpochs}}
 };
}
export function renderer(){
 const {document}=load(),create=document.createElement;
 document.createElement=tag=>{const n=create(tag);n.classList={add(){},remove(){},toggle(){}};n.setSelectionRange=(start,end,direction)=>{n.selectionStart=start;n.selectionEnd=end;n.selectionDirection=direction};return n};
 document.getElementById=id=>{const walk=n=>n.id===id?n:n.children.map(walk).find(Boolean);return walk(document.body)??null};
 const window={};vm.runInNewContext(fs.readFileSync(new URL('../desktop/stage4-extensions.js',import.meta.url),'utf8'),{window,console,JSON,structuredClone});
 const container=document.createElement('main');document.body.append(container);let state,extra={},view;
 const opened=[],nativeIds=['installPanel','installedModules','skillsPanel','skillsList','skillsChoice','skillsPath','skillsArgv','skillsRun','skillsStop','terminalPanel','terminalExecutable','terminalArgv','terminalCwd','terminalEnv','terminalTimeout','terminalOutputLimit','terminalResult','terminalRun','terminalCancel','mcpPanel','mcpConfig','mcpConnections','mcpConnection','mcpTool','mcpArgs','mcpCall','mcpCancel'];
 for(const id of nativeIds){const node=document.createElement(id.endsWith('Panel')?'section':'input');node.id=id;document.body.append(node)}
 const helpers={getState:()=>state,openLegacy:id=>opened.push(id)};
 const key=k=>Array.from(container.querySelectorAll('[data-extensions-key]')).find(n=>n.dataset.extensionsKey===k);
 return {document,container,opened,api:window.Stage4Extensions,key,native:id=>document.getElementById(id),setState:s=>state=s,
  mount(s,h={}){state=s;extra=h;view=window.Stage4Extensions.mount(container,s,{...helpers,...h});return view},
  remount(){view=window.Stage4Extensions.mount(container,state,{...helpers,...extra});return view},
  update(s){state=s;view.update(s)},
  async click(k){const node=key(k);if(!node)throw Error('Missing '+k);if(!node.disabled)return node.onclick()},
  input(k,v){const n=key(k);n.value=v;n.oninput?.({target:n})},change(k,v){const n=key(k);n.value=v;n.onchange?.({target:n})}
 };
}
export const tick=()=>new Promise(resolve=>setImmediate(resolve));
export const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
