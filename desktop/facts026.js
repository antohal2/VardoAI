(() => {
 'use strict';
 // Compare literal mentions only. Neither model answers nor hidden attachment
 // text are evidence. Do not fetch history or change the submitted prompt.
 const months='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
 const explicit=/(?<![\p{L}\d.,+−-])(?:(\d{1,2})\s+(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)(?:\s+(\d{4}))?|(\d{1,2})\.(\d{2})\.(\d{4})|(\d{4})-(\d{2})-(\d{2})|((?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[.,]\d{1,2})?)\s*(₽|рублей|рубля|рубль|руб|RUB|USD|EUR|€|\$))(?![\p{L}\d])/giu;
 // A bare amount must be the value of a monetary field. Require a field
 // boundary so a date, percentage, range or scaled amount cannot match in part.
 const fieldPrefix=/(?<![\p{L}\p{N}_])(?<label>бюджет|сумма|стоимость|цена)(?:[ \t*_`"]{0,16}(?:[:=—–|]|-(?=[ \t]))[ \t*_`]{0,16}|[ \t*_`]{1,16})/iu;
 const beforeAmount=new RegExp(fieldPrefix.source+'$','iu');
 const bareAmount=/(?<amount>(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[.,]\d{1,2})?)(?=[ \t*_`]*(?:$|[\r\n;|!?)]|[.,](?!\d)))/iu;
 const pattern=new RegExp(explicit.source+'|'+fieldPrefix.source+bareAmount.source,'giu');
 function mentions(text){
  const found=[];
  if(typeof text!=='string')return found;
  for(const m of text.matchAll(pattern)){
   let kind,key;
   const bare=m.groups.amount;
   if(m[10]||bare){
    const unit=m[11]?.toLowerCase()??'number';
    kind=/^(₽|руб|rub)/.test(unit)?'RUB':unit==='€'||unit==='eur'?'EUR':unit;
    const [whole,fraction='']=(bare??m[10]).replace(/\s/g,'').split(/[.,]/);
    key=whole+'.'+fraction.padEnd(2,'0');
   }else{
    kind='date';
    const day=Number(m[1]||m[4]||m[9]);
    const month=m[2]?months.indexOf(m[2].toLowerCase())+1:Number(m[5]||m[8]);
    const year=m[3]||m[6]||m[7]||'';
    if(!month||month>12||!day||day>new Date(Date.UTC(Number(year||2000),month,0)).getUTCDate())continue;
    key=[day,month,year].join('/');
   }
   const quote=text.slice(Math.max(0,m.index-42),m.index+m[0].length+42).replace(/\s+/g,' ').trim();
   const label=kind==='date'?undefined:(m.groups.label??
    beforeAmount.exec(text.slice(Math.max(0,m.index-64),m.index))?.groups.label)?.toLowerCase();
   found.push({kind,key,label,value:bare??m[0],quote});
   if(found.length===32)break;
  }
  return found;
 }
 const cached=new WeakMap();
 function compare(run,rows){
  if(!run.historyLimited||!run.dialogId||!run.folder||run.file!==''||run.status!=='Завершено'||!Array.isArray(rows))return [];
  const start=rows.findIndex(r=>r.id===run.id);
  if(start<0)return [];
  const claims=mentions(run.result);
  if(!claims.length)return [];
  const sources=[];
  for(let i=start;i<rows.length;i++){
   const r=rows[i];
   if(!r.userPrompt026||r.folder!==run.folder||r.dialogId!==run.dialogId||r.file!==''||r.status!=='Завершено'||r.plan026||
      (i!==start&&!(r.created<run.created)))continue;
   if(!cached.has(r))cached.set(r,mentions(r.prompt).map(hit=>({...hit,id:r.id})));
   sources.push(...cached.get(r));
  }
  return claims.filter((c,i)=>claims.findIndex(x=>x.label===c.label&&x.kind===c.kind&&x.key===c.key)===i).slice(0,8).map(c=>{
   const numberOnly=c.kind==='number';
   const same=sources.filter(x=>(!c.label||x.label===c.label)&&
    (numberOnly?x.kind!=='date':x.kind===c.kind));
   const match=same.find(x=>x.key===c.key);
   const others=[];
   // Unlabelled amounts allow literal matches only, never suggested values.
   if(c.kind==='date'||c.label)for(const x of same){
    if(x.key!==c.key&&!others.some(y=>y.key===x.key))others.push(x);
    if(others.length===2)break;
   }
   const matches=[];
   if(numberOnly)for(const x of same){
    if(x.key===c.key&&!matches.some(y=>y.kind===x.kind))matches.push(x);
   }
   const mentions=matches.map(x=>x.value);
   return {value:c.label?c.label[0].toUpperCase()+c.label.slice(1)+' · '+c.value:c.value,match,others,matches,mentions,numberOnly};
  });
 }
 function append(root,run,rows){
  const claims=compare(run,rows);
  if(!claims.length)return false;
  const doc=root.ownerDocument;
  for(const {value,match,others,matches,mentions,numberOnly} of claims){
   const line=doc.createElement('details'),label=doc.createElement('summary');
   line.className='history025';
   label.textContent=value+(match?' — есть в вашем сообщении':' — не подтверждено');
   if(numberOnly){
    label.textContent=value+(match?' — совпадает число · В переписке встречается '+mentions.join(', '):' — не подтверждено');
    label.textContent+=' · Валюта в ответе не указана';
   }
   if(!match&&others.length)label.textContent+=' · В переписке встречается '+others.map(x=>x.value).join(', ');
   line.append(label);
   for(const source of (matches.length?matches:[match,...others].filter(Boolean))){
    const quote=doc.createElement('p');
    quote.textContent=(source===match||matches.includes(source)?'Ваше сообщение':'Другое значение')+' · «'+source.quote+'»';
    line.append(quote);
    const link=doc.createElement('button');
    link.type='button';link.textContent='К сообщению';
    link.onclick=()=>{
     const original=[...root.parentElement.children].find(el=>el.dataset.runId===source.id);
     const title=original?.querySelector('h3');
     if(title){title.tabIndex=-1;title.focus();title.scrollIntoView({block:'center'})}
     else link.textContent='Сообщение сейчас скрыто';
    };
    line.append(link);
   }
   line.append('Сверка только с вашими сообщениями в этом чате. Совпадение не подтверждает смысл. Вложения не проверялись.');
   root.append(line);
  }
  return true;
 }
 window.vardoFacts026={compare,append};
})();
