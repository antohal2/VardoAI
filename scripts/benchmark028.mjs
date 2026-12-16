// Run with isolated HOME and TMPDIR. Compare the same fixture with and without phases.
import {documentStep} from '../tests/pair-fixture028.mjs';
import {fitPlan} from '../core/plan-context.mjs';
import {setTimeout as delay} from 'node:timers/promises';
const cleanup=[],f=await documentStep({after:fn=>cleanup.push(fn)});
const stats={view:[],first:[],context:[],response:[]};
try{
 for(let i=0;i<110;i++){
  const t=performance.now();f.cmd('view');const t1=performance.now();
  const timer=f.service.phases?.(f.attempt);timer?.enter('read');
  const context=fitPlan({model:'fixture',text:'compare',items:['a','b'].map(name=>({name,text:'Оплата: 100 ₽'.repeat(48)})),maxTokens:1024});
  timer?.enter('model');const wait=performance.now();await delay(5);timer?.finish('done');const end=performance.now();
  if(i>=10){stats.view.push(t1-t);stats.first.push(end-t1);stats.context.push(context.usage.input);stats.response.push(end-wait-5)}
 }
 for(const a of Object.values(stats))a.sort((x,y)=>x-y);
 console.log(JSON.stringify(Object.fromEntries(Object.entries(stats).map(([k,a])=>[k,[a[49],a[94]].map(v=>+v.toFixed(3))]))));
}finally{cleanup.reverse().forEach(fn=>fn())}
