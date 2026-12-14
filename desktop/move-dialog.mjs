import {randomUUID} from 'node:crypto';

// Closed history reader: an unknown event is NOT evidence that text is portable.
// Project-bound Core/tool journals remain at their original project, untouched.
const active = new Set(['В очереди','Ожидает ресурс','Выполняется','Ожидает подтверждения','Останавливается']);
const terminal = new Set(['Завершено','Остановлено','Отклонено','Ошибка','Прервано','Таймаут']);
const fail = code => Object.assign(new Error(code),{code});
const query = (s,sql,...args) => s.db.prepare(sql).all(...args);
const one = (s,sql,...args) => s.db.prepare(sql).get(...args);
const local = route => /^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(route.origin);

function snapshot(store,from,to,id) {
 store.requireProject(from);store.requireProject(to);
 const dialog=one(store,'select * from dialogs where id=? and project=?',id,from);
 if(!dialog)throw fail('MOVE_UNKNOWN_DIALOG');
 const route=one(store,'select * from local_connections where id=? and project=?',dialog.connection,from);
 const target=one(store,'select c.* from project_dialog_defaults d join local_connections c on c.id=d.connection and c.project=d.project where d.project=?',to);
 if(!target)throw fail('MOVE_CONNECTION_REQUIRED');
 // The complete history, not the UI historyLimit, is approved and moved.
 const runs=query(store,'select r.*,b.connection as boundConnection,b.model as boundModel,b.origin as boundOrigin from runs r join run_dialog_bindings b on b.run=r.id where b.dialog=? order by r.created,r.id',id);
 const events=query(store,'select e.* from events e join run_dialog_bindings b on b.run=e.run where b.dialog=? order by e.run,e.seq',id);
 const privacy=query(store,'select * from privacy_policy where project in (?,?) order by project',from,to);
 const busy=query(store,'select id,status from runs where folder in (?,?) order by id',from,to).filter(r=>active.has(r.status));
 return {dialog,route,target,runs,events,privacy,busy,
  moveReceipts:one(store,"select name from sqlite_schema where type='table' and name='move_receipts_v1'")
   ?query(store,'select payload from move_receipts_v1 where dialog=? order by id',id).map(r=>r.payload):[],
  epochs:[store.epochs(from),store.epochs(to)],
  policies:[store.policy(from),store.policy(to)],
  projects:[store.project(from),store.project(to)],
  selections:query(store,'select * from dialog_selection where project in (?,?) order by project',from,to),
  // Links in other subsystems are never silently reparented.
  linked:query(store,`select r.id from runs r join run_dialog_bindings b on b.run=r.id where b.dialog=? and (
   exists(select 1 from proposal_receipts p where p.run=r.id) or
   exists(select 1 from task_attempts t where t.runId=r.id) or
   exists(select 1 from schedule_occurrences o where o.runId=r.id) or
   exists(select 1 from privacy_facts p where p.run=r.id)) order by r.id`,id)
 };
}
function permitted(s,from,id) {
 if(s.busy.length)throw fail('MOVE_ACTIVE');
 if(s.dialog.legacy!==0||!s.route||s.linked.length)throw fail('MOVE_RESTRICTED');
 if(s.privacy.some(p=>p.localOnly===1)&&!local(s.target))throw fail('MOVE_RESTRICTED');
 // A cloud history is not relabelled as local-only history by changing its route.
 if(s.privacy.some(p=>p.localOnly===1)&&!local(s.route))throw fail('MOVE_RESTRICTED');
 for(const r of s.runs) {
  if(r.folder!==from||!terminal.has(r.status)||(r.file!==null&&r.file!=='')||
    typeof r.prompt!=='string'||typeof r.result!=='string'||
    r.boundConnection!==s.route.id||r.boundModel!==s.route.model||r.boundOrigin!==s.route.origin)throw fail('MOVE_RESTRICTED');
 }
 for(const e of s.events) {
  if(e.type==='move:Receipt'&&s.moveReceipts.includes(e.detail))continue; // Exact durable audit only.
  if(e.type!=='dialog:binding')throw fail('MOVE_RESTRICTED');
  let binding;try{binding=JSON.parse(e.detail);}catch{throw fail('MOVE_RESTRICTED');}
  // Historical bindings remain unmodified. Later moves have a different current
  // route; the old event is audit only, not a grant or runtime connection.
  if(!binding||Object.keys(binding).sort().join()!=='connectionId,dialogId,model,origin'||binding.dialogId!==id||typeof binding.connectionId!=='string'||typeof binding.model!=='string'||typeof binding.origin!=='string')throw fail('MOVE_RESTRICTED');
 }
}
function detail(s,from,to) {
 return [
  `Переместить диалог ${JSON.stringify(s.dialog.id)}?`,
  `Исходный проект: ${JSON.stringify(from)}`,
  `Целевой проект: ${JSON.stringify(to)}`,
  `Модель: ${JSON.stringify(s.route.model)} → ${JSON.stringify(s.target.model)}`,
  `Подключение назначения: ${JSON.stringify(s.target.origin)}`,
  `История: ${s.runs.length} завершённых текстовых записей; без отправки модели.`,
  'Ограничения: только проверенная текстовая история; проектные журналы действий не перемещаются.',
  'Доступы, секреты, память, файлы и разрешения на файлы, фоновые задания не переносятся.',
  `Локальный режим источника: ${s.privacy.some(p=>p.project===from&&p.localOnly===1)?'да':'нет'}; назначения: ${s.privacy.some(p=>p.project===to&&p.localOnly===1)?'да':'нет'}.`,
  'При изменении контекста или прав потребуется новое подтверждение. Отмена ничего не меняет.'
 ].join('\n');
}

