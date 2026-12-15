'use strict';
const {createHash}=require('node:crypto');
const permissions=new Map([['sdk','module_model_invoke'],['module','text_summarize'],['skill','skills_read'],['mcp','mcp_call']]);
// Match the catalog broker's conservative deny semantics, never issue a grant.
function capabilities(project,{list,policy,binding}){
 if(!project)return [];
 const {rules}=policy(project),result=[];
 for(const {id,kind,name,global,enabled} of list(project)){
  const tool=permissions.get(kind);
  if(!global||!enabled||!tool||rules.some(r=>r.decision==='deny'&&(r.project===null||r.project===project)&&['*',tool].includes(r.tool)))continue;
  const row=binding(project,id);
  if(!row||row.kind!==kind)continue;
  const digest=createHash('sha256').update(JSON.stringify([project,id,row])).digest('hex');
  result.push({id,kind,name,digest});
 }
 return result;
}
module.exports={capabilities};
