// Host-only IPC selection and projection of receipt-backed MCP model results.
const {createHash}=require('node:crypto');
const sha=x=>createHash('sha256').update(x).digest('hex');
function validateMCPSelection(s){
 if(!s||Object.getPrototypeOf(s)!==Object.prototype||Object.keys(s).sort().join()!=='catalogueRevision,connectionId,tool'||typeof s.connectionId!=='string'||!s.connectionId||s.connectionId.length>128||typeof s.tool!=='string'||!/^[A-Za-z0-9_.-]{1,128}$/.test(s.tool)||typeof s.catalogueRevision!=='string'||!/^[a-f0-9]{64}$/.test(s.catalogueRevision))throw Error('UNSUPPORTED_MODEL_TOOL');
 return {connectionId:s.connectionId,tool:s.tool,catalogueRevision:s.catalogueRevision};
}
function validatedMCPResults(run,events){
 const results=[];
 for(const row of events){
  if(row.kind!=='ModelToolResult'||row.family!=='mcp'||typeof row.manifestTool!=='string'||row.runId!==run.id||row.projectId!==run.folder||typeof row.content!=='string'||row.content.length>1048576||sha(row.content)!==row.sha256)continue;
  const inv=events.find(e=>e.kind==='MCPInvocation'&&e.runId===run.id&&e.projectId===run.folder&&e.actionDigest===row.actionDigest&&e.action?.operationId===row.operationId);
  const a=inv?.action;
  if(!a||a.effect!=='read'||sha(JSON.stringify(a))!==row.actionDigest||a.tool!==row.manifestTool||['runId','projectId','connectionId','operationId','contextEpoch','capabilityEpoch','catalogueRevision','configurationDigest','protocolVersion'].some(k=>a[k]!==row[k]))continue;
  const receipt=events.find(e=>e.kind==='MCPReceipt'&&e.runId===row.runId&&e.projectId===row.projectId&&e.connectionId===row.connectionId&&e.operationId===row.operationId&&e.actionDigest===row.actionDigest&&e.outcome==='succeeded');
  if(!receipt)continue;
  try{const output=JSON.parse(row.content).output;if(output.isError!==false||!output.structuredContent||typeof output.structuredContent!=='object'||Array.isArray(output.structuredContent))continue;results.push({tool:row.manifestTool,callId:row.callId,connectionId:row.connectionId,args:structuredClone(a.args),operationId:row.operationId,actionDigest:row.actionDigest,sha256:row.sha256,structuredContent:output.structuredContent})}catch{}
 }
 return results;
}
module.exports={validateMCPSelection,validatedMCPResults};
