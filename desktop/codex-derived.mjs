// Recover known provenance from Core records, not from Markdown or the caller.
import path from 'node:path';import {createHash} from 'node:crypto';
import {createFilesService,fail} from '../core/files.mjs';import {createLiveMemory} from '../core/live-memory.mjs';
export async function codexDerived({store,folder,file,sourceRoot=folder,runId,broker,signal,current,approve,artifactsFor}){
 const row=store.db.prepare("select e.run,e.detail from events e join runs r on r.id=e.run where r.folder=? and e.type='artifact:Artifact' and json_extract(e.detail,'$.path')=? order by e.rowid desc limit 1").get(folder,path.join(sourceRoot,file));if(!row)return null;
 const files=createFilesService({broker,projectId:folder,projectContext:()=>store.project(folder),signal});let memory;
 const artifacts=artifactsFor(folder,async(ids)=>{memory=await createLiveMemory({store,project:folder,runId,current,approve,files,journal:m=>store.record(runId,'memory:'+m.kind,JSON.stringify(m))}).authorize({ids,candidate:false});return memory.prepare('Codex · производный отчёт')});
 const {artifact,text}=await artifacts.open(row.run,JSON.parse(row.detail).id,files);if(createHash('sha256').update(text).digest('hex')!==artifact.sha256)throw fail('ARTIFACT_CHANGED','Artifact changed');
 return {lineage:artifact.lineage,sha256:artifact.sha256,async prepare(){const useSources=await files.prepareSources(artifact.lineage),useMemory=memory?await memory.prepare('Codex · использовать производный отчёт'):f=>f();return use=>useMemory(()=>useSources(use))}};
}
