(() => {
 'use strict';
 // Compare literal mentions only. Neither model answers nor hidden attachment
 // text are evidence. Do not fetch history or change the submitted prompt.
 const months='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
 const pattern=/(?<![\p{L}\d.,+−-])(?:(\d{1,2})\s+(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)(?:\s+(\d{4}))?|(\d{1,2})\.(\d{2})\.(\d{4})|(\d{4})-(\d{2})-(\d{2})|((?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[.,]\d{1,2})?)\s*(₽|рублей|рубля|рубль|руб|RUB|USD|EUR|€|\$))(?![\p{L}\d])/giu;
 function mentions(text){
  const found=[];
  if(typeof text!=='string')return found;
  for(const m of text.matchAll(pattern)){
   let kind,key;
   if(m[10]){
    const unit=m[11].toLowerCase();
    kind=/^(₽|руб|rub)/.test(unit)?'RUB':unit==='€'||unit==='eur'?'EUR':unit;
    const [whole,fraction='']=m[10].replace(/\s/g,'').split(/[.,]/);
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
   found.push({kind,key,value:m[0],quote});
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
  return claims.filter((c,i)=>claims.findIndex(x=>x.kind===c.kind&&x.key===c.key)===i).slice(0,8).map(c=>{
   const same=sources.filter(x=>x.kind===c.kind);
   const match=same.find(x=>x.key===c.key);
   const others=[];
   for(const x of same){
    if(x.key!==c.key&&!others.some(y=>y.key===x.key))others.push(x);
    if(others.length===2)break;
   }
   return {value:c.value,match,others};
  });
 }
 function append(root,run,rows){
  const claims=compare(run,rows);
  if(!claims.length)return false;
  const doc=root.ownerDocument;
  for(const {value,match,others} of claims){
   const line=doc.createElement('details'),label=doc.createElement('summary');
   line.className='history025';
   label.textContent=value+(match?' — есть в вашем сообщении':' — не подтверждено');
   if(!match&&others.length)label.textContent+=' · В переписке встречается '+others.map(x=>x.value).join(', ');
   line.append(label);
   for(const source of [match,...others].filter(Boolean)){
    const quote=doc.createElement('p');
    quote.textContent=(source===match?'Ваше сообщение':'Другое значение')+' · «'+source.quote+'»';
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
