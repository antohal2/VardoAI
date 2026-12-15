'use strict';
const {randomUUID}=require('node:crypto');
const {MAX_STEPS}=require('./plan-execution.cjs');
const invalid=()=>Error('Проверьте поля и зависимости плана. Шаги должны идти в порядке выполнения.');
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join()===keys;
function field(x,max){
 if(typeof x!=='string'||!x.trim()||x.length>max||x.includes('\0'))throw Error('Заполните цель, действия и ожидаемые результаты в пределах лимита.');
 return x.trim();
}
function graph(steps){
 const seen=new Set();
 for(const {id,dependsOn} of steps){
  if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(id)||seen.has(id)||!Array.isArray(dependsOn)||
     dependsOn.length>MAX_STEPS||new Set(dependsOn).size!==dependsOn.length||dependsOn.some(d=>!seen.has(d)))throw invalid();
  seen.add(id);
 }
}
function proposal(text){
 const p=JSON.parse(text);
 if(!exact(p,'goal,schema,steps')||p.schema!==1||!Array.isArray(p.steps)||!p.steps.length||p.steps.length>MAX_STEPS)throw invalid();
 const steps=p.steps.map(s=>{
  if(!exact(s,'action,arguments,dependsOn,expected,id,sources,tool')||s.tool!==null||!exact(s.arguments,'')||!Array.isArray(s.sources)||s.sources.length)throw invalid();
  return {id:s.id,dependsOn:s.dependsOn,kind:'text',action:field(s.action,800),expected:field(s.expected,400)};
 });
 graph(steps);
 return {schema:1,goal:field(p.goal,1000),steps,original:text};
}
function definition(data,bind){
 if(!Array.isArray(data?.steps)||!data.steps.length||data.steps.length>MAX_STEPS)throw Error(`Добавьте от 1 до ${MAX_STEPS} шагов.`);
 const source=data.steps.map(s=>({...s,id:s.id===undefined?randomUUID():s.id,dependsOn:s.dependsOn===undefined?[]:s.dependsOn}));
 graph(source);
 const ids=new Map(source.map(s=>[s.id,randomUUID()]));
 return {schema:1,goal:field(data.goal,1000),steps:source.map(s=>({id:ids.get(s.id),dependsOn:s.dependsOn.map(d=>ids.get(d)),
  ...bind(s),action:field(s.action,800),expected:field(s.expected,400)}))};
}
module.exports={field,proposal,definition};
