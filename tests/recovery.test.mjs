import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,existsSync,rmSync,readdirSync,realpathSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {validate} from '../core/contracts.mjs';
const scratch=path.join(process.env.HOME,'.hermes/cache/scratch');mkdirSync(scratch,{recursive:true});
const child=new URL('./recovery-process.mjs',import.meta.url);
const inspect=(database,root)=>{
 const p=spawnSync(process.execPath,[child.pathname,'inspect',database,root],{encoding:'utf8',timeout:15000});
 assert.equal(p.status,0,p.stderr);return JSON.parse(p.stdout);
};
const receipts=data=>data.events.filter(e=>e.type==='v1:Receipt').map(e=>validate(JSON.parse(e.detail)));
// Removing receipt-aware startup reconciliation must break the interrupted/unknown
// distinctions below; losing a terminal receipt must break preservation assertions.
for(const mode of ['provider-only','invocation-only','waiting-approval','prepared','authorized','dispatched','effect-kill','lost-reply','read-dispatched','prepared-cancel','pre-dispatch-cancel','cancel-lost-reply','succeeded','post-effect-cancel','completed']){
 test(`real SIGKILL/restart: ${mode}, durable receipts and no replay`,()=>{
  const root=mkdtempSync(path.join(scratch,'vardo-recovery-')),database=path.join(root,'store.sqlite');
  try{
   const p=spawnSync(process.execPath,[child.pathname,mode,database,root],{encoding:'utf8',timeout:15000});
   if(mode==='completed')assert.equal(p.status,0,p.stderr);else assert.equal(p.signal,'SIGKILL',p.stderr);
   const first=inspect(database,root),run=first.runs[0],rs=receipts(first),last=rs.at(-1);
   assert.equal(first.integrity,'ok');
   const unknown=['dispatched','effect-kill','lost-reply','cancel-lost-reply'].includes(mode);
   const cancelled=['prepared-cancel','pre-dispatch-cancel','post-effect-cancel'].includes(mode);
   assert.equal(run.status,unknown?'Нужна проверка результата':mode==='completed'?'Завершено':cancelled?'Отменено':'Прервано');
   if(unknown)assert.equal(last.outcome,'unknown');
   else if(['invocation-only','waiting-approval','prepared','authorized','prepared-cancel','pre-dispatch-cancel'].includes(mode))assert.equal(last.outcome,'cancelled_before_dispatch');
   else if(mode==='read-dispatched')assert.equal(last.outcome,'failed');
   else if(['succeeded','post-effect-cancel','completed'].includes(mode))assert.equal(last.outcome,'succeeded');
   if(mode==='provider-only')assert.equal(rs.length,0);
   const effect=['effect-kill','lost-reply','cancel-lost-reply','succeeded','post-effect-cancel','completed'].includes(mode);
   assert.equal(existsSync(path.join(root,'effect.txt')),effect);
   if(effect){
    const bytes=readFileSync(path.join(root,'effect.txt'));assert.equal(bytes.toString(),'effect\n');
    if(last.outcome==='succeeded')assert.equal(last.detail.sha256,createHash('sha256').update(bytes).digest('hex'));
   }
   // A second independent recovery process must not append another receipt or
   // rewrite the original result, partial text, action binding, or terminal state.
   const second=inspect(database,root);assert.deepEqual(second,first);
   if(effect)assert.equal(readFileSync(path.join(root,'effect.txt'),'utf8'),'effect\n');
   if(mode==='provider-only')assert.equal(JSON.parse(first.events.find(e=>e.type==='proposal_partial').detail).text,'synthetic incomplete text');
  }finally{rmSync(root,{recursive:true,force:true})}
 });
}
for(const mode of ['lm-provider-cut','lm-write-dispatched','lm-write-lost','lm-write-succeeded','lm-completed']){
 test(`Core LM protocol integration with real process fault: ${mode}`,()=>{
  const root=realpathSync(mkdtempSync(path.join(scratch,'vardo-recovery-lm-'))),database=path.join(root,'store.sqlite');
  try{
   const p=spawnSync(process.execPath,[child.pathname,mode,database,root],{encoding:'utf8',timeout:15000});
   if(mode==='lm-completed')assert.equal(p.status,0,p.stderr);else assert.equal(p.signal,'SIGKILL',p.stderr);
   const requests=readFileSync(path.join(root,'provider-requests.log'),'utf8');
   assert.equal(requests.trim().split('\n').length,mode==='lm-provider-cut'?1:2);
   const first=inspect(database,root),rs=receipts(first);
   const invocations=first.events.filter(e=>e.type==='v1:ToolInvocation').map(e=>validate(JSON.parse(e.detail)));
   const write=invocations.find(m=>m.tool==='files_create_markdown');
   const writeReceipts=rs.filter(r=>r.invocationId===write?.invocationId);
   const unknown=['lm-write-dispatched','lm-write-lost'].includes(mode);
   assert.equal(first.runs[0].status,unknown?'Нужна проверка результата':mode==='lm-completed'?'Завершено':'Прервано');
   if(write)assert.equal(writeReceipts.at(-1).outcome,unknown?'unknown':'succeeded');
   const outputs=readdirSync(root).filter(name=>name.endsWith('.md'));
   const saved=['lm-write-lost','lm-write-succeeded','lm-completed'].includes(mode);
   assert.equal(outputs.length,saved?1:0);
   if(saved){
    const bytes=readFileSync(path.join(root,outputs[0]));
    assert.match(bytes.toString(),/# Synthetic result/);assert.match(bytes.toString(),/## Sources/);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),write.args.sha256);
   }
   assert.equal(readFileSync(path.join(root,'source.txt'),'utf8'),'Synthetic recovery source only.\n');
   assert.deepEqual(inspect(database,root),first);
   assert.equal(readFileSync(path.join(root,'provider-requests.log'),'utf8'),requests);
   assert.deepEqual(readdirSync(root).filter(name=>name.endsWith('.md')),outputs);
  }finally{rmSync(root,{recursive:true,force:true})}
 });
}
import {DatabaseSync} from 'node:sqlite';
import {Store} from '../desktop/store.cjs';
import {makeRun,channel} from '../core/contracts.mjs';
test('death inside recovery rolls back all receipt/status writes; subsequent process reconciles once',()=>{
 const root=mkdtempSync(path.join(scratch,'vardo-recovery-atomic-')),database=path.join(root,'store.sqlite');
 try{
  const p=spawnSync(process.execPath,[child.pathname,'effect-kill',database,root],{encoding:'utf8',timeout:15000});assert.equal(p.signal,'SIGKILL',p.stderr);
  const recovery=spawnSync(process.execPath,[child.pathname,'inspect-crash',database,root],{encoding:'utf8',timeout:15000});assert.equal(recovery.signal,'SIGKILL',recovery.stderr);
  const db=new DatabaseSync(database);
  assert.equal(db.prepare("select count(*) n from events where detail like '%CORE_RESTART%'").get().n,0);
  assert.equal(db.prepare('select status from runs').get().status,'Выполняется');
  assert.equal(db.prepare('pragma integrity_check').get().integrity_check,'ok');db.close();
  const data=inspect(database,root);assert.equal(receipts(data).at(-1).outcome,'unknown');assert.deepEqual(inspect(database,root),data);
  assert.equal(readFileSync(path.join(root,'effect.txt'),'utf8'),'effect\n');
 }finally{rmSync(root,{recursive:true,force:true})}
});
function storedFixture(root,configure){
 const database=path.join(root,'store.sqlite'),store=new Store(database);store.select(root);
 const id=store.begin('synthetic','synthetic LM','source.txt'),run=makeRun({runId:id,projectId:root,model:'synthetic LM'});
 const gate=channel(run,()=>store.epochs(root));store.record(id,'v1:Run',JSON.stringify(run));
 configure({store,id,run,gate,record:m=>store.record(id,'v1:'+m.kind,JSON.stringify(m))});store.close();return database;
}
test('binding mismatch, malformed journal and orphan receipt fail closed without invented non-dispatch proof',()=>{
 for(const fault of ['session','project','json','orphan','invalid-args']){
  const root=mkdtempSync(path.join(scratch,'vardo-recovery-invalid-'));
  try{
   const database=storedFixture(root,({store,id,gate,record})=>{
    const action=gate.invocation('files_read',{path:'source.txt'});
    if(fault==='json'){store.record(id,'v1:ToolInvocation','{');return}
    if(fault==='orphan'){record(gate.receipt(action,'prepared'));return}
    record({...action,...(fault==='session'?{sessionId:'00000000-0000-0000-0000-000000000000'}:fault==='project'?{projectId:'/wrong-synthetic-project'}:fault==='invalid-args'?{args:{}}:{})});
   });
   const data=inspect(database,root);assert.equal(data.runs[0].status,'Нужна проверка результата',fault);
   assert.equal(data.events.filter(e=>e.type==='v1:Receipt'&&JSON.parse(e.detail).detail?.code?.startsWith('CORE_RESTART')).length,0,fault);
   assert.equal(JSON.parse(data.events.find(e=>e.type==='recovery:Run').detail).code,'INVALID_RECOVERY_JOURNAL');
   assert.deepEqual(inspect(database,root),data);
  }finally{rmSync(root,{recursive:true,force:true})}
 }
});
test('terminal success/failure/unknown/cancellation are preserved across terminal run statuses and project histories',()=>{
 const root=mkdtempSync(path.join(scratch,'vardo-recovery-terminal-'));
 try{
  const database=storedFixture(root,({store,id,gate,record})=>{
   for(const outcome of ['succeeded','failed','unknown','cancelled_before_dispatch']){
    const a=gate.invocation('files_create_markdown',{name:outcome+'.md',sha256:'b'.repeat(64)});record(a);record(gate.receipt(a,'prepared'));
    if(outcome!=='cancelled_before_dispatch')record(gate.receipt(a,'dispatched'));
    record(gate.receipt(a,outcome,{code:'SYNTHETIC_KNOWN_OUTCOME'}));
   }
   store.update(id,'Отменено','synthetic partial result retained');
   store.select(root+'/other-synthetic-project');const other=store.begin('other','synthetic','other.txt');store.update(other,'Завершено','untouched');
  });
  const data=inspect(database,root),run=data.runs.find(r=>r.folder===root);
  assert.equal(run.status,'Нужна проверка результата');assert.equal(run.result,'synthetic partial result retained');
  assert.equal(data.runs.find(r=>r.folder!==root).status,'Завершено');
  assert.deepEqual(receipts(data).map(r=>r.outcome),['prepared','dispatched','succeeded','prepared','dispatched','failed','prepared','dispatched','unknown','prepared','cancelled_before_dispatch']);
  assert.deepEqual(inspect(database,root),data);
 }finally{rmSync(root,{recursive:true,force:true})}
});
test('closed persisted-v1 reader covers canonical Files shapes; only registered reads settle as interrupted reads',()=>{
 const inputs={
  files_read:{path:'source.txt'},files_read_text:{rootId:'/synthetic',path:'source.txt'},
  files_extract_document:{rootId:'/synthetic',path:'source.pdf',expectedRevision:null},
  files_list:{rootId:'/synthetic',path:'',limit:10,cursor:null},
  files_search_paths:{rootId:'/synthetic',query:'synthetic',limit:10,cursor:null},
  files_search_text:{rootId:'/synthetic',query:'synthetic',limit:10,cursor:null},
  files_create_markdown:{name:'synthetic.md',sha256:'c'.repeat(64)},
  files_write_text:{rootId:'/synthetic',path:'synthetic.txt',sha256:'c'.repeat(64),expectedRevision:null},
  files_move:{rootId:'/synthetic',path:'synthetic.txt',destinationRootId:'/synthetic',destination:'moved.txt',expectedRevision:'c'.repeat(64)}
 };
 for(const [tool,args] of [...Object.entries(inputs),['files_search_text',{...inputs.files_search_text,path:'sub'}]]){
  const root=mkdtempSync(path.join(scratch,'vardo-recovery-shape-'));
  try{
   const database=storedFixture(root,({gate,record})=>{const a=gate.invocation(tool,args);record(a);record(gate.receipt(a,'prepared'));record(gate.receipt(a,'dispatched'))});
   const data=inspect(database,root),last=receipts(data).at(-1);
   assert.equal(last.outcome,['files_create_markdown','files_write_text','files_move'].includes(tool)?'unknown':'failed',tool);
  }finally{rmSync(root,{recursive:true,force:true})}
 }
});
test('other adapter journals remain conservative and untouched, even beside a successful Core read',()=>{
 const root=mkdtempSync(path.join(scratch,'vardo-recovery-adapter-'));
 try{
  const database=storedFixture(root,({store,id,gate,record})=>{
   const a=gate.invocation('files_read',{path:'source.txt'});record(a);record(gate.receipt(a,'dispatched'));record(gate.receipt(a,'succeeded'));
   store.record(id,'terminal:Receipt',JSON.stringify({synthetic:'opaque other adapter state'}));
  });
  const data=inspect(database,root);assert.equal(data.runs[0].status,'Нужна проверка результата');
  assert.equal(data.events.filter(e=>e.type==='terminal:Receipt').length,1);assert.equal(receipts(data).length,2);
  assert.deepEqual(inspect(database,root),data);
 }finally{rmSync(root,{recursive:true,force:true})}
});
