'use strict';
// Persisted presentation state only. It never grants project, route or tool authority.
const {validateSourceSelection}=require('../core/source-selection.cjs');
function createDraftSession({db,validateSource=()=>{}}={}){
 db?.exec('CREATE TABLE IF NOT EXISTS chat_drafts_v1(binding TEXT PRIMARY KEY,payload TEXT NOT NULL)');
 const drafts=new Map(),key=(project,dialog)=>JSON.stringify([project,dialog]);
 const defaults=()=>({revision:0,plan026:'',prompt:'',file:'',source:null,runMode:'result',proposalDestination:'',modelFamily:'builtin',mcpConnection:'',mcpModelTool:'',moduleModelChoice:'',sending:false});
 const entry=(project,dialog)=>{const k=key(project,dialog);if(!drafts.has(k)){const saved=db?.prepare('select payload from chat_drafts_v1 where binding=?').get(k);drafts.set(k,{...defaults(),...(saved?JSON.parse(saved.payload):{}),sending:false})}return drafts.get(k)};
 const save=(project,dialog,d)=>{db?.prepare('insert or replace into chat_drafts_v1 values(?,?)').run(key(project,dialog),JSON.stringify({...d,sending:false}));drafts.set(key(project,dialog),d)};
 const read=(project,dialog)=>{const d=structuredClone(entry(project,dialog));if(d.source)try{validateSource(project,d.file,d.source)}catch(e){d.sourceIssue=e.message}return d};
 function update(project,dialog,request){
  const fields={plan026:8,prompt:16000,file:1024,runMode:20,proposalDestination:240,modelFamily:30,mcpConnection:300,mcpModelTool:300,moduleModelChoice:300};
  if(!request||Object.keys(request).some(k=>!['revision','patch'].includes(k))||!Number.isSafeInteger(request.revision)||!request.patch||Array.isArray(request.patch)||Object.entries(request.patch).some(([k,v])=>k==='source'?false:!Object.hasOwn(fields,k)||typeof v!=='string'||v.length>fields[k]))throw Error('INVALID_DRAFT');
  const d=entry(project,dialog);if(d.revision!==request.revision)return {ok:false,code:'DRAFT_CONFLICT',draft:read(project,dialog)};
  const patch=structuredClone(request.patch);
  if(Object.hasOwn(patch,'plan026')&&!['','plan','research'].includes(patch.plan026))throw Error('INVALID_DRAFT');
  if(Object.hasOwn(patch,'source')&&patch.source!==null){try{validateSourceSelection(patch.source);if(patch.source.projectId!==project||patch.file!==patch.source.path)throw Error();validateSource(project,patch.file,patch.source)}catch{throw Error('INVALID_DRAFT: выберите источник заново')}}
  if(Object.hasOwn(patch,'file')&&!Object.hasOwn(patch,'source'))patch.source=null;
  save(project,dialog,{...d,...patch,revision:d.revision+1});return {ok:true,draft:read(project,dialog)};
 }
 function consume(project,dialog,prompt){const d=entry(project,dialog);if(d.prompt===prompt)save(project,dialog,{...d,prompt:'',revision:d.revision+1})}
 async function submit(project,dialog,prompt,fn){const d=entry(project,dialog);if(d.sending)throw Error('DRAFT_ALREADY_SENT');d.sending=true;try{return await fn()}finally{entry(project,dialog).sending=false}}
 function adopt(project,dialog){if(!dialog)return;const source=entry(project,null),target=entry(project,dialog);if(target.revision===0&&source.revision>0){const move=()=>{save(project,dialog,{...source,sending:false,revision:1});save(project,null,defaults())};if(db){db.exec('begin immediate');try{move();db.exec('commit')}catch(e){db.exec('rollback');drafts.delete(key(project,dialog));drafts.delete(key(project,null));throw e}}else move()}}
 return {read,update,consume,submit,adopt};
}
module.exports={createDraftSession};
