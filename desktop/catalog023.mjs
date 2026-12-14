import {randomUUID} from 'node:crypto';
import {MCPClient} from '../core/mcp-client.mjs';
import {requireAdmission} from './stage4-admission.cjs';
import {isDeepStrictEqual} from 'node:util';
const schema={type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false};
const valid=(s,max)=>typeof s==='string'&&s.trim()&&s.length<=max&&!s.includes('\0');
// Empty scope denotes a personal chat, never a project path. null is an administrative switch.
export function catalog({store,personal,textModule,installer,transport}){
 const {db}=store;let epoch=0;
 db.exec(`CREATE TABLE IF NOT EXISTS catalog023(id TEXT PRIMARY KEY,kind TEXT,name TEXT,value TEXT);
 CREATE TABLE IF NOT EXISTS access023(scope TEXT,id TEXT,enabled INTEGER,PRIMARY KEY(scope,id));
 CREATE TABLE IF NOT EXISTS calls023(id TEXT PRIMARY KEY,item TEXT,scope TEXT,outcome TEXT);
 INSERT OR IGNORE INTO catalog023 VALUES('text','module','Статистика текста','')`);
 function items(){return [...db.prepare('SELECT * FROM catalog023').all(),...personal.state().connections.map(c=>({id:c.id,kind:'model',name:c.model+' · '+c.provider,value:c.provider}))]}
 function allowed(scope,id,fallback){return Boolean(db.prepare('SELECT enabled FROM access023 WHERE scope=? AND id=?').get(scope??'*',id)?.enabled??fallback)}
 function list(scope){
  if(scope!=='')store.requireProject(scope);
  return items().map(({id,kind,name})=>({id,kind,name,global:allowed(null,id,true),enabled:allowed(scope,id,kind==='model')}));
 }
 function check(scope,id){const x=list(scope).find(x=>x.id===id);if(!x?.global||!x.enabled)throw Error('Недоступно: проверьте каталог и разрешения');return x}
 function model(scope,route){
  const c=personal.state().connections.find(c=>c.model===route.model&&(c.provider==='codex'?route.origin==='codex:subscription':route.origin==='http://127.0.0.1:1234'));
  if(c)check(scope,c.id);
 }
 function set(scope,id,value){
  if(scope!==null&&scope!=='')store.requireProject(scope);
  if(typeof value!=='boolean'||!items().some(x=>x.id===id))throw Error('Неизвестный элемент');
  db.prepare('INSERT OR REPLACE INTO access023 VALUES(?,?,?)').run(scope??'*',id,+value);epoch++;
 }
 function install(kind,name,value){
  if(!valid(name,80)||!valid(value,8000)||!['skill','mcp'].includes(kind))throw Error('Проверьте название и содержимое');
  if(kind==='mcp'&&(!/^[a-zA-Z0-9_.-]+$/.test(name)||!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/mcp$/.test(value)||Number(new URL(value).port)<1024))throw Error('Разрешён только локальный MCP без авторизации на порту 1024–65535');
  const id=randomUUID();db.prepare('INSERT INTO catalog023 VALUES(?,?,?,?)').run(id,kind,name,value);epoch++;return id;
 }
 function register({id,revision}){
  const key='sdk:'+revision;
  if(!db.prepare('SELECT 1 FROM catalog023 WHERE id=?').get(key))db.prepare('DELETE FROM access023 WHERE id=?').run(key);
  db.prepare("DELETE FROM catalog023 WHERE kind='sdk' AND name=? AND id<>?").run(id,key);
  db.prepare("INSERT OR IGNORE INTO catalog023 VALUES(?,'sdk',?,?)").run(key,id,revision);epoch++;
 }
 function remove(id){if(!db.prepare("DELETE FROM catalog023 WHERE id=? AND kind IN ('skill','mcp','sdk')").run(id).changes)throw Error('Не удалено');epoch++}
 async function call(scope,id,text,approve,current=()=>true){
  if(typeof text!=='string'||text.length>4000||text.includes('\0'))throw Error('До 4000 символов');
  const item=items().find(x=>x.id===id),start=epoch,runId=randomUUID();
  function guard(){
   requireAdmission(store);check(scope,id);if(!current()||start!==epoch)throw Error('Контекст изменился');
   const tool={sdk:'module_model_invoke',module:'text_summarize',skill:'skills_read',mcp:'mcp_call'}[item.kind];
   if(!tool||db.prepare("SELECT 1 FROM tool_policies WHERE (project IS NULL OR project=?) AND tool IN ('*',?) AND decision='deny'").get(scope,tool))throw Error('Запрещено политикой');
  }
  guard();const {kind,name,value}=item;
  if(!await approve([scope||'Личный чат',kind==='sdk'?'Доверенный код с правами пользователя, без OS sandbox. Один текстовый инструмент.':kind,name,value,kind==='skill'?'':JSON.stringify({text})].join('\n')))throw Error('Отменено');
  guard();db.prepare("INSERT INTO calls023 VALUES(?,?,?,'unknown')").run(runId,id,scope);
  let result;
  if(kind==='skill')result=value;
  if(kind==='module'){
   const worker=await textModule.ready();guard();
   const {output}=await worker.invoke('summarize_text',{text},{runId,operationId:randomUUID(),deadline:Date.now()+5000,resourceHandles:[],moduleRevision:worker.revision,settings:{},capabilityEpoch:1,contextEpoch:1,operationKey:randomUUID()},{guard});
   result=`Символов: ${output.characters}, строк: ${output.lines}`;
  }
  if(kind==='sdk'){
   const {ModuleWorker}=await import('../sdk/host.mjs');guard();
   const lease=await installer.acquireReviewed(name,value);let worker;
   try{
    const tools=lease.descriptor.manifest.tools;
    if(tools.length!==1||tools[0].effect!=='read'||tools[0].capabilities.length||tools[0].inputSchema.properties?.text?.type!=='string')throw Error('Нужен один инструмент чтения с аргументом text');
    guard();worker=new ModuleWorker(lease.descriptor,{trusted:true,transport});await worker.start();await worker.describe();guard();
    const reply=await worker.invoke(tools[0].name,{text},{runId,operationId:randomUUID(),deadline:Date.now()+5000,resourceHandles:[],moduleRevision:value,settings:{},capabilityEpoch:1,contextEpoch:1,operationKey:randomUUID()},{guard});
    result=JSON.stringify(reply.output);
   }finally{try{await worker?.shutdown()}finally{await lease.release()}}
  }
  if(kind==='mcp'){
   const client=new MCPClient({transport:'http',url:value,protocolVersion:'2025-11-25'},{guard});
   try{
    await client.start();const {tools}=await client.request('tools/list',{},{guard});
    const matches=tools.filter(x=>x.name===name);if(matches.length!==1||!isDeepStrictEqual(matches[0].inputSchema,schema))throw Error('Требуется инструмент с единственным строковым аргументом text');
    const reply=await client.request('tools/call',{name,arguments:{text}},{guard});
    if(reply.isError||!reply.content.every(x=>x.type==='text'&&valid(x.text,12000)))throw Error('Нет текстового ответа');
    result=reply.content.map(x=>x.text).join('\n');
   }finally{await client.close()}
  }
  guard();if(!valid(result,12000))throw Error('Нет результата');db.prepare("UPDATE calls023 SET outcome='completed' WHERE id=?").run(runId);return result;
 }
 function disablePackage(name){for(const x of items())if(x.kind==='sdk'&&x.name===name)set(null,x.id,false)}
 return {list,set,check,model,install,remove,call,register,disablePackage};
}
