'use strict';
const fs=require('node:fs'),path=require('node:path'),bindings=require('./bindings.cjs');
const fail=()=>Object.assign(Error('Источник изменился, отозван или неоднозначен. Выберите файл заново в «Файлах».'),{code:'STALE_SOURCE_SELECTION'});
function validateSourceSelection(s){
 if(!s||Array.isArray(s)||Object.keys(s).sort().join()!=='identity,path,projectId,revision,rootId,sourceId,version'||s.version!==1||!['projectId','rootId'].every(k=>typeof s[k]==='string'&&path.isAbsolute(s[k])&&s[k].length<=4096&&!s[k].includes('\0'))||typeof s.sourceId!=='string'||!/^[a-f0-9-]{36}$/.test(s.sourceId)||typeof s.path!=='string'||!s.path||s.path.length>1024||path.isAbsolute(s.path)||s.path.includes('\\')||s.path.includes('\0')||s.path.split('/').some(p=>!p||p==='.'||p==='..')||typeof s.revision!=='string'||!/^[a-f0-9]{64}$/.test(s.revision)||s.identity!==null&&(typeof s.identity!=='string'||!/^\d+(?::\d+){6}$/.test(s.identity)))throw fail();
 return structuredClone(s);
}
function identity(st){const sec=n=>n/1000000000n,ns=n=>n%1000000000n;return [st.dev,st.ino,st.size,sec(st.mtimeNs),ns(st.mtimeNs),sec(st.ctimeNs),ns(st.ctimeNs)].join(':')}
// Metadata only: no content open, permission prompt, Run or provider call.
function resolveSourceSelection(project,file,selection){
 const folder=project.projectId;
 if(selection){validateSourceSelection(selection);if(selection.projectId!==folder||selection.path!==file)throw fail()}
 const rootId=selection?.rootId??folder;
 const matches=project.sources.filter(s=>s.project===folder&&s.root===rootId&&s.file===file&&s.enabled&&(!selection||s.id===selection.sourceId));
 const root=project.roots.find(r=>r.project===folder&&r.folder===rootId&&r.enabled);
 if(matches.length!==1||!root)throw fail();
 try{const absolute=bindings.sourcePath(root,file),st=fs.lstatSync(absolute,{bigint:true});if(selection?.identity&&identity(st)!==selection.identity)throw fail()}catch{throw fail()}
 return {root,source:matches[0]};
}
module.exports={validateSourceSelection,resolveSourceSelection,identity};
