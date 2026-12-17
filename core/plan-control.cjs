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
// Acceptance controls workflow only. Neither text, a reviewer nor a matching
// quotation is a comparison of the claims in the answer with source values.
function assessStep(step,{attempt,usage,events=[],effect,reason,answer,review,unreceived=false,cancelled=false}){
 const accepted=(attempt?.accepted===1||attempt?.accepted===true)&&!!answer?.trim();
 const sources=step.sources??(step.source?[step.source]:[]);
 const actionOutcome=!step.tool?'none':effect?.outcome==='unknown'?'unknown':
  effect?.outcome==='completed'&&typeof effect.call==='string'&&effect.call.trim()&&effect.item===step.tool.id&&effect.fingerprint===effectKey(step)?'completed':'unconfirmed';
 const readOutcome=!sources.length?'none':sources.every(s=>events.some(inv=>
  inv.kind==='ToolInvocation'&&inv.tool==='files_read'&&typeof inv.invocationId==='string'&&inv.invocationId.trim()&&inv.args?.path===s.path&&
  /^[a-f0-9]{64}$/.test(s.revision)&&events.some(receipt=>
   receipt.kind==='Receipt'&&receipt.invocationId===inv.invocationId&&receipt.outcome==='succeeded'&&
   receipt.detail?.sha256===s.revision&&(!s.rootId||receipt.detail.path===require('node:path').join(s.rootId,s.path)))))?'completed':'unconfirmed';
 const pair=step.comparison&&readOutcome==='completed'?require('./compare028.cjs').verified(step,usage,answer):null;
 const result=status=>({expected:step.expected,run:attempt?.run??null,reason,call:effect?.call??null,status,
  accepted,modelReview:review?.pass===true?'positive':review?.pass===false?'negative':'none',
  actionOutcome,readOutcome,dataCheck:'unchecked',
  ...(pair&&['partial','accepted'].includes(status)?{comparison:pair,dataCheck:pair.status}:{})});
 if(unreceived||effect?.outcome==='unknown'||events.some(e=>e.outcome==='unknown'))return result('unknown');
 if(cancelled||reason==='CANCELLED')return result('cancelled');
 if(reason)return result('refused');
 if(events.some(e=>e.outcome==='cancelled_before_dispatch'))return result('cancelled');
 if(!attempt)return result('pending');
 if(!accepted||!answer?.trim()||actionOutcome==='unconfirmed'||readOutcome==='unconfirmed')return result('partial');
 if(step.comparison)return result(['match','difference'].includes(pair?.status)?'accepted':'partial');
 if(step.sources&&sources.some((s,i)=>usage?.sources?.[i]?.omitted!==0||
  !usage?.citations?.some(c=>c.links?.some(link=>link.id==='S'+(i+1)))))return result('partial');
 return result('accepted');
}
function goalState(evidence,unresolved=false){
 if(unresolved)return 'unknown';
 for(const state of ['unknown','cancelled','refused'])if(evidence.some(e=>e.status===state))return state;
 if(evidence.every(e=>e.status==='pending'))return 'pending';
 return evidence.every(e=>e.status==='accepted'&&e.accepted)?'accepted':'partial';
}
module.exports={limits,deadline,admit,revise,effectKey,assessStep,goalState};
