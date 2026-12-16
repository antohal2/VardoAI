import {open} from 'node:fs/promises';
import {constants} from 'node:fs';
import {basename} from 'node:path';
import {randomUUID} from 'node:crypto';
import {MCPClient,MCP_LIMITS} from '../core/mcp-client.mjs';
import {requireAdmission} from './stage4-admission.cjs';
import {isDeepStrictEqual} from 'node:util';
import planCatalog from '../core/plan-catalog.cjs';
const schema={type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false};
const valid=(s,max)=>typeof s==='string'&&s.trim()&&s.length<=max&&!s.includes('\0');
const toolName=name=>typeof name==='string'&&/^[a-zA-Z0-9_.-]{1,80}$/.test(name);
function endpoint(url){
 const match=typeof url==='string'&&/^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})\/mcp$/.exec(url);
 if(!match||+match[1]<1024||+match[1]>65535)throw Error('Разрешён только локальный MCP без авторизации на порту 1024–65535');
}
// Discovery and dispatch must agree on every page, including duplicate names.
async function compatible(client,guard){
 const seen=new Set(),cursors=new Set(),schemas=new Map();let cursor;
 for(let page=0;page<MCP_LIMITS.pages;page++){
  guard();const {tools,nextCursor}=await client.request('tools/list',cursor?{cursor}:{},{guard});guard();
  if(!Array.isArray(tools))throw Error('Некорректный список MCP');
  for(const tool of tools){
   if(typeof tool?.name!=='string'||seen.has(tool.name)||seen.size>=MCP_LIMITS.tools)throw Error('Некорректный список MCP');
   seen.add(tool.name);
   if(toolName(tool.name)&&tool.execution?.taskSupport!=='required'&&tool.outputSchema===undefined){
    try{schemas.set(tool.name,planCatalog.inputSchema(tool.inputSchema))}catch{continue}
   }
  }
  if(nextCursor===undefined)return schemas;
  if(!valid(nextCursor,4096)||cursors.has(nextCursor))throw Error('Некорректная страница MCP');
  cursor=nextCursor;cursors.add(cursor);
 }
 throw Error('Слишком много страниц MCP');
}
// No directory traversal, YAML evaluator, executable resources or path retained.
async function readSkill(file){
 if(basename(file)!=='SKILL.md')throw Error('Выберите SKILL.md');
 const handle=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const stat=await handle.stat();if(!stat.isFile()||stat.size>32000||stat.nlink!==1||(stat.mode&0o111))throw Error('Нужен обычный текстовый файл');
  const buf=Buffer.alloc(32001);let n=0;
  while(n<buf.length){const {bytesRead}=await handle.read(buf,n,buf.length-n,n);if(!bytesRead)break;n+=bytesRead}
  if(n!==stat.size)throw Error('Файл изменился');
  let content=new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,n)).replaceAll('\r\n','\n').trim(),name='SKILL.md';
  if(!valid(content,8000)||/[\p{Cf}\x00-\x08\x0b-\x1f\x7f]|```|~~~|^#!|PRIVATE KEY|\b(?:api[_-]?key|token|password|secret|authorization)\s*[:=]|\bbearer\s+|(?:sk-|gh[pousr]_|github_pat_)[\w-]{12,}/imu.test(content))throw Error('Только текст без кода и секретов, до 8000 символов');
  if(content.startsWith('---')){
   const [,meta,body]=/^---\n([\s\S]+?)\n---\n([\s\S]+)$/.exec(content)??[],seen=new Set();
   if(!body)throw Error('Неверный заголовок');
   for(const line of meta.split('\n')){
    const [,key,value]=/^(name|description): +(.+)$/.exec(line)??[];
    if(!key||seen.has(key))throw Error('Допустимы только name и description');seen.add(key);if(key==='name')name=value.trim();
   }
   content=body.trim();
  }
  if(!valid(name,80)||!valid(content,8000))throw Error('Проверьте название и текст');return {name,content};
 }finally{await handle.close()}
}
// Empty scope denotes a personal chat, never a project path. null is an administrative switch.
import {chatModel} from './chat-model.cjs';
export function catalog({store,personal,textModule,installer,transport,revoke=()=>{}}){
 const {db}=store,versions=new Map();
 const key=(scope,id)=>JSON.stringify([scope,id]);
 function bump(scope,id){const k=key(scope,id);versions.set(k,(versions.get(k)??0)+1)}
 const version=(scope,id)=>[versions.get(key(null,id)),versions.get(key(scope,id))].join(':');
 db.exec(`CREATE TABLE IF NOT EXISTS catalog023(id TEXT PRIMARY KEY,kind TEXT,name TEXT,value TEXT);
 CREATE TABLE IF NOT EXISTS plan_mcp027(id TEXT PRIMARY KEY REFERENCES catalog023(id) ON DELETE CASCADE,schema TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS managed023(name TEXT PRIMARY KEY);
 INSERT OR IGNORE INTO managed023 SELECT name FROM catalog023 WHERE kind='sdk';
 CREATE TABLE IF NOT EXISTS access023(scope TEXT,id TEXT,enabled INTEGER,PRIMARY KEY(scope,id));
 CREATE TABLE IF NOT EXISTS plan_access027(scope TEXT,id TEXT,rev INTEGER NOT NULL,PRIMARY KEY(scope,id));
 CREATE TRIGGER IF NOT EXISTS plan_access_set027 AFTER INSERT ON access023 BEGIN
  INSERT INTO plan_access027 VALUES(NEW.scope,NEW.id,1) ON CONFLICT(scope,id) DO UPDATE SET rev=rev+1;
 END;
 CREATE TABLE IF NOT EXISTS calls023(id TEXT PRIMARY KEY,item TEXT,scope TEXT,outcome TEXT);
 INSERT OR IGNORE INTO catalog023 VALUES('text','module','Статистика текста','')`);
 const connections=()=>personal.connections?.()??personal.state().connections;
 function items(){return [...db.prepare('SELECT * FROM catalog023').all(),...connections().map(c=>({id:c.id,kind:'model',name:c.model+' · '+c.provider,value:c.provider}))]}
 function allowed(scope,id,fallback){return Boolean(db.prepare('SELECT enabled FROM access023 WHERE scope=? AND id=?').get(scope??'*',id)?.enabled??fallback)}
 function list(scope){
  if(scope!=='')store.requireProject(scope);
  return items().map(({id,kind,name,value})=>({id,kind,name:kind==='mcp'?`${name} · MCP :${new URL(value).port}`:name,global:allowed(null,id,true),enabled:allowed(scope,id,kind==='model')}));
 }
 function check(scope,id){
  const c=connections().find(c=>c.id===id);if(c)store.providerGuard?.(c.provider,c.model);
  const x=list(scope).find(x=>x.id===id);if(!x?.global||!x.enabled)throw Error('Недоступно: проверьте каталог и разрешения');return x}
 function model(scope,route){
  store.providerGuard?.(route.origin==='codex:subscription'?'codex':'lm',route.model);
  if(!chatModel(route.model))throw Error('Модель недоступна для чата');
  const c=connections().find(c=>c.model===route.model&&(c.provider==='codex'?route.origin==='codex:subscription':route.origin==='http://127.0.0.1:1234'));
  if(c&&(!allowed(null,c.id,true)||!allowed(scope,c.id,true)))throw Error('Недоступно: проверьте каталог и разрешения');
 }
 // Unmanaged legacy installations retain their existing approval path. A removed
 // managed package must not fall through to that path, even after restart.
 function packageAllowed(scope,name,revision){
  if(!db.prepare('SELECT 1 FROM managed023 WHERE name=?').get(name))return true;
  const id='sdk:'+revision;
  return !!db.prepare("SELECT 1 FROM catalog023 WHERE id=? AND kind='sdk' AND name=?").get(id,name)&&allowed(null,id,true)&&allowed(scope,id,false);
 }
 const textAllowed=scope=>allowed(null,'text',true)&&allowed(scope,'text',true);
 const textLease=scope=>{const initial=version(scope,'text');return ()=>initial===version(scope,'text')&&textAllowed(scope)};
 store.checkCatalogModel=model;
 function set(scope,id,value){
  if(scope!==null&&scope!=='')store.requireProject(scope);
  if(typeof value!=='boolean'||!items().some(x=>x.id===id))throw Error('Неизвестный элемент');
  db.prepare('INSERT OR REPLACE INTO access023 VALUES(?,?,?)').run(scope??'*',id,+value);bump(scope,id);
  if(!value)revoke(scope,items().find(x=>x.id===id));
 }
 function install(kind,name,value){
  if(!valid(name,80)||!valid(value,8000)||!['skill','mcp'].includes(kind))throw Error('Проверьте название и содержимое');
  if(kind==='mcp'){endpoint(value);if(!toolName(name))throw Error('Проверьте инструмент MCP')}
  const id=randomUUID();db.prepare('INSERT INTO catalog023 VALUES(?,?,?,?)').run(id,kind,name,value);return id;
 }
 let pending,scanning=false;
 function forgetMcp(){pending=null}
 function canScan(){
  requireAdmission(store);
  if(db.prepare("SELECT 1 FROM tool_policies WHERE project IS NULL AND tool IN ('*','mcp_call') AND decision='deny'").get())throw Error('Запрещено политикой');
 }
 async function discover(url,approve,current){
  if(scanning)throw Error('Поиск уже выполняется');
  forgetMcp();endpoint(url);canScan();scanning=true;
  const ticket=pending={token:randomUUID(),url,current};
  const guard=()=>{canScan();if(ticket!==pending||!current())throw Error('Повторите поиск MCP')};
  try{
   if(!await approve(url))throw Error('Поиск отменён');guard();
   const client=new MCPClient({transport:'http',url,protocolVersion:'2025-11-25'},{guard});
   try{await client.start();ticket.schemas=await compatible(client,guard)}finally{await client.close()}
   guard();const names=[...ticket.schemas.keys()];ticket.names=names;ticket.until=Date.now()+60000;
   return {token:ticket.token,names:[...names]};
  }catch(e){forgetMcp();throw e}finally{scanning=false}
 }
 function chooseMcp(token,name){
  canScan();const t=pending;
  if(!t?.names||token!==t.token||!t.current()||Date.now()>=t.until||!t.names.includes(name))throw Error('Повторите поиск MCP');
  forgetMcp();
  if(db.prepare("SELECT 1 FROM catalog023 WHERE kind='mcp' AND name=? AND value=?").get(name,t.url))throw Error('Инструмент уже есть в каталоге');
  return store.transaction(()=>{
   const id=install('mcp',name,t.url),input=t.schemas.get(name);
   if(!isDeepStrictEqual(input,schema))db.prepare('INSERT INTO plan_mcp027 VALUES(?,?)').run(id,JSON.stringify(input));
   return id;
  });
 }
 function register({id,revision}){
  db.prepare('INSERT OR IGNORE INTO managed023 VALUES(?)').run(id);
  const key='sdk:'+revision;
  if(!db.prepare('SELECT 1 FROM catalog023 WHERE id=?').get(key))db.prepare('DELETE FROM access023 WHERE id=?').run(key);
  db.prepare("DELETE FROM catalog023 WHERE kind='sdk' AND name=? AND id<>?").run(id,key);
  db.prepare("INSERT OR IGNORE INTO catalog023 VALUES(?,'sdk',?,?)").run(key,id,revision);bump(null,key);
 }
 function remove(id){const item=items().find(x=>x.id===id);if(!db.prepare("DELETE FROM catalog023 WHERE id=? AND kind IN ('skill','mcp','sdk')").run(id).changes)throw Error('Не удалено');bump(null,id);revoke(null,item)}
 async function call(scope,id,text,approve,current=()=>true,effects){
  if(typeof text!=='string'||text.length>4000||text.includes('\0'))throw Error('До 4000 символов');
  const item=items().find(x=>x.id===id),start=version(scope,id),runId=randomUUID();
  const epochs=scope&&store.epochs?.(scope);
  function guard(){
   if(epochs&&!isDeepStrictEqual(epochs,store.epochs(scope)))throw Error('Контекст изменился');
   requireAdmission(store);check(scope,id);if(!current()||start!==version(scope,id))throw Error('Контекст изменился');
   const tool={sdk:'module_model_invoke',module:'text_summarize',skill:'skills_read',mcp:'mcp_call'}[item.kind];
   if(!tool||db.prepare("SELECT 1 FROM tool_policies WHERE (project IS NULL OR project=?) AND tool IN ('*',?) AND decision='deny'").get(scope,tool))throw Error('Запрещено политикой');
  }
  guard();const {kind,name,value}=item;
  const pinned=kind==='mcp'?db.prepare('SELECT schema FROM plan_mcp027 WHERE id=?').get(id)?.schema:null;
  const expected=pinned?JSON.parse(pinned):schema;
  const args=pinned?planCatalog.parameters(expected,text):{text};
  if(!await approve([scope||'Личный чат',kind==='sdk'?'Доверенный код с правами пользователя, без OS sandbox. Один текстовый инструмент.':kind,name,value,kind==='skill'?'':JSON.stringify(args)].join('\n')))throw Error('Отменено');
  guard();effects?.before(runId);db.prepare("INSERT INTO calls023 VALUES(?,?,?,'unknown')").run(runId,id,scope);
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
    if(tools.length!==1||tools[0].effect!=='read'||tools[0].capabilities.length||Object.keys(tools[0].inputSchema.properties??{}).join()!=='text'||tools[0].inputSchema.properties?.text?.type!=='string')throw Error('Нужен один инструмент чтения с аргументом text');
    guard();worker=new ModuleWorker(lease.descriptor,{trusted:true,transport});await worker.start();guard();await worker.describe();guard();
    const reply=await worker.invoke(tools[0].name,{text},{runId,operationId:randomUUID(),deadline:Date.now()+5000,resourceHandles:[],moduleRevision:value,settings:{},capabilityEpoch:1,contextEpoch:1,operationKey:randomUUID()},{guard});
    result=JSON.stringify(reply.output);
   }finally{try{await worker?.shutdown()}finally{await lease.release()}}
  }
  if(kind==='mcp'){
   const client=new MCPClient({transport:'http',url:value,protocolVersion:'2025-11-25'},{guard});
   try{
    await client.start();const live=await compatible(client,guard);guard();
    if(!isDeepStrictEqual(live.get(name),expected))throw Error('Схема MCP изменилась. Выполните поиск заново.');
    const reply=await client.request('tools/call',{name,arguments:args},{guard});
    if(reply.isError||!reply.content.every(x=>x.type==='text'&&valid(x.text,12000)))throw Error('Нет текстового ответа');
    result=reply.content.map(x=>x.text).join('\n');
   }finally{await client.close()}
  }
  guard();if(!valid(result,12000))throw Error('Нет результата');db.prepare("UPDATE calls023 SET outcome='completed' WHERE id=?").run(runId);effects?.after(runId);return result;
 }
 function disablePackage(name){for(const x of items())if(x.kind==='sdk'&&x.name===name)set(null,x.id,false)}
 return {discover,chooseMcp,forgetMcp,readSkill,packageAllowed,textAllowed,textLease,list,set,check,model,install,remove,call,register,disablePackage};
}
