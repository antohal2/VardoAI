import {isDeepStrictEqual} from 'node:util';
import selection from './source-selection.cjs';
import bindings from './bindings.cjs';
import {scopedFiles,fail} from './files.mjs';
// A trusted per-run lease; renderer data supplies identity, never authority.
export function pinSelectedSource({projectId,file,source,projectContext,signal}){
 const ref=selection.validateSourceSelection(source);
 if(ref.projectId!==projectId)throw fail('STALE_SOURCE_SELECTION','Выберите источник текущего проекта заново');
 const resolve=()=>{const p=projectContext();if(p?.projectId!==projectId)throw fail('STALE_SOURCE_SELECTION','Project changed');const r=selection.resolveSourceSelection(p,file,ref),output=p.roots.find(r=>r.project===projectId&&r.folder===projectId&&r.enabled);if(!output)throw fail('SCOPE_DENIED','Output root unavailable');bindings.verifyRoot(output);return r};
 const selected=resolve(),files=scopedFiles(selected.root.folder,file,{outputFolder:projectId}),metadata=files.metadata();
 const fresh=()=>{resolve();if(!isDeepStrictEqual(files.metadata(),metadata))throw fail('STALE_SOURCE_SELECTION','Источник изменился. Выберите файл заново в «Файлах».')};
 const read=()=>{fresh();const result=files.read(signal,true,metadata);if(result.sha256!==ref.revision)throw fail('STALE_SOURCE_SELECTION','Ревизия источника изменилась. Выберите файл заново в «Файлах».');fresh();return result};
 return Object.freeze({ref,files,metadata,rootId:ref.rootId,sourceId:ref.sourceId,fresh,read,context(){fresh();const p=projectContext();return {...p,sources:p.sources.filter(s=>s.id===ref.sourceId)}}});
}
