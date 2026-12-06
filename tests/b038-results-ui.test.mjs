import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import vm from 'node:vm';import {createRequire} from 'node:module';
const summary=createRequire(import.meta.url)('../desktop/result-summary.js');
const source=fs.readFileSync(new URL('../desktop/ui.js',import.meta.url),'utf8');
class Element{constructor(){this.value='';this.checked=false;this.children=[];this.dataset={};this.textContent='';this.disabled=false;this.hidden=false;this.id=''}replaceChildren(...nodes){this.children=nodes;if(nodes[0]?.value!==undefined)this.value=nodes[0].value}append(...nodes){this.children.push(...nodes)}after(...nodes){this.siblings=(this.siblings??[]).concat(nodes)}setAttribute(name,value){this[name]=value}querySelectorAll(){return []}focus(){this.focused=true}scrollIntoView(){this.scrolled=true}}
async function renderer(){
 const elements=new Map(),get=id=>{if(!elements.has(id)){const e=new Element();e.id=id;elements.set(id,e)}return elements.get(id)},run={id:'origin',prompt:'original task',status:'Завершено',result:'/result.md',artifacts:[{id:'artifact',format:'md'}]};
 const state={folder:'/synthetic',project:{roots:[],sources:[]},projects:['/synthetic'],artifactEpochs:{context:1},queue:{limit:1,running:0,jobs:[]},policy:{rules:[]},dialogState:{dialogs:[],connections:[]},runs:[run],dialogRuns:[run]};
 const calls=[];const api=new Proxy({state:async()=>state,models:async()=>[],changed:()=>{},focusRun:async runId=>{state.backgroundOpen={projectId:state.folder,runId}},artifact:async request=>{calls.push(request);return {ok:true,artifact:{projectId:'/synthetic'},epochs:state.artifactEpochs,text:'inert markdown'}}},{get:(target,k)=>target[k]??(async()=>{})});
 const context=vm.createContext({window:{vardo:api,vardoResultView:summary,scheduleEditor:{render:()=>{}}},document:{getElementById:get,createElement:()=>new Element(),createTextNode:text=>({textContent:text}),querySelector:()=>new Element()},location:{hash:''},Option:class extends Element{constructor(text,value){super();this.textContent=text;this.value=value}},console});
 vm.runInContext(source,context);await new Promise(r=>setImmediate(r));return {get,state,calls,run:expression=>vm.runInContext(expression,context)};
}
test('known refusal, selected-connection failure and length limit have readable summaries without changing outcome',()=>{
 assert.match(summary.summarizeRun({status:'Отклонено',result:'APPROVAL_DENIED'}).summary,/отклонили/);
 assert.match(summary.summarizeRun({status:'Ошибка',result:'LM Studio unavailable: fetch failed'}).summary,/Выбранное подключение.*недоступно/);
 const r=summary.summarizeRun({status:'Неполный ответ · файл не создан',result:'Provider completion not finished (length)',artifacts:[]});assert.equal(r.outcome,'incomplete');assert.match(r.summary,/лимиту длины/);assert.match(r.summary,/файл результата не создан/);
 assert.equal(summary.summarizeRun({status:'Неизвестный исход',result:'APPROVAL_DENIED'}).outcome,'unknown');
});
test('artifact viewer has an explicit return control and returns focus to exact creator without another read',async()=>{
 const html=fs.readFileSync(new URL('../desktop/index.html',import.meta.url),'utf8');assert.match(html,/id="artifactBack"/);
 const ui=await renderer();await ui.run("artifactCall({operation:'open',runId:'origin',artifactId:'artifact'})");assert.equal(ui.get('artifactViewer').hidden,false);await ui.get('artifactBack').onclick();assert.equal(ui.get('artifactViewer').hidden,true);const origin=ui.get('runs').children.find(a=>a.dataset.runId==='origin');assert.equal(origin.focused,true);assert.equal(origin.scrolled,true);assert.equal(ui.calls.length,1);
});
test('saved receipt and historical tool evidence are inspectable without being promoted to validated results',async()=>{
 const ui=await renderer();ui.state.runs[0].technicalEvidence=[{kind:'MCPReceipt',outcome:'succeeded',operationId:'op'},{kind:'ModelToolResult',content:'historical external-effect weather bytes'}];await ui.run('draw()');const a=ui.get('runs').children[0],details=a.children.find(e=>e.className==='run-technical');assert.equal(details.open,undefined);const proof=details.children.find(e=>e.className==='run-evidence');assert.ok(proof);assert.equal(proof.textContent,JSON.stringify(ui.state.runs[0].technicalEvidence,null,2));assert.equal(details.children.some(e=>e.className==='mcp-validated-result'),false);
});
test('full saved output remains available on demand when preview is shortened',async()=>{
 const ui=await renderer();ui.state.runs[0].result='SYNTHETIC_LONG_START\n'+'safe output\n'.repeat(700)+'SYNTHETIC_LONG_END';await ui.run('draw()');const article=ui.get('runs').children[0],technical=article.children.find(e=>e.className==='run-technical');assert.equal(technical.open,undefined);assert.ok(article.children.find(e=>e.className==='result-summary').textContent.length<2000);const output=technical.children.find(e=>e.className==='run-output');assert.ok(output,'exact unescaped saved result in its own inert text node');assert.equal(output.textContent,ui.state.runs[0].result);
});
