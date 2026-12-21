const {field,definition,proposal,seal,validate,checkTicket}=require('../core/plan-schema.cjs');
const {isDeepStrictEqual:same}=require('node:util');
const {MAX_STEPS,stale,finishState,transition,eligible}=require('../core/plan-execution.cjs');

const {validateSourceSelection}=require('../core/source-selection.cjs');
const {selectedTool}=require('./plan-tool026.cjs');
function bindInput(s,source,tools){
 if(s.kind==='tool')return selectedTool(s,tools);
 const kind=s.kind===undefined?'text':s.kind;
 if(kind==='text')return {kind};
 if(!['read','search'].includes(kind))throw Error('Недоступный тип шага.');
 if(!source||!same(s.source,source))throw Error('Выберите файл через «Файлы» → «В чат» и откройте план заново.');
 const query=kind==='search'?s.query:null;
 if(kind==='search')field(query,160);
 if(query&&/[\r\n]/.test(query))throw Error('Введите одну строку для поиска.');
 return {kind,source:validateSourceSelection(source),query};
}
function draft(goal,text,offered){
 if(/^(?:\s*[{\[]|\s*```)/.test(text)){
  try{return proposal(text,offered)}catch{return {goal:goal.slice(0,1000),steps:[{action:'',expected:''}],original:text,invalid:true}}
 }
 const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(x=>/^\d+[.)]\s+/.test(x));
 const steps=lines.slice(0,MAX_STEPS).map(x=>{
  const [action,...rest]=x.replace(/^\d+[.)]\s+/,'').split('|');
  return {action:action.trim().slice(0,800),expected:rest.join('|').trim().slice(0,400)};
 });
 return {goal:goal.slice(0,1000),steps:steps.length?steps:[{action:'',expected:''}],original:text};
}
const {admit,deadline,effectKey,assessStep,goalState}=require('../core/plan-control.cjs');
function createSteps(store,readDraft=()=>null,toolsFor=()=>[],clock=Date.now){
 const db=store.db;
 db.exec(`CREATE TABLE IF NOT EXISTS plans026(
  id TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE, folder TEXT NOT NULL, route TEXT NOT NULL,
  rev INTEGER NOT NULL, version INTEGER NOT NULL, state TEXT NOT NULL, pos INTEGER NOT NULL, body TEXT);
 CREATE TABLE IF NOT EXISTS plan_inputs027(run TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE, inputs TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS plan_pause027(plan TEXT PRIMARY KEY REFERENCES plans026(id) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS plan_send027(plan TEXT REFERENCES plans026(id) ON DELETE CASCADE, launch INTEGER, run TEXT, phase TEXT, received INTEGER DEFAULT 0, PRIMARY KEY(plan,launch,phase));
 CREATE TABLE IF NOT EXISTS plan_stops027(plan TEXT REFERENCES plans026(id) ON DELETE CASCADE, launch INTEGER, reason TEXT, PRIMARY KEY(plan,launch));
 CREATE TABLE IF NOT EXISTS plan_effect027(plan TEXT REFERENCES plans026(id) ON DELETE CASCADE, launch INTEGER, call TEXT UNIQUE, item TEXT, fingerprint TEXT, outcome TEXT, PRIMARY KEY(plan,launch));
 CREATE TABLE IF NOT EXISTS plan_mode027(plan TEXT PRIMARY KEY REFERENCES plans026(id) ON DELETE CASCADE, mode TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS plan_launch027(plan TEXT REFERENCES plans026(id) ON DELETE CASCADE, rev INTEGER, version INTEGER, step TEXT, PRIMARY KEY(plan,rev));
 CREATE TABLE IF NOT EXISTS plan_seals027(id TEXT PRIMARY KEY REFERENCES plans026(id) ON DELETE CASCADE,digest TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS plan_offers027(id TEXT PRIMARY KEY REFERENCES plans026(id) ON DELETE CASCADE, tools TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS attempts026(
  run TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE, plan TEXT REFERENCES plans026(id) ON DELETE CASCADE,
  version INTEGER NOT NULL, step TEXT NOT NULL, launch INTEGER NOT NULL, accepted INTEGER NOT NULL DEFAULT 0, UNIQUE(plan,launch));
 CREATE TABLE IF NOT EXISTS plan_usage027(run TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE, data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS reviews026(run TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE, verdict TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS plan_attempt026 ON attempts026(plan,version,step);`);
 db.prepare(`UPDATE plans026 SET state=CASE WHEN EXISTS(
  SELECT 1 FROM attempts026 a JOIN runs r ON r.id=a.run
  WHERE a.plan=plans026.id AND a.launch=plans026.rev AND a.version=plans026.version
    AND r.folder=plans026.folder AND r.file='' AND r.status='Завершено' AND length(trim(r.result))>0
 ) THEN ? ELSE ? END,rev=rev+1 WHERE state='running'`).run(finishState(true),finishState(false));
 const get=db.prepare('SELECT * FROM plans026 WHERE id=?');
 const linked=db.prepare('SELECT p.* FROM plans026 p JOIN attempts026 a ON a.plan=p.id AND p.version=a.version WHERE a.run=?');
 const usageFor=db.prepare('SELECT data FROM plan_usage027 WHERE run=?');
 const verdict=db.prepare('SELECT verdict FROM reviews026 WHERE run=?');
 const result=db.prepare("SELECT prompt,result FROM runs WHERE id=? AND folder=? AND status='Завершено' AND file=''");
 function tag(id,folder,offered=[]){
  db.prepare("INSERT INTO plans026 VALUES(?,?,?,0,0,'draft',0,NULL)").run(id,folder,JSON.stringify(store.runRoute(id)));
  if(offered.length)db.prepare('INSERT INTO plan_offers027 VALUES(?,?)').run(id,JSON.stringify(offered));
 }
 const paused=id=>!!db.prepare('SELECT 1 FROM plan_pause027 WHERE plan=?').get(id);
 const activePhase=new Map();
 function phases(run,plan=run,notify=()=>{}){
  const ms={};let at,phase,closed=false;
  function elapsed(){
   const now=performance.now();
   if(phase)ms[phase]=(ms[phase]??0)+Math.max(0,Math.round(now-at));
   at=now;
  }
  return {
   enter(next){
    if(!['prepare','read','approval','model','review','save'].includes(next))throw Error('Invalid phase');
    if(closed||next===phase)return;
    elapsed();phase=next;activePhase.set(plan,{run,phase});
    // Never place a refresh callback between the send marker and transport.
    queueMicrotask(()=>{if(!closed&&phase===next){try{notify()}catch{/* observer only */}}});
   },
   finish(outcome){
    if(closed)return;
    closed=true;elapsed();
    if(activePhase.get(plan)?.run===run)activePhase.delete(plan);
    if(!['done','cancelled','timeout','failed'].includes(outcome))outcome='failed';
    // Timing is observational. A failed metric must not change a durable effect.
    try{store.record(run,'plan:duration028',JSON.stringify({ms,outcome}))}catch{/* no payload fallback */}
   }
  };
 }
 function badge(run){
  const row=get.get(run)??linked.get(run);
  if(row?.body&&restricted({...row,route:JSON.parse(row.route),body:JSON.parse(row.body)}))return {id:row.id,state:'hidden',rev:row.rev};
  const s=row?.body&&JSON.parse(row.body).steps[row.pos];
  return row?{id:row.id,rev:row.rev,phase:activePhase.get(row.id)?.phase,paused:paused(row.id),action:s?.action,source:s?.sources?.map(x=>x.path).join(', ')||s?.source?.path||s?.tool?.name,provider:JSON.parse(row.route).model,state:row.state,pos:row.pos,version:row.version,total:row.body?JSON.parse(row.body).steps.length:0}:null;
 }
 function load(folder,id,pinnedDialog){
  const p=get.get(id);
  if(!p||p.folder!==folder)throw stale();
  const route=JSON.parse(p.route),d=pinnedDialog??store.dialogState(folder).activeDialogId;
  if(route.dialogId!==d||!same(route,store.runRoute(id))||!same(route,{dialogId:d,...store.dialogRoute(folder,d)}))throw stale();
  const answer=result.get(id,folder);
  if(!answer)throw stale();
  const body=p.body?JSON.parse(p.body):draft(answer.prompt,answer.result,JSON.parse(db.prepare('SELECT tools FROM plan_offers027 WHERE id=?').get(id)?.tools??'[]'));
  const attempts=db.prepare('SELECT * FROM attempts026 WHERE plan=? AND (version=? OR accepted=1) ORDER BY rowid').all(id,p.version)
   .filter(a=>a.version===p.version||body.steps.slice(0,p.pos).some(s=>s.id===a.step));
  const outputs=[],reviews=[],usage=[];
  for(const a of attempts){
   if(!a.accepted&&!(p.state==='review'&&a.run===attempts.at(-1).run))continue;
   const out=result.get(a.run,folder);
   if(!out||!same(route,store.runRoute(a.run))||a.step!==body.steps[outputs.length]?.id)throw stale();
   usage.push(JSON.parse(usageFor.get(a.run)?.data??'null'));
   outputs.push(out.result);reviews.push(JSON.parse(verdict.get(a.run)?.verdict??'null'));
  }
  if(outputs.length!==p.pos+Number(p.state==='review'))throw stale();
  const mode=db.prepare('SELECT mode FROM plan_mode027 WHERE plan=?').get(id)?.mode??'legacy';
  const evidence=body.steps.map((step,i)=>{
   const attempt=attempts.findLast(a=>a.step===step.id);
   const effect=attempt&&db.prepare('SELECT * FROM plan_effect027 WHERE plan=? AND launch=?').get(id,attempt.launch);
   const reason=attempt&&db.prepare('SELECT reason FROM plan_stops027 WHERE plan=? AND launch=?').get(id,attempt.launch)?.reason;
   const events=attempt&&(step.source||step.sources)?db.prepare("SELECT detail FROM events WHERE run=? AND type IN ('v1:Receipt','v1:ToolInvocation')").all(attempt.run)
    .map(row=>JSON.parse(row.detail)).filter(m=>m.runId===attempt.run&&m.projectId===folder):[];
   const unreceived=!!attempt&&!!db.prepare('SELECT 1 FROM plan_send027 WHERE run=? AND received=0').get(attempt.run);
   const send=attempt&&db.prepare("SELECT received FROM plan_send027 WHERE run=? AND phase='answer'").get(attempt.run);
   const transfer=!send?'unconfirmed':send.received?'received':'unknown';
   const timing=attempt&&db.prepare("SELECT detail FROM events WHERE run=? AND type='plan:duration028' ORDER BY seq DESC LIMIT 1").get(attempt.run);
   return {transfer,...(timing?{timing:JSON.parse(timing.detail)}:{}),...assessStep(step,{attempt,usage:usage[i],events,effect,reason,answer:outputs[i],
    review:reviews[i],unreceived,cancelled:p.state==='cancelled'&&i===p.pos})};
  });
  // Replanning can remove the original step, not the uncertainty of its effects.
  const unresolved=!!db.prepare(`SELECT 1 FROM plan_send027 WHERE plan=? AND received=0
   UNION ALL SELECT 1 FROM plan_effect027 WHERE plan=? AND outcome='unknown' LIMIT 1`).get(id,id);
  const action=unresolved?'inspect':p.state==='review'?'review':p.state==='done'?'report':
   p.state==='cancelled'?'stop':paused(id)?'paused':p.state==='interrupted'||p.state==='ready'?'manual':'wait';
  const recovery={accepted:p.pos,action};
  return {...p,paused:paused(id),body,route,outputs,reviews,usage,mode,evidence,recovery,goalState:goalState(evidence,unresolved)};
 }
 function change(p,state,{body=p.body,version=p.version,pos=p.pos}={}){
  const updated=db.prepare('UPDATE plans026 SET body=?,version=?,pos=?,state=?,rev=rev+1 WHERE id=? AND rev=?')
   .run(JSON.stringify(body),version,pos,state,p.id,p.rev);
  if(updated.changes!==1)throw stale();
 }
 const supported=p=>require('./codex-route.cjs').isCodex(p.route)||/^http:\/\/127\.0\.0\.1:\d+$/.test(p.route.origin);
 function candidate(p){
  if(!supported(p))return null;
  const d=readDraft(p.folder,p.route.dialogId);
  return d?.source&&!d.sourceIssue&&d.source.projectId===p.folder&&d.source.path===d.file&&/\.(md|txt|csv)$/i.test(d.file)?d.source:null;
 }
 const tools=p=>supported(p)?toolsFor(p.folder):[];
 function bind(p,s){
  if(s.kind!=='documents')return bindInput(s,candidate(p),tools(p));
  if(!supported(p))throw stale();
  const bound=require('../core/plan-sources.cjs').bindSources(s.sources,store.project(p.folder),store.policy(p.folder));
  if(s.comparison!==undefined)bound.comparison=require('../core/compare028.cjs').spec(s.comparison,bound.sources);
  return bound;
 }
 function checkSources(p){
  checkInputs(p,p.body.steps.slice(0,p.pos));
 }
 function checkInputs(p,inputs){
  for(const s of inputs){
   if(s.tool||s.sources)bind(p,s);
   if(s.source){
    const src=s.source;
    require('../core/source-selection.cjs').resolveSourceSelection(store.project(p.folder),src.path,src);
    for(const tool of ['files_read','files_read_text'])if(require('../core/policy.cjs').effectivePermission({tool,projectId:p.folder,
     resource:require('node:path').join(src.rootId,src.path),policy:store.policy(p.folder)})==='deny')throw stale();
   }
  }
 }
 function hidden(run){
  const row=db.prepare('SELECT p.*,a.version AS original,i.inputs FROM attempts026 a JOIN plans026 p ON p.id=a.plan LEFT JOIN plan_inputs027 i ON i.run=a.run WHERE a.run=?').get(run);
  if(!row)return false;
  try{
   if(!row.inputs&&row.version!==row.original)return true;
   checkInputs({...row,route:JSON.parse(row.route)},row.inputs?JSON.parse(row.inputs):JSON.parse(row.body).steps);
   return false;
  }catch{return true}
 }
 function restricted(p){
  try{checkInputs(p,p.body.steps.slice(0,p.pos+Number(['running','review','interrupted','cancelled'].includes(p.state))));return false}
  catch{return true}
 }
 const epoch=folder=>JSON.stringify(store.epochs(folder));
 function describe(p){
  if(restricted(p))return {id:p.id,rev:p.rev,state:p.state,hidden:true};
  if(p.version&&p.body.steps.some(s=>s.comparison))validatePlan(p);
  const repeated=p.outputs.map((answer,i)=>p.outputs.slice(0,i).some(previous=>
   previous.trim()===answer.trim()||previous.trim()&&answer.split(/\r?\n/).some(line=>line.trim()===previous.trim())));
  const plan={...p,repeated,candidate:candidate(p),tools:tools(p)};
  plan.localAuto=p.mode!=='controlled'&&p.state==='ready'&&eligible(plan,store.policy(p.folder));
  if(p.state==='done'&&p.body.steps.some(s=>s.comparison))plan.comparisonText=require('./report026.cjs').comparisonText(plan);
  return plan;
 }
 function checkAuto(ticket){
  const grant=ticket.automatic;
  if(grant.epoch!==epoch(ticket.folder)||grant.step!==ticket.step||grant.argument!==ticket.input.argument||
     grant.digest!==ticket.input.tool?.digest)throw stale();
  const plan=describe(load(ticket.folder,ticket.id));
  if(!eligible(plan,store.policy(ticket.folder)))throw stale();
 }
 const validatePlan=p=>validate(p,db.prepare('SELECT digest FROM plan_seals027 WHERE id=?').get(p.id)?.digest);
 function command(folder,{id,rev,op,body}){
  return store.transaction(()=>{
   const p=load(folder,id);
   if(op==='view')return describe(p);
   if(p.rev!==rev||op!=='cancel'&&restricted(p))throw stale();
   if(op!=='save'||p.version)validatePlan(p);
   if(op==='start'){
    if(db.prepare('SELECT 1 FROM plan_send027 WHERE plan=? AND received=0').get(id))throw Error('Неизвестный исход отправки. Повтор плана заблокирован.');
    if(db.prepare("SELECT 1 FROM plan_effect027 WHERE plan=? AND outcome='unknown'").get(id))throw Error('Неизвестный исход действия. Повтор запрещён.');
    checkSources(p);
   }
   const launches=db.prepare('SELECT count(*) n FROM plan_launch027 WHERE plan=? AND version=? AND step=?').get(id,p.version,p.body.steps[p.pos]?.id??'');
   admit(op,p.version,launches.n);

   const decision=transition(p,{op,rev,body},{
    define:data=>definition(data,s=>bind(p,s)),
    bind:step=>bind(p,step)
   });
   if(decision.pause!==undefined){
    const cancelRun=op==='cancel'&&p.state==='running'?db.prepare('SELECT run FROM attempts026 WHERE plan=? AND launch=?').get(id,rev)?.run:null;
    db.prepare(decision.pause?'INSERT INTO plan_pause027 VALUES(?)':'DELETE FROM plan_pause027 WHERE plan=?').run(id);
    if(!(decision.pause&&p.state==='running'))change(p,decision.state);
    return {...describe(load(folder,id)),cancelRun};
   }
   if(decision.ticket?.input.tool){
    const input=decision.ticket.input;
    if(db.prepare("SELECT 1 FROM plan_effect027 WHERE plan=? AND item=? AND (outcome='unknown' OR fingerprint=?)").get(id,input.tool.id,effectKey(input)))
     throw Error('Повтор действия с завершённым или неизвестным исходом запрещён. Пересмотрите план.');
   }
   if(decision.accept){
    db.prepare('UPDATE attempts026 SET accepted=1 WHERE rowid=(SELECT max(rowid) FROM attempts026 WHERE plan=? AND version=?)').run(id,p.version);
   }
   change(p,decision.state,decision);
   if(decision.mode)db.prepare('INSERT OR REPLACE INTO plan_mode027 VALUES(?,?)').run(id,decision.mode);
   if(decision.ticket){
    const ticket=decision.ticket;
    db.prepare('INSERT INTO plan_launch027 VALUES(?,?,?,?)').run(id,ticket.rev,p.version,ticket.step);
    ticket.deadline=deadline(clock());ticket.epoch=epoch(folder);
    return ticket;
   }
   const next=load(folder,id);
   if(decision.body)db.prepare('INSERT OR REPLACE INTO plan_seals027 VALUES(?,?)').run(id,seal(next));
   return describe(next);
  });
 }
 // Host-only capability: a local, manual text answer has already left the client.
 const sentText=new WeakSet();
 function textSent(ticket){
  if(!ticket.automatic&&!ticket.verify&&ticket.input.kind==='text'&&
     db.prepare("SELECT 1 FROM attempts026 a JOIN plan_inputs027 i ON i.run=a.run WHERE a.plan=? AND a.launch=? AND i.inputs='[]'").get(ticket.id,ticket.rev)&&/^http:\/\/127\.0\.0\.1:\d+$/.test(ticket.route.origin))sentText.add(ticket);
 }
 function check(ticket){
  if(clock()>=ticket.deadline||ticket.epoch!==epoch(ticket.folder))throw stale();
  const p=load(ticket.folder,ticket.id,sentText.has(ticket)?ticket.route.dialogId:undefined);
  validatePlan(p);
  if(ticket.automatic)checkAuto(ticket);
  checkSources(p);checkTicket(p,ticket,step=>bind(p,step));
 }
 function link(ticket,run){
  check(ticket);
  if(!same(store.runRoute(run),ticket.route))throw stale();
  const p=load(ticket.folder,ticket.id);
  store.transaction(()=>{
   db.prepare('INSERT INTO attempts026(run,plan,version,step,launch) VALUES(?,?,?,?,?)').run(run,ticket.id,ticket.version,ticket.step,ticket.rev);
   db.prepare('INSERT INTO plan_inputs027 VALUES(?,?)').run(run,JSON.stringify(p.body.steps.slice(0,p.pos+1).filter(s=>s.tool||s.source||s.sources)));
  });
 }
 function dispatch(ticket,run,phase){
  check(ticket);
  if(!['answer','review'].includes(phase)||!db.prepare('SELECT 1 FROM attempts026 WHERE run=? AND plan=? AND launch=?').get(run,ticket.id,ticket.rev))throw stale();
  if(phase==='review'&&(!ticket.verify||!db.prepare("SELECT 1 FROM plan_send027 WHERE run=? AND phase='answer' AND received=1").get(run)))throw stale();
  db.prepare('INSERT INTO plan_send027(plan,launch,run,phase) VALUES(?,?,?,?)').run(ticket.id,ticket.rev,run,phase);
 }
 function received(ticket,run,phase){
  check(ticket);
  if(!db.prepare('UPDATE plan_send027 SET received=1 WHERE plan=? AND launch=? AND run=? AND phase=? AND received=0').run(ticket.id,ticket.rev,run,phase).changes)throw stale();
 }
 function finish(ticket,ok){
  if(get.get(ticket.id)?.state==='cancelled')return;
  if(ok){
   const a=db.prepare('SELECT run FROM attempts026 WHERE plan=? AND launch=?').get(ticket.id,ticket.rev);
   if(!a||!result.get(a.run,ticket.folder)?.result?.trim())throw stale();
  }
  const r=db.prepare("UPDATE plans026 SET state=?,rev=rev+1 WHERE id=? AND rev=? AND state='running'").run(finishState(ok),ticket.id,ticket.rev);
  if(!r.changes)throw stale();
 }
 function refuse(ticket,code){
  db.prepare('INSERT OR IGNORE INTO plan_stops027 VALUES(?,?,?)').run(ticket.id,ticket.rev,code);
 }
 function effect(ticket,call){
  check(ticket);
  db.prepare("INSERT INTO plan_effect027 VALUES(?,?,?,?,?,'unknown')").run(ticket.id,ticket.rev,call,ticket.input.tool.id,effectKey(ticket.input));
 }
 function completeEffect(ticket,call){
  check(ticket);
  if(!db.prepare("UPDATE plan_effect027 SET outcome='completed' WHERE plan=? AND launch=? AND call=? AND outcome='unknown'").run(ticket.id,ticket.rev,call).changes)throw stale();
 }
 function recordUsage(ticket,run,usage){
  check(ticket);
  if(!db.prepare('SELECT 1 FROM attempts026 WHERE run=? AND plan=? AND launch=?').get(run,ticket.id,ticket.rev))throw stale();
  db.prepare('INSERT INTO plan_usage027 VALUES(?,?)').run(run,JSON.stringify(usage));
 }
 function recordReview(ticket,run,review){
  check(ticket);
  if(!db.prepare('SELECT 1 FROM attempts026 WHERE run=? AND plan=? AND launch=?').get(run,ticket.id,ticket.rev))throw stale();
  db.prepare('INSERT INTO reviews026 VALUES(?,?)').run(run,JSON.stringify(review));
 }
 return {textSent,isSentText:t=>sentText.has(t),phases,hidden,dispatch,received,refuse,effect,completeEffect,clock,epoch,checkAuto,tag,badge,command,check,link,finish,recordReview,recordUsage,checkExport(p){validatePlan(p);checkSources(p)}};
}
module.exports={createSteps};
