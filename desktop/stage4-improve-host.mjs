import {createHash,randomUUID} from 'node:crypto';
import {validate} from '../core/contracts.mjs';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=code=>Object.assign(Error(code),{code});
const exact=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).sort().join(',')===keys.split(',').sort().join(',');
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const common=['runId','sessionId','projectId','contextEpoch','capabilityEpoch'];
const limits=Object.freeze({runs:100,eventsPerRun:512,eventCharacters:65536,evidencePerProposal:100,history:100,reviews:1000});
const rules=[
 {rule:'tool-unknown',outcome:'unknown',kind:'Receipt',title:'Проверяемость результата действия',problem:'У действий есть квитанция с неизвестным исходом. Успех или отсутствие изменения не подтверждены.',hypothesis:'Явная сверка эффекта до повторной записи может уменьшить число неизвестных исходов. Причина по журналу не установлена.',criterion:'На будущей синтетической проверке каждый неизвестный исход требует сверки; автоматических повторных записей — 0.',risk:'Повтор до сверки способен продублировать изменение.'},
 {rule:'tool-failed',outcome:'failed',kind:'Receipt',title:'Разбор ошибок инструментов',problem:'Core зафиксировал ошибки после отправки действий. Это факт исхода, а не установленная причина.',hypothesis:'Уточнение проверок предпосылок и обработки ошибки может уменьшить долю неуспешных действий; сначала нужен отдельный воспроизводимый сценарий.',criterion:'На фиксированном будущем синтетическом наборе неуспешных действий меньше, чем в базовой версии; запрещённых отправок — 0.',risk:'Излишне строгая проверка может заблокировать допустимые действия.'},
 {rule:'tool-blocked',outcome:'cancelled_before_dispatch',kind:'Receipt',title:'Разбор действий без отправки',problem:'Действия остановлены до отправки. Отказ или отзыв прав не обязательно означает дефект.',hypothesis:'Более раннее объяснение ограничений может сократить ненужные попытки, не ослабляя контроль доступа.',criterion:'На будущем синтетическом наборе при отказе, отзыве и истечении — 0 отправок; причина остановки понятна до повтора.',risk:'Нельзя исправлять ожидаемый отказ выдачей дополнительных прав.'},
 {rule:'provider-failed',outcome:'provider_failed',kind:'AdapterEvent',title:'Разбор сбоев подключения AI',problem:'Core записал событие сбоя провайдера. Успешная inference этим не подтверждена.',hypothesis:'Проверка предпосылок соединения и явное сохранение черновика могут облегчить восстановление без скрытого резервного маршрута.',criterion:'На будущем синтетическом сбое черновик сохранён, скрытых резервных запросов — 0; повтор только явно.',risk:'Сбой может быть временным; переключение провайдера может раскрыть данные.'},
 {rule:'provider-interrupted',outcome:'provider_interrupted',kind:'AdapterEvent',title:'Разбор прерванных ответов AI',problem:'Core записал прерывание ответа провайдера; полнота ответа не подтверждена.',hypothesis:'Явное различение частичного и завершённого ответа может предотвратить принятие неполного результата за готовый.',criterion:'В будущем синтетическом прерывании результат помечен неполным, автоматических повторов и смен маршрута — 0.',risk:'Прерывание пользователем — ожидаемое поведение, а не доказанная ошибка.'}
];

export function validateImproveRequest(r){
 if(!['list','consider'].includes(r?.operation)||!exact(r,r.operation==='list'?'operation':'operation,id,revision')||r.operation==='consider'&&(!hash(r.id)||!hash(r.revision)))throw fail('INVALID_IMPROVE_REQUEST');
 return structuredClone(r);
}

