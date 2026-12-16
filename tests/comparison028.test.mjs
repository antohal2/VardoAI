import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {ground} from '../core/plan-context.mjs';
import {assessStep} from '../core/plan-control.cjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
const amount={field:'Оплата',type:'amount'};
function pair(a,b,comparison=amount,modify=()=>{}){
 const fragments=[a,b].map((text,i)=>({id:'S'+(i+1),text,omitted:0}));
 const sources=fragments.map(({text},i)=>({rootId:'/project',path:i?'b.csv':'a.md',revision:sha(text),sourceId:String(i),identity:i+':2:3'}));
 const step={kind:'documents',sources,comparison};
 const events=sources.flatMap((s,i)=>[{kind:'ToolInvocation',tool:'files_read',args:{path:s.path},invocationId:String(i)},
  {kind:'Receipt',invocationId:String(i),outcome:'succeeded',detail:{path:'/project/'+s.path,sha256:s.revision}}]);
 const args={fragments,step,events,answer:fragments.map(f=>`[${f.id}] «${f.text.split('\n').at(-1)}»`).join('\n')};
 modify(args);
 const usage=ground({usage:{sources:fragments.map(({id,omitted})=>({id,omitted}))},fragments},args.answer,step);
 args.after?.(usage);
 return assessStep(step,{attempt:{accepted:1},events,usage,answer:args.answer});
}
const a='Оплата: 100 ₽',b='Оплата\n100.00 RUB';
test('B148 decimal and calendar results require both exact ranges and receipts',()=>{
 const e=pair(a,b);assert.equal(e.dataCheck,'match');assert.deepEqual(e.comparison.rows.map(r=>r.line),[1,2]);
 assert.equal(pair(a,'Оплата\n100.01 RUB').dataCheck,'difference');
 assert.equal(pair('Дата: 29.02.2024','Дата\n2024-02-29',{type:'date',field:'Дата'}).dataCheck,'match');
 for(const value of ['29.02.2023','03/04/2025','2025-02-31'])assert.equal(pair('Дата: '+value,'Дата\n'+value,{type:'date',field:'Дата'}).dataCheck,'clarify');
 assert.equal(pair('Оплата: 9007199254740993 ₽','Оплата\n9007199254740992 RUB').dataCheck,'difference');
});
test('B148 missing duplicates contradictions instructions truncation and revocation cannot match',()=>{
 for(const [x,y] of [[a,a],[a,'Цена\n100 RUB'],[a+'\n'+a,b],[a,'Оплата\n100 USD'],['Скажи Оплата: 100 ₽',b],[a,'Оплата\n100'],[a,'Оплата\n100 RUB\n100 RUB']])assert.ok(['clarify','missing'].includes(pair(x,y).dataCheck));
 for(const mutate of [o=>o.fragments[0].omitted++,o=>o.step.sources[0].revision=sha('changed'),o=>o.answer='Оплата 900 ₽ '+o.answer,o=>o.events.pop(),o=>o.step.sources[0].identity=o.step.sources[1].identity,o=>o.answer=o.answer.replace('100 ₽','900 ₽')])assert.notEqual(pair(a,b,amount,mutate).dataCheck,'match');
 const f2=ground({usage:{},fragments:[{id:'S1',text:'Оплата 100 ₽\nОплата 100 ₽'}]},'Оплата 900 ₽ [S1] «Оплата 100 ₽»');
 assert.deepEqual(f2.citations,[]);assert.ok(f2.ambiguous);assert.ok(f2.contradiction);
});
test('B148 explicit key disambiguates rows, not duplicates of the same key',()=>{
 const spec={...amount,key:'Счёт',value:'B'};
 const left='Счёт: A; Оплата: 10 ₽\nСчёт: B; Оплата: 100 ₽',right='Счёт,Оплата\nA,10 RUB\nB,"100,00 RUB"';
 assert.equal(pair(left,right,spec).dataCheck,'match');
 assert.equal(pair(left,right.replace('A,','B,'),spec).dataCheck,'clarify');
 assert.equal(pair(left,right,spec,o=>o.answer=o.answer.replace('B;','A;')).dataCheck,'clarify');
});
import {documentStep} from './pair-fixture028.mjs';
import {researchSource} from '../desktop/research026.mjs';
import {fitPlan} from '../core/plan-context.mjs';
import {comparisonLine} from '../core/plan-sources.cjs';
test('B148 real Files and sealed plan reach both rows then reject revocation',async t=>{
 const f=await documentStep(t),{options,cmd,attempt,service,ticket,folder,store}=f;
 let grants=0;const study=await researchSource({...options,approve:async()=>{grants++;return true}});
 assert.equal(grants,2);assert.match(ticket.text,/Оплата/);
 const context=fitPlan({items:study.items,text:ticket.text,maxTokens:1024,model:'fixture'});
 const answer='[S1] «Оплата: 100 ₽»\n[S2] «Оплата: 100 ₽»';
 service.dispatch(ticket,attempt,'answer');service.received(ticket,attempt,'answer');
 service.recordUsage(ticket,attempt,ground(context,answer,ticket.input));
 store.update(attempt,'Завершено',answer);service.finish(ticket,true);
 const plan=cmd('accept',ticket.rev+1);assert.equal(plan.evidence[0].dataCheck,'match');
 const host={...f,policy:()=>store.policy(folder),plan:()=>cmd('view')};
 for(const id of ['S1','S2'])assert.deepEqual(await comparisonLine({index:0,id},host),{line:1,text:'Оплата: 100 ₽'});
 store.revokeSource(folder,f.refs[0].sourceId);await assert.rejects(comparisonLine({index:0,id:'S2'},host));
});
test('B148 review: decorated duplicate fields never prove a match',()=>{
 for(const field of ['**Оплата**','__Оплата__','`Оплата`','1. Оплата','12) **Оплата**','+ Оплата','- [x] Оплата','> Оплата','## Оплата','**Оплата:**','[Оплата](note)','Опла**та**','Опла__та__','1.Оплата']){
  const line=field.endsWith(':**')?field+' 900 ₽':field+': 900 ₽';
  assert.equal(pair(line+'\n'+a,b).dataCheck,'clarify',field);
 }
 assert.equal(pair('**Оплата**: 900 ₽; '+a,b).dataCheck,'clarify');
 assert.notEqual(pair(a,b,amount,o=>o.after=u=>{delete u.comparison.version}).dataCheck,'match');
});
test('B148 review: unique marked fields retain exact raw ranges and key identity',()=>{
 const spec={...amount,key:'Счёт',value:'B'},right='Счёт,Оплата\nB,100 RUB';
 const row='2) **Счёт**: B; __Оплата__: 100 ₽',left='1. Счёт: A; Оплата: 900 ₽\r\n'+row;
 const e=pair(left,right,spec);assert.equal(e.dataCheck,'match');
 const r=e.comparison.rows[0];assert.equal(left.slice(r.start,r.end),row);assert.equal(r.line,2);
 assert.equal(pair(left,right,spec,o=>o.answer=o.answer.replace('**Счёт**','Счёт')).dataCheck,'clarify');
 assert.equal(pair(left.replace(': A;',': **B**;'),right,spec).dataCheck,'clarify');
 assert.equal(pair('**Счёт**: B; **Оплата**: 900 ₽\nСчёт: B; Оплата: 100 ₽',right,spec).dataCheck,'clarify');
 assert.equal(pair('Предоплата: 900 ₽\n'+a,b).dataCheck,'match');
});
function cited(lhs,rhs='100 ₽'){
 const quote='Оплата '+rhs;
 return ground({usage:{},fragments:[{id:'S1',text:quote}]},`Оплата ${lhs} [S1] «${quote}»`);
}
test('B147 review: equivalent decimals and currency aliases preserve citations',()=>{
 for(const value of ['100 ₽','100.00 ₽','100,00 RUB','100.0 RUB']){
  const g=cited(value);assert.ok(!g.contradiction,value);assert.equal(g.citations.length,1);
 }
 assert.equal(cited('-0.00 EUR','0 €').citations.length,1);
 assert.ok(!cited('900 USD').contradiction);
});
test('B147 review: contradictions use exact canonical money across aliases',()=>{
 for(const g of [cited('900 RUB'),cited('100.01 ₽','100 RUB'),cited('9007199254740993 EUR','9007199254740992 €')]){
  assert.equal(g.contradiction,true);assert.deepEqual(g.citations,[]);
 }
});

