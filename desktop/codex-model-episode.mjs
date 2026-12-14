import {boundModelTools} from '../core/model-tools.mjs';
import {check,exact} from '../sdk/protocol.mjs';
const freeze=o=>{if(o&&typeof o==='object'){for(const v of Object.values(o))freeze(v);Object.freeze(o)}return o};
// Only a Core registry capability resolves. No endpoint, executable, credential or
// host dispatch handle is part of the serialized catalogue. Data is never authority.
export function codexModelEpisode({source,snapshot,registry}){
 const bound=boundModelTools(registry,snapshot);check(bound,'UNTRUSTED_TOOL_REGISTRY');
 const catalogue=freeze(bound.definitions.map(({function:f})=>({name:f.name,description:f.description,parameters:structuredClone(f.parameters)})));
 const names=new Set(catalogue.map(x=>x.name));check(names.size===catalogue.length&&names.size>=1&&names.size<=8&&catalogue.every(x=>/^(?:installed_[a-f0-9]{32}|mcp_selected_[\w-]+|terminal_diagnostic|skill_selected_diagnostic)$/.test(x.name)&&x.name.length<=64)&&Buffer.byteLength(JSON.stringify(catalogue))<=32768,'INVALID_TOOL_CATALOGUE');
 const seen=new Set(),fresh=()=>{source.fresh();bound.fresh()};fresh();let phase='source',lineage;
 return Object.freeze({catalogue,fresh,registryFresh:bound.fresh,complete:()=>phase==='complete',needsReconciliation:bound.needsReconciliation,toolLineage:()=>lineage,async reply(frame,deliver){
  fresh();check(exact(frame,['kind','tool','callId','arguments'])&&frame.kind==='callback'&&typeof frame.callId==='string'&&frame.callId.length>0&&frame.callId.length<=256&&!seen.has(frame.callId),'INVALID_CODEX_CALLBACK');
  if(phase==='source'){check(frame.tool==='files_read','INVALID_LANE_STATE');seen.add(frame.callId);phase='reading';let result;await source.reply(frame,r=>{result=r});check(result?.success===true,'UNVERIFIED_TOOL_RESULT');fresh();if(bound.prepareSource)await bound.prepareSource(result.result,source.fresh);fresh();deliver(result);phase='tool';return}
  check(phase==='tool'&&names.has(frame.tool),'INVALID_TOOL_CALL');seen.add(frame.callId);phase='dispatching';const actual=await bound.invoke(frame.tool,frame.arguments,frame.callId);fresh();check(actual.lineage?.runId===snapshot.runId&&actual.lineage.projectId===snapshot.projectId&&actual.lineage.callId===frame.callId&&actual.lineage.tool===frame.tool&&actual.lineage.actionDigest&&actual.lineage.operationId,'UNVERIFIED_TOOL_RESULT');lineage=actual.lineage;deliver({kind:'callback_result',callId:frame.callId,success:true,result:JSON.parse(actual.content)});phase='complete';
 }});
}