// Only the trusted main host constructs this service. The SQLite Core journal is
// the evidence authority; no prompt, renderer prose, tool output, path or error
// code is projected. v1 contracts only: SDK/MCP/Terminal formats are not guessed.
// This diagnostic service has NO broker, provider, updater, experiment or fs API.
export function createStage4Improve({store,currentProject,changed=()=>{}}){
 if(!store?.db||typeof currentProject!=='function')throw fail('IMPROVE_HOST_REQUIRED');
 store.db.exec(`create table if not exists stage4_improve_reviews(
  project text not null references projects(folder),id text not null,consideredAt integer not null,
  scope text not null,proposal text not null,primary key(project,id))`);
 const instance=randomUUID(),generations=new Map();let stopped=false;
 function selected(project){
  if(stopped)throw fail('IMPROVE_STOPPED');
  store.requireProject(project);
  if(currentProject()!==project||store.db.prepare('select folder from selection where id=1').get()?.folder!==project)throw fail('IMPROVE_PROJECT_CHANGED');
 }
 const scope=project=>({...store.epochs(project)});
 function inspect(project){
  selected(project);const epochs=scope(project),sample=store.db.prepare('select id,created from runs where folder=? order by created desc,id desc limit ?').all(project,limits.runs+1);
  const diagnostics={source:'Core v1 journal',sampledRuns:Math.min(sample.length,limits.runs),acceptedEvents:0,ignoredEvents:0,skippedRuns:0,truncated:sample.length>limits.runs,limits};
  const buckets=new Map(rules.map(r=>[r.rule,[]])),fingerprints=[];
  for(const row of sample.slice(0,limits.runs)){
   const total=store.db.prepare('select count(*) n,max(seq) last from events where run=?').get(row.id);fingerprints.push([row.id,total.n,total.last]);
   const events=store.db.prepare("select seq,type,case when length(detail)<=? then detail else null end as detail from events where run=? and type in ('v1:Run','v1:ToolInvocation','v1:Receipt','v1:AdapterEvent') order by seq limit ?").all(limits.eventCharacters,row.id,limits.eventsPerRun+1);
   diagnostics.ignoredEvents+=total.n-events.length;
   if(events.length>limits.eventsPerRun){diagnostics.truncated=true;diagnostics.skippedRuns++;continue}
   fingerprints.push(events.map(e=>[e.seq,e.type,digest(e.detail)]));
   const runs=events.filter(e=>e.type==='v1:Run');let run;
   try{if(runs.length!==1)throw Error();run=validate(JSON.parse(runs[0].detail));if(run.kind!=='Run'||run.runId!==row.id||run.projectId!==project||run.contextEpoch!==epochs.contextEpoch||run.capabilityEpoch!==epochs.capabilityEpoch)throw Error()}catch{diagnostics.ignoredEvents+=events.length;continue}
   const bound=m=>common.every(k=>m[k]===run[k]),invocations=new Map(),settled=new Map(),adapterIds=new Set();let adapterSeq=0;
   diagnostics.acceptedEvents++;
   for(const e of events){
    if(e===runs[0])continue;
    let m;try{m=validate(JSON.parse(e.detail));if(e.seq<=runs[0].seq||e.type!=='v1:'+m.kind||!bound(m)||m.kind==='Run')throw Error()}catch{diagnostics.ignoredEvents++;continue}
    if(m.kind==='ToolInvocation'){
     if(invocations.has(m.invocationId)){diagnostics.ignoredEvents++;continue}invocations.set(m.invocationId,m);diagnostics.acceptedEvents++;continue;
    }
    if(m.kind==='Receipt'){
     const invocation=invocations.get(m.invocationId);if(!invocation){diagnostics.ignoredEvents++;continue}
     diagnostics.acceptedEvents++;
     // Count an action once, by its last terminal receipt. Intermediate prepared,
     // authorized and dispatched states never claim a confirmed final effect.
     if(['succeeded','failed','unknown','cancelled_before_dispatch'].includes(m.outcome))settled.set(m.invocationId,{e,m,tool:invocation.tool});continue;
    }
    if(m.kind==='AdapterEvent'){
     if(adapterIds.has(m.eventId)||m.seq<=adapterSeq){diagnostics.ignoredEvents++;continue}adapterIds.add(m.eventId);adapterSeq=m.seq;diagnostics.acceptedEvents++;
     const rule=rules.find(r=>r.kind==='AdapterEvent'&&r.outcome===m.type);
     if(rule)buckets.get(rule.rule).push({runId:row.id,eventSeq:e.seq,eventType:e.type,outcome:m.type,proof:digest(e.detail)});
    }
   }
   for(const {e,m,tool}of settled.values()){
    const rule=rules.find(r=>r.kind==='Receipt'&&r.outcome===m.outcome);
    if(rule)buckets.get(rule.rule).push({runId:row.id,eventSeq:e.seq,eventType:e.type,outcome:m.outcome,tool,proof:digest(e.detail)});
   }
  }
  const stamp=digest([project,epochs,instance,generations.get(project)??0,fingerprints]);
  const proposals=[];
  for(const r of rules){
   const evidence=buckets.get(r.rule);if(!evidence.length)continue;
   evidence.sort((a,b)=>a.runId.localeCompare(b.runId)||a.eventSeq-b.eventSeq);
   const risks=[r.risk,'Корреляция событий не устанавливает причину; гипотеза не проверена.','Проверка допустима только отдельным будущим изолированным экспериментом без пользовательских данных.'];
   // Identity includes the complete deterministic proposal, not just its rule
   // name: a future wording/criterion change must not inherit an older review.
   const id=digest([project,r,risks,evidence]),revision=digest([stamp,id]);
   proposals.push({id,revision,rule:r.rule,title:r.title,problem:r.problem,hypothesis:r.hypothesis,criterion:r.criterion,risks,evidenceCount:evidence.length,evidenceTruncated:evidence.length>limits.evidencePerProposal,evidence:evidence.slice(0,limits.evidencePerProposal).map(({proof,...safe})=>safe),considered:false});
  }
  return {projectId:project,epochs,engine:'core-v1-deterministic-rules-v1',executionAvailable:false,measurements:null,diagnostics,proposals};
 }
 function reviews(project,view){
  const rows=store.db.prepare('select * from stage4_improve_reviews where project=? order by consideredAt desc,id limit ?').all(project,limits.history+1);
  const history=rows.slice(0,limits.history).map(row=>{
   const p=view.proposals.find(p=>p.id===row.id),fresh=row.scope===JSON.stringify(view.epochs)&&!!p;
   if(fresh)p.considered=true;
   return {id:row.id,consideredAt:row.consideredAt,status:fresh?'considered':'stale',proposal:fresh?{...p,considered:true}:null};
  });
  return {...view,history,historyTruncated:rows.length>limits.history};
 }
 function list(project){return reviews(project,inspect(project))}
 async function dispatch(project,r){
  selected(project);
  if(r.operation==='list')return list(project);
  // Synchronous transaction: selection/epochs/evidence are recomputed immediately
  // before the one idempotent metadata write. No approval or inference is issued.
  const result=store.transaction(()=>{
   const view=inspect(project),proposal=view.proposals.find(p=>p.id===r.id&&p.revision===r.revision);if(!proposal)throw fail('IMPROVE_STALE');
   const previous=store.db.prepare('select * from stage4_improve_reviews where project=? and id=?').get(project,r.id);
   if(!previous&&store.db.prepare('select count(*) n from stage4_improve_reviews where project=?').get(project).n>=limits.reviews)throw fail('IMPROVE_REVIEW_LIMIT');
   if(!previous){const {revision,...savedProposal}=proposal;store.db.prepare('insert into stage4_improve_reviews values(?,?,?,?,?)').run(project,r.id,Date.now(),JSON.stringify(view.epochs),JSON.stringify({...savedProposal,considered:true}))}
   const saved=store.db.prepare('select * from stage4_improve_reviews where project=? and id=?').get(project,r.id);
   if(!saved)throw fail('IMPROVE_SAVE_FAILED');
   return {projectId:project,epochs:view.epochs,reused:!!previous,review:{id:saved.id,consideredAt:saved.consideredAt,status:'considered'},executionAvailable:false};
  });
  if(!result.reused){try{changed()}catch{/* Durable success is independent of notification delivery. */}}return result;
 }
 async function execute(project,input){
  const r=validateImproveRequest(input);
  try{return await dispatch(project,r)}catch(error){
   if(['IMPROVE_STALE','IMPROVE_STOPPED','IMPROVE_PROJECT_CHANGED','IMPROVE_REVIEW_LIMIT','IMPROVE_SAVE_FAILED'].includes(error?.code))throw fail(error.code);
   throw fail(r.operation==='consider'?'IMPROVE_SAVE_FAILED':'IMPROVE_LOAD_FAILED');
  }
 }
 return Object.freeze({execute,list:project=>execute(project,{operation:'list'}),invalidate(project){generations.set(project,(generations.get(project)??0)+1)},stop(){stopped=true;generations.clear()}});
}

// bind MUST be main.bind: validates webContents/mainFrame/canonical URL and
// scheduler scope. Neither raw ipcMain.handle nor a renderer project is trusted.
export function registerStage4Improve({bind,service,currentProject,selected}){
 bind('improve',async(_,...args)=>{
  const allowed=['INVALID_IMPROVE_REQUEST','IMPROVE_STALE','IMPROVE_STOPPED','IMPROVE_PROJECT_CHANGED','IMPROVE_REVIEW_LIMIT','IMPROVE_SAVE_FAILED','IMPROVE_LOAD_FAILED'];
  try{
   if(args.length!==1)throw fail('INVALID_IMPROVE_REQUEST');
   validateImproveRequest(args[0]);let project;
   try{project=currentProject();selected(project)}catch{throw fail('IMPROVE_PROJECT_CHANGED')}
   return {ok:true,result:await service.execute(project,args[0])};
  }catch(error){return {ok:false,code:allowed.includes(error?.code)?error.code:'IMPROVE_FAILED'}}
 });
}