/** Host-only API. confirm must be supplied by trusted native code, not IPC data.
 * No async work or provider calls occur inside the synchronous Store transaction.
 */
export async function moveDialog({store,from,to,id,confirm}={}) {
 if(!store?.db||typeof store.transaction!=='function'||typeof confirm!=='function'||
  [from,to,id].some(v=>typeof v!=='string'||!v||v.includes('\0'))||from===to)throw fail('MOVE_INVALID_INPUT');
 const before=store.transaction(()=>{const s=snapshot(store,from,to,id);permitted(s,from,id);return s;});
 if(await confirm(detail(before,from,to))!==true)return {ok:false,code:'MOVE_CANCELLED'};
 return store.transaction(()=>{
  let current;
  try {current=snapshot(store,from,to,id);}catch(error){
   if(['MOVE_UNKNOWN_DIALOG','MOVE_CONNECTION_REQUIRED'].includes(error.code)||error.message==='Unknown project')throw fail('MOVE_STALE');
   throw error;
  }
  if(JSON.stringify(current)!==JSON.stringify(before))throw fail('MOVE_STALE');
  permitted(current,from,id);
  // SQLite DDL is transactional: any failure restores these precise guards as
  // well as all data. Keep delete guards and every other trigger enabled.
  const guards=['dialogs_immutable_update','run_binding_immutable_update'].map(name=>{
   const row=one(store,"select name,sql from sqlite_schema where type='trigger' and name=?",name);
   if(!row?.sql)throw fail('MOVE_RESTRICTED');return row;
  });
  for(const g of guards)store.db.exec(`DROP TRIGGER "${g.name}"`);
  const changed=store.db.prepare('update dialogs set project=?,connection=? where id=? and project=?').run(to,current.target.id,id,from);
  if(changed.changes!==1)throw fail('MOVE_STALE');
  for(const r of current.runs) {
   const changed=store.db.prepare('update runs set folder=? where id=? and folder=?').run(to,r.id,from);
   if(changed.changes!==1)throw fail('MOVE_STALE');
   // Historical model/result remain intact, but no source execution route is
   // usable via runRoute() after ownership changes.
   store.db.prepare('update run_dialog_bindings set connection=?,model=?,origin=? where run=? and dialog=?').run(current.target.id,current.target.model,current.target.origin,r.id,id);
  }
  for(const g of guards)store.db.exec(g.sql);
  if(one(store,"SELECT 1 FROM sqlite_schema WHERE name='context025'")){
   if(one(store,"SELECT 1 FROM sqlite_schema WHERE name='branch_labels025'"))store.db.prepare('UPDATE branch_labels025 SET detached=1 WHERE source=?').run(id);
   if(one(store,"SELECT 1 FROM sqlite_schema WHERE name='branches025'"))store.db.prepare('DELETE FROM branches025 WHERE project=? AND dialog=?').run(from,id);
   store.db.prepare('DELETE FROM context025 WHERE project=? AND dialog=?').run(from,id);
   store.db.prepare('DELETE FROM points025 WHERE project=? AND dialog=?').run(from,id);
  }
  store.db.prepare('delete from dialog_selection where project=? and dialog=?').run(from,id);
  store.db.prepare('insert or replace into dialog_selection values(?,?)').run(to,id);
  for(const p of [from,to]){store.bump(p,'contextEpoch');store.bump(p,'capabilityEpoch');}
  store.db.exec(`CREATE TABLE IF NOT EXISTS move_receipts_v1(
   id TEXT PRIMARY KEY,dialog TEXT NOT NULL,source TEXT NOT NULL,destination TEXT NOT NULL,payload TEXT NOT NULL);
   CREATE TRIGGER IF NOT EXISTS move_receipts_v1_no_update BEFORE UPDATE ON move_receipts_v1 BEGIN SELECT RAISE(ABORT,'IMMUTABLE_MOVE_RECEIPT'); END;
   CREATE TRIGGER IF NOT EXISTS move_receipts_v1_no_delete BEFORE DELETE ON move_receipts_v1 BEGIN SELECT RAISE(ABORT,'IMMUTABLE_MOVE_RECEIPT'); END;`);
  const receipt={version:1,kind:'DialogMoveReceipt',receiptId:randomUUID(),dialogId:id,from,to,
   previousModel:current.route.model,model:current.target.model,historyCount:current.runs.length,
   at:Date.now(),outcome:'succeeded',contextTransferred:false};
  store.db.prepare('insert into move_receipts_v1 values(?,?,?,?,?)').run(receipt.receiptId,id,from,to,JSON.stringify(receipt));
  for(const r of current.runs)store.record(r.id,'move:Receipt',JSON.stringify(receipt));
  // Read back exact targets before claiming success. No journal rewrite/copy.
  const after=one(store,'select project,connection from dialogs where id=?',id);
  if(after?.project!==to||after.connection!==current.target.id||
   query(store,'select r.id from runs r join run_dialog_bindings b on b.run=r.id where b.dialog=? and r.folder<>?',id,to).length)throw fail('MOVE_VERIFY_FAILED');
  return {ok:true,id,from,to,historyCount:current.runs.length,receiptId:receipt.receiptId};
 });
}
