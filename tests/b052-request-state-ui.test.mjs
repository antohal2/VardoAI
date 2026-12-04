import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),summary=require('../desktop/result-summary.js');
const source=fs.readFileSync(new URL('../desktop/ui.js',import.meta.url),'utf8');
// Exercise the actual production renderers, including cleanup and their shared
// state-derived presentation. The packaged harness separately drives real Core.
const renderers=source.slice(source.indexOf('function navigationContext(){'),source.indexOf("$('pendingSelect').onchange"));
function fixture(){
 const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,{textContent:'',hidden:false,disabled:false,dataset:{},onclick:null});return elements.get(id)};
 const state={folder:'/synthetic',runs:[{id:'run',prompt:'Test Run'}],backgroundOpen:{projectId:'/synthetic',runId:'run',checkpointId:'cp'},backgroundRequest:{id:'cp',runId:'run',state:'waiting_approval',reason:'',preview:{tool:'files_read',resource:'/synthetic/source.txt'},digest:'exact'}};
 const calls=[],context=vm.createContext({state,$:get,compact:false,window:{vardoResultView:summary},guard:fn=>fn,flushDraft:async()=>{},v:{backgroundReview:async(...a)=>calls.push(a)},draw:async()=>{}});
 vm.runInContext(renderers,context);return {get,state,calls,draw:()=>vm.runInContext('drawRequest();drawInspector()',context)};
}
const cases=[['denied','APPROVAL_DENIED','Запрос отклонён'],['invalidated','DEADLINE_EXPIRED','Срок запроса истёк'],['cancelled','USER_CANCELLED','Запрос отменён'],['invalidated','SOURCE_REVOKED','Запрос больше не действует'],['succeeded','','Действие завершено'],['responding','','Решение проверяется Core'],['dispatched','','Действие выполняется'],['unknown','RESTART_NO_REPLAY','Исход неизвестен — нужна проверка']];
for(const [state,reason,label]of cases)test('B052 open Inspector/request leave waiting truthfully: '+state+'/'+reason,async()=>{
 const ui=fixture();ui.draw();assert.equal(ui.calls.length,0,'Rendering/navigation cannot decide');assert.match(ui.get('requestReason').textContent,/Нужно разрешение прочитать source.txt/);assert.equal(ui.get('requestDecision').hidden,false);assert.equal(ui.get('requestDecision').disabled,false);assert.equal(typeof ui.get('requestDecision').onclick,'function');
 ui.state.backgroundRequest.state=state;ui.state.backgroundRequest.reason=reason;ui.draw();
 for(const prefix of ['request','inspector']){assert.equal(ui.get(prefix+'Status').textContent,label);assert.doesNotMatch(ui.get(prefix+'Reason').textContent,/Нужно разрешение|Нужно ваше решение/)}
 assert.equal(ui.get('requestReason').textContent,ui.get('inspectorReason').textContent);
 for(const id of ['requestView','taskInspector']){assert.equal(ui.get(id).hidden,false);assert.equal(ui.get(id).dataset.runId,'run');assert.equal(ui.get(id).dataset.checkpointId,'cp')}
 assert.equal(ui.get('requestDecision').hidden,true);assert.equal(ui.get('requestDecision').disabled,true);assert.equal(ui.get('requestDecision').onclick,null);assert.equal(ui.calls.length,0);
});
test('B052 explicit visible waiting decision is separate from view/navigation',async()=>{const ui=fixture();ui.draw();assert.equal(ui.calls.length,0);await ui.get('requestDecision').onclick();assert.equal(ui.calls.length,1);assert.deepEqual(JSON.parse(JSON.stringify(ui.calls[0])),['/synthetic',{id:'cp',digest:'exact'}])});
test('B052 stale or foreign checkpoint clears the retained decision handler',()=>{for(const fault of ['id','runId','project']){const ui=fixture();ui.draw();if(fault==='project')ui.state.folder='/other';else ui.state.backgroundRequest[fault]='foreign';ui.draw();assert.equal(ui.get('requestView').hidden,true);assert.equal(ui.get('requestDecision').hidden,true);assert.equal(ui.get('requestDecision').disabled,true);assert.equal(ui.get('requestDecision').onclick,null);assert.equal(ui.get('inspectorReason').textContent,'');assert.equal(ui.calls.length,0)}});
