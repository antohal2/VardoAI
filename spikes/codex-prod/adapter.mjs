import path from 'node:path';
import {scopedFiles,fail,checkCancelled} from '../../core/files.mjs';
const exact=(x,keys)=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join('|')===[...keys].sort().join('|');
// Trusted parent constructs one instance per owned child pipe and Core run.
// This object, its broker, resources and current epochs never enter the engine.
export function createCodexCoreAdapter({broker,signal,folder,file}) {
 const files=scopedFiles(folder,file),seen=new Set();
 return Object.freeze({async handle(frame){
  if(!exact(frame,['kind','callId','tool','arguments'])||frame.kind!=='callback'||typeof frame.callId!=='string'||!frame.callId||frame.callId.length>256||frame.tool!=='files_read'||!exact(frame.arguments,['path'])||frame.arguments.path!==file)throw fail('INVALID_CODEX_CALLBACK','Only the exact selected Core action is accepted');
  if(seen.has(frame.callId))throw fail('CODEX_CALL_REPLAY','Callback identity already consumed');
  seen.add(frame.callId);checkCancelled(signal);broker.fresh();
  const pin=files.metadata();
  const action=broker.prepare('files_read',{path:file},path.join(folder,file));
  const grant=await broker.authorize(action,{purpose:'Send selected synthetic file through the Codex Core callback'});
  const value=broker.dispatch(grant,guard=>{guard();return files.read(signal,true,pin)});
  checkCancelled(signal);broker.fresh();
  return {kind:'callback_result',callId:frame.callId,success:true,invocationId:action.invocation.invocationId,result:{path:value.path,text:value.text,sha256:value.sha256}};
 }});
}
