import {scopedFiles,fail} from './files.mjs';
import bindings from './bindings.cjs';
// Trusted Core inputs, never a renderer-supplied candidate pool. Permission and
// project filters run before content extraction AND ranking (no ambient history).
export function assembleContext({projectId,bindings:projects,rank=items=>items,signal,read=(root,source)=>scopedFiles(root.folder,source.file).read(signal)}={}){
 const candidates=[];
 for(const project of projects){
  if(project.projectId!==projectId)continue;
  for(const source of project.sources){
   if(source.project!==projectId||!source.enabled)continue;
   const root=project.roots.find(r=>r.project===projectId&&r.folder===source.root&&r.enabled);
   if(!root)continue;
   bindings.verifyRoot(root);
   const extracted=read(root,source);
   candidates.push(Object.freeze({sourceId:source.id,projectId,root:root.folder,path:source.file,text:extracted.text,sha256:extracted.sha256}));
  }
 }
 const ranked=rank(Object.freeze(candidates));
 if(!Array.isArray(ranked)||ranked.some(x=>!candidates.includes(x))||new Set(ranked).size!==ranked.length)throw fail('SCOPE_DENIED','Ranker introduced unauthorized context');
 let bytes=0;const sources=[];for(const item of ranked){bytes+=Buffer.byteLength(item.text);if(bytes>512*1024)throw fail('CONTEXT_TOO_LARGE','Explicit context exceeds 512 KiB');sources.push(item)}
 return Object.freeze({sources:Object.freeze(sources),lineage:Object.freeze(sources.map(({text,...lineage})=>Object.freeze(lineage)))});
}
