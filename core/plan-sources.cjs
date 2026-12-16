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
const {resolveSourceSelection,validateSourceSelection}=require('./source-selection.cjs');
const {effectivePermission}=require('./policy.cjs');
const path=require('node:path');
function bindSources(refs,project,policy){
 if(!Array.isArray(refs)||!refs.length||refs.length>4||new Set(refs.map(s=>s.sourceId)).size!==refs.length)throw stale();
 const sources=refs.map(ref=>{
  const s=validateSourceSelection(ref);
  if(!s.identity||!supported(s.path))throw stale();
  resolveSourceSelection(project,s.path,s);
  if(policy&&['files_read','files_read_text'].some(tool=>effectivePermission({projectId:project.projectId,tool,policy,resource:path.join(s.rootId,s.path)})==='deny'))throw stale();
  return s;
 });
 return {kind:'documents',sources};
}
async function pinSource(sourceId,host){
 const fresh=guard(host),p=fresh();
 const row=p.sources.find(s=>s.project===host.folder&&s.id===sourceId&&s.enabled);
 if(!row||!supported(row.file)||!p.roots.some(r=>r.folder===row.root&&r.enabled&&r.project===host.folder))throw stale();
 const request={operation:'read_text',rootId:row.root,path:row.file};
 const check=()=>{
  const now=fresh();
  if(!now.sources.some(s=>same(s,row))||host.policy&&effectivePermission({projectId:host.folder,tool:'files_read',
   resource:path.join(row.root,row.file),policy:host.policy()})==='deny')throw stale();
 };
 check();
 const result=await host.files(request,check);
 if(!result.ok)throw stale();
 return bindSources([{version:1,projectId:host.folder,rootId:row.root,path:row.file,sourceId,
  identity:result.identity,revision:result.sha256}],fresh(),host.policy?.()).sources[0];
}
async function comparisonLine({index,id},host){
 if(!Number.isSafeInteger(index)||index<0||!['S1','S2'].includes(id))throw stale();
 const fresh=guard(host),side=id==='S1'?0:1;
 function current(){
  const project=fresh(),p=host.plan();
  if(p.hidden||!p.body.steps[index]?.comparison)throw stale();
  const ref=bindSources(p.body.steps[index].sources,project,host.policy()).sources[side];
  const row=p.evidence[index].comparison?.rows.find(r=>r.id===id);
  if(!row||row.revision!==ref.revision)throw stale();
  return {ref,row};
 }
 const {ref,row}=current();
 const check=()=>{if(!same(current(),{ref,row}))throw stale()};
 const result=await host.files({operation:'read_text',rootId:ref.rootId,path:ref.path},check);
 check();
 if(!result.ok||result.identity!==ref.identity||result.sha256!==ref.revision)throw stale();
 const text=result.text.slice(row.start,row.end);
 if(require('./compare028.cjs').hash(text)!==row.lineHash||result.text.split(/\r?\n/)[row.line-1]!==text)throw stale();
 return {line:row.line,text};
}
module.exports={findSources,pinSource,bindSources,comparisonLine};
