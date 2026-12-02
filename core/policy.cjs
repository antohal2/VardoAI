const path=require('node:path');
const tools=['*','mcp_call','terminal_execute','text_summarize','files_read','files_create_markdown','files_read_text','files_write_text','files_move','files_list','files_search_paths','files_search_text'];
const modes=['rules','confirm','autonomous'];
function validateRule(rule){
 if(!rule||typeof rule!=='object'||Array.isArray(rule)||Object.keys(rule).sort().join()!=='decision,project,resource,scope,tool'||!tools.includes(rule.tool)||!['allow','ask','deny'].includes(rule.decision)||!['global','project','root','resource'].includes(rule.scope))throw Error('Invalid policy rule');
 if(rule.scope==='global'){if(rule.project!==null||rule.resource!=='')throw Error('Invalid global scope')}
 else {if(typeof rule.project!=='string'||!path.isAbsolute(rule.project))throw Error('Invalid policy project');if(rule.scope==='project'){if(rule.resource!=='')throw Error('Invalid project scope')}else if(typeof rule.resource!=='string'||!path.isAbsolute(rule.resource)||path.normalize(rule.resource)!==rule.resource||rule.resource.includes('\0'))throw Error('Invalid resource scope')}
 return rule;
}
function effectivePermission({projectId,tool,resource,policy}){
 if(!policy||!modes.includes(policy.mode)||!Array.isArray(policy.rules))throw Error('Invalid policy snapshot');
 for(const {id,...rule} of policy.rules)validateRule(rule);
 const matching=policy.rules.filter(r=>(r.project===null||r.project===projectId)&&(r.tool==='*'||r.tool===tool)&&(r.scope==='global'||r.scope==='project'||r.scope==='resource'&&r.resource===resource||r.scope==='root'&&(resource===r.resource||resource.startsWith(r.resource===path.sep?r.resource:r.resource+path.sep))));
 if(matching.some(r=>r.decision==='deny'))return 'deny';
 const specificity=r=>({global:0,project:1,root:2,resource:3}[r.scope])*10000+(r.scope==='root'?r.resource.length:0)+(r.tool==='*'?0:1);
 const top=Math.max(-1,...matching.map(specificity));const selected=matching.filter(r=>specificity(r)===top);
 let result=selected.some(r=>r.decision==='ask')?'ask':selected.length?'allow':tool==='files_read'||policy.mode==='autonomous'?'allow':'ask';
 if(policy.mode==='confirm'&&result==='allow')result='ask';return result;
}
module.exports={validateRule,effectivePermission,modes};