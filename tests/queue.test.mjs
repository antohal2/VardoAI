import test from 'node:test';
import assert from 'node:assert/strict';
const {RunQueue}=await import('../core/queue.mjs').catch(()=>({}));
const tick=()=>new Promise(r=>setImmediate(r));
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};

test('bounded shared queue respects 1/2/N, FIFO and runtime lowering',async()=>{
 assert.equal(typeof RunQueue,'function','Core shared queue is required');
 for(const limit of [1,2,4]){
  const q=new RunQueue({limit}),jobs=Array.from({length:6},(_,i)=>q.create({id:String(i)})),order=[];
  const entered=jobs.map((j,i)=>j.enter().then(()=>order.push(i)));await tick();assert.equal(q.state().running,limit);assert.deepEqual(order,Array.from({length:limit},(_,i)=>i));
  q.setLimit(1);jobs[0].close();await tick();assert.equal(q.state().running,Math.max(1,limit-1));
  for(const j of jobs)j.close();await Promise.allSettled(entered);assert.deepEqual(q.state().jobs,[]);
 }
});
test('atomic sorted shared/exclusive resources avoid deadlock, contention does not consume slots',async()=>{
 assert.equal(typeof RunQueue,'function');const q=new RunQueue({limit:3});
 const a=q.create({id:'a',resources:[{key:'z',mode:'exclusive'},{key:'a',mode:'exclusive'}]}),b=q.create({id:'b',resources:[{key:'a',mode:'exclusive'},{key:'z',mode:'exclusive'}]}),c=q.create({id:'c',resources:[{key:'other',mode:'shared'}]});
 await a.enter();let dispatched=false;const pending=b.enter().then(()=>dispatched=true);await c.enter();assert.equal(q.state().running,2);assert.equal(q.state().jobs.find(j=>j.id==='b').state,'waiting_resource');assert.equal(dispatched,false);a.close();await pending;assert.equal(dispatched,true);b.close();c.close();assert.equal(q.state().locks,0);
 const x=q.create({id:'x',resources:[{key:'r',mode:'shared'}]}),y=q.create({id:'y',resources:[{key:'r',mode:'shared'}]});await Promise.all([x.enter(),y.enter()]);assert.equal(q.state().running,2);x.close();y.close();
});
test('approval releases slot for independent work, resume revalidates exact captured authority',async()=>{
 assert.equal(typeof RunQueue,'function');const q=new RunQueue({limit:1}),answer=deferred();let epoch=1;
 const a=q.create({id:'a',check:()=>{if(epoch!==1)throw Object.assign(Error('revoked'),{code:'STALE_SCOPE'})},resources:[{key:'r',mode:'exclusive'}]});await a.enter();const waiting=a.pause(()=>answer.promise);await tick();const b=q.create({id:'b',resources:[{key:'other',mode:'exclusive'}]});await b.enter();assert.equal(q.state().running,1);epoch++;answer.resolve(true);b.close();await assert.rejects(waiting,{code:'STALE_SCOPE'});a.close();assert.equal(q.state().locks,0);
});
test('queued cancellation, denial and revocation never enter; timeout and capacity bounded',async()=>{
 assert.equal(typeof RunQueue,'function');const q=new RunQueue({limit:1,maxJobs:4,waitMs:25,approvalMs:25}),a=q.create({id:'a'});await a.enter();
 const ac=new AbortController(),b=q.create({id:'b',signal:ac.signal}),p=b.enter();ac.abort();await assert.rejects(p,{code:'CANCELLED'});b.close();
 let allowed=true;const c=q.create({id:'c',check:()=>{if(!allowed)throw Object.assign(Error('denied'),{code:'POLICY_DENIED'})}}),cp=c.enter();allowed=false;a.close();await assert.rejects(cp,{code:'POLICY_DENIED'});c.close();
 const holder=q.create({id:'holder',resources:[{key:'r',mode:'exclusive'}]});await holder.enter();const blocked=q.create({id:'blocked',resources:[{key:'r',mode:'exclusive'}]});await assert.rejects(blocked.enter(),{code:'QUEUE_TIMEOUT'});blocked.close();holder.close();
 const approval=q.create({id:'approval'});await approval.enter();await assert.rejects(approval.pause(()=>new Promise(()=>{})),{code:'APPROVAL_TIMEOUT'});approval.close();assert.equal(q.state().running,0);assert.equal(q.state().locks,0);
 assert.throws(()=>q.setLimit(0),{code:'QUEUE_LIMIT'});assert.throws(()=>q.setLimit(17),{code:'QUEUE_LIMIT'});const jobs=Array.from({length:4},(_,i)=>q.create({id:String(i)}));assert.throws(()=>q.create({id:'overflow'}),{code:'QUEUE_FULL'});jobs.forEach(j=>j.close());assert.equal(q.state().jobs.length,0);
});
test('cancellation of running code does not overbook before actual completion',async()=>{
 assert.equal(typeof RunQueue,'function');const q=new RunQueue({limit:1}),ac=new AbortController(),a=q.create({id:'a',signal:ac.signal}),b=q.create({id:'b'});await a.enter();ac.abort();let entered=false;const p=b.enter().then(()=>entered=true);await tick();assert.equal(entered,false);a.close();await p;b.close();assert.equal(q.state().running,0);
});
test('earlier writer cannot starve behind later readers and observer cancellation cannot enter',async()=>{
 const q=new RunQueue({limit:3}),read=q.create({id:'read',resources:[{key:'r',mode:'shared'}]}),writer=q.create({id:'writer',resources:[{key:'r',mode:'exclusive'}]}),later=q.create({id:'later',resources:[{key:'r',mode:'shared'}]});
 await read.enter();const order=[],w=writer.enter().then(()=>order.push('writer')),r=later.enter().then(()=>order.push('later'));await tick();assert.deepEqual(order,[]);read.close();await w;assert.deepEqual(order,['writer']);writer.close();await r;later.close();
 const ac=new AbortController(),guarded=new RunQueue({onChange:e=>{if(e.state==='running')ac.abort()}}),a=guarded.create({id:'revoked-in-observer',signal:ac.signal});await assert.rejects(a.enter(),{code:'CANCELLED'});a.close();assert.equal(guarded.state().running,0);assert.equal(guarded.state().locks,0);
});
test('approval retains only bounded resource lease so same MCP/Terminal session cannot race its pending call',async()=>{
 const q=new RunQueue({limit:2}),answer=deferred(),a=q.create({id:'a',resources:[{key:'session',mode:'exclusive'}]}),b=q.create({id:'b',resources:[{key:'session',mode:'exclusive'}]});await a.enter();const paused=a.pause(()=>answer.promise);let entered=false;const pending=b.enter().then(()=>entered=true);
 try{await tick();assert.equal(entered,false);assert.equal(q.state().running,0);answer.resolve(true);await paused;a.close();await pending;assert.equal(entered,true)}finally{answer.resolve(true);a.close();b.close();await Promise.allSettled([paused,pending])}
});
