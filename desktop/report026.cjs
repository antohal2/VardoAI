const {createHash}=require('node:crypto');
const path=require('node:path');
const {effectivePermission}=require('../core/policy.cjs');

function filename(value){
 if(typeof value!=='string'||value!==value.trim()||!value.endsWith('.md')||
   !value.slice(0,-3).trim()||value.startsWith('.')||Buffer.byteLength(value)>220||
   /[\/\\:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(value)||!value.isWellFormed()){
  throw Error('Введите имя с расширением .md без пути и служебных символов.');
 }
 return value;
}
function section(step,answer,usage){
 if(step.kind!=='documents')return answer;
 if(usage?.citations&&usage.answerHash!==createHash('sha256').update(answer).digest('hex'))throw Error('Ответ изменился. Откройте план заново.');
 const lines=answer.split(/\r?\n/),out=['Проверено совпадение цитат, не истинность выводов. Строки без подтверждённых цитат исключены.'];
 for(const {index,links} of usage?.citations??[]){
  out.push('> '+lines[index]+' — '+links.map(x=>`${x.id}, строка ${x.line}`).join('; '));
 }
 if(!usage?.citations?.length)out.push('Нет подтверждённых цитат.');
 for(const [i,s] of step.sources.entries()){
  const part=usage?.sources?.[i];
  out.push(`S${i+1} · ${JSON.stringify(s.path)} · SHA-256 ${s.revision} · `+
   (part?`передано ${part.included} Б, пропущено ${part.omitted} Б`:'объём не подтверждён'));
 }
 return out.join('\n\n');
}
// No free-form model answer, input path, run identifier or raw file in this projection.
function comparisonText(p){
 const out=['# Сверка · версия '+p.version];
 const labels={match:'Значения совпадают',difference:'Значения различаются',missing:'Нет значения',clarify:'Требуется уточнение'};
 const provider=require('./codex-route.cjs').isCodex(p.route)?'Codex':'LM Studio';
 if(p.goalState==='unknown')out.push('Черновик · исход неизвестен');
 for(const [i,s] of p.body.steps.entries()){
  if(!s.comparison)continue;
  const e=p.evidence[i],result=e.comparison,c=s.comparison;
  out.push(`## Шаг ${i+1} · ${c.field}`+(c.key?` · ${c.key}: ${c.value}`:''));
  out.push(labels[result?.status]??'Сверка не подтверждена');
  if(result?.rows.length)out.push(result.rows.map(r=>`- ${r.id} · строка ${r.line} · ${r.value}`+(r.currency?' '+r.currency:'')).join('\n'));
  if(p.usage[i]?.sources?.some(s=>s.omitted))out.push('Вход обрезан. Нужен полный текст.');
  const status={received:'получен ответ',unknown:'исход неизвестен',unconfirmed:'не подтверждена'};
  out.push('Передача: '+status[e.transfer]+' · '+provider);
 }
 return [...out,'Файл: снимок до сохранения'].join('\n\n')+'\n';
}
function report(p){
 if(p.state!=='done'||!p.version||p.pos!==p.body.steps.length||p.outputs.length!==p.pos||!p.pos)
  throw Error('Сначала примите результаты всех шагов.');
 const heading=value=>value.replace(/\s+/gu,' ').trim();
 const text=p.comparisonText??['# '+heading(p.body.goal),'Версия плана · '+p.version,
  ...p.body.steps.flatMap((step,i)=>['## '+(i+1)+'. '+heading(step.action),section(step,p.outputs[i],p.usage[i])])].join('\n\n')+'\n';
 if(Buffer.byteLength(text)>1048576||text.includes('\0')||!text.isWellFormed())throw Error('Для сохранения нужен текст UTF-8 до 1 МиБ.');
 return {text,digest:createHash('sha256').update(text).digest('hex'),name:(p.comparisonText?'Сверка':'Итог-'+p.id.slice(0,8))+'-v'+p.version+'.md'};
}
function createReports(store,steps){
 const db=store.db;
 db.exec(`CREATE TABLE IF NOT EXISTS plan_exports026(
  run TEXT PRIMARY KEY, plan TEXT NOT NULL REFERENCES plans026(id) ON DELETE CASCADE,
  version INTEGER NOT NULL, name TEXT NOT NULL, digest TEXT NOT NULL, state TEXT NOT NULL)`);
 const active=new Set(),saving=new Map();
 function cancel(folder,q,abort){
  const current=saving.get(q.id);
  if(!current||current.folder!==folder||current.rev!==q.rev)throw Error('Сохранение уже завершено или план изменился.');
  abort(folder,current.run);
 }
 function confirmed(run,folder,name,digest){
   const events=run?db.prepare("SELECT detail FROM events WHERE run=? AND type IN ('v1:ToolInvocation','v1:Receipt') ORDER BY seq").all(run).map(row=>JSON.parse(row.detail)):[];
   const invocation=events.find(m=>m.kind==='ToolInvocation'&&m.runId===run&&m.projectId===folder&&m.tool==='files_write_text'&&
    m.args?.rootId===folder&&m.args.path===name&&m.args.expectedRevision===null&&m.args.sha256===digest);
   const receipt=invocation?.invocationId?.trim()&&events.findLast(m=>m.kind==='Receipt'&&m.runId===run&&m.projectId===folder&&m.invocationId===invocation.invocationId);
   return receipt?.outcome==='succeeded'&&receipt.detail?.path===path.join(folder,name)&&receipt.detail.sha256===digest;
 }
 function history(p){
  const record=db.prepare("SELECT name,state,run,digest FROM plan_exports026 WHERE plan=? AND version=? AND state IN ('unknown','saved') ORDER BY rowid DESC LIMIT 1").get(p.id,p.version);
  // Read-only reconciliation: never reissue a write after losing the host reply.
  if(record?.state==='unknown'&&!active.has(p.id)&&confirmed(record.run,p.folder,record.name,record.digest))return {...record,state:'saved'};
  return record;
 }
 function view(folder,q){
  const p=steps.command(folder,{id:q.id,op:'view'});
  if(p.hidden||p.rev!==q.rev)throw Error('Версия плана изменилась. Откройте предпросмотр заново.');
  steps.checkExport(p);return p;
 }
 function preview(folder,q){return report(view(folder,q))}
 async function save(folder,q,write){
  const p=view(folder,q),doc=report(p),name=filename(q.name);
  if(db.prepare("SELECT 1 FROM plan_exports026 WHERE plan=? AND state IN ('unknown','saved')").get(p.id))throw Error('Повтор записи с завершённым или неизвестным исходом запрещён.');
  if(active.has(p.id))throw Error('Сохранение уже выполняется.');
  const fresh=()=>{
   if(q.digest!==report(view(folder,q)).digest)throw Error('Содержимое изменилось. Откройте предпросмотр заново.');
  };
  fresh();
  const resource=path.join(folder,name);
  const policy=()=>{
   const base=store.policy(folder);
   const denied=effectivePermission({projectId:folder,resource,policy:base,tool:'files_create_markdown'})==='deny';
   return {...base,rules:[...base.rules,{scope:'resource',project:folder,resource,tool:'files_write_text',decision:denied?'deny':'ask'}]};
  };
  let run;
  const before=id=>{
   fresh();
   db.prepare("INSERT INTO plan_exports026 VALUES(?,?,?,?,?,'unknown')").run(id,p.id,p.version,name,doc.digest);
   run=id;
  };
  const started=run=>{saving.set(p.id,{folder,rev:p.rev,run})};
  active.add(p.id);
  try{
   const result=await write({operation:'write_text',rootId:folder,path:name,text:doc.text,expectedRevision:null},{fresh,policy,before,started,plan:p.id});
   if(result.ok&&run&&result.runId===run&&result.sha256===doc.digest&&confirmed(run,folder,name,doc.digest)){
    db.prepare("UPDATE plan_exports026 SET state='saved' WHERE run=?").run(run);
    return {name};
   }
   const code=result.ok?'WRITE_UNKNOWN':result.code;
   if(run&&['DESTINATION_EXISTS','FILE_ACCESS_DENIED','POLICY_DENIED','CANCELLED'].includes(code))
    db.prepare("UPDATE plan_exports026 SET state='failed' WHERE run=?").run(run);
   const messages={
    APPROVAL_DENIED:'Сохранение отклонено. Файл не создан.',
    POLICY_DENIED:'Правила проекта запрещают запись документа.',
    DESTINATION_EXISTS:'Файл уже существует. Выберите другое имя.',
    SCOPE_DENIED:'Проверьте доступ к папке проекта и имя файла.',
    FILE_ACCESS_DENIED:'Нет доступа к папке проекта.',
    CANCELLED:'Сохранение остановлено.'
   };
   throw Error(messages[code]??(run?'Запись не подтверждена. Проверьте файл в папке проекта перед повтором.':'Документ не сохранён. Проверьте доступ и версию плана.'));
  }finally{saving.delete(p.id);active.delete(p.id)}
 }
 return {preview,save,history,cancel};
}
module.exports={createReports,filename,comparisonText};
