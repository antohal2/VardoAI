'use strict';
const {createHash}=require('node:crypto');
const {compileMCPSchema,validateMCPValue}=require('./mcp-schema.mjs');
function inputSchema(raw){
 if(raw?.type!=='object'||raw.additionalProperties!==false||!Array.isArray(raw.required)||
    JSON.stringify(raw).length>2048||Object.keys(raw).some(k=>!['type','properties','required','additionalProperties','$schema'].includes(k)))throw Error('MCP schema');
 const schema=compileMCPSchema(raw);
 if(Object.keys(schema.properties).length>8)throw Error('MCP fields');
 for(const [key,field] of Object.entries(schema.properties)){
  if(!/^[A-Za-z][A-Za-z0-9_]{0,47}$/.test(key)||['constructor','prototype'].includes(key)||
     !['string','integer','boolean','number'].includes(field.type)||
     Object.keys(field).some(k=>!['type','maxLength','enum','minimum','maximum','minLength'].includes(k)))throw Error('MCP field');
 }
 return schema;
}
function parameters(schema,text){
 if(typeof text!=='string'||text.length>4000)throw Error('Проверьте параметры MCP.');
 const args=JSON.parse(text);
 validateMCPValue(schema,args);
 if(Object.values(args).some(x=>typeof x==='string'&&(x.includes('\0')||!x.isWellFormed())||typeof x==='number'&&(!Number.isFinite(x)||Math.abs(x)>Number.MAX_SAFE_INTEGER)))throw Error('Проверьте параметры MCP.');
 return args;
}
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
  result.push({id,kind,name,digest,...(row.schema?{schema:row.schema}:{})});
 }
 return result;
}
function publicTools(list){
 return list.map(({id,kind,name,schema})=>({id,kind,name:name.replace(/ · MCP :\d+$/,''),arguments:schema??(kind==='skill'?{}:{text:'string'})}));
}
function proposedInput(id,args,offered){
 const bad=()=>Error('Недоступный инструмент или неверные аргументы.');
 if(!args||typeof args!=='object'||Array.isArray(args))throw bad();
 const keys=Object.keys(args);
 if(id===null&&!keys.length)return {kind:'text'};
 const tool=offered.find(t=>t.id===id);
 if(!tool)throw bad();
 if(tool.schema)return {kind:'tool',tool,argument:JSON.stringify(parameters(tool.schema,JSON.stringify(args)))};
 if(tool.kind==='skill'&&!keys.length)return {kind:'tool',tool,argument:''};
 if(tool.kind==='skill'||keys.length!==1||keys[0]!=='text'||typeof args.text!=='string'||!args.text.trim()||args.text.length>4000||args.text.includes('\0'))throw bad();
 return {kind:'tool',tool,argument:args.text};
}
module.exports={capabilities,publicTools,proposedInput,inputSchema,parameters};
