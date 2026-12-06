const path=require('node:path');
const tools=['*','managed_document_read','managed_document_write','module_settings','module_model_invoke','memory_read','memory_write','skills_read','mcp_call','terminal_execute','text_summarize','files_read','files_create_markdown','files_read_text','files_extract_document','files_write_text','files_move','files_list','files_search_paths','files_search_text'];
const modes=['rules','confirm','autonomous'];
const canonical=value=>JSON.stringify(value&&typeof value==='object'?Array.isArray(value)?value.map(v=>JSON.parse(canonical(v))):Object.fromEntries(Object.keys(value).sort().map(k=>[k,JSON.parse(canonical(value[k]))])):value);
function validateAction(action){
 const keys=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join()===k;
 if(!keys(action,'command,skill')||!keys(action.command,'argv,cwd,env,executable,maxOutputBytes,timeoutMs'))throw Error('Invalid bounded action');
 const c=action.command;
 if(![c.cwd,c.executable].every(p=>typeof p==='string'&&path.isAbsolute(p)&&path.normalize(p)===p&&!p.includes('\0'))||!Array.isArray(c.argv)||c.argv.length>128||!c.argv.every(a=>typeof a==='string'&&a.length<=4096&&!a.includes('\0'))||!c.env||typeof c.env!=='object'||Array.isArray(c.env)||!Object.entries(c.env).every(([k,v])=>['LANG','LC_ALL','TZ','TERM'].includes(k)&&typeof v==='string'&&v.length<=256&&!v.includes('\0'))||!Number.isInteger(c.timeoutMs)||c.timeoutMs<100||c.timeoutMs>45000||!Number.isInteger(c.maxOutputBytes)||c.maxOutputBytes<1024||c.maxOutputBytes>65536)throw Error('Invalid bounded command');
 if(action.skill!==null&&(!keys(action.skill,'handle,revision,sha256')||typeof action.skill.handle!=='string'||!/^skill:/.test(action.skill.handle)||!['revision','sha256'].every(k=>/^[a-f0-9]{64}$/.test(action.skill[k]))))throw Error('Invalid skill scope');
 return action;
}
function validateRule(rule){
 if(!rule||typeof rule!=='object'||Array.isArray(rule)||!['decision,project,resource,scope,tool','action,decision,project,resource,scope,tool'].includes(Object.keys(rule).sort().join())||!tools.includes(rule.tool)||!['allow','ask','deny'].includes(rule.decision)||!['global','project','root','resource'].includes(rule.scope))throw Error('Invalid policy rule');
 if(rule.scope==='global'){if(rule.project!==null||rule.resource!=='')throw Error('Invalid global scope')}
 else {if(typeof rule.project!=='string'||!path.isAbsolute(rule.project))throw Error('Invalid policy project');if(rule.scope==='project'){if(rule.resource!=='')throw Error('Invalid project scope')}else if(typeof rule.resource!=='string'||!path.isAbsolute(rule.resource)||path.normalize(rule.resource)!==rule.resource||rule.resource.includes('\0'))throw Error('Invalid resource scope')}
 if(Object.hasOwn(rule,'action')){validateAction(rule.action);if(rule.tool!=='terminal_execute'||rule.scope!=='resource'||rule.resource!==rule.action.command.cwd)throw Error('Invalid bounded policy scope')}
 return rule;
}
function effectivePermission({projectId,tool,resource,policy,action}){
 if(!policy||!modes.includes(policy.mode)||!Array.isArray(policy.rules))throw Error('Invalid policy snapshot');
 for(const {id,...rule} of policy.rules)validateRule(rule);
 const matching=policy.rules.filter(r=>(!Object.hasOwn(r,'action')||action&&canonical(r.action)===canonical(action))&&(r.project===null||r.project===projectId)&&(r.tool==='*'||r.tool===tool)&&(r.scope==='global'||r.scope==='project'||r.scope==='resource'&&r.resource===resource||r.scope==='root'&&(resource===r.resource||resource.startsWith(r.resource===path.sep?r.resource:r.resource+path.sep))));
 if(matching.some(r=>r.decision==='deny'))return 'deny';
 // A cwd/global wildcard is not permission for arbitrary executable code.
 const specificity=r=>({global:0,project:1,root:2,resource:3}[r.scope])*10000+(r.scope==='root'?r.resource.length:0)+(r.tool==='*'?0:1)+(Object.hasOwn(r,'action')?2:0);
 const top=Math.max(-1,...matching.map(specificity));const selected=matching.filter(r=>specificity(r)===top);
 let result=selected.some(r=>r.decision==='ask')?'ask':selected.length?'allow':tool==='files_read'||policy.mode==='autonomous'?'allow':'ask';
 if(tool==='terminal_execute'&&result==='allow'&&!selected.some(r=>r.action&&r.decision==='allow'))result='ask';
 // Confirm is a default, not an override of a specific explicit tool grant.
 if(policy.mode==='confirm'&&result==='allow'&&!selected.some(r=>r.decision==='allow'&&r.tool===tool&&r.scope!=='global'))result='ask';return result;
}
module.exports={validateRule,validateAction,effectivePermission,modes};