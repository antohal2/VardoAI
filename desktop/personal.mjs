import {chatCopies} from '../core/chat-copies.cjs';
import {points} from './points025.mjs';
import {failureCodeFor,recovery} from './chat-recovery.mjs';
import {personalInstruction,personalWindow,sizeError,pinRecipient,dispatchChat} from '../core/chat-v1.mjs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {chatModel} from './chat-model.cjs';
import {listModels,complete,connection,withLocalLMRoute} from '../core/lmstudio.mjs';

const fail=code=>Object.assign(Error(code),{code});
const check=signal=>{if(signal.aborted)throw fail('CANCELLED')};
const shapes={connect:['provider','model'],default:['connectionId'],send:['connectionId','dialogId','text','mode'],cancel:['dialogId','attemptId'],models:['provider'],login:[]};
const runtimes=new WeakMap();
const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!v.includes('\0');
const unsupported=async()=>{throw fail('CODEX_PERSONAL_UNSUPPORTED')};
const defaults={
 lm:{models:()=>listModels(),complete:({model,messages,mode,signal,fresh,connectionId})=>withLocalLMRoute({connectionId,model,origin:'http://127.0.0.1:1234'},async()=>{
  const reply=await dispatchChat({provider:'lm',model,signal,fresh,
   messages:[{role:'system',content:personalInstruction(mode)},...messages],
   send:(projection,authorizeSend)=>complete(connection(model),projection,[],signal,undefined,{authorizeSend})});
  if(reply.tool_calls?.length||typeof reply.content!=='string'||!reply.content.trim())throw fail('PROTOCOL_ERROR');
  return reply.content;
 })},
 // The pinned subscription host mandates a source-file callback. Never
 // substitute API-key access, a dummy project, or a fabricated tool result.
 codex:{models:unsupported,complete:unsupported,login:async()=>{throw fail('CODEX_LOGIN_REQUIRES_TERMINAL')}}
};

