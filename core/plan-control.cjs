'use strict';
const limits=Object.freeze({steps:8,attempts:2,revisions:2,attemptMs:120000,launchMs:300000});
function deadline(now,until=Infinity){return Math.min(now+limits.attemptMs,until)}
function admit(op,version,attempts){
 if(op==='start'&&attempts>=limits.attempts)throw Error('Исчерпаны две попытки шага.');
 if(['save','replan'].includes(op)&&version>limits.revisions)throw Error('Исчерпаны два пересмотра плана.');
}
function revise(p,data,define){
 const {isDeepStrictEqual:same}=require('node:util');
 if(!p.version||p.state==='done'||data.goal!==p.body.goal||!Array.isArray(data.steps)||data.steps.length<=p.pos||
    !same(data.steps.slice(0,p.pos),p.body.steps.slice(0,p.pos)))throw Error('Нельзя изменить принятые шаги или цель.');
 const body=define(data),ids=new Map();
 for(let i=0;i<p.pos;i++){
  ids.set(body.steps[i].id,p.body.steps[i].id);body.steps[i]=p.body.steps[i];
 }
 for(const step of body.steps.slice(p.pos))step.dependsOn=step.dependsOn.map(id=>ids.get(id)??id);
 return {state:'draft',body,version:p.version+1,pos:p.pos};
}
function effectKey(input){
 const args=input.tool.schema?Object.entries(JSON.parse(input.argument)).sort(([a],[b])=>a<b?-1:a>b?1:0):input.argument;
 return require('node:crypto').createHash('sha256').update(JSON.stringify([input.tool.id,args])).digest('hex');
}
module.exports={limits,deadline,admit,revise,effectKey};
