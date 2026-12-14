// An opaque worker or MCP peer cannot be certified local by its manifest. Serialize
// tightening the rule with all host entries that can start those consumers.
const opaque=new Set(['catalogTool','moduleModelActivate','openModuleUI','mcpConnect','mcpCall','mcpOAuthAuthorize','terminal','skillsScript','installGitHub']);
const fail=message=>Object.assign(Error(message),{code:message});
export function privacyAdmission({policy,consumers}){
 const running=new Map(),changing=new Set();
 return async function dispatch(project,key,args,call){
  const external=opaque.has(key)||key==='send'&&['installed','mcp','skill','terminal'].includes(args[0]?.modelFamily);
  if(external&&project){if(changing.has(project))throw fail('PRIVACY_POLICY_PENDING');policy.guard(project,{kind:'opaque-tool'});running.set(project,(running.get(project)??0)+1);try{return await call()}finally{const n=running.get(project)-1;if(n)running.set(project,n);else running.delete(project)}}
  if(key==='privacy'&&args[0]?.operation==='policy'&&args[0].localOnly===true){if(changing.has(project)||running.has(project)||consumers(project))throw fail('PRIVACY_CLOSE_ACTIVE_CONSUMERS');changing.add(project);try{return await call()}finally{changing.delete(project)}}
  return call();
 };
}