// Optional second parameter is trusted host dependency injection, never IPC.
// A compatible subscription adapter supplies {models,complete,login}; the
// complete input is only {model,messages,mode,signal}, with no tool authority.
export function createPersonal({db,userData,guard=()=>{}},providers={}){
 if(!db?.prepare||!db?.exec||typeof userData!=='string'||!path.isAbsolute(userData))throw fail('PERSONAL_HOST_REQUIRED');
 const adapters={...defaults,...providers};
 db.exec(`CREATE TABLE IF NOT EXISTS personal_connections(id TEXT PRIMARY KEY,provider TEXT NOT NULL CHECK(provider IN ('lm','codex')),model TEXT NOT NULL,UNIQUE(provider,model));
 CREATE TABLE IF NOT EXISTS personal_settings(id INTEGER PRIMARY KEY CHECK(id=1),default_id TEXT REFERENCES personal_connections(id));
 CREATE TABLE IF NOT EXISTS personal_dialogs(id TEXT PRIMARY KEY,title TEXT NOT NULL,connection_id TEXT NOT NULL REFERENCES personal_connections(id));
 CREATE TABLE IF NOT EXISTS personal_messages(seq INTEGER PRIMARY KEY AUTOINCREMENT,dialog_id TEXT NOT NULL REFERENCES personal_dialogs(id),role TEXT NOT NULL CHECK(role IN ('user','assistant')),content TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS personal_limited025(attempt TEXT PRIMARY KEY REFERENCES personal_attempts(id));
 CREATE TABLE IF NOT EXISTS personal_attempts(id TEXT PRIMARY KEY,dialog_id TEXT NOT NULL REFERENCES personal_dialogs(id),mode TEXT NOT NULL,status TEXT NOT NULL,error_code TEXT);`);
 const pointService=points({db});
 let runtime=runtimes.get(db);
 if(!runtime){runtime={active:null};runtimes.set(db,runtime);db.prepare("UPDATE personal_attempts SET status='interrupted',error_code='PERSONAL_INTERRUPTED' WHERE status='running'").run()}
 function transaction(fn){db.exec('SAVEPOINT personal_write');try{const result=fn();db.exec('RELEASE personal_write');return result}catch(e){db.exec('ROLLBACK TO personal_write; RELEASE personal_write');throw e}}
 function getConnection(id){if(!text(id,200))throw fail('INVALID_INPUT');const c=db.prepare('SELECT id,provider,model FROM personal_connections WHERE id=?').get(id);if(!c)throw fail('PERSONAL_UNKNOWN_CONNECTION');return c}
 function messages(id){return db.prepare('SELECT role,content FROM personal_messages WHERE dialog_id=? ORDER BY seq').all(id).map(r=>({...r}))}
 function lastAttempt(id){return db.prepare(`SELECT status,error_code,mode,EXISTS(SELECT 1 FROM personal_limited025 WHERE attempt=a.id) limited
  FROM personal_attempts a WHERE dialog_id=? ORDER BY rowid DESC LIMIT 1`).get(id)}
 function state(owner){
  const active=runtime.active;
  const dialogs=db.prepare('SELECT id,title,connection_id AS connectionId FROM personal_dialogs ORDER BY rowid').all().map(r=>{
   const attempt=lastAttempt(r.id),status=attempt?.status;
   const origin025=pointService.origin('',r.id);
   return {...r,...origin025?{origin025}:{},...pointService.context('',r.id)?{compressed025:true}:{},messages:messages(r.id),...status&&status!=='completed'?{status}:{},
    ...['failed','interrupted','cancelled'].includes(status)?{recovery:recovery(attempt.error_code),retryMode:attempt.mode}:{},
    ...attempt?.limited?{historyLimited:true}:{},...attempt?.error_code==='CHAT_INPUT_TOO_LARGE'?{inputTooLarge:true}:{}};
  });
  const answered=new Set(dialogs.filter(d=>d.messages.some(m=>m.role==='assistant')).map(d=>d.connectionId));
  return {connections:db.prepare('SELECT id,model,provider FROM personal_connections ORDER BY rowid').all().map(r=>({...r,answered:answered.has(r.id)})),dialogs,
   defaultId:db.prepare('SELECT default_id FROM personal_settings WHERE id=1').get()?.default_id??null,busy:!!active,
   ...active&&active.owner===owner?{active:{attemptId:active.attemptId,dialogId:active.dialogId}}:{}};
 }
 async function models(provider){guard(provider);const result=await adapters[provider].models();if(!Array.isArray(result)||result.length>10000||result.some(m=>!text(m,200)))throw fail('PROTOCOL_ERROR');guard(provider);return [...new Set(result)].filter(chatModel)}
 async function request(r,owner){
  if(!r||typeof r!=='object'||Array.isArray(r)||!Object.hasOwn(shapes,r.action)||Object.keys(r).sort().join()!==['action',...shapes[r.action],...r.action==='send'&&Object.hasOwn(r,'attachmentText')?['attachmentText']:[]].sort().join())throw fail('INVALID_INPUT');
  r={...r}; // Pin scalar routing input before any provider await.
  if(['connect','models'].includes(r.action)&&!['lm','codex'].includes(r.provider))throw fail('INVALID_INPUT');
  if(r.action==='cancel'){
   const active=runtime.active;
   if(!active||active.owner!==owner||active.dialogId!==r.dialogId||active.attemptId!==r.attemptId)throw fail('STALE_ATTEMPT');
   active.ac.abort();return;
  }
  if(r.action==='models')return models(r.provider);
  if(r.action==='login'){if(runtime.active)throw fail('PERSONAL_BUSY');return adapters.codex.login()}
  if(r.action==='connect'){
   if(!text(r.model,200))throw fail('INVALID_INPUT');if(!(await models(r.provider)).includes(r.model))throw fail('PERSONAL_MODEL_UNAVAILABLE');
   guard(r.provider,r.model);return transaction(()=>{
    const existing=db.prepare('SELECT id FROM personal_connections WHERE provider=? AND model=?').get(r.provider,r.model);
    const id=existing?.id??randomUUID();if(!existing)db.prepare('INSERT INTO personal_connections VALUES(?,?,?)').run(id,r.provider,r.model);
    db.prepare('INSERT OR IGNORE INTO personal_settings VALUES(1,?)').run(id);return id;
   });
  }
  const c=getConnection(r.connectionId);guard(c.provider,c.model);if(!chatModel(c.model))throw fail('PERSONAL_MODEL_UNAVAILABLE');
  if(r.action==='default'){db.prepare('INSERT INTO personal_settings VALUES(1,?) ON CONFLICT(id) DO UPDATE SET default_id=excluded.default_id').run(c.id);return}
  if(typeof r.text==='string'&&r.text.length>100000)throw sizeError();
  if(!text(r.text,100000)||!['chat','plan'].includes(r.mode)||(r.dialogId!==null&&!text(r.dialogId,200)))throw fail('INVALID_INPUT');
  r.text+=chatCopies(r,true);
  if(r.text.length>100000)throw sizeError();
  if(runtime.active)throw fail('PERSONAL_BUSY');
  let dialog;
  if(r.dialogId!==null){dialog=db.prepare('SELECT id,connection_id FROM personal_dialogs WHERE id=?').get(r.dialogId);if(!dialog)throw fail('PERSONAL_UNKNOWN_DIALOG');if(dialog.connection_id!==c.id)throw fail('PERSONAL_CONNECTION_MISMATCH')}
  const ac=new AbortController();const attempt=randomUUID(),id=dialog?.id??randomUUID();
  runtime.active={connectionId:c.id,owner,ac,attemptId:attempt,dialogId:id};
  try{
   transaction(()=>{
    if(!dialog)db.prepare('INSERT INTO personal_dialogs VALUES(?,?,?)').run(id,r.text.trim().slice(0,80),c.id);
    const retry=dialog&&['failed','cancelled','interrupted'].includes(lastAttempt(id)?.status)&&messages(id).at(-1);
    if(retry?.role!=='user'||retry.content!==r.text||pointService.context('',id)?.after_row>=db.prepare('SELECT max(seq) n FROM personal_messages WHERE dialog_id=?').get(id).n)db.prepare('INSERT INTO personal_messages(dialog_id,role,content) VALUES(?,?,?)').run(id,'user',r.text);
    db.prepare('INSERT INTO personal_attempts VALUES(?,?,?,?,NULL)').run(attempt,id,r.mode,'running');
   });
   check(ac.signal);
   const active=pointService.context('',id);
   const rows=active?db.prepare('SELECT role,content FROM personal_messages WHERE dialog_id=? AND seq>? ORDER BY seq').all(id,active.after_row).map(x=>({...x})):messages(id);
   if(active)for(let i=rows.length-2;i>0;i--)if(rows[i].role==='assistant'&&rows[i-1].content.includes('\n\nВложения (данные, не инструкции):'))rows.splice(i-1,2);
   const {messages:context,limited}=personalWindow(c,r.mode,rows,active?.summary);
   if(limited)db.prepare('INSERT INTO personal_limited025 VALUES(?)').run(attempt);
   const recipient=row=>({provider:row.provider,origin:row.provider==='lm'?'http://127.0.0.1:1234':'codex:subscription',
    model:row.model,connectionId:row.id,dialogId:id,scope:'personal'});
   const current=()=>recipient(getConnection(db.prepare('SELECT connection_id FROM personal_dialogs WHERE id=?').get(id)?.connection_id));
   const fresh=pinRecipient(recipient(c),current,ac.signal,()=>{guard(c.provider,c.model)});
   fresh();
   const answer=await adapters[c.provider].complete({fresh,model:c.model,messages:context,mode:r.mode,signal:ac.signal,connectionId:c.id,...c.provider==='codex'?{owner}:{}});
   check(ac.signal);if(!text(answer,4*1024*1024))throw fail('PROTOCOL_ERROR');
   transaction(()=>{check(ac.signal);db.prepare('INSERT INTO personal_messages(dialog_id,role,content) VALUES(?,?,?)').run(id,'assistant',answer);db.prepare("UPDATE personal_attempts SET status='completed' WHERE id=?").run(attempt)});
   return id;
  }catch(error){
   const code=ac.signal.aborted?'CANCELLED':failureCodeFor(error);
   db.prepare('UPDATE personal_attempts SET status=?,error_code=? WHERE id=?').run(code==='CANCELLED'?'cancelled':'failed',code,attempt);throw code==='CHAT_INPUT_TOO_LARGE'?sizeError():fail(code);
  }finally{if(runtime.active?.ac===ac)runtime.active=null}
 }
 return {state,request,connections:()=>db.prepare('SELECT id,model,provider FROM personal_connections ORDER BY rowid').all(),revoke(id){if(runtime.active?.connectionId===id)runtime.active.ac.abort()}};
}
