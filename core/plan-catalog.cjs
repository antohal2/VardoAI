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
function publicTools(list){
 return list.map(({id,kind,name})=>({id,kind,name:name.replace(/ · MCP :\d+$/,''),arguments:kind==='skill'?{}:{text:'string'}}));
}
function proposedInput(id,args,offered){
 const bad=()=>Error('Недоступный инструмент или неверные аргументы.');
 if(!args||typeof args!=='object'||Array.isArray(args))throw bad();
 const keys=Object.keys(args);
 if(id===null&&!keys.length)return {kind:'text'};
 const tool=offered.find(t=>t.id===id);
 if(!tool)throw bad();
 if(tool.kind==='skill'&&!keys.length)return {kind:'tool',tool,argument:''};
 if(tool.kind==='skill'||keys.length!==1||keys[0]!=='text'||typeof args.text!=='string'||!args.text.trim()||args.text.length>4000||args.text.includes('\0'))throw bad();
 return {kind:'tool',tool,argument:args.text};
}
module.exports={capabilities,publicTools,proposedInput};
