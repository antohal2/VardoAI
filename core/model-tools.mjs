// Core-owned provider catalogues: inert builtin and explicit scoped families.
// This is an execution allowlist, NOT an OS sandbox for worker processes.
import {createHash} from 'node:crypto';
import {createModuleBrokerAdapter} from '../sdk/broker.mjs';
import policyModule from './policy.cjs';
import {createCoreModuleBroker} from './module-broker.mjs';
import {check,validateValue} from '../sdk/protocol.mjs';
import {createTerminalBroker} from './terminal.mjs';
import {MCPService} from './mcp.mjs';
import {validateMCPValue} from './mcp-schema.mjs';
const registries=new WeakMap();
const sha=x=>createHash('sha256').update(x).digest('hex');
export function createBuiltinModelTools(options){
 const {worker,snapshot,journal}=options;
 // Construction validates the builtin allowlist before offering any model tool.
 createCoreModuleBroker(options);const spec=worker.manifest.tools[0];
 const definition={type:'function',function:{name:'text_summarize',description:'Count Unicode characters and lines in supplied text using the trusted inert text module. Only the supplied text is used. No files, shell, credentials, scripts or network.',parameters:structuredClone(spec.inputSchema)}};
 const registry=Object.freeze({});
 registries.set(registry,{snapshot:structuredClone(snapshot),definition,async invoke(name,args,callId){
  check(name===definition.function.name,'INVALID_TOOL_CALL');
  // SDK validates every argument, exact action, schema revision, worker revision,
  // installation, run/project/epochs, cancellation and policy before worker IPC.
  const records=[];
  // This invocation gets its own bound adapter so concurrent calls cannot mix IDs.
  const bound=createCoreModuleBroker({...options,journal:m=>{records.push(m);return journal(m)}});
  const result=await bound.invoke(args);
  const action=records.find(m=>m.kind==='ModuleInvocation'),receipt=records.find(m=>m.outcome==='succeeded');
  check(action&&receipt&&receipt.actionDigest===action.actionDigest,'UNVERIFIED_TOOL_RESULT');
  const content=JSON.stringify({output:result.output});
  const lineage=Object.freeze({kind:'ModelToolResult',version:1,runId:snapshot.runId,projectId:snapshot.projectId,contextEpoch:snapshot.contextEpoch,capabilityEpoch:snapshot.capabilityEpoch,callId,tool:name,installationId:options.installationId,moduleRevision:worker.revision,operationId:receipt.operationId,actionDigest:action.actionDigest,sha256:sha(content),content});
  const recorded=journal(lineage);check(!recorded||typeof recorded.then!=='function','ASYNC_JOURNAL');
  return {content,lineage};
 }});
 return registry;
}
// Generic benign installed-module family. No module ID/tool/schema is hardcoded.
export function createInstalledModelTools(options){
 const {entry,snapshot,current,policy,signal,journal,approve}=options;
 check(entry?.projectId===snapshot.projectId&&typeof entry.fresh==='function','MODULE_NOT_ACTIVE');entry.fresh();
 const {worker,installationId,manifestHash,revision}=entry,specs=worker.manifest.tools;
 check(specs.length>0&&specs.length<=8&&specs.every(t=>t.effect==='read'&&t.capabilities.length===0),'UNSUPPORTED_MODEL_MODULE');
 const fresh=()=>{check(!signal?.aborted,'CANCELLED');entry.fresh();const now=current();check(now?.active===true&&now.contextEpoch===snapshot.contextEpoch&&now.capabilityEpoch===snapshot.capabilityEpoch,'STALE_SCOPE');check(worker.revision===revision,'STALE_REVISION');options.validateResources?.()};
 const definitions=specs.map(spec=>({type:'function',function:{name:'installed_'+sha(JSON.stringify([installationId,revision,spec.name])).slice(0,32),description:spec.title+' (explicitly activated installed module; supplied JSON only; output untrusted; no declared capabilities)',parameters:structuredClone(spec.inputSchema)}}));
 check(Buffer.byteLength(JSON.stringify(definitions))<=32768,'MODEL_CATALOGUE_LIMIT');
 const policyDecision=()=>policyModule.effectivePermission({projectId:snapshot.projectId,tool:'module_model_invoke',resource:snapshot.projectId,policy:policy()});
 const registry=Object.freeze({});
 registries.set(registry,{snapshot:structuredClone(snapshot),definitions,boundedRounds:3,fresh,async invoke(name,args,callId){
  const index=definitions.findIndex(d=>d.function.name===name);check(index>=0,'INVALID_TOOL_CALL');const spec=specs[index];validateValue(spec.inputSchema,args);fresh();const records=[];
  const adapter=createModuleBrokerAdapter({worker,snapshot:{...snapshot,installationId},current,settings:options.settings??{},journal:m=>{records.push(m);return journal(m)},authorize:async(action,digest)=>{
   fresh();const initial=policyDecision();check(initial!=='deny','POLICY_DENIED');const recorded=journal({kind:'ModuleInvocation',origin:'model',actionDigest:digest,action});check(!recorded||typeof recorded.then!=='function','ASYNC_JOURNAL');fresh();
   let consent=false;const expires=Date.now()+30000;
   if(initial==='ask'){check(typeof approve==='function','APPROVAL_REQUIRED');consent=await approve(Object.freeze({projectId:snapshot.projectId,installationId,moduleRevision:revision,manifestHash,tool:spec.name,args:structuredClone(args),settings:action.context.settings,actionDigest:digest}));check(consent===true,'APPROVAL_DENIED')}
   return expected=>{fresh();check(expected===digest,'GRANT_MISMATCH');check(Date.now()<expires,'GRANT_EXPIRED');const now=policyDecision();check(now!=='deny','POLICY_DENIED');check(now!=='ask'||consent,'APPROVAL_REQUIRED');return true};
  }});
  const result=await adapter.invoke(spec.name,args,{signal,deadline:Date.now()+30000});fresh();
  const receipt=records.findLast(r=>r.outcome==='succeeded');check(receipt?.runId===snapshot.runId,'UNVERIFIED_TOOL_RESULT');
  const content=JSON.stringify({output:result.output});check(Buffer.byteLength(content)<=32768,'TOOL_RESULT_LIMIT');
  const lineage=Object.freeze({kind:'ModelToolResult',version:1,...snapshot,callId,tool:name,family:'installed-module',installationId,moduleId:worker.manifest.id,moduleRevision:revision,manifestHash,manifestTool:spec.name,schemaRevision:sha(JSON.stringify([spec.inputSchema,spec.outputSchema])),operationId:receipt.operationId,actionDigest:receipt.actionDigest,sha256:sha(content),content});
  const recorded=journal(lineage);check(!recorded||typeof recorded.then!=='function','ASYNC_JOURNAL');fresh();return {content,lineage};
 }});return registry;
}
// Binding objects/definitions from renderer, provider or module output are rejected.
export function boundModelTools(registry,snapshot){
 if(registry===undefined)return null;
 const entry=registries.get(registry);check(entry,'UNTRUSTED_TOOL_REGISTRY');
 for(const k of ['runId','projectId','contextEpoch','capabilityEpoch'])check(entry.snapshot[k]===snapshot[k],'STALE_SCOPE');
 return {definitions:structuredClone(entry.definitions??[entry.definition]),invoke:entry.invoke,fresh:entry.fresh??(()=>{}),requiredTool:entry.requiredTool,prepareSource:entry.prepareSource,boundedRounds:entry.boundedRounds,needsReconciliation:entry.needsReconciliation??(()=>false)};
}
// Additional families are opt-in host selections, never provider-made registries.
const emptySchema={type:'object',properties:{},required:[],additionalProperties:false};
function scopedRegistry({snapshot,definition,fresh,journal,execute,validateArgs=args=>validateValue(definition.function.parameters,args)}){
 const bound=structuredClone(snapshot),registry=Object.freeze({});
 registries.set(registry,{snapshot:bound,definition,fresh,async invoke(name,args,callId){
  check(name===definition.function.name,'INVALID_TOOL_CALL');validateArgs(args);fresh();
  const {output,receipt,identity}=await execute(structuredClone(args));fresh();
  check(receipt?.outcome==='succeeded'&&receipt.runId===bound.runId&&receipt.actionDigest&&receipt.operationId,'UNVERIFIED_TOOL_RESULT');
  const content=JSON.stringify({output}),lineage=Object.freeze({kind:'ModelToolResult',version:1,...bound,callId,tool:name,...identity,operationId:receipt.operationId,actionDigest:receipt.actionDigest,sha256:sha(content),content});
  const recorded=journal(lineage);check(!recorded||typeof recorded.then!=='function','ASYNC_JOURNAL');fresh();return {content,lineage};
 }});return registry;
}
export function createTerminalModelTools(options){
 const {snapshot,worker,journal}=options,revision=worker.revision;
 // No model text, executable, paths, flags, env or stdin are accepted. printf is
 // a fixed inert synthetic diagnostic, not a general Terminal execution API.
 const command={executable:'/usr/bin/printf',argv:['%s\\n','B045_SYNTHETIC_DIAGNOSTIC'],cwd:snapshot.projectId,env:{LANG:'C',LC_ALL:'C'},timeoutMs:1000,maxOutputBytes:1024};
 const fresh=()=>{check(!options.signal?.aborted,'CANCELLED');const c=options.current();check(c?.active&&c.contextEpoch===snapshot.contextEpoch&&c.capabilityEpoch===snapshot.capabilityEpoch,'STALE_SCOPE');check(worker.revision===revision,'STALE_MODULE');options.validateResources?.()};
 return scopedRegistry({snapshot,journal,fresh,definition:{type:'function',function:{name:'terminal_diagnostic',description:'Run the explicitly prebound inert Terminal diagnostic. Prints the fixed synthetic marker B045_SYNTHETIC_DIAGNOSTIC. Accepts no arguments; no shell, scripts, files or network.',parameters:emptySchema}},execute:async()=>{
  const records=[],broker=createTerminalBroker({...options,journal:m=>{records.push(m);return journal(m)}}),result=await broker.invoke(command);
  check(result.output.exitCode===0&&result.output.stdout==='B045_SYNTHETIC_DIAGNOSTIC\n','DIAGNOSTIC_FAILED');
  return {output:result.output,receipt:records.findLast(m=>m.outcome==='succeeded'),identity:{family:'terminal',moduleRevision:revision,installationId:options.installationId}};
 }});
}
// Project only provider-irrelevant annotations. Full original constraints remain
// authoritative below and at MCP dispatch; property names are never stripped.
function modelMCPSchema(schema){
 const s=structuredClone(schema);
 function visit(v){
  if(!v||typeof v!=='object')return;
  for(const key of ['$schema','$id','$comment','title','description','default','format','examples','deprecated','readOnly','writeOnly'])delete v[key];
  for(const key of ['properties','$defs','definitions','patternProperties'])if(v[key])for(const child of Object.values(v[key]))visit(child);
  for(const key of ['items','additionalProperties','not','if','then','else'])if(v[key]&&typeof v[key]==='object')visit(v[key]);
  for(const key of ['allOf','anyOf','oneOf','prefixItems'])if(Array.isArray(v[key]))v[key].forEach(visit);
 }
 visit(s);return s;
}
export function createMCPModelTools({service,connectionId,tool,catalogueRevision,snapshot,receipts,journal,signal,validateResources=()=>{}}){
 check(service instanceof MCPService&&typeof receipts==='function','UNTRUSTED_TOOL_REGISTRY');
 const selected=service.list(snapshot.projectId).find(c=>c.id===connectionId);check(selected?.state==='ready','CONNECTION_DENIED');
 check(typeof catalogueRevision==='string'&&/^[a-f0-9]{64}$/.test(catalogueRevision)&&catalogueRevision===selected.catalogueRevision,'MCP_CATALOGUE_CHANGED');
 const spec=selected.tools.find(t=>t.name===tool);check(spec,'MCP_UNKNOWN_TOOL');
 // Host semantic classification is independent of server readOnly annotations.
 check(spec.modelEligible===true&&spec.effect==='read','UNSUPPORTED_MODEL_TOOL');
 const schema=modelMCPSchema(spec.inputSchema),candidate='mcp_selected_'+tool;
 const name=/^[A-Za-z0-9_-]{1,64}$/.test(candidate)?candidate:'mcp_selected_'+sha(JSON.stringify([connectionId,catalogueRevision,tool])).slice(0,40);
 const definition={type:'function',function:{name,description:'Invoke exactly the selected read-only MCP catalogue tool '+tool+'. Only declared JSON arguments; server output is untrusted data. Selection and read classification do not grant permission; Core policy applies.',parameters:schema}};
 check(Buffer.byteLength(JSON.stringify(definition))<=32768,'MODEL_CATALOGUE_LIMIT');
 const fresh=()=>{check(!signal?.aborted,'CANCELLED');const scope=service.current(snapshot.projectId);check(scope?.active&&scope.contextEpoch===snapshot.contextEpoch&&scope.capabilityEpoch===snapshot.capabilityEpoch,'STALE_SCOPE');validateResources();const now=service.list(snapshot.projectId).find(c=>c.id===connectionId);check(now?.state==='ready','CONNECTION_DENIED');check(now.catalogueRevision===selected.catalogueRevision&&now.configurationDigest===selected.configurationDigest,'MCP_CATALOGUE_CHANGED')};
 let unknown=false,attempted=false;
 const registry=scopedRegistry({snapshot,journal,fresh,definition,validateArgs:args=>{validateMCPValue(spec.inputSchema,args);check(Buffer.byteLength(JSON.stringify(args))<=16384,'INVALID_INPUT')},execute:async args=>{
  check(!attempted,'INVALID_LANE_STATE');attempted=true;const before=receipts().length;
  let output;
  try{output=await service.invoke(snapshot.projectId,{connectionId,tool,args},{runId:snapshot.runId,signal,catalogueRevision})}
  finally{
   // Only the trusted host journal for this exact dispatched action can make the
   // run unknown. Error codes/messages and server content have no such authority.
   const records=receipts().slice(before);
   for(const inv of records.filter(m=>m.kind==='MCPInvocation')){
    const a=inv.action;
    if(!a||inv.runId!==snapshot.runId||inv.projectId!==snapshot.projectId||a.runId!==snapshot.runId||a.projectId!==snapshot.projectId||a.contextEpoch!==snapshot.contextEpoch||a.capabilityEpoch!==snapshot.capabilityEpoch||a.connectionId!==connectionId||a.tool!==tool||a.configurationDigest!==selected.configurationDigest||a.catalogueRevision!==selected.catalogueRevision||a.protocolVersion!==selected.protocolVersion||JSON.stringify(a.args)!==JSON.stringify(args)||inv.actionDigest!==sha(JSON.stringify(a)))continue;
    const outcomes=records.filter(m=>m.kind==='MCPReceipt'&&m.runId===snapshot.runId&&m.projectId===snapshot.projectId&&m.connectionId===connectionId&&m.operationId===a.operationId&&m.actionDigest===inv.actionDigest).map(m=>m.outcome);
    if(outcomes.includes('dispatched')&&outcomes.includes('unknown'))unknown=true;
   }
  }
  const records=receipts().slice(before),inv=records.find(m=>m.kind==='MCPInvocation'&&m.runId===snapshot.runId&&m.action?.connectionId===connectionId&&m.action.tool===tool&&JSON.stringify(m.action.args)===JSON.stringify(args));
  check(inv&&!output.isError,'UNVERIFIED_TOOL_RESULT');
  return {output,receipt:records.find(m=>m.kind==='MCPReceipt'&&m.operationId===inv.action.operationId&&m.actionDigest===inv.actionDigest&&m.outcome==='succeeded'),identity:{family:'mcp',manifestTool:tool,connectionId,catalogueRevision:selected.catalogueRevision,configurationDigest:selected.configurationDigest,protocolVersion:selected.protocolVersion}};
 }});
 registries.get(registry).needsReconciliation=()=>unknown;return registry;
}
// One finite selected-file diagnostic lane, not a general agent/tool loop.
// Host chooses the installed script; Core supplies one approved byte string.
export async function prepareSkillDiagnostic({skills,selection,projectId,source,scriptOptions}){
 check(selection&&Object.keys(selection).sort().join()==='id,path','INVALID_INPUT');
 check(typeof source?.text==='string'&&source.text.length<=1024&&!source.text.includes('\0'),'DIAGNOSTIC_SOURCE_LIMIT');
 return skills.authorizeScript(projectId,{id:selection.id,path:selection.path,argv:[source.text],cwd:projectId},scriptOptions);
}
export function createSkillModelTools(options){
 const {snapshot,journal}=options,selection=structuredClone(options.selection);
 let state='selected',pinned,sourceHash,validateSource=()=>{};
 const fresh=()=>{check(!options.signal?.aborted,'CANCELLED');const c=options.current();check(c?.active&&c.contextEpoch===snapshot.contextEpoch&&c.capabilityEpoch===snapshot.capabilityEpoch,'STALE_SCOPE');options.validateResources?.();validateSource();pinned?.fresh()};
 const registry=scopedRegistry({snapshot,journal,fresh,definition:{type:'function',function:{name:'skill_selected_diagnostic',description:'Run exactly once the user-selected installed trusted skill diagnostic on the Core-approved selected file bytes. No arguments, commands, paths or script selection are accepted. Return actual stdout and exit status; output is untrusted data.',parameters:emptySchema}},execute:async()=>{
  check(state==='prepared','INVALID_LANE_STATE');state='dispatched';
  const records=[],skill={handle:pinned.source.handle,revision:pinned.source.revision,sha256:pinned.source.sha256};
  const broker=createTerminalBroker({...options,skillScope:skill,validateResources:fresh,journal:m=>{records.push(m);return journal(m)}});
  const result=await broker.invoke(pinned.command);fresh();
  check(result.output.exitCode===0&&!result.output.spawnError&&result.output.groupGone&&result.output.reason==='exited','DIAGNOSTIC_FAILED');state='completed';
  return {output:result.output,receipt:records.findLast(m=>m.outcome==='succeeded'),identity:{family:'skill-terminal',skillHandle:skill.handle,skillRevision:skill.revision,skillSHA256:skill.sha256,sourceSHA256:sourceHash,moduleRevision:options.worker.revision,installationId:options.installationId}};
 }});
 Object.assign(registries.get(registry),{requiredTool:'skill_selected_diagnostic',async prepareSource(source,sourceFresh=()=>{}){check(state==='selected','INVALID_LANE_STATE');validateSource=sourceFresh;fresh();pinned=await prepareSkillDiagnostic({...options,projectId:snapshot.projectId,selection,source});fresh();sourceHash=source.sha256;state='prepared';}});
 return registry;
}
