import {randomUUID} from 'node:crypto';
import {chatModel} from './chat-model.cjs';
import {requireAdmission} from './stage4-admission.cjs';
import {requestJSON,listModels,complete,withLocalLMRoute,connection,installProviderGuard} from '../core/lmstudio.mjs';

export const definitions={
 lm:{name:'LM Studio',address:'http://127.0.0.1:1234',icon:'local'},
 codex:{name:'Codex',address:'Подписка ChatGPT',icon:'cloud'}
};
const valid=m=>typeof m==='string'&&m.length<=200&&m.trim()===m&&!!m&&!/[\x00-\x1f\x7f]/.test(m)&&chatModel(m);
const fail=(code,message)=>{throw Object.assign(Error(message),{code})};
const invalid=()=>fail('INVALID_INPUT','Неверные параметры подключения');
const off=()=>fail('PROVIDER_DISABLED','Провайдер или модель выключены. Откройте настройки моделей.');
const stale=()=>fail('MODEL_UNAVAILABLE','Модель отсутствует в текущем каталоге. Обновите список в настройках.');
async function localDetails(ids,signal){
 let meta;
 try{meta=await requestJSON(definitions.lm.address+'/api/v1/models',{signal,timeout:3000})}
 catch{signal.throwIfAborted();return ids}
 if(!Array.isArray(meta?.models))return ids;
 const byId=new Map(meta.models.map(m=>[m?.key,m]));
 return ids.flatMap(id=>{
  const m=byId.get(id);
  if(!m)return [id];
  if(m.type!=='llm')return [];
  return [{id,name:m.display_name,loaded:Array.isArray(m.loaded_instances)?!!m.loaded_instances.length:undefined,
   capabilities:m.capabilities?.vision===true?['text','image']:['text']}];
 });
}
export function runtimeAdapters(codex){
 return {
  lm:{list:async signal=>{const ids=await listModels({signal});return localDetails(ids,signal)},test:(model,signal)=>withLocalLMRoute({connectionId:'test:'+model,model,origin:definitions.lm.address},async()=>{
   const r=await complete(connection(model),[{role:'user',content:'Ответь только OK'}],[],signal);
   return r.content;
  })},
  codex:{list:signal=>codex.catalog(signal),test:(model,signal)=>codex.complete({model,signal,messages:[{role:'user',content:'Ответь только OK'}]})}
 };
}
export function providers({store,personal,catalog,adapters,notify=()=>{},admit=()=>requireAdmission(store),now=Date.now}){
 const {db}=store;
 db.exec(`CREATE TABLE IF NOT EXISTS providers026(provider TEXT PRIMARY KEY,enabled INTEGER NOT NULL DEFAULT 1,success INTEGER);
 CREATE TABLE IF NOT EXISTS probes026(provider TEXT,model TEXT,checked INTEGER,ok INTEGER,PRIMARY KEY(provider,model));`);
 const ids=Object.keys(adapters);
 for(const id of ids)db.prepare('INSERT OR IGNORE INTO providers026(provider) VALUES(?)').run(id);
 const states=new Map(ids.map(id=>[id,{revision:0,items:[],seen:false,phase:'unknown',error:''}]));
 const settings=id=>db.prepare('SELECT * FROM providers026 WHERE provider=?').get(id);
 const saved=(id,model)=>db.prepare('SELECT * FROM personal_connections WHERE provider=? AND model=?').get(id,model);
 const permitted=(c,scope=null)=>!c||db.prepare('SELECT enabled FROM access023 WHERE scope=? AND id=?').get(scope??'*',c.id)?.enabled!==0;
 function guard(id,model){
  if(!states.has(id)||!settings(id)?.enabled)off();
  if(model!==undefined&&(!valid(model)||!permitted(saved(id,model))))off();
 }
 function allowed(id,m){try{guard(id,m);return true}catch{return false}}
 function snapshot(){
  const personalState={connections:personal.connections(),defaultId:db.prepare('SELECT default_id FROM personal_settings WHERE id=1').get()?.default_id??null};
  const providers=ids.map(id=>{
   const s=states.get(id),cfg=settings(id),enabled=!!cfg.enabled;
   const phase=!enabled?'off':s.busy?'checking':s.phase==='connected'&&now()-cfg.success>60000?'unknown':s.phase;
   const rows=new Map(s.items.map(x=>[x.id,x]));
   for(const c of personalState.connections)if(c.provider===id&&!rows.has(c.model)&&valid(c.model))rows.set(c.model,{id:c.model});
   const models=[...rows.values()].map(item=>{
    const c=saved(id,item.id),found=s.items.some(x=>x.id===item.id),on=!!c&&permitted(c);
    const test=db.prepare('SELECT checked,ok FROM probes026 WHERE provider=? AND model=?').get(id,item.id);
    return {...item,found,enabled:on,connection:c?.id,personal:permitted(c,''),usable:enabled&&on&&found&&phase==='connected',
      isDefault:!!c&&c.id===personalState.defaultId,testing:s.testing===item.id,test};
   });
   return {id,...definitions[id],enabled,phase,models,success:cfg.success,error:s.error};
  });
  return {providers,defaultId:personalState.defaultId};
 }
 function invalidate(id){
  const s=states.get(id);s.revision++;s.controller?.abort();s.busy=false;s.testing=null;s.items=[];s.phase='unknown';s.error='';
 }
 async function refresh(id,model){
  guard(id,model);admit();
  const s=states.get(id);
  if(s.busy)fail('BUSY','Проверка уже выполняется');
  const rev=++s.revision,ac=new AbortController();
  const signal=AbortSignal.any([ac.signal,AbortSignal.timeout(model?100000:35000)]);
  const fresh=()=>{signal.throwIfAborted();if(rev!==s.revision)off();guard(id,model);admit()};
  s.controller=ac;s.busy=true;s.testing=model;s.error='';
  let listed=false;
  try{
   const result=await adapters[id].list(signal);fresh();
   if(!Array.isArray(result)||result.length>10000)invalid();
   const items=new Map();
   for(const raw of result){
    const m=typeof raw==='string'?{id:raw}:raw;
    if(!valid(m?.id))continue;
    const name=typeof m.name==='string'&&m.name.length<=160&&!/[\x00-\x1f]/.test(m.name)?m.name:m.id;
    items.set(m.id,{id:m.id,name,...typeof m.loaded==='boolean'&&{loaded:m.loaded},capabilities:Array.isArray(m.capabilities)?m.capabilities.filter(x=>['text','image'].includes(x)):[]});
   }
   s.items=[...items.values()];s.phase='connected';s.seen=true;listed=true;
   db.prepare('UPDATE providers026 SET success=? WHERE provider=?').run(now(),id);
   if(model){
    if(!items.has(model))stale();
    const answer=await adapters[id].test(model,signal);fresh();
    if(typeof answer!=='string'||!answer.trim())throw Error();
    db.prepare('INSERT OR REPLACE INTO probes026 VALUES(?,?,?,1)').run(id,model,now());
   }
  }catch(e){
   if(rev!==s.revision)return;
   const auth=e.code==='CODEX_AUTH';
   if(!listed||auth){s.phase=auth?'auth':'offline';s.items=[]}
   if(model)db.prepare('INSERT OR REPLACE INTO probes026 VALUES(?,?,?,0)').run(id,model,now());
   s.error=auth?'Войдите через ChatGPT.':e.code==='CODEX_BUSY'?'Codex занят. Повторите после завершения задачи.':
    e.code==='CODEX_UNPACKAGED'?'В сборке отсутствует адаптер Codex.':
    e.code==='MODEL_UNAVAILABLE'?'Модель больше не найдена.':signal.aborted?'Проверка остановлена или истекло время ожидания.':
    listed?'Модель не подтвердила ответ. Повторите проверку.':id==='lm'?'Запустите локальный сервер LM Studio на порту 1234.':'Не удалось получить каталог Codex. Проверьте сеть и вход в ChatGPT.';
  }finally{if(rev===s.revision){s.busy=false;s.testing=null;s.controller=null;notify()}}
 }
 async function request(q){
  const shape={state:'op',toggle:'enabled,id,op',list:'id,op',check:'id,op',model:'enabled,id,model,op',test:'id,model,op',default:'id,model,op'};
  if(!q||!Object.hasOwn(shape,q.op)||Object.keys(q).sort().join()!==shape[q.op])invalid();
  if(q.op==='state')return snapshot();
  const {id,op,model,enabled}=q,s=states.get(id);
  if(!s||('enabled' in q&&typeof enabled!=='boolean')||('model' in q&&!valid(model)))invalid();
  if(op==='toggle'){
   invalidate(id);db.prepare('UPDATE providers026 SET enabled=? WHERE provider=?').run(+enabled,id);
   notify();if(enabled)await refresh(id);
  }else if(op==='check'||op==='list')await refresh(id);
  else{
   guard(id);
   const item=snapshot().providers.find(p=>p.id===id).models.find(m=>m.id===model);
   if(!item)invalid();
   if(op==='model'){
    if(enabled&&(!item.found||s.phase!=='connected'))stale();
    if(!enabled&&!item.connection)invalid();
    const connectionId=item.connection||randomUUID();
    store.transaction(()=>{
     if(!item.connection)db.prepare('INSERT INTO personal_connections VALUES(?,?,?)').run(connectionId,id,model);
     catalog.set(null,connectionId,enabled);
    });
    if(!enabled&&s.testing===model)s.controller?.abort();
    notify();
   }else{
    if(!item.usable||!item.personal)off();
    if(op==='test')await refresh(id,model);
    else{await personal.request({action:'default',connectionId:item.connection});notify()}
   }
  }
  return snapshot();
 }
 return {guard,allowed,snapshot,request,invalidate,install(){installProviderGuard(model=>guard('lm',model))}};
}
