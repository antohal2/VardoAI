// Startup-only MCP regression: removing the bound receipt reader must leave the
// legacy failed Run mislabeled; accepting unbound JSON must break negative cases.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {randomUUID,createHash} from 'node:crypto';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {Store} from '../desktop/store.cjs';
import {makeRun,channel} from '../core/contracts.mjs';
const scratch=path.join(process.env.HOME,'.hermes/cache/scratch');mkdirSync(scratch,{recursive:true});
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function fixture(t,{core=true,outcome='unknown',status='Ошибка',mutate=()=>{}}={}){
 const root=mkdtempSync(path.join(scratch,'vardo-recovery-mcp-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const database=path.join(root,'store.sqlite'),store=new Store(database);store.select(root);
 const id=store.begin('synthetic MCP','synthetic LM','source.txt'),run=makeRun({runId:id,projectId:root,model:'synthetic LM'});
 if(core){
  const gate=channel(run,()=>store.epochs(root)),a=gate.invocation('files_read',{path:'source.txt'});
  for(const m of [run,a,gate.receipt(a,'dispatched'),gate.receipt(a,'succeeded')])store.record(id,'v1:'+m.kind,JSON.stringify(m));
 }
 const action={providerKind:'mcp',connectionId:randomUUID(),configurationDigest:'a'.repeat(64),protocolVersion:'2025-11-25',serverInfo:{name:'synthetic',version:'1'},catalogueRevision:'b'.repeat(64),projectId:root,runId:id,operationId:randomUUID(),tool:'echo',args:{text:'synthetic'},contextEpoch:run.contextEpoch,capabilityEpoch:run.capabilityEpoch,effect:'external'};
 const invocation={kind:'MCPInvocation',runId:id,projectId:root,action,actionDigest:digest(action)};
 const receipt=o=>({kind:'MCPReceipt',runId:id,projectId:root,connectionId:action.connectionId,operationId:action.operationId,actionDigest:invocation.actionDigest,outcome:o});
 const records=[invocation,receipt('prepared'),receipt('dispatched'),receipt(outcome)];
 mutate({records,invocation,action,receipt,run});
 for(const m of records)store.record(id,'mcp:'+m.kind,JSON.stringify(m));
 store.record(id,'failed',JSON.stringify({code:'EFFECT_UNKNOWN'}));store.update(id,status,'EFFECT_UNKNOWN; synthetic partial result');
 store.select(root+'/other');const other=store.begin('unrelated','synthetic','source.txt');store.update(other,'Завершено','untouched');store.close();
 return {database,root,id,other};
}
function read(database){const db=new DatabaseSync(database,{readOnly:true});try{return JSON.parse(JSON.stringify({runs:db.prepare('select * from runs order by id').all(),events:db.prepare('select * from events order by run,seq').all(),integrity:db.prepare('pragma integrity_check').get().integrity_check}))}finally{db.close()}}
function restart(f){
 // The child imports only Store/Core recovery: no worker, provider or MCP client
 // can be constructed and replayed by this startup exercise.
 const p=spawnSync(process.execPath,[new URL('./recovery-process.mjs',import.meta.url).pathname,'inspect',f.database,f.root],{encoding:'utf8',timeout:15000});assert.equal(p.status,0,p.stderr);return read(f.database);
}
test('host-classified read MCP unknown survives restart without replay',t=>{
 const f=fixture(t,{mutate:({action,invocation,records})=>{action.effect='read';action.tool='list_mailboxes';action.args={};invocation.actionDigest=digest(action);for(const r of records.slice(1))r.actionDigest=invocation.actionDigest}});
 assert.equal(restart(f).runs.find(r=>r.id===f.id).status,'Нужна проверка результата');
});
for(const core of [true,false])test(`legacy terminal failed Run with bound MCP unknown reconciles without replay (Core journal: ${core})`,t=>{
 const f=fixture(t,{core}),before=read(f.database),after=restart(f);
 const row=after.runs.find(r=>r.id===f.id),old=before.runs.find(r=>r.id===f.id);
 assert.equal(row.status,'Нужна проверка результата');assert.deepEqual({...row,status:old.status},old);
 assert.deepEqual(after.runs.find(r=>r.id===f.other),before.runs.find(r=>r.id===f.other));
 assert.deepEqual(after.events.filter(e=>e.type!=='recovery:Run'),before.events);
 const diagnostics=after.events.filter(e=>e.type==='recovery:Run');assert.equal(diagnostics.length,1);
 assert.deepEqual(JSON.parse(diagnostics[0].detail),{version:1,runId:f.id,previousStatus:'Ошибка',status:'Нужна проверка результата',replay:false,code:'CORE_RESTART_MCP_EFFECT_UNKNOWN'});
 assert.equal(after.integrity,'ok');assert.deepEqual(restart(f),after);
});
for(const outcome of ['succeeded','tool_error','protocol_error','cancelled_before_dispatch'])test(`known MCP ${outcome} does not relabel a terminal failed Run`,t=>{
 const f=fixture(t,{outcome}),before=read(f.database);assert.deepEqual(restart(f),before);
});
const faults={
 orphan:({records})=>records.splice(0,1),
 receiptRun:({records})=>{records.at(-1).runId=randomUUID()},
 receiptProject:({records})=>{records.at(-1).projectId='/other'},
 receiptConnection:({records})=>{records.at(-1).connectionId=randomUUID()},
 receiptOperation:({records})=>{records.at(-1).operationId=randomUUID()},
 receiptDigest:({records})=>{records.at(-1).actionDigest='c'.repeat(64)},
 receiptShape:({records})=>{records.at(-1).approved=true},
 invocationRun:({invocation})=>{invocation.runId=randomUUID()},
 invocationProject:({invocation})=>{invocation.projectId='/other'},
 actionRun:({action,invocation,records})=>{action.runId=randomUUID();invocation.actionDigest=digest(action);for(const r of records.slice(1))r.actionDigest=invocation.actionDigest},
 actionProject:({action,invocation,records})=>{action.projectId='/other';invocation.actionDigest=digest(action);for(const r of records.slice(1))r.actionDigest=invocation.actionDigest},
 actionEpoch:({action,invocation,records})=>{action.contextEpoch++;invocation.actionDigest=digest(action);for(const r of records.slice(1))r.actionDigest=invocation.actionDigest},
 actionTampered:({action})=>{action.args.text='tampered'},
 actionShape:({action,invocation,records})=>{action.approved=true;invocation.actionDigest=digest(action);for(const r of records.slice(1))r.actionDigest=invocation.actionDigest},
 noDispatch:({records})=>records.splice(2,1),
 malformed:({records})=>{records.at(-1).outcome={unknown:true}},
 duplicateInvocation:({records})=>records.splice(1,0,structuredClone(records[0])),
};
for(const [fault,mutate] of Object.entries(faults))test(`unbound or unsupported MCP unknown is not trusted proof: ${fault}`,t=>{
 const f=fixture(t,{mutate}),before=read(f.database);assert.deepEqual(restart(f),before);
});
test('terminal failure text or provider result mentioning unknown is not a trusted MCP receipt',t=>{
 const f=fixture(t,{mutate:({records})=>records.splice(0)}),before=read(f.database);assert.deepEqual(restart(f),before);
});
test('MCP unknown remains sticky beside a later independent successful MCP operation',t=>{
 const f=fixture(t,{mutate:({records,action})=>{
  const a={...action,operationId:randomUUID()},d=digest(a);
  records.push({kind:'MCPInvocation',runId:a.runId,projectId:a.projectId,action:a,actionDigest:d},...['prepared','dispatched','succeeded'].map(outcome=>({kind:'MCPReceipt',runId:a.runId,projectId:a.projectId,connectionId:a.connectionId,operationId:a.operationId,actionDigest:d,outcome})));
 }});
 assert.equal(restart(f).runs.find(r=>r.id===f.id).status,'Нужна проверка результата');
});
test('bound MCP unknown after a succeeded receipt still dominates when post-result guard failed',t=>{
 const f=fixture(t,{mutate:({records,receipt})=>records.splice(3,0,receipt('succeeded'))});
 assert.equal(restart(f).runs.find(r=>r.id===f.id).status,'Нужна проверка результата');
});
test('malformed MCP JSON and provider-controlled lookalikes cannot supply recovery evidence',t=>{
 const f=fixture(t,{mutate:({records})=>records.splice(0)}),db=new DatabaseSync(f.database);
 db.prepare('insert into events values(?,?,?,?)').run(f.id,99,'mcp:MCPReceipt','{');
 db.prepare('insert into events values(?,?,?,?)').run(f.id,100,'provider_result',JSON.stringify({kind:'MCPReceipt',outcome:'unknown',runId:f.id}));db.close();
 const before=read(f.database);assert.deepEqual(restart(f),before);
});
test('MCP recovery status and diagnostic commit atomically',t=>{
 const f=fixture(t),db=new DatabaseSync(f.database);
 db.exec("create trigger reject_mcp_recovery before insert on events when new.type='recovery:Run' begin select raise(abort,'synthetic recovery fault'); end");db.close();
 const before=read(f.database);assert.throws(()=>new Store(f.database),/synthetic recovery fault/);assert.deepEqual(read(f.database),before);
 const fix=new DatabaseSync(f.database);fix.exec('drop trigger reject_mcp_recovery');fix.close();
 const after=restart(f);assert.equal(after.runs.find(r=>r.id===f.id).status,'Нужна проверка результата');assert.deepEqual(restart(f),after);
});
