'use strict';
// Ephemeral presentation state only. It never grants project, route or tool authority.
function createDraftSession(){
 const drafts=new Map(),key=(project,dialog)=>JSON.stringify([project,dialog]);
 const defaults=()=>({revision:0,prompt:'',file:'',runMode:'result',proposalDestination:'',modelFamily:'builtin',mcpConnection:'',mcpModelTool:'',moduleModelChoice:'',sending:false});
 const entry=(project,dialog)=>{const k=key(project,dialog);if(!drafts.has(k))drafts.set(k,defaults());return drafts.get(k)};
 const read=(project,dialog)=>({...entry(project,dialog)});
 function update(project,dialog,request){
  const fields={prompt:16000,file:1024,runMode:20,proposalDestination:240,modelFamily:30,mcpConnection:300,mcpModelTool:300,moduleModelChoice:300};
  if(!request||Object.keys(request).some(k=>!['revision','patch'].includes(k))||!Number.isSafeInteger(request.revision)||!request.patch||Array.isArray(request.patch)||Object.entries(request.patch).some(([k,v])=>!Object.hasOwn(fields,k)||typeof v!=='string'||v.length>fields[k]))throw Error('INVALID_DRAFT');
  const d=entry(project,dialog);if(d.revision!==request.revision)return {ok:false,code:'DRAFT_CONFLICT',draft:read(project,dialog)};
  Object.assign(d,request.patch);d.revision++;return {ok:true,draft:read(project,dialog)};
 }
 function consume(project,dialog,prompt){const d=entry(project,dialog);if(d.prompt===prompt){d.prompt='';d.revision++}}
 async function submit(project,dialog,prompt,fn){const d=entry(project,dialog);if(d.sending)throw Error('DRAFT_ALREADY_SENT');d.sending=true;try{return await fn()}finally{d.sending=false}}
 function adopt(project,dialog){if(!dialog)return;const source=entry(project,null),target=entry(project,dialog);if(target.revision===0&&source.revision>0){Object.assign(target,{...source,sending:false,revision:1});drafts.set(key(project,null),defaults())}}
 return {read,update,consume,submit,adopt};
}
module.exports={createDraftSession};
