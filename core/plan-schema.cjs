'use strict';
const {isDeepStrictEqual:same}=require('node:util');
const {createHash,randomUUID}=require('node:crypto');
const {MAX_STEPS}=require('./plan-execution.cjs');
const invalid=()=>Error('Проверьте поля и зависимости плана. Шаги должны идти в порядке выполнения.');
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&same(Object.keys(x).sort(),keys?keys.split(','):[]);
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
const {proposedInput}=require('./plan-catalog.cjs');
function proposal(text,offered=[]){
 // Only an entire fenced response may wrap the proposal. Keep original for review.
 const block=/^```(?:json)?[ \t]*\r?\n([\s\S]*)\r?\n[ \t]*```$/i.exec(text.trim());
 const p=JSON.parse(block ? block[1] : text);
 if(!exact(p,'goal,schema,steps')||p.schema!==1||!Array.isArray(p.steps)||!p.steps.length||p.steps.length>MAX_STEPS)throw invalid();
 const steps=p.steps.map(s=>{
  if(!exact(s,'action,arguments,dependsOn,expected,id,sources,tool')||!Array.isArray(s.sources)||s.sources.length)throw invalid();
  return {id:s.id,dependsOn:s.dependsOn,...proposedInput(s.tool,s.arguments,offered),action:field(s.action,800),expected:field(s.expected,400)};
 });
 graph(steps);
 return {schema:1,goal:field(p.goal,1000),steps,original:text};
}
function shape(s){
 const extra=new Map([['text',[]],['documents',['sources','comparison']],['read',['source','query']],['search',['source','query']],['tool',['tool','argument']]]).get(s.kind===undefined?'text':s.kind);
 if(!extra||Object.keys(s).some(k=>!['action','expected','id','dependsOn','kind',...extra].includes(k))||
    s.kind==='read'&&s.query!=null||s.kind==='tool'&&s.tool?.kind==='skill'&&s.argument!=='')throw invalid();
}
function definition(data,bind){
 if(!data||Object.keys(data).some(k=>!['schema','goal','steps','original','invalid'].includes(k))||data.schema!==undefined&&data.schema!==1)throw invalid();
 if(!Array.isArray(data?.steps)||!data.steps.length||data.steps.length>MAX_STEPS)throw Error(`Добавьте от 1 до ${MAX_STEPS} шагов.`);
 const source=data.steps.map(s=>({...s,id:s.id===undefined?randomUUID():s.id,dependsOn:s.dependsOn===undefined?[]:s.dependsOn}));
 source.forEach(shape);graph(source);
 const ids=new Map(source.map(s=>[s.id,randomUUID()]));
 return {schema:1,goal:field(data.goal,1000),steps:source.map(s=>({id:ids.get(s.id),dependsOn:s.dependsOn.map(d=>ids.get(d)),
  ...bind(s),action:field(s.action,800),expected:field(s.expected,400)}))};
}
function seal(p){
 return createHash('sha256').update(JSON.stringify([p.id,p.folder,p.route,p.version,p.body])).digest('hex');
}
function validate(p,digest){
 if(digest!==undefined&&digest!==seal(p))throw invalid();
 if(p.body.schema===undefined)return; // 0.2.6: still rebind every selected input.
 if(!digest||p.body.schema!==1||!exact(p.body,'goal,schema,steps')||p.body.steps.length>MAX_STEPS)throw invalid();
 graph(p.body.steps);p.body.steps.forEach(shape);
}
function checkTicket(p,ticket,bind){
 const step=p.body.steps[p.pos];
 if(p.state!=='running'||p.rev!==ticket.rev||p.version!==ticket.version||step.id!==ticket.step||
    !same(p.route,ticket.route)||!same(bind(step),ticket.input))throw invalid();
}
module.exports={field,proposal,definition,seal,validate,checkTicket};
