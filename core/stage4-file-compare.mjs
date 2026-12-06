// Trusted, read-only S06 composition of TWO existing files_read_text actions.
// This is not a new provider tool or a permission grant. No write operation here.
import {validateFilesRequest} from './contracts.mjs';
const fail=code=>Object.assign(Error(code),{code});
const exact=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(',')===[...keys].sort().join(',');
export function validateTextComparison(r){
 if(!exact(r,['operation','left','right'])||r.operation!=='compare_text')throw fail('INVALID_INPUT');
 for(const s of [r.left,r.right]){
  if(!exact(s,['rootId','path','revision','identity'])||typeof s.revision!=='string'||!/^([a-f0-9]{64})$/.test(s.revision)||typeof s.identity!=='string'||s.identity.length>200||!/^\d+:\d+:\d+:\d+:\d+:\d+:\d+$/.test(s.identity))throw fail('INVALID_INPUT');
  validateFilesRequest({operation:'read_text',rootId:s.rootId,path:s.path});
 }
 return r;
}
export function createTextComparison({broker,rootFor,canonicalResource,projectContext,textExtensions,extension,readTextSnapshot}){
 return async function compareText(input){
  const request=structuredClone(input);validateTextComparison(request);
  const sides=[request.left,request.right],checks=[];
  function freshSource(s){
   const root=rootFor(s.rootId),resource=canonicalResource(root,s.path);
   if(!textExtensions.has(extension(s.path).toLowerCase()))throw fail('UNSUPPORTED_FILE');
   if(projectContext().sources?.some(x=>x.root===s.rootId&&x.file===s.path&&!x.enabled))throw fail('SOURCE_REVOKED');
   return resource;
  }
  function snapshot(s,guard){
   freshSource(s);guard();const read=readTextSnapshot(s);
   if(read.identity!==s.identity||read.revision!==s.revision)throw fail('STALE_SOURCE');
   return {...read,source:{...s}};
  }
  try{
   const resources=sides.map(freshSource);
   if(resources[0]===resources[1])throw fail('SAME_SOURCE');
   // Authorize BOTH paths before opening either. Resource-specific deny and
   // revocation are checked again by every dispatch and retained private guard.
   for(const [i,s] of sides.entries())checks.push({s,grant:await broker.authorize(broker.prepare('files_read_text',{rootId:s.rootId,path:s.path},resources[i]),{purpose:'Read-only comparison of two explicitly selected text identities',summary:JSON.stringify(s)})});
   const guards=[],reads=checks.map(({s,grant})=>broker.dispatch(grant,guard=>{guards.push(guard);return snapshot(s,guard)}));
   // Success journaling is host code. Reopen/revalidate both identities AFTER it
   // with no await before publication; suppress all contents on any mismatch.
   for(const [i,s] of sides.entries())snapshot(s,guards[i]);
   for(const [i,s] of sides.entries()){freshSource(s);guards[i]();}
   broker.fresh();
   return {left:reads[0],right:reads[1],different:reads[0].sha256!==reads[1].sha256,completeness:'complete',snapshot:true,readOnly:true,scope:'Two bounded UTF-8 snapshots, sequentially revalidated; not an atomic joint filesystem snapshot'};
  }catch(e){broker.cancelPending(e);throw e;}
 };
}
