'use strict';
const {isDeepStrictEqual:same}=require('node:util');
const supported=file=>/\.(md|txt|csv)$/i.test(file);
const stale=()=>Error('Доступ или план изменился. Повторите выбор источников.');
function guard({folder,project,currentEpochs}){
 const initial=currentEpochs();
 return ()=>{
  const p=project();
  if(!folder||p.projectId!==folder||!same(initial,currentEpochs()))throw stale();
  return p;
 };
}
async function findSources(query,host){
 if(typeof query!=='string'||!query.trim()||query.length>160||/[\0\r\n]/.test(query))throw Error('Введите часть имени файла.');
 const fresh=guard(host),roots=fresh().roots.filter(r=>r.enabled&&r.project===host.folder);
 const items=[];let partial=roots.length>8;
 for(const {folder:rootId} of roots.slice(0,8)){
  fresh();
  const page=await host.files({operation:'search_paths',rootId,query,limit:100,cursor:null});
  const p=fresh();
  if(!page.ok)throw Error('Поиск Files остановлен: '+page.code);
  partial ||= page.completeness!=='complete'||!!page.continuation;
  for(const {path} of page.items){
   if(!supported(path))continue;
   if(items.length>=100){partial=true;break}
   const records=p.sources.filter(s=>s.project===host.folder&&s.root===rootId&&s.file===path);
   if(records.some(s=>!s.enabled)){partial=true;continue}
   const sourceId=records.length===1?records[0].id:null;
   items.push({rootId,path,sourceId});
  }
 }
 return {items,partial};
}
module.exports={findSources};
