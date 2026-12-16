// A candidate identifies a complete line, never a free-form claim.
'use strict';
const {createHash}=require('node:crypto');
const hash=s=>createHash('sha256').update(s).digest('hex');
function spec(c,refs){
 const label=s=>typeof s==='string'&&/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,79}$/u.test(s)&&s===s.trim();
 if(!c||!['date','amount'].includes(c.type)||!label(c.field)||
    !(Object.keys(c).sort().join()==='field,type'||Object.keys(c).sort().join()==='field,key,type,value'&&label(c.key)&&label(c.value)&&c.key!==c.field)||
    refs.length!==2||refs[0].sourceId===refs[1].sourceId||refs[0].identity.split(':',2).join()===refs[1].identity.split(':',2).join()||
    refs.some(r=>! /\.(txt|md|csv)$/i.test(r.path)))throw Error('Для сверки выберите два разных файла, поле и при необходимости ключ со значением.');
 return {...c};
}
function normalize(raw,type){
 if(type==='date'){
  const iso=/^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  const local=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(raw);
  const value=iso?raw:local?`${local[3]}-${local[2]}-${local[1]}`:'';
  const ms=Date.parse(value+'T00:00:00Z');
  if(value&&!value.startsWith('0000')&&Number.isFinite(ms)&&new Date(ms).toISOString().startsWith(value+'T'))return {value};
 }else{
  const m=/^(-?)(0|[1-9]\d{0,29})(?:[.,](\d{1,2}))?\s*(₽|€|RUB|USD|EUR|GBP|CNY|KZT|BYN)$/.exec(raw);
  if(m){
   const n=m[2]+'.'+(m[3]||'').padEnd(2,'0');
   return {value:(n==='0.00'?'':m[1])+n,currency:({'₽':'RUB','€':'EUR'})[m[4]]||m[4]};
  }
 }
 throw Error('format');
}
// Deliberately reject multiline CSV and malformed fields rather than guessing.
function csv(line){
 const cells=[];let pos=0;
 while(pos<=line.length){
  const m=/^(?:"((?:[^"]|"")*)"|([^",]*))(,|$)/.exec(line.slice(pos));
  if(!m||cells.length>=128)throw Error('csv');
  cells.push((m[1]?.replaceAll('""','"')??m[2]).trim());
  if(!m[3])break;
  pos+=m[0].length;
 }
 return cells;
}
// Decode only the bounded field grammar. Never alter the quoted line or its offsets.
function plainPiece(piece,c){
 let text=piece.trim().replace(/^(?:(?:>\s*|#{1,6}\s+|(?:[-*+•]|\d+[.)])\s+|\[[ xX]\]\s+))+/u,'');
 const targets=[c.field,c.key].filter(Boolean);
 for(const marker of ['***','___','**','__','~~','*','_','`']){
  if(!text.startsWith(marker))continue;
  const end=text.indexOf(marker,marker.length);
  if(end<0)continue;
  text=text.slice(marker.length,end)+text.slice(end+marker.length);
 }
 const m=/^([^:=]+?)\s*[:=]\s*(.*)$/.exec(text);
 if(!m){if(targets.some(t=>text.includes(t)))throw Error('unsupported');return null}
 const [,label,value]=m;
 // A complex Markdown label/key must not disappear as an unrelated field.
 if(!targets.includes(label)&&(/[^\p{L}\p{N} ._-]/u.test(label)||
    targets.includes(label.replace(/^\d+\./,'').replaceAll('_',''))))throw Error('ambiguous label');
 if(label===c.key&&!/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(value.trim()))throw Error('ambiguous key');
 return [label,value.trim()];
}
function citedMoney(text){
 const matches=[...text.matchAll(/(?<![\p{L}\d.,+\-])(-?\d{1,30}(?:[.,]\d{1,2})?\s*(?:₽|€|RUB|USD|EUR|GBP|CNY|KZT|BYN))(?![\p{L}\d])/gu)];
 if(matches.length!==1)return null;
 try{return normalize(matches[0][1],'amount')}catch{return null}
}
function candidate(text,ref,c,id){
 const lines=text.split(/\r?\n/);if(lines.some(l=>l.includes('\r')))throw Error('line');
 const header=/\.csv$/i.test(ref.path)?csv(lines[0]):null;
 if(header&&(new Set(header).size!==header.length||header.includes('')))throw Error('header');
 const hits=[];let offset=0;
 for(const [i,line] of lines.entries()){
  const start=offset;offset+=line.length+(text[offset+line.length]==='\r'?2:1);
  if(!line.trim()||header&&i===0)continue;
  let fields;
  if(header){
   const cells=csv(line);if(cells.length!==header.length)throw Error('columns');
   fields=new Map(header.map((h,j)=>[h,cells[j]]));
  }else{
   fields=new Map();
   for(const piece of line.split(';')){
    const entry=plainPiece(piece,c);if(!entry)continue;
    if(fields.has(entry[0]))throw Error('duplicate');
    fields.set(...entry);
   }
  }
  if(!fields.has(c.field))continue;
  if(c.key&&!fields.get(c.key))throw Error('key');
  if(c.key&&fields.get(c.key)!==c.value)continue;
  hits.push({id,line:i+1,start,end:start+line.length,lineHash:hash(line),revision:ref.revision,raw:fields.get(c.field)});
  if(hits.length>1)throw Error('duplicate');
 }
 return hits[0];
}
function compare(step,fragments,answer){
 const unclear={status:'clarify',rows:[]};
 try{
  const refs=step.sources,c=spec(step.comparison,refs);
  if(fragments.length!==2)return unclear;
  // A final line ending is optional. Only ASCII spaces after the exact
  // closing quote are layout (including a Markdown hard break).
  const claims=answer.split(/\r?\n/),rows=[];
  if(claims.at(-1)==='')claims.pop();
  let missing=false;
  for(const [i,f] of fragments.entries()){
   if(f.id!=='S'+(i+1)||f.omitted!==0||hash(f.text)!==refs[i].revision)return unclear;
   const hit=candidate(f.text,refs[i],c,f.id);
   if(!hit?.raw){missing=true;continue}
   const {raw,...row}=hit;
   const exact=`[${f.id}] «${f.text.slice(row.start,row.end)}»`;
   if(!claims[i]?.startsWith(exact)||/[^ ]/.test(claims[i].slice(exact.length)))return unclear;
   rows.push({...row,...normalize(raw,c.type)});
  }
  if(missing)return {status:'missing',rows};
  if(claims.length!==2||rows[0].currency!==rows[1].currency)return unclear;
  return {status:rows[0].value===rows[1].value?'match':'difference',rows};
 }catch{return unclear}
}
function verified(step,usage,answer){
 const result=usage?.comparison;
 if(!step.comparison||result?.version!==2||!answer||usage.answerHash!==hash(answer)||usage.binding!==hash(JSON.stringify([step.sources,step.comparison]))||
   usage.sources?.length!==2||usage.sources.some((s,i)=>s.omitted!==0||s.id!=='S'+(i+1)))return null;
 return result;
}
module.exports={citedMoney,spec,compare,verified,hash};