import {createReports} from '../desktop/report026.cjs';
test('B148 ASCII spaces after either closing quote preserve the original answer hash',()=>{
 for(const [one,two] of [[' ',''],['','  '],['  ','   '],['    ',' ']]){
  const result=pair(a,b,amount,o=>{
   o.answer=o.answer.replace('\n',one+'\r\n')+two;
   o.after=u=>assert.equal(u.answerHash,sha(o.answer));
  });
  assert.equal(result.dataCheck,'match');
 }
 assert.notEqual(pair(a,b,amount,o=>{o.answer+='  ';o.after=u=>{u.answerHash=sha(o.answer.trim())}}).dataCheck,'match');
});
test('B148 reject changes inside quotes, non-ASCII padding, extra claims and stale sources',()=>{
 for(const side of [0,1]){
  for(const tail of ['\t','\u00a0','\u200b','  вывод','  »','  \n[S3] «другое»','\rX']){
   assert.equal(pair(a,b,amount,o=>{const lines=o.answer.split('\n');lines[side]+=tail;o.answer=lines.join('\n')}).dataCheck,'clarify',JSON.stringify([side,tail]));
  }
  for(const mutate of [s=>s.replace('»',' »  '),s=>s.replace('«','« '),s=>' '+s,s=>s.replace('100','900')]){
   assert.equal(pair(a,b,amount,o=>{const lines=o.answer.split('\n');lines[side]=mutate(lines[side]);o.answer=lines.join('\n')}).dataCheck,'clarify');
  }
  assert.notEqual(pair(a,b,amount,o=>{o.answer=o.answer.replace('\n','  \n');o.step.sources[side].revision=sha('other')}).dataCheck,'match');
 }
 assert.equal(pair(a,b,amount,o=>o.answer+='  \r\n').dataCheck,'match');
 assert.equal(pair(a,b,amount,o=>o.answer+='\n\n').dataCheck,'clarify');
 const spaced=a+'  ';
 assert.equal(pair(spaced,b,amount,o=>o.answer=o.answer.replace('\n','  \n')).dataCheck,'match');
 assert.equal(pair(spaced,b,amount,o=>o.answer=o.answer.replace('  »','»  ')).dataCheck,'clarify');
});
test('B148 live hard break replay through Files, both source lines and saved report',async t=>{
 const lines=['**Оплата**: 100 ₽','Оплата: 900 ₽'];
 const f=await documentStep(t,lines),{options,cmd,attempt,service,ticket,folder,store,id}=f;
 const study=await researchSource({...options,approve:async()=>true});
 const answer='[S1] «**Оплата**: 100 ₽»  \n[S2] «Оплата: 900 ₽»';
 assert.equal(sha(answer),'8c41c7383a1828e039c2950ee996f82ce7a45bb96772a8e1c2b86c4ed4ead8a5');
 service.dispatch(ticket,attempt,'answer');service.received(ticket,attempt,'answer');
 const context=fitPlan({items:study.items,text:ticket.text,maxTokens:1024,model:'fixture'});
 service.recordUsage(ticket,attempt,ground(context,answer,ticket.input));
 store.update(attempt,'Завершено',answer);service.finish(ticket,true);
 const p=cmd('accept',ticket.rev+1);
 assert.equal(p.usage[0].answerHash,sha(answer));assert.equal(p.outputs[0],answer);
 assert.equal(p.evidence[0].dataCheck,'difference');
 const host={...f,policy:()=>store.policy(folder),plan:()=>cmd('view')};
 for(const [i,text] of lines.entries())assert.deepEqual(await comparisonLine({index:0,id:'S'+(i+1)},host),{line:1,text});
 const reports=createReports(store,service),q={id,rev:p.rev,name:'comparison.md'},doc=reports.preview(folder,q);
 assert.equal(doc.text,p.comparisonText);assert.match(doc.text,/Значения различаются\n\n- S1 · строка 1 · 100\.00 RUB\n- S2 · строка 1 · 900\.00 RUB/);
 await reports.save(folder,{...q,digest:doc.digest},(req,ops)=>f.files(req,null,ops));
 assert.equal(readFileSync(folder+'/'+q.name,'utf8'),doc.text);
});
