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
function assessStep(step,{attempt,usage,events,effect,reason,answer}){
 const evidence={expected:step.expected,run:attempt?.run??null,reason,call:effect?.call??null};
 const result=status=>({...evidence,status});
 if(effect?.outcome==='unknown'||events.some(e=>e.outcome==='unknown'))return result('unknown');
 if(reason||events.some(e=>e.outcome==='cancelled_before_dispatch'))return result('refused');
 if(!attempt)return result('pending');
 if(!attempt.accepted||!answer?.trim())return result('partial');
 if(step.tool&&(effect?.outcome!=='completed'||effect.item!==step.tool.id||effect.fingerprint!==effectKey(step)))return result('partial');
 const sources=step.sources??(step.source?[step.source]:[]);
 for(const [i,s] of sources.entries()){
  const invocation=events.find(e=>e.kind==='ToolInvocation'&&e.tool==='files_read'&&e.args.path===s.path);
  if(!invocation||!events.some(e=>e.kind==='Receipt'&&e.invocationId===invocation.invocationId&&e.outcome==='succeeded'&&e.detail.sha256===s.revision))return result('partial');
  if(step.sources&&(!usage?.citations?.some(c=>c.links.some(link=>link.id==='S'+(i+1)))||usage.sources[i]?.omitted!==0))return result('partial');
 }
 return result('success');
}
function goalState(evidence){
 for(const state of ['unknown','refused'])if(evidence.some(e=>e.status===state))return state;
 if(evidence.every(e=>e.status==='pending'))return 'pending';
 return evidence.every(e=>e.status==='success')?'success':'partial';
}
module.exports={limits,deadline,admit,revise,effectKey,assessStep,goalState};
