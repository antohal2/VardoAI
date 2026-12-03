// Dedicated synthetic recovery child; never imports packaging or shared dist.
import {Store} from '../desktop/store.cjs';
import {makeRun} from '../core/contracts.mjs';
import {createToolBroker} from '../core/broker.mjs';
import {openSync,writeSync,fsyncSync,closeSync,writeFileSync,appendFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import path from 'node:path';
const [mode,database,root]=process.argv.slice(2);
if(mode==='inspect-crash'){
 const {DatabaseSync}=await import('node:sqlite');
 const prepare=DatabaseSync.prototype.prepare;
 DatabaseSync.prototype.prepare=function(sql){
  const statement=prepare.call(this,sql);
  if(sql.startsWith('insert into events')){
   const run=statement.run.bind(statement);
   statement.run=(...args)=>{const value=run(...args);if(args[2]==='v1:Receipt')process.kill(process.pid,'SIGKILL');return value};
  }
  return statement;
 };
}
const store=new Store(database);
if(mode==='inspect'){
 const runs=store.db.prepare('select * from runs order by created,id').all();
 const events=store.db.prepare('select * from events order by run,seq').all();
 console.log(JSON.stringify({runs,events,integrity:store.db.prepare('pragma integrity_check').get().integrity_check}));store.close();
}else if(mode.startsWith('lm-')){
 // Actual Core run + actual loopback HTTP transport; synthetic protocol server,
 // NOT a live LM Studio inference or a packaged application acceptance test.
 const {run}=await import('../core/run.mjs');
 writeFileSync(path.join(root,'source.txt'),'Synthetic recovery source only.\n');
 store.select(root);const id=store.begin('Summarize synthetic source','synthetic LM','source.txt');
 const tools=new Map();let count=0;
 const kill=()=>process.kill(process.pid,'SIGKILL');
 const server=createServer(async(req,res)=>{
  let body='';for await(const chunk of req)body+=chunk;
  const request=JSON.parse(body);count++;
  appendFileSync(path.join(root,'provider-requests.log'),JSON.stringify({number:count,model:request.model})+'\n');
  if(mode==='lm-provider-cut')kill();
  res.setHeader('content-type','application/json');
  res.end(JSON.stringify({choices:[{finish_reason:count===1?'tool_calls':'stop',message:count===1?{role:'assistant',content:null,tool_calls:[{id:'synthetic-call',type:'function',function:{name:'files_read',arguments:JSON.stringify({path:'source.txt'})}}]}:{role:'assistant',content:'# Synthetic result\nOnly synthetic source data.'}}]}));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const onContract=m=>{
  if(m.kind==='ToolInvocation')tools.set(m.invocationId,m.tool);
  const write=m.kind==='Receipt'&&tools.get(m.invocationId)==='files_create_markdown';
  if(write&&m.outcome==='succeeded'&&mode==='lm-write-lost')kill();
  store.record(id,'v1:'+m.kind,JSON.stringify(m));
  if(write&&((m.outcome==='dispatched'&&mode==='lm-write-dispatched')||(m.outcome==='succeeded'&&mode==='lm-write-succeeded')))kill();
 };
 try{
  const result=await run({folder:root,file:'source.txt',prompt:'Summarize synthetic source',model:{id:'synthetic LM',baseURL:`http://127.0.0.1:${server.address().port}/v1`},runId:id,currentEpochs:()=>store.epochs(root),policy:()=>({mode:'autonomous',rules:[]}),approve:()=>true,onContract});
  store.update(id,'Завершено',result.path);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));store.close()}
}else{
 store.select(root);const id=store.begin('Synthetic recovery fixture','synthetic LM','source.txt');
 const snapshot=makeRun({runId:id,projectId:root,model:'synthetic LM'});
 const ac=new AbortController();
 const kill=()=>process.kill(process.pid,'SIGKILL');
 const journal=m=>{
  if(mode==='lost-reply'&&m.kind==='Receipt'&&m.outcome==='succeeded')kill();
  store.record(id,'v1:'+m.kind,JSON.stringify(m));
  if(mode==='invocation-only'&&m.kind==='ToolInvocation')kill();
  if(m.kind==='Receipt'&&m.outcome===mode)kill();
 };
 journal(snapshot);
 if(mode==='provider-only'){store.record(id,'proposal_partial',JSON.stringify({text:'synthetic incomplete text'}));kill()}
 const broker=createToolBroker({snapshot,currentEpochs:()=>store.epochs(root),signal:ac.signal,journal,policy:()=>({mode:mode==='waiting-approval'?'confirm':'autonomous',rules:[]}),approve:()=>{if(mode==='waiting-approval'){store.update(id,'Ожидает подтверждения');kill()}return true}});
 const target=path.join(root,'effect.txt'),effectHash=createHash('sha256').update('effect\n').digest('hex');
 const action=broker.prepare(mode==='read-dispatched'?'files_read':'files_create_markdown',mode==='read-dispatched'?{path:'source.txt'}:{name:'effect.txt',sha256:effectHash},target);
 if(mode==='prepared-cancel'){ac.abort();try{await broker.authorize(action)}catch{}store.update(id,'Отменено');kill()}
 const grant=await broker.authorize(action);
 if(mode==='pre-dispatch-cancel')ac.abort();
 try{
  broker.dispatch(grant,()=>{
   if(mode==='read-dispatched')kill();
   const fd=openSync(target,'a',0o600);writeSync(fd,'effect\n');fsyncSync(fd);closeSync(fd);
   if(mode==='post-effect-cancel')ac.abort();
   if(mode==='effect-kill'||mode==='cancel-lost-reply'){if(mode==='cancel-lost-reply'){ac.abort();store.update(id,'Останавливается')}kill()}
   return {path:target,sha256:effectHash};
  });
 }catch(error){store.update(id,ac.signal.aborted?'Отменено':'Ошибка',error.code)}
 if(mode==='post-effect-cancel')store.update(id,'Отменено');
 if(mode==='completed')store.update(id,'Завершено',target);
 if(mode==='completed')store.close();else kill();
}
