// Vardo wire v1. Validation checks shape, not authority. Only the bound channel dispatches.
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
const obj=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const text=x=>typeof x==='string'&&x.length>0&&x.length<=4096;
const id=x=>typeof x==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(x);
const pos=x=>Number.isSafeInteger(x)&&x>0;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const exact=(x,keys)=>obj(x)&&Object.keys(x).sort().join('|')===[...keys].sort().join('|');
const check=(x,code='INVALID_CONTRACT')=>{if(!x)throw Object.assign(Error(code),{code})};
const common=['kind','version','runId','sessionId','projectId','contextEpoch','capabilityEpoch'];
const fields={Run:['model','connectionId'],ProposalReceipt:['model','connectionId','message','sourcePath','sourceHash','sourceBindingId','resultPath','resultHash'],ToolInvocation:['invocationId','tool','args'],Receipt:['receiptId','invocationId','outcome','detail'],AdapterEvent:['eventId','seq','at','type','payload']};
const shapes={text_delta:{text:x=>typeof x==='string'&&x.length<=1048576},tool_call_requested:{callId:text,invocationId:id},tool_result:{invocationId:id},provider_completed:{},provider_failed:{code:text},provider_interrupted:{code:text},usage_updated:{tokens:x=>x===null||(Number.isSafeInteger(x)&&x>=0)}};
const conforms=(x,s)=>exact(x,Object.keys(s))&&Object.entries(s).every(([k,test])=>test(x[k]));
const relative=x=>text(x)&&x.length<=1024&&!x.startsWith('/')&&!x.includes('\\')&&!x.includes('\0')&&!x.split('/').some(p=>!p||p==='.'||p==='..');
const revision=x=>x===null||hash(x),cursor=x=>x===null||id(x),limit=x=>pos(x)&&x<=100;
const filesShapes={files_extract_document:{rootId:text,path:relative,expectedRevision:revision},files_read_text:{rootId:text,path:relative},files_write_text:{rootId:text,path:relative,sha256:hash,expectedRevision:revision},files_move:{rootId:text,path:relative,destinationRootId:text,destination:relative,expectedRevision:hash},files_list:{rootId:text,path:x=>x===''||relative(x),limit,cursor},files_search_paths:{rootId:text,query:text,limit,cursor},files_search_text:{rootId:text,query:text,limit,cursor}};
function fileShape(tool,args){
 const shape=filesShapes[tool];
 return ['files_search_text','files_search_paths'].includes(tool)&&obj(args)&&Object.hasOwn(args,'path')?{...shape,path:relative}:shape;
}
function filesInvocation(tool,args){return Object.hasOwn(filesShapes,tool)&&conforms(args,fileShape(tool,args))}
export function validateFilesRequest(request){
 check(obj(request)&&typeof request.operation==='string','INVALID_INPUT');
 const tool='files_'+request.operation;let shape=fileShape(tool,request);check(!!shape,'INVALID_INPUT');
 if(tool==='files_write_text'){const {sha256,...rest}=shape;shape={...rest,text:x=>typeof x==='string'&&Buffer.byteLength(x)<=1048576&&!x.includes('\0')&&Buffer.from(x,'utf8').toString('utf8')===x};}
 check(conforms(request,{operation:x=>x===request.operation,...shape}),'INVALID_INPUT');return request;
}
export function validate(x){check(obj(x)&&Object.hasOwn(fields,x.kind)&&exact(x,[...common,...fields[x.kind]])&&x.version===1&&id(x.runId)&&id(x.sessionId)&&text(x.projectId)&&pos(x.contextEpoch)&&pos(x.capabilityEpoch));
 switch(x.kind){case 'Run':check(text(x.model)&&['lmstudio','files','codex-subscription'].includes(x.connectionId));break;
 case 'ProposalReceipt':check(text(x.model)&&x.connectionId==='lmstudio'&&x.message==='Создана предложенная редакция'&&text(x.sourcePath)&&x.sourcePath.startsWith('/')&&text(x.resultPath)&&x.resultPath.startsWith('/')&&x.resultPath!==x.sourcePath&&hash(x.sourceHash)&&hash(x.resultHash)&&id(x.sourceBindingId));break;
 case 'ToolInvocation':check(id(x.invocationId)&&(x.tool==='files_read'?conforms(x.args,{path:text}):x.tool==='files_create_markdown'?conforms(x.args,{name:text,sha256:hash}):filesInvocation(x.tool,x.args)));break;
 case 'Receipt':check(id(x.receiptId)&&id(x.invocationId)&&['prepared','authorized','dispatched','succeeded','failed','unknown','cancelled_before_dispatch'].includes(x.outcome));check(obj(x.detail)&&Object.keys(x.detail).every(k=>['path','sha256','code'].includes(k)&&(k==='sha256'?hash:text)(x.detail[k])));break;
 case 'AdapterEvent':check(id(x.eventId)&&pos(x.seq)&&typeof x.at==='string'&&Number.isFinite(Date.parse(x.at))&&Object.hasOwn(shapes,x.type)&&conforms(x.payload,shapes[x.type]));break;}return x}
function freeze(x){Object.freeze(x);for(const v of Object.values(x))if(obj(v))freeze(v);return x}
export function makeRun({runId=randomUUID(),projectId,model,connectionId='lmstudio',contextEpoch=1,capabilityEpoch=1}){return freeze(validate({version:1,kind:'Run',runId,sessionId:randomUUID(),projectId,model,connectionId,contextEpoch,capabilityEpoch}))}
export function channel(run,current){validate(run);check(run.kind==='Run');const {kind,model,connectionId,...binding}=run;let seq=0;const issued=new Map(),used=new Set();const message=(kind,rest)=>freeze(validate({...binding,kind,...structuredClone(rest)}));
 function fresh(){const e=current();check(e.contextEpoch===binding.contextEpoch&&e.capabilityEpoch===binding.capabilityEpoch,'STALE_EPOCH')}
 function known(m){validate(m);check(m.kind==='ToolInvocation'&&isDeepStrictEqual(issued.get(m.invocationId),m),'UNBOUND_INVOCATION')}
 return {fresh,invocation(tool,args){fresh();const m=message('ToolInvocation',{invocationId:randomUUID(),tool,args});issued.set(m.invocationId,m);return m},dispatch(m,effect){known(m);fresh();check(!used.has(m.invocationId),'INVOCATION_REPLAY');used.add(m.invocationId);return effect(issued.get(m.invocationId).args)},receipt(m,outcome,detail={}){known(m);return message('Receipt',{receiptId:randomUUID(),invocationId:m.invocationId,outcome,detail})},event(type,payload={}){return message('AdapterEvent',{eventId:randomUUID(),seq:++seq,at:new Date().toISOString(),type,payload})}}}
