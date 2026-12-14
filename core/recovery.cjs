// Startup-only reconciliation of the trusted Core v1 durable journal.
// This module never executes tools, restores grants, opens result paths, or replays
// provider requests. Single Store owner is required, as for the existing Store.
const {randomUUID,createHash}=require('node:crypto');
const active=new Set(['В очереди','Ожидает ресурс','Выполняется','Ожидает подтверждения','Останавливается']);
const terminal=new Set(['succeeded','failed','unknown','cancelled_before_dispatch']);
const outcomes=new Set(['prepared','authorized','dispatched',...terminal]);
// Closed read-only registry: unknown/new tools MUST NOT be inferred to be reads.
const reads=new Set(['files_read','files_read_text','files_extract_document','files_list','files_search_paths','files_search_text']);
const binding=['version','runId','sessionId','projectId','contextEpoch','capabilityEpoch'];
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(x);
const bound=(m,run)=>binding.every(k=>m[k]===run[k]);
const requireThat=ok=>{if(!ok)throw Error('INVALID_RECOVERY_JOURNAL')};
// Deliberately narrow persisted-v1 reader, not a second authority/dispatch API.
// A schema this reader does not understand is reconciliation-required, not safe.
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const text=x=>typeof x==='string'&&x.length>0&&x.length<=4096;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const conforms=(x,shape)=>object(x)&&Object.keys(x).sort().join('|')===Object.keys(shape).sort().join('|')&&Object.entries(shape).every(([key,test])=>test(x[key]));
const relative=x=>text(x)&&x.length<=1024&&!x.startsWith('/')&&![0,92].some(code=>x.includes(String.fromCharCode(code)))&&!x.split('/').some(p=>!p||p==='.'||p==='..');
const revision=x=>x===null||hash(x),cursor=x=>x===null||uuid(x),limit=x=>Number.isSafeInteger(x)&&x>0&&x<=100;
const argsShapes={files_read:{path:text},files_create_markdown:{name:text,sha256:hash},files_read_text:{rootId:text,path:relative},files_extract_document:{rootId:text,path:relative,expectedRevision:revision},files_list:{rootId:text,path:x=>x===''||relative(x),limit,cursor},files_search_paths:{rootId:text,query:text,limit,cursor},files_search_text:{rootId:text,query:text,limit,cursor},files_write_text:{rootId:text,path:relative,sha256:hash,expectedRevision:revision},files_move:{rootId:text,path:relative,destinationRootId:text,destination:relative,expectedRevision:hash}};
const fields={Run:['model','connectionId'],ToolInvocation:['invocationId','tool','args'],Receipt:['receiptId','invocationId','outcome','detail']};
function analyze(row,events){
 const messages=events.filter(e=>['v1:Run','v1:ToolInvocation','v1:Receipt'].includes(e.type));
 if(!messages.length)return null; // Legacy / other adapters retain conservative fallback.
 const invocations=new Map();let run;
 for(const event of messages){
  const m=JSON.parse(event.detail);
  requireThat(object(m)&&Object.hasOwn(fields,m.kind)&&event.type==='v1:'+m.kind&&Object.keys(m).sort().join('|')===[...binding,'kind',...fields[m.kind]].sort().join('|')&&m.version===1&&uuid(m.runId)&&m.runId===row.id&&m.projectId===row.folder);
  if(m.kind==='Run'){
   requireThat(!run&&text(m.model)&&text(m.projectId)&&uuid(m.sessionId)&&Number.isSafeInteger(m.contextEpoch)&&m.contextEpoch>0&&Number.isSafeInteger(m.capabilityEpoch)&&m.capabilityEpoch>0&&['lmstudio','files','codex-subscription'].includes(m.connectionId));run=m;continue;
  }
  requireThat(run&&bound(m,run)&&uuid(m.invocationId));
  if(m.kind==='ToolInvocation'){
   requireThat(!invocations.has(m.invocationId)&&Object.hasOwn(argsShapes,m.tool)&&conforms(m.args,['files_search_text','files_search_paths'].includes(m.tool)&&Object.hasOwn(m.args,'path')?{...argsShapes[m.tool],path:relative}:argsShapes[m.tool]));
   invocations.set(m.invocationId,{invocation:m,last:null,dispatched:false});
  }else{
   const action=invocations.get(m.invocationId);
   requireThat(action&&uuid(m.receiptId)&&outcomes.has(m.outcome)&&object(m.detail)&&Object.entries(m.detail).every(([key,value])=>['path','sha256','code'].includes(key)&&(key==='sha256'?hash(value):text(value))));
   // Never interpret contradictory terminal records as proof of non-execution.
   requireThat(!action.last||!terminal.has(action.last.outcome));
   if(['succeeded','failed','unknown'].includes(m.outcome))requireThat(action.dispatched);
   if(['prepared','authorized'].includes(m.outcome))requireThat(!action.dispatched);
   if(m.outcome==='dispatched'){requireThat(!action.dispatched);action.dispatched=true}
   action.last=m;
  }
 }
 requireThat(run);
 return {run,actions:[...invocations.values()]};
}
// Closed reader for Core-owned MCP records, NOT provider content or failure text.
// This only recognizes durable unknown evidence; it does not settle unfinished
// calls, infer reads from server hints, mint MCP receipts or revive connections.
function mcpUnknown(row,events,run){
 const actions=new Map();let unknown=false;
 const epoch=x=>Number.isSafeInteger(x)&&x>0;
 const scope=m=>m.runId===row.id&&m.projectId===row.folder;
 for(const event of events){
  if(!['mcp:MCPInvocation','mcp:MCPReceipt'].includes(event.type))continue;
  let m;try{m=JSON.parse(event.detail)}catch{continue}
  if(!object(m))continue;
  if(event.type==='mcp:MCPInvocation'){
   const a=m.action;
   if(!conforms(m,{kind:x=>x==='MCPInvocation',runId:uuid,projectId:text,action:object,actionDigest:hash})||!scope(m)||!conforms(a,{
    providerKind:x=>x==='mcp',connectionId:uuid,configurationDigest:hash,
    protocolVersion:x=>['2025-11-25','2025-06-18'].includes(x),
    serverInfo:x=>conforms(x,{name:text,version:text}),catalogueRevision:hash,
    projectId:text,runId:uuid,operationId:uuid,tool:x=>typeof x==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(x),
    args:object,contextEpoch:epoch,capabilityEpoch:epoch,effect:x=>['external','read'].includes(x)
   })||!scope(a)||m.actionDigest!==createHash('sha256').update(JSON.stringify(a)).digest('hex')||
    run&&['contextEpoch','capabilityEpoch'].some(k=>a[k]!==run[k]))continue;
   // Ambiguous duplicate operation identity cannot establish a trusted chain.
   if(actions.has(a.operationId)){actions.set(a.operationId,null);continue}
   actions.set(a.operationId,{action:a,digest:m.actionDigest,last:null});
  }else{
   if(!conforms(m,{kind:x=>x==='MCPReceipt',runId:uuid,projectId:text,connectionId:uuid,operationId:uuid,actionDigest:hash,outcome:x=>['prepared','dispatched','succeeded','tool_error','protocol_error','cancelled_before_dispatch','unknown'].includes(x)})||!scope(m))continue;
   const entry=actions.get(m.operationId);
   if(!entry||m.connectionId!==entry.action.connectionId||m.actionDigest!==entry.digest)continue;
   const previous=entry.last;
   if(m.outcome==='prepared'&&previous===null)entry.last='prepared';
   else if(m.outcome==='dispatched'&&previous==='prepared')entry.last='dispatched';
   // MCPService can journal success before a post-result guard fails and then
   // journal unknown. That uncertainty must not be hidden by the earlier success.
   else if(m.outcome==='unknown'&&['dispatched','succeeded','tool_error','protocol_error','unknown'].includes(previous)){
    unknown=true;entry.last='unknown';
   }else if(['succeeded','tool_error','protocol_error'].includes(m.outcome)&&previous==='dispatched')entry.last=m.outcome;
   else if(m.outcome==='cancelled_before_dispatch'&&[null,'prepared','dispatched'].includes(previous))entry.last=m.outcome;
   else actions.set(m.operationId,null);
  }
 }
 return unknown;
}
function reconcile(db){
 db.exec('BEGIN IMMEDIATE');
 try{
  const insert=db.prepare('insert into events values (?,(select coalesce(max(seq),0)+1 from events where run=?),?,?)');
  const append=(id,type,message)=>insert.run(id,id,type,JSON.stringify(message));
  for(const row of db.prepare('select * from runs').all()){
   const events=db.prepare('select type,detail from events where run=? order by seq').all(row.id);
   let analysis,invalid=false;try{analysis=analyze(row,events)}catch{invalid=true}
   const isActive=active.has(row.status),hasMCPUnknown=mcpUnknown(row,events,analysis?.run);
   let unknown=invalid||hasMCPUnknown,changed=false;
   if(analysis){
    for(const action of analysis.actions){
     let outcome=action.last?.outcome;
     if(!terminal.has(outcome)){
      outcome=!action.dispatched?'cancelled_before_dispatch':reads.has(action.invocation.tool)?'failed':'unknown';
      const {kind,invocationId,tool,args,...context}=action.invocation;
      append(row.id,'v1:Receipt',{...context,kind:'Receipt',receiptId:randomUUID(),invocationId,outcome,detail:{code:!action.dispatched?'CORE_RESTART_BEFORE_DISPATCH':outcome==='unknown'?'CORE_RESTART_EFFECT_UNKNOWN':'CORE_RESTART_READ_INTERRUPTED',...(typeof action.last?.detail.path==='string'?{path:action.last.detail.path}:{})}});
      changed=true;
     }
     if(outcome==='unknown')unknown=true;
    }
   }
   // Other adapters have independent contracts. Do not invent receipts for them
   // or infer safe interruption from a v1 read alongside an unfinished worker.
   const otherAdapter=events.some(e=>/^(terminal|mcp|sdk|sdk-ui|model-tool):/.test(e.type));
   let status=row.status;
   if(unknown)status='Нужна проверка результата';
   else if(isActive)status=analysis&&!otherAdapter?'Прервано':['В очереди','Ожидает ресурс'].includes(row.status)?'Прервано':'Нужна проверка результата';
   if(status!==row.status||changed){
    db.prepare('update runs set status=? where id=?').run(status,row.id);
    // Preserve the event-free fallback unless a bound trusted journal supplied
    // recovery evidence. Keep original results and all adapter records intact.
    if(analysis||invalid||hasMCPUnknown)append(row.id,'recovery:Run',{version:1,runId:row.id,previousStatus:row.status,status,replay:false,code:invalid?'INVALID_RECOVERY_JOURNAL':hasMCPUnknown?'CORE_RESTART_MCP_EFFECT_UNKNOWN':'CORE_RESTART_RECONCILED'});
   }
  }
  db.exec('COMMIT');
 }catch(error){db.exec('ROLLBACK');throw error}
}
module.exports={reconcile};
