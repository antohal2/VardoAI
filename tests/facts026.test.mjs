import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const window={};
runInNewContext(readFileSync(new URL('../desktop/facts026.js',import.meta.url),'utf8'),{window});
const {compare,append}=window.vardoFacts026;
const run={id:'now',userPrompt026:true,created:7,file:'',status:'Завершено',dialogId:'d',folder:'a',historyLimited:true,prompt:'Напомни бриф',result:'Листок, **1 января 2024**, бюджет 12 300 ₽.'};
const wrong={...run,id:'old',created:4,prompt:'Уточни дату',result:'1 января 2024'};
const brief={...run,id:'first',created:2,prompt:'Бриф Листок. Начало 25 января. Бюджет 12300 рублей.'};
test('old hallucination is not evidence, earlier user date and exact amount link to the brief',()=>{
 const [date,sum]=compare(run,[run,wrong,brief]);
 assert.equal(date.match,undefined);assert.equal(date.others[0].value,'25 января');
 assert.equal(sum.match.id,'first');assert.match(sum.match.quote,/Бюджет 12300/);
 assert.equal(compare(run,[run,wrong])[0].others.length,0);
});
test('ignore other scopes, later messages, generated step prompts, files and failures',()=>{
 for(const patch of [{folder:'b'},{dialogId:'other'},{created:8},{userPrompt026:false},{file:'report'},{status:'Ошибка'},{plan026:{}}]){
  const [date,sum]=compare(run,[run,{...brief,...patch}]);
  assert.equal(sum.match,undefined);assert.equal(date.others.length,0);
 }
 assert.equal(compare({...run,historyLimited:false},[run]).length,0);
});
test('normalization preserves currency, year and decimals',()=>{
 const current={...run,prompt:'25.01.2026 и 12 300,50 руб.',result:'2026-01-25, 25 января, 12300.50 ₽, 12300 ₽, 12300.50 EUR'};
 const facts=compare(current,[current]);
 assert.equal(JSON.stringify(facts.map(f=>!!f.match)),'[true,false,true,false,false]');
});
test('visible warning and jump point to a text-only quote, without injecting markup',()=>{
 const doc={createElement(tag){return {tag,ownerDocument:doc,children:[],append(...items){this.children.push(...items)}}}};
 const root=doc.createElement('article');let jumped=false;
 root.parentElement={children:[{dataset:{runId:'first'},querySelector:()=>({focus(){},scrollIntoView(){jumped=true}})}]};
 assert(append(root,run,[run,wrong,{...brief,prompt:'<img> '+brief.prompt}]));
 const [label,quote,button]=root.children[0].children;
 assert.match(label.textContent,/1 января 2024 — не подтверждено.*25 января/);
 assert.match(quote.textContent,/<img>/);assert.equal(quote.children.length,0);
 button.onclick();assert(jumped);
});

test('budget without currency shows numeric correspondence and original unit only',()=>{
 for(const result of ['Бюджет: 12300','**Бюджет:** 12 300','Сумма — 12 300,00.', '| Стоимость | 12300 |','Цена 12300','Бюджет: `12300`']){
  const current={...run,result};
  const source={...brief,prompt:result.match(/бюджет|сумма|стоимость|цена/iu)[0]+' 12300 рублей'};
  const items=compare(current,[current,wrong,source]);
  assert.equal(items.length,1,result);
  assert(items[0].numberOnly);assert.equal(items[0].match.id,brief.id);
  assert.equal(items[0].mentions.join(),'12300 рублей');
 }
});
test('bare values never confirm a currency or use a model answer as a source',()=>{
 const bare={...run,result:'Бюджет: 12300'};
 assert.equal(compare(bare,[bare,wrong])[0].match,undefined);
 const explicit={...run,result:'Бюджет: 12300 ₽'};
 const noCurrency={...brief,prompt:'Бюджет: 12300'};
 assert.equal(compare(explicit,[explicit,noCurrency])[0].match,undefined);
 const ambiguous=compare(bare,[bare,{...wrong,prompt:'Бюджет 12300 EUR'},brief])[0];
 assert.equal(ambiguous.mentions.join(),'12300 EUR,12300 рублей');
 assert.equal(compare(bare,[bare,{...brief,dialogId:'foreign'}])[0].match,undefined);
});
test('reject unrelated numbers, fractions, ranges, percentages and partial dates',()=>{
 for(const result of ['Код 12300','12300','Бюджет: 10%','Бюджет: 25.01.2026','Сумма 12 тыс.','Цена: 10–20','Цена: 20.999','Бюджет: 2026-01-25','Сумма: 12 30','Бюджет: 12300 ₽']){
  const current={...run,result};
  assert(!compare(current,[current,brief]).some(x=>x.numberOnly),result);
 }
});

test('number-only label discloses missing currency and links each distinct source',()=>{
 const doc={createElement(tag){return {tag,ownerDocument:doc,children:[],append(...items){this.children.push(...items)}}}};
 const current={...run,result:'Бюджет: 12300'};
 const root=doc.createElement('article');
 assert(append(root,current,[current,{...wrong,prompt:'Бюджет 12300 EUR'},brief]));
 const line=root.children[0];
 assert.match(line.children[0].textContent,/совпадает число.*12300 EUR.*12300 рублей.*Валюта в ответе не указана/);
 assert.equal(line.children.filter(x=>x.tag==='button').length,2);
 const empty=doc.createElement('article');
 assert(append(empty,current,[current,wrong]));
 assert.match(empty.children[0].children[0].textContent,/12300 — не подтверждено/);
});

test('cost never suggests budget, price, or an unlabelled amount as a correction',()=>{
 for(const result of ['Стоимость: 98 765','**Стоимость:** 98 765 ₽','| Стоимость | 98765 |','98765 ₽']){
  const current={...run,result};
  const [fact]=compare(current,[current,brief,{...wrong,prompt:'Цена 4200 рублей. Ещё 500 ₽.'}]);
  assert.equal(fact.match,undefined);
  assert.equal(fact.others.length,0,result);
 }
});
test('identical numbers from distinct fields are checked separately',()=>{
 const current={...run,result:'Бюджет: 12300; Стоимость: 12300'};
 const [budget,cost]=compare(current,[current,brief,{...wrong,prompt:'**Стоимость:** 4500 ₽'}]);
 assert.equal(budget.match.id,'first');
 assert.equal(cost.match,undefined);
 assert.equal(cost.others.length,1);
 assert.equal(cost.others[0].value,'4500 ₽');
});
