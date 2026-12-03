import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
const root=await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/b017-unit-'));
const fixture=path.join(root,'fixture.mjs');
await fs.writeFile(fixture,`import {spawn} from 'node:child_process';
const mode=process.argv[2];
if(mode==='output'){console.log(JSON.stringify({cwd:process.cwd(),env:process.env,argv:process.argv.slice(3)}));console.error('fixture stderr');process.exitCode=7}
if(mode==='flood'){process.stdout.write('a'.repeat(100000));process.stderr.write('b'.repeat(100000))}
if(mode==='hang'){const child=spawn(process.execPath,['-e',"process.on('SIGTERM',()=>{});setInterval(()=>{},1000)"],{stdio:'ignore'});console.log(child.pid);process.on('SIGTERM',()=>{});setInterval(()=>{},1000)}
`);
async function setup({decision='allow',approve=async()=>true,journal=()=>{},validateResources=()=>{}}={}){
 const {loadBuiltinTerminal}=await import('../modules/terminal/index.mjs');
 const {createTerminalBroker}=await import('../core/terminal.mjs');
 const worker=await loadBuiltinTerminal();await worker.start();
 const ac=new AbortController(),snapshot={runId:randomUUID(),projectId:root,contextEpoch:1,capabilityEpoch:1};
 const records=[];const state={active:true,contextEpoch:1,capabilityEpoch:1};
 const broker=createTerminalBroker({validateResources,worker,installationId:randomUUID(),snapshot,current:()=>state,policy:()=>({mode:'autonomous',rules:[{scope:'project',project:root,resource:'',tool:'terminal_execute',decision}]}),signal:ac.signal,approve,journal:async m=>{records.push(m);await journal(m)},projectContext:()=>({roots:[{folder:root,enabled:true,...(awaitIdentity)}]})});
 return {worker,ac,broker,records,state};
}
const {rootIdentity}=await import('../core/bindings.cjs');const awaitIdentity=rootIdentity(root);
const args=(mode,extra={})=>({executable:process.execPath,argv:[fixture,mode,'literal; no shell'],cwd:root,env:{LANG:'C'},timeoutMs:1000,maxOutputBytes:4096,...extra});
test('terminal executes exact argv/cwd/env, observes nonzero exit and bounded streams',async()=>{
 const s=await setup();try{const r=await s.broker.invoke(args('output'));assert.equal(r.output.exitCode,7);assert.equal(r.output.reason,'exited');const out=JSON.parse(r.output.stdout);assert.equal(out.cwd,root);assert.equal(out.env.LANG,'C');assert.equal(out.env.HOME,undefined);assert.deepEqual(out.argv,['literal; no shell']);assert.match(r.output.stderr,/fixture stderr/);
 const flood=await s.broker.invoke(args('flood'));assert.equal(Buffer.byteLength(flood.output.stdout),4096);assert.equal(Buffer.byteLength(flood.output.stderr),4096);assert.equal(flood.output.stdoutTruncated,true);assert.equal(flood.output.stderrTruncated,true);
 }finally{await s.worker.shutdown()}
});
test('timeout observes managed process group gone including TERM-resistant child',async()=>{
 const s=await setup();try{
  // Avoid starting two Node runtimes inside the timeout. The child inherits ignored TERM.
  const r=await s.broker.invoke(args('hang',{executable:'/bin/sh',argv:['-c',`trap '' TERM; /bin/sleep 60 & child=$!; printf '%s\\n' "$child"; wait "$child"`],timeoutMs:1000}));
  assert.equal(r.output.reason,'timed_out');assert.equal(r.output.groupGone,true);
  const pid=r.output.stdout.trim();assert.match(pid,/^[1-9]\d*$/);assert.throws(()=>process.kill(Number(pid),0),{code:'ESRCH'});
 }finally{await s.worker.shutdown()}
});
test('cancel records observed group cleanup but never claims external effect rollback',async()=>{
 const s=await setup();try{const pending=s.broker.invoke(args('hang',{timeoutMs:5000}));await new Promise(r=>setTimeout(r,300));s.ac.abort();await assert.rejects(pending,e=>e.code==='EFFECT_UNKNOWN'&&e.observation?.groupGone===true);assert.ok(s.records.some(r=>r.kind==='TerminalObservation'&&r.output.reason==='cancelled'));}finally{await s.worker.shutdown()}
});
test('deny, pending approval revocation, tampered arguments and hostile environment never dispatch',async()=>{
 const s=await setup({decision:'deny'});try{await assert.rejects(s.broker.invoke(args('output')),{code:'POLICY_DENIED'});assert.ok(!s.records.some(r=>r.outcome==='dispatched'));}finally{await s.worker.shutdown()}
 const t=await setup();try{for(const bad of [{approved:true},{env:{NODE_OPTIONS:'--inspect'}},{cwd:'/other'},{timeoutMs:60001},{argv:['x\0']},{executable:'node'}])await assert.rejects(t.broker.invoke(args('output',bad)));assert.ok(!t.records.some(r=>r.outcome==='dispatched'));}finally{await t.worker.shutdown()}
 let release;const u=await setup({approve:()=>new Promise(r=>release=r)});try{const pending=u.broker.invoke(args('output'));while(!release)await new Promise(r=>setTimeout(r,10));u.state.capabilityEpoch++;release(true);await assert.rejects(pending,{code:'STALE_SCOPE'});assert.ok(!u.records.some(r=>r.outcome==='dispatched'));}finally{await u.worker.shutdown()}
});
test('skill resource guard rechecks after exact approval and before dispatch',async()=>{
 let changed=false;const s=await setup({approve:async()=>{changed=true;return true},validateResources:()=>{if(changed)throw Object.assign(Error('Changed'),{code:'SKILL_CHANGED'})}});
 try{await assert.rejects(s.broker.invoke(args('output')),{code:'SKILL_CHANGED'});assert.ok(!s.records.some(r=>r.outcome==='dispatched'));}finally{await s.worker.shutdown()}
});