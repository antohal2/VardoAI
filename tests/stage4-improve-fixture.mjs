import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import {Store} from '../desktop/store.cjs';
import {makeRun} from '../core/contracts.mjs';
import {createToolBroker} from '../core/broker.mjs';
import {load as dom} from './stage3-task-ui-fixture.mjs';

// Only fresh synthetic projects/database. No real files, network or OS UI.
export function fixture(t){
 const directory=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/stage4-improve-'));
 const a=path.join(directory,'A'),b=path.join(directory,'B'),file=path.join(directory,'core.sqlite');fs.mkdirSync(a);fs.mkdirSync(b);
 let store=new Store(file);store.createProject(a);store.createProject(b);store.select(a);
 t.after(()=>{store.close();fs.rmSync(directory,{recursive:true,force:true})});
 return {a,b,file,get store(){return store},reopen(){store.close();store=new Store(file);return store}};
}
export async function failedRead(store,project,{cancelled=false,unknown=false}={}){
 const runId=store.begin('SYNTHETIC_PROMPT_SECRET','SYNTHETIC_MODEL',null,project);
 const snapshot=makeRun({runId,projectId:project,connectionId:'files',model:'SYNTHETIC_MODEL',...store.epochs(project)});
 store.record(runId,'v1:Run',JSON.stringify(snapshot));
 let effects=0;
 const broker=createToolBroker({snapshot,currentEpochs:()=>store.epochs(project),policy:()=>({mode:'rules',rules:[{project,tool:'files_read',scope:'project',resource:'',decision:cancelled?'deny':'allow'}]}),journal:m=>store.record(runId,'v1:'+m.kind,JSON.stringify(m))});
 try{await broker.execute('files_read',{path:project+'/SYNTHETIC_PATH_SECRET'},project+'/SYNTHETIC_PATH_SECRET',()=>{effects++;throw Object.assign(Error('SYNTHETIC_ERROR_SECRET'),{code:unknown?'WRITE_UNKNOWN':'SYNTHETIC_CODE_SECRET'})})}catch{}
 store.update(runId,'Ошибка','SYNTHETIC_RESULT_SECRET');return {runId,snapshot,broker,effects};
}
export function renderer(){
 const {document}=dom(),window={};vm.runInNewContext(fs.readFileSync(new URL('../desktop/stage4-improve.js',import.meta.url),'utf8'),{window,console,JSON,Date,structuredClone});
 // Native querySelectorAll returns an iterable NodeList, not an Array.
 const create=document.createElement;document.createElement=tag=>{const el=create(tag),query=el.querySelectorAll;el.querySelectorAll=selector=>{const rows=query.call(el,selector),list={length:rows.length,item:i=>rows[i]??null,[Symbol.iterator]:()=>rows[Symbol.iterator]()};rows.forEach((row,i)=>{list[i]=row});return list};return el};
 const container=document.createElement('main');document.body.append(container);return {document,container,mount:(state,helpers)=>window.Stage4Improve.mount(container,state,helpers)};
}
export const tick=()=>new Promise(resolve=>setImmediate(resolve));
export const snapshot=f=>({folder:f.store.state().folder,project:f.store.project(f.store.state().folder),epochs:{...f.store.epochs(f.store.state().folder)},core:{available:true}});
export const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};