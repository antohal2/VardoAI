// Main only. A fact is a bound Core provider_completed event, NOT a packet or byte count.
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';

const DAY=86400000, TTL=120000;
const fail=code=>Object.assign(Error(code),{code});
const requireThat=(ok,code)=>{if(!ok)throw fail(code)};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===[...keys].sort().join('|');

const scopes=['all','lmstudio','codex-subscription'];
const limitations='Только строки журнала приватности. Промпты, файлы, секреты и их ссылки не входят. Первичный журнал Core, производные документы, память, индексы, резервные копии и ранее переданное провайдеру не изменяются.';
const safeErrors=new Set(['INVALID_INPUT','NO_PROJECT','STALE_SCOPE','STALE_PREVIEW','DENIED','EXPIRED','NO_PREVIEW','FILE_EXISTS','EXPORT_UNAVAILABLE','EXPORT_UNKNOWN','DATABASE_ERROR','CLOSED','PRIVACY_CLOSE_ACTIVE_CONSUMERS']);
const local=origin=>typeof origin==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(origin)&&Number(origin.slice(origin.lastIndexOf(':')+1))<=65535;

export function createStage4Privacy({store,profileDir,selectedProject,approve,now=Date.now}){
 const db=store.db,tickets=new Map(),generations=new WeakMap(),views=new WeakMap(),activeCodex=new Map();let closed=false,selectionGeneration=0,selection=selectedProject();
 const setting=p=>{store.requireProject(p);const row=db.prepare('select localOnly,days,revision from privacy_policy where project=?').get(p);return row?{...row,localOnly:row.localOnly===1}:{localOnly:false,days:0,revision:0}};
 const reconcileContext=()=>{const p=selectedProject();if(selection!==p){selection=p;selectionGeneration++;tickets.clear()}};
 function invalidate(owner){generations.set(owner,(generations.get(owner)??0)+1);tickets.delete(owner);views.delete(owner)}
 function guard(p,route){
  requireThat(!closed,'CLOSED');const {localOnly}=setting(p);
  if(exact(route,['kind','origin'])&&route.kind==='lmstudio'){requireThat(local(route.origin),'PRIVACY_INVALID_ROUTE');return}
  requireThat(exact(route,['kind'])&&['local-index','codex-subscription','external-index','opaque-tool','external-tool'].includes(route.kind),'PRIVACY_INVALID_ROUTE');
  requireThat(!localOnly||route.kind==='local-index','PRIVACY_LOCAL_ONLY');
 }
 // Integrate this wrapper for ALL host.run callers (including scheduled/task).
 // The underlying host already calls lease.fresh before every child frame.
 function codexFor(project,host){const check=()=>guard(project,{kind:'codex-subscription'});return {
  available:()=>host.available(),isAuthenticated:()=>host.isAuthenticated(),close:()=>host.close(),
  run(args){check();const original=args.lease;activeCodex.set(project,(activeCodex.get(project)??0)+1);
   const release=()=>{const n=activeCodex.get(project)-1;if(n)activeCodex.set(project,n);else activeCodex.delete(project)};
   try{return Promise.resolve(host.run({...args,lease:{...original,fresh(){original.fresh();check()},reply(frame,deliver){check();return original.reply(frame,r=>{check();return deliver(r)})}}})).finally(release)}catch(e){release();throw e}}
 }}
 function localFetch(project,url,init,transport=fetch){
  const m=typeof url==='string'&&/^(http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4})\/v1\/(models|chat\/completions)$/.exec(url);
  requireThat(m&&init?.method===(m[2]==='models'?'GET':'POST'),'PRIVACY_INVALID_ROUTE');
  guard(project,{kind:'lmstudio',origin:m[1]});return transport(url,{...init,redirect:'error'});
 }
 const predicate=s=>s==='all'?'project=?':'project=? AND recipient=?';
 const params=(p,s)=>s==='all'?[p]:[p,s];
 function facts(p,scope,limit=-1,after){return db.prepare(`select run,seq,at,recipient,fact from privacy_facts where ${predicate(scope)} ${after?'AND (at,run,seq)<(?,?,?)':''} order by at desc,run desc,seq desc limit ?`).iterate(...params(p,scope),...(after?[after.at,after.run,after.seq]:[]),limit)}
 const count=(p,scope)=>db.prepare('select count(*) n from privacy_facts where project=?'+(scope==='all'?'':' and recipient=?')).get(...(scope==='all'?[p]:[p,scope])).n;
 function snapshot(p,scope){let total=0;const digest=createHash('sha256'),recipients={},sample=[];for(const row of facts(p,scope)){digest.update(JSON.stringify(row)+'\n');total++;recipients[row.recipient]=(recipients[row.recipient]??0)+1;if(sample.length<8)sample.push({run:row.run,seq:row.seq})}return {total,recipients,sample,hash:digest.digest('hex')}}
 function expiry(p,days,asOf){const digest=createHash('sha256');let count=0;if(days){for(const row of db.prepare('select run,seq,at,recipient,fact from privacy_facts where project=? and at<? order by at,run,seq').iterate(p,asOf-days*DAY)){digest.update(JSON.stringify(row)+'\n');count++}}return {digest:digest.digest('hex'),count}}
 // Called only on startup/timer, not on viewing the hub. An explicit retention
 // rule is the authority for future automatic logical removals in this table.
 function sweep(){requireThat(!closed,'CLOSED');return store.transaction(()=>{const t=now();return db.prepare(`delete from privacy_facts as f where exists(select 1 from privacy_policy p where p.project=f.project and p.days>0 and f.at<?-p.days*${DAY})`).run(t).changes})}

 function writeExport(dest,rows){
  // Application-owned, existing local profile; filename is host-generated.
  let fd,created=false;try{
   requireThat(path.isAbsolute(profileDir)&&fs.realpathSync(profileDir)===profileDir,'EXPORT_UNAVAILABLE');
   fd=fs.openSync(dest,fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_RDWR|fs.constants.O_NOFOLLOW,0o600);created=true;
   const expected=createHash('sha256'),actual=createHash('sha256');let size=0,n=0,exported=0;
   const write=s=>{const b=Buffer.from(s);fs.writeFileSync(fd,b);size+=b.length;expected.update(b)};
   write('{"format":"vardo-privacy/1","facts":[');for(const row of rows)write((exported++?',':'')+'\n'+JSON.stringify(row));write(']}\n');fs.fsyncSync(fd);
   const block=Buffer.alloc(65536);while(n<size){const got=fs.readSync(fd,block,0,Math.min(block.length,size-n),n);if(!got)break;actual.update(block.subarray(0,got));n+=got}
   const sha256=actual.digest('hex'),st=fs.fstatSync(fd),named=fs.lstatSync(dest);requireThat(n===size&&st.size===size&&expected.digest('hex')===sha256&&st.dev===named.dev&&st.ino===named.ino,'EXPORT_UNKNOWN');fs.closeSync(fd);fd=undefined;
   return {destination:dest,bytes:n,sha256,exported};
  }catch(e){if(fd!==undefined)try{fs.closeSync(fd)}catch{}throw fail(created?'EXPORT_UNKNOWN':e.code==='EEXIST'?'FILE_EXISTS':'EXPORT_UNAVAILABLE')}
 }
 async function request(owner,...args){let action,attemptDestination;
  try{
   requireThat(!closed,'CLOSED');requireThat(owner&&typeof owner==='object'&&args.length===1,'INVALID_INPUT');const r=structuredClone(args[0]);action=r?.operation;
   const shapes={list:['operation','scope'],older:['operation','scope','view','after'],previewExport:['operation','scope','view'],previewDelete:['operation','scope','view'],execute:['operation','ticket'],policy:['operation','view','revision','localOnly','days'],cancel:['operation']};
   requireThat(Object.hasOwn(shapes,action)&&exact(r,shapes[action])&&(!('scope' in r)||scopes.includes(r.scope)),'INVALID_INPUT');
   if(action==='cancel'){invalidate(owner);return {ok:true,result:{cancelled:true}}}
   reconcileContext();const p=selection;requireThat(typeof p==='string'&&p,'NO_PROJECT');const rev=setting(p).revision,ctx=selectionGeneration,generation=generations.get(owner)??0,epoch=JSON.stringify(store.epochs(p));
   const fresh=()=>{reconcileContext();requireThat(!closed&&ctx===selectionGeneration&&p===selection&&(generations.get(owner)??0)===generation&&(!owner.isDestroyed||!owner.isDestroyed())&&JSON.stringify(store.epochs(p))===epoch,'STALE_SCOPE')};fresh();
   const key=JSON.stringify([p,ctx,epoch,rev]);
   if('view' in r){const view=views.get(owner);requireThat(view?.key===key&&view.id===r.view,'STALE_SCOPE')}
   if(action==='list'||action==='older'){let view=views.get(owner);if(view?.key!==key){view={key,id:randomUUID()};views.set(owner,view)}
    if(action==='older')requireThat(exact(r.after,['at','run','seq'])&&Number.isSafeInteger(r.after.at)&&Number.isSafeInteger(r.after.seq)&&typeof r.after.run==='string'&&/^[a-f0-9-]{36}$/i.test(r.after.run),'INVALID_INPUT');
    const page=[...facts(p,r.scope,51,r.after)],rows=page.slice(0,50),{at,run,seq}=rows.at(-1)??{};
    return {ok:true,result:{view:view.id,projectId:p,policy:setting(p),total:count(p,r.scope),rows,next:page.length>50?{at,run,seq}:null,limitations}}}
   if(action==='policy'){
    requireThat(typeof r.localOnly==='boolean'&&[0,7,30,90].includes(r.days)&&Number.isSafeInteger(r.revision),'INVALID_INPUT');requireThat(r.revision===rev,'STALE_PREVIEW');const old=setting(p),t=now(),until=t+TTL;
    if(old.localOnly===r.localOnly&&old.days===r.days)return {ok:true,result:{policy:old,removed:0}};
    const newDays=old.days!==r.days?r.days:0,expired=expiry(p,newDays,t);
    if(old.days!==r.days||!r.localOnly){const answer=await approve(owner,{operation:'policy',project:p,previous:old,localOnly:r.localOnly,days:r.days,expired:expired.count,digest:expired.digest,limitations,asOf:t,consequence:r.days?'Автоматически удалять строки журнала старше '+r.days+' дней.':'Без автоматического удаления.',external:r.localOnly?'Внешние маршруты запрещены.':'Внешние маршруты возможны по отдельным правилам доступа.'});fresh();requireThat(answer===true,'DENIED')}
    const result=store.transaction(()=>{fresh();requireThat(now()<until,'EXPIRED');requireThat(setting(p).revision===rev&&expiry(p,newDays,t).digest===expired.digest,'STALE_PREVIEW');
     requireThat(!r.localOnly||!activeCodex.has(p),'PRIVACY_CLOSE_ACTIVE_CONSUMERS');
     db.prepare('insert into privacy_policy(project,localOnly,days,revision) values(?,?,?,?) on conflict(project) do update set localOnly=excluded.localOnly,days=excluded.days,revision=excluded.revision').run(p,Number(r.localOnly),r.days,rev+1);
     const removed=expired.count?db.prepare('delete from privacy_facts where project=? and at<?').run(p,t-newDays*DAY).changes:0;requireThat(removed===expired.count,'DATABASE_ERROR');store.policyEpochs(p);return {policy:setting(p),removed}});return {ok:true,result};
   }
   if(action.startsWith('preview')){
    const snap=snapshot(p,r.scope),ticket=randomUUID(),destination=action==='previewExport'?path.join(profileDir,'privacy-'+randomUUID()+'.json'):null;
    const members=[{label:'Метаданные ответов провайдера',count:snap.total,fields:['run','seq','at','recipient','fact']}];
    const preview={ticket,operation:action,scope:r.scope,total:snap.total,count:snap.total,members,recipients:snap.recipients,sample:snap.sample,destination,limitations,digest:snap.hash,expiresAt:now()+TTL};
    generations.set(owner,generation+1);tickets.set(owner,{p,ctx,epoch,rev,preview:structuredClone(preview)});return {ok:true,result:preview};
   }
   requireThat(typeof r.ticket==='string'&&r.ticket.length===36,'INVALID_INPUT');const lease=tickets.get(owner);requireThat(lease&&lease.preview.ticket===r.ticket,'NO_PREVIEW');tickets.delete(owner);
   const v=lease.preview;requireThat(lease.p===p&&lease.rev===rev&&lease.ctx===ctx&&lease.epoch===epoch,'STALE_PREVIEW');
   const checked=()=>{fresh();requireThat(now()<v.expiresAt,'EXPIRED');requireThat(setting(p).revision===rev,'STALE_PREVIEW');const s=snapshot(p,v.scope);requireThat(s.hash===v.digest,'STALE_PREVIEW')};
   checked();const yes=await approve(owner,{project:p,...structuredClone(v)});fresh();requireThat(yes===true,'DENIED');
   if(v.operation==='previewDelete'){const result=store.transaction(()=>{checked();const removed=db.prepare('delete from privacy_facts where '+predicate(v.scope)).run(...params(p,v.scope)).changes,remaining=count(p,v.scope);requireThat(removed===v.count&&remaining===0,'DATABASE_ERROR');return {removed,remaining}});return {ok:true,result}}
   // Freeze membership under a write reservation through exclusive file creation.
   attemptDestination=v.destination;let written;
   try{store.transaction(()=>{checked();written=writeExport(v.destination,facts(p,v.scope));requireThat(written.exported===v.count,'EXPORT_UNKNOWN')});}catch(e){if(written)throw fail('EXPORT_UNKNOWN');throw e}
   return {ok:true,result:{...written,exported:v.count}};
  }catch(e){const code=safeErrors.has(e?.code)?e.code:'DATABASE_ERROR';return {ok:false,code,...(code==='EXPORT_UNKNOWN'?{outcome:'unknown',destination:attemptDestination}:{}),...(action==='execute'&&code!=='EXPORT_UNKNOWN'?{removed:0}: {})}}
 }
 return {request,guard,codexFor,localFetch,sweep,reconcileContext,invalidate,close(){closed=true;tickets.clear()}};
}

export function registerStage4Privacy({store,profileDir,bind,approval,windowFor,refresh=()=>{}}){
 const host=createStage4Privacy({store,profileDir,selectedProject:()=>store.db.prepare('select folder from selection where id=1').get()?.folder??null,
  approve:async(sender,detail)=>{const parent=windowFor(sender);if(!parent||parent.isDestroyed())return false;
   const message=detail.operation==='policy'?'Изменить правило проекта?':detail.operation==='previewExport'?'Записать новый локальный файл?':'Удалить только выбранные строки журнала приватности?';
   const answer=await approval(parent,{type:'warning',title:'Конфиденциальность',message,detail:JSON.stringify(detail,null,2),buttons:['Отклонить','Разрешить один раз','Отмена'],defaultId:0,cancelId:2});return answer?.response===1}});
 bind('privacy',async(event,...args)=>{const out=await host.request(event.sender,...args);if(out.ok&&['policy','execute'].includes(args[0]?.operation))refresh();return out});return host;
}
