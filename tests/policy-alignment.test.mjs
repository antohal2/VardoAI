import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createTerminalBroker} from '../core/terminal.mjs';
import {loadBuiltinTerminal} from '../modules/terminal/index.mjs';
import bindings from '../core/bindings.cjs';
import {Skills} from '../core/skills.mjs';
import {Store} from '../desktop/store.cjs';
import {createMemory} from '../core/memory.mjs';
const base=fs.mkdtempSync(path.join(process.env.HOME,'.hermes/cache/scratch/b051-'));
const command={executable:fs.realpathSync('/usr/bin/printf'),argv:['bounded fixture'],cwd:base,env:{LANG:'C'},timeoutMs:1000,maxOutputBytes:4096};
const scope={command,skill:null};
async function terminal(t,rules,approve=async()=>{throw Error('redundant ask')},journal=async()=>{},extra={}){
 const worker=await loadBuiltinTerminal();await worker.start();t.after(()=>worker.shutdown());
 const state={active:true,contextEpoch:1,capabilityEpoch:1};
 const broker=createTerminalBroker({worker,installationId:randomUUID(),snapshot:{projectId:base,runId:randomUUID(),contextEpoch:1,capabilityEpoch:1},current:()=>state,policy:()=>({mode:'rules',rules}),approve,journal,projectContext:()=>({roots:[{folder:base,enabled:true,...bindings.rootIdentity(base)}]}),...extra});return {broker,state};
}
const rule=(decision,action)=>({scope:'resource',project:base,resource:base,tool:'terminal_execute',decision,...(action?{action}:{})});
test('exact Terminal allow executes harmless fixture without ask; changed argv prompts; broad autonomous wildcard does not delegate shell',async t=>{
 let asks=0;const {broker}=await terminal(t,[rule('allow',scope)],async()=>{asks++;return false});
 const r=await broker.invoke(command);assert.equal(r.output.stdout,'bounded fixture');assert.equal(asks,0);
 await assert.rejects(broker.invoke({...command,argv:['other']}),{code:'APPROVAL_DENIED'});assert.equal(asks,1);
 const broadRules=[{scope:'global',project:null,resource:'',tool:'*',decision:'allow'}];const broad=await terminal(t,broadRules,async()=>{asks++;return false},undefined,{policy:()=>({mode:'autonomous',rules:broadRules})});
 await assert.rejects(broad.broker.invoke({...command,executable:fs.realpathSync('/bin/sh'),argv:['-c','printf harmless']}),{code:'APPROVAL_DENIED'});assert.equal(asks,2);
});
test('Terminal deny and revocation immediately before dispatch never execute',async t=>{
 let dispatched=0;const a=await terminal(t,[rule('allow',scope),rule('deny')],undefined,async r=>{if(r.kind==='TerminalObservation')dispatched++});await assert.rejects(a.broker.invoke(command),{code:'POLICY_DENIED'});assert.equal(dispatched,0);
 let b;b=await terminal(t,[rule('allow',scope)],undefined,async r=>{if(r.outcome==='dispatched')b.state.capabilityEpoch++});await assert.rejects(b.broker.invoke(command),{code:'STALE_SCOPE'});assert.equal(dispatched,0);
});
test('Memory allow bypasses action ask, ask requires literal true, deny leaves database unchanged',async t=>{
 const store=new Store(path.join(base,randomUUID()+'.sqlite'));t.after(()=>store.db.close());store.select(base);let asks=0,answer=false;
 const m=createMemory({store,current:()=>true,approve:async()=>{asks++;return answer}});
 const set=(tool,decision)=>store.setPolicy(base,{scope:'project',project:base,resource:'',tool,decision});
 set('memory_write','allow');const r=await m.execute(base,{operation:'create',scope:'project',sourceId:null,text:'synthetic bounded memory'});assert.equal(asks,0);assert.equal(r.text,'synthetic bounded memory');
 set('memory_read','allow');store.setPolicy(base,{scope:'resource',project:base,resource:'/',tool:'memory_read',decision:'allow'});assert.equal((await m.execute(base,{operation:'search',query:'bounded'})).length,1);assert.equal(asks,0);
 await m.execute(base,{operation:'settings'});assert.equal(asks,0);
 set('memory_write','ask');answer='yes';await assert.rejects(m.execute(base,{operation:'edit',id:r.id,revision:1,text:'blocked'}),{code:'APPROVAL_DENIED'});assert.equal(asks,1);
 answer=true;await m.execute(base,{operation:'edit',id:r.id,revision:1,text:'approved fixture'});assert.equal(asks,2);
 set('memory_write','deny');await assert.rejects(m.execute(base,{operation:'delete',id:r.id,revision:2}),{code:'POLICY_DENIED'});assert.equal(asks,2);assert.equal(store.db.prepare('select text from memory_records where id=?').get(r.id).text,'approved fixture');
});
test('Skills trust is separate: allow reads without ask, ask prompts once and cannot survive revocation or changed revision',async t=>{
 const root=path.join(base,randomUUID()),src=path.join(root,'src');fs.mkdirSync(src,{recursive:true});fs.writeFileSync(path.join(src,'SKILL.md'),'---\nname: bounded\ndescription: Harmless fixture\n---\nOnly synthetic text.\n');let decision='allow',active=true,asks=0;
 const skills=new Skills(path.join(root,'managed'),{permission:()=>decision});const entry=skills.importLocal(src);skills.activate(base,entry.id);
 const options={current:()=>active,approve:async()=>{asks++;return true}};
 const allowed=await skills.authorizeRead(base,entry.id,'SKILL.md',options);assert.match(allowed.value.text,/synthetic/);assert.equal(asks,0);
 decision='ask';assert.throws(()=>skills.read(base,entry.id,'SKILL.md'),{code:'APPROVAL_REQUIRED'});
 const asked=await skills.authorizeRead(base,entry.id,'SKILL.md',options);assert.equal(asks,1);asked.fresh();
 decision='deny';assert.throws(asked.fresh,{code:'POLICY_DENIED'});await assert.rejects(skills.authorizeRead(base,entry.id,'SKILL.md',options),{code:'POLICY_DENIED'});assert.equal(asks,1);
 decision='ask';await assert.rejects(skills.authorizeRead(base,entry.id,'SKILL.md',{current:()=>active,approve:async()=>{active=false;return true}}),{code:'STALE_SCOPE'});
});
test('bounded rules persist independently, preserve deny and project isolation, and specific allow overrides confirm default',async t=>{
 const store=new Store(path.join(base,randomUUID()+'.sqlite'));t.after(()=>store.db.close());store.select(base);
 const policy=(await import('../core/policy.cjs')).default;
 const deny=store.setPolicy(base,rule('deny')),allow=store.setPolicy(base,rule('allow',scope));
 assert.equal(store.policy(base).rules.length,2);assert.equal(policy.effectivePermission({projectId:base,tool:'terminal_execute',resource:base,action:scope,policy:store.policy(base)}),'deny');
 store.removePolicy(base,deny);assert.deepEqual(store.policy(base).rules[0].action,scope);
 assert.equal(policy.effectivePermission({projectId:'/other',tool:'terminal_execute',resource:base,action:scope,policy:store.policy(base)}),'ask');
 store.setMode(base,'confirm');assert.equal(policy.effectivePermission({projectId:base,tool:'terminal_execute',resource:base,action:scope,policy:store.policy(base)}),'allow');
 store.removePolicy(base,allow);assert.equal(store.db.prepare('select count(*) n from policy_action_scopes').get().n,0);
 assert.throws(()=>policy.validateRule({...rule('allow',scope),tool:'*'}));
});
test('Skill script exact revision and bytes execute without redundant ask; revocation and changed revision never dispatch',async t=>{
 const root=path.join(base,randomUUID()),src=path.join(root,'src');fs.mkdirSync(path.join(src,'scripts'),{recursive:true});fs.writeFileSync(path.join(src,'SKILL.md'),'---\nname: bounded-script\ndescription: Harmless script fixture\n---\nSynthetic only.\n');fs.writeFileSync(path.join(src,'scripts/hello.sh'),'printf "script bounded fixture"\n');
 const skills=new Skills(path.join(root,'managed'),{permission:()=> 'allow'}),entry=skills.importLocal(src);skills.activate(base,entry.id);
 const req={id:entry.id,path:'scripts/hello.sh',argv:[],cwd:base},lease=await skills.authorizeScript(base,req,{current:()=>true});
 const skill={handle:lease.source.handle,revision:lease.source.revision,sha256:lease.source.sha256},action={command:lease.command,skill};
 const s=await terminal(t,[rule('allow',action)],undefined,undefined,{skillScope:skill,validateResources:lease.fresh});const result=await s.broker.invoke(lease.command);assert.equal(result.output.stdout,'script bounded fixture');
 let observations=0;const changed=await terminal(t,[rule('allow',action)],undefined,async r=>{if(r.outcome==='dispatched'){const file=path.join(root,'managed',entry.id,'scripts/hello.sh');fs.chmodSync(file,0o600);fs.writeFileSync(file,'printf changed\n')}if(r.kind==='TerminalObservation')observations++},{skillScope:skill,validateResources:lease.fresh});
 await assert.rejects(changed.broker.invoke(lease.command),{code:'SKILL_CHANGED'});assert.equal(observations,0);
 fs.writeFileSync(path.join(root,'managed',entry.id,'scripts/hello.sh'),'printf "script bounded fixture"\n');skills.revoke(base,entry.id);await assert.rejects(s.broker.invoke(lease.command),{code:'SKILL_INACTIVE'});
});
test('Memory exact consent preview cannot mutate the pending action',async t=>{
 const store=new Store(path.join(base,randomUUID()+'.sqlite'));t.after(()=>store.db.close());store.select(base);
 const m=createMemory({store,current:()=>true,approve:async preview=>{preview.request.text='different bytes';return true}});
 const r=await m.execute(base,{operation:'create',scope:'project',sourceId:null,text:'exact approved bytes'});assert.equal(r.text,'exact approved bytes');
});
