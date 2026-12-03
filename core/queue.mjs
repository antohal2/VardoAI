// Core-owned scheduling only. Locks declare known conflicts, never authority or
// sandboxing. All resources are acquired atomically in deterministic key order.
const error=code=>Object.assign(new Error(code),{code});
const conflict=(a,b)=>a.some(x=>b.some(y=>x.key===y.key&&(x.mode==='exclusive'||y.mode==='exclusive')));
export class RunQueue{
 constructor({limit=2,maxJobs=128,waitMs=30000,approvalMs=30000,onChange=()=>{}}={}){
  this.jobs=new Map();this.pending=[];this.limit=limit;this.maxJobs=maxJobs;this.waitMs=waitMs;this.approvalMs=approvalMs;this.onChange=onChange;this.setLimit(limit);
 }
 setLimit(n){if(!Number.isSafeInteger(n)||n<1||n>16)throw error('QUEUE_LIMIT');this.limit=n;this.pump();}
 state(){const jobs=[...this.jobs.values()].map(j=>({id:j.id,state:j.state,resources:j.resources,queuedAt:j.queuedAt,startedAt:j.startedAt}));return {limit:this.limit,maxJobs:this.maxJobs,waitMs:this.waitMs,approvalMs:this.approvalMs,running:jobs.filter(j=>j.state==='running').length,locks:[...this.jobs.values()].filter(j=>j.holdsResources).reduce((n,j)=>n+j.resources.length,0),jobs};}
 change(j,state){j.state=state;this.onChange({id:j.id,state,at:Date.now(),running:this.state().running});}
 fresh(j){if(j.closed||j.signal?.aborted)throw error('CANCELLED');j.check();}
 create({id,resources=[],check=()=>{},signal}={}){
  if(this.jobs.size>=this.maxJobs)throw error('QUEUE_FULL');if(typeof id!=='string'||!id||this.jobs.has(id))throw error('QUEUE_ID');
  if(!Array.isArray(resources)||resources.length>64||resources.some(r=>!r||typeof r.key!=='string'||!r.key||r.key.length>8192||!['shared','exclusive'].includes(r.mode)))throw error('QUEUE_RESOURCE');
  const keys=new Map();for(const r of resources)keys.set(r.key,keys.get(r.key)==='exclusive'?'exclusive':r.mode);
  const j={id,resources:[...keys].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([key,mode])=>Object.freeze({key,mode})),check,signal,state:'created',closed:false,queuedAt:Date.now()};this.jobs.set(id,j);
  const close=()=>{if(j.closed)return;j.closed=true;j.holdsResources=false;this.remove(j,error('CANCELLED'));this.jobs.delete(id);this.change(j,'closed');this.pump()};
  return Object.freeze({enter:()=>this.enter(j),pause:fn=>this.pause(j,fn),close});
 }
 remove(j,cause){const i=this.pending.indexOf(j);if(i!==-1){this.pending.splice(i,1);clearTimeout(j.timer);j.signal?.removeEventListener('abort',j.abort);const reject=j.reject;j.reject=j.resolve=null;reject(cause)}}
 enter(j){
  try{this.fresh(j);if(!['created','waiting_approval'].includes(j.state))throw error('QUEUE_STATE')}catch(e){return Promise.reject(e)}
  return new Promise((resolve,reject)=>{
   j.resolve=resolve;j.reject=reject;j.abort=()=>{this.remove(j,error('CANCELLED'));this.change(j,'blocked');this.pump()};
   j.timer=setTimeout(()=>{this.remove(j,error('QUEUE_TIMEOUT'));this.change(j,'blocked');this.pump()},this.waitMs);
   j.signal?.addEventListener('abort',j.abort,{once:true});this.pending.push(j);this.change(j,'queued');this.pump();
  });
 }
 pump(){
  if(!this.jobs)return;
  const active=()=>[...this.jobs.values()].filter(j=>j.state==='running');const earlier=[];
  for(const j of [...this.pending]){
   try{this.fresh(j)}catch(e){this.remove(j,e);this.change(j,'blocked');continue}
   const blocked=[...this.jobs.values()].some(a=>a!==j&&a.holdsResources&&conflict(j.resources,a.resources))||(!j.holdsResources&&earlier.some(a=>conflict(j.resources,a.resources)));
   if(blocked||active().length>=this.limit){this.change(j,blocked?'waiting_resource':'queued');earlier.push(j);continue}
   this.pending.splice(this.pending.indexOf(j),1);clearTimeout(j.timer);j.signal?.removeEventListener('abort',j.abort);const resolve=j.resolve;j.resolve=j.reject=null;j.startedAt??=Date.now();j.holdsResources=true;this.change(j,'running');
   // Observers may revoke/cancel while recording the transition.
   try{this.fresh(j);resolve()}catch(e){j.holdsResources=false;this.change(j,'blocked');j.check=()=>{throw e};resolve(Promise.reject(e))}
  }
 }
 async pause(j,fn){
  // Yield only the execution slot. Retain the bounded resource lease across
  // consent: e.g. an MCP connection still owns its pending exact invocation.
  // Its owner may resume ahead of waiters on that lease, then releases in close().
  this.fresh(j);if(j.state!=='running')throw error('QUEUE_STATE');this.change(j,'waiting_approval');this.pump();let timer,abort;
  try{
   const value=await Promise.race([Promise.resolve().then(()=>{this.fresh(j);return fn()}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(error('APPROVAL_TIMEOUT')),this.approvalMs);abort=()=>reject(error('CANCELLED'));j.signal?.addEventListener('abort',abort,{once:true})})]);
   this.fresh(j);await this.enter(j);this.fresh(j);return value;
  }finally{clearTimeout(timer);j.signal?.removeEventListener('abort',abort)}
 }
}
