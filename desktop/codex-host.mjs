import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns/promises';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {createClosedConnectProxy} from '../spikes/codex-prod/connect-proxy.mjs';
import {fail} from '../core/files.mjs';
import {beginAIObservation} from '../core/ai-observation.mjs';
import route from './codex-route.cjs';
import {newCodexRuntime} from './codex-runtime.mjs';
// One app-owned AuthManager; each task gets a distinct thread and startup ceiling.
// This object is never exposed over IPC. No refresh fallback, private endpoint or credential IPC.
export function verifiedAnswer(complete,answer){
 if(!complete)throw fail('CODEX_CONTEXT_UNCONFIRMED','Context delivery unconfirmed');
 if(answer===undefined)throw fail('CODEX_NO_ANSWER','No answer event after context delivery');
 if(typeof answer!=='string')throw fail('CODEX_STATE','Invalid answer event');
 if(!answer.trim())throw fail('CODEX_EMPTY_ANSWER','Empty answer event');
 return answer;
}
export function codexService(resources,permit=()=>{}){
 const tools=path.join(resources,'vardo-codex'),exe=path.join(tools,'vardo-codex-subscription');let session,busy=false;
 const available=()=>fs.existsSync(exe)&&fs.existsSync(path.join(tools,'peer-check'));
 async function start(fresh){
  if(!available())throw fail('CODEX_UNPACKAGED','Подписочный host отсутствует в этой сборке');
  let ips;
  try{ips=[...new Set((await Promise.all(['chatgpt.com','auth.openai.com'].map(h=>dns.lookup(h,{family:4,all:true})))).flat().map(x=>x.address))]}
  catch{throw fail('CODEX_DNS','Codex name resolution failed')}
  fresh();
  const relay=await createClosedConnectProxy({peerChecker:path.join(tools,'peer-check')});let child,runtime;
  try{fresh();runtime=newCodexRuntime();const {cwd,home}=runtime;runtime.fresh();
   child=spawn(exe,[],{cwd,env:{HOME:home,CODEX_HOME:path.join(cwd,'state'),TMPDIR:path.join(cwd,'tmp'),PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'en_US.UTF-8',RUST_MIN_STACK:'16777216',HTTPS_PROXY:'http://127.0.0.1:54235'},stdio:['pipe','pipe','ignore']});
   const reader=createInterface({input:child.stdout})[Symbol.asyncIterator]();child.on('error',()=>{});child.stdin.on('error',()=>{});
   const state={child,reader,ready:false,closed:null,send(frame){if(child.exitCode!==null||child.signalCode||child.stdin.destroyed)throw fail('CODEX_EXIT','Codex host exited');child.stdin.write(JSON.stringify(frame)+'\n')},async read(){const {value,done}=await reader.next();if(done||value.length>2*1024*1024)throw fail('CODEX_EXIT','Codex host stopped or refused configuration/authentication');return JSON.parse(value)}};
   state.fresh=runtime.fresh;state.closed=new Promise(resolve=>child.once('close',async()=>{if(session===state)session=null;try{await relay.close();runtime.remove()}catch{console.error('Codex cleanup incomplete; runtime not trusted')}finally{resolve()}}));session=state;relay.bindClient(child.pid);fresh();state.send({operation:'start',mode:'subscription-ui',allowed_tools:['files_read'],approved_ips:ips});
   for(const kind of ['admitted','configured','auth_metadata','confinement_installed','ready']){const f=await state.read();if(kind==='auth_metadata'&&f.kind===kind&&f.chatgpt===false)throw fail('CODEX_AUTH','Codex authentication not confirmed');if(f.kind!==kind||kind==='auth_metadata'&&f.chatgpt!==true||kind==='confinement_installed'&&f.before_engine!==true)throw fail('CODEX_START','Invalid protected Codex startup');fresh()}
   state.authenticated=true;state.ready=true;return state;
  }catch(error){if(child){child.kill('SIGKILL');if(session?.child===child)await session.closed}else{await relay.close();runtime?.remove()}throw error}
 }
 return {available,async models(signal){
  if(busy)throw fail('CODEX_BUSY','Codex занят');
  busy=true;
  const guard=()=>{signal.throwIfAborted();permit();session?.fresh()};
  const stop=()=>session?.child.kill('SIGKILL');
  signal.addEventListener('abort',stop,{once:true});
  try{
   guard();const s=session??await start(guard);guard();
   s.ready=false;s.send({kind:'models'});
   const frame=await s.read();guard();
   if(frame.kind!=='models'||!Array.isArray(frame.items)||frame.items.length>10000)throw fail('CODEX_CATALOG','Нет подтверждённого каталога Codex');
   if((await s.read()).kind!=='ready')throw fail('CODEX_STATE','Нет ответа Codex');
   guard();s.ready=true;return frame.items.filter(x=>route.valid(x?.id));
  }catch(e){if(session&&!session.ready){const s=session;stop();await s.closed}throw e}
  finally{busy=false;signal.removeEventListener('abort',stop)}
 },isAuthenticated:()=>session?.authenticated===true&&!session.child.killed&&session.child.exitCode===null&&session.child.signalCode===null,async close(){const state=session;if(state){state.child.kill('SIGKILL');await state.closed}},async run({model,signal,prompt,lease,observe=()=>{}}){
  if(!route.valid(model))throw fail('CODEX_MODEL','Выберите модель Codex');
  permit(model);
  if(busy)throw fail('CODEX_BUSY','Другой Codex Run уже выполняется');busy=true;let expired=false,awaitingGrant=false;
  const stop=()=>session?.child.kill('SIGKILL');const abort=()=>{if(!awaitingGrant)stop()};const guard=()=>{if(expired||signal.aborted)throw fail('CANCELLED','Codex run stopped');session?.fresh();lease.fresh()};signal.addEventListener('abort',abort,{once:true});const timer=setTimeout(()=>{expired=true;stop()},660000);
  try{guard();const s=session??await start(guard);guard();if(!s.ready)throw fail('CODEX_STATE','Engine not idle');s.ready=false;permit(model);s.send({kind:'begin',model,...lease.catalogue?{catalogue:lease.catalogue}:{}});
   const started=await s.read();guard();permit(model);
   if(started.kind==='model_unavailable')throw fail('MODEL_UNAVAILABLE','Модель недоступна в подписке');
   if(started.kind==='catalog_error')throw fail('CODEX_CATALOG','Каталог Codex недоступен');
   if(started.kind!=='session_started'||started.model!==model||started.isolation!=='isolated')throw fail('CODEX_STATE','Unexpected thread');observe('thread',{model,pid:s.child.pid,namespace:started.direct_only_namespace});guard();s.send({kind:'task',prompt});
   let callbacks=0,answer,terminal=false,denied,timing,lastCallback;const complete=()=>lease.complete?lease.complete():callbacks===1;
   while(true){
    // Only the final protocol wait, AFTER tool consent/read/delivery and its
    // journal write. Not startup, tool time, cleanup, output saving or CPU time.
    if(lastCallback&&!timing&&!terminal&&!denied)timing=beginAIObservation('codex-subscription',model,lastCallback);
    const f=await s.read();
    if(f.kind==='model_mismatch')throw fail('CODEX_MODEL_MISMATCH','Codex сменил модель. Ответ не принят.');
    if(f.kind==='turn_complete')timing?.finish();
    if(f.kind==='callback'){timing?.discard();timing=null;lastCallback=null}
    if(f.kind==='cleanup'){if(!terminal||f.remaining_sessions!==0||(await s.read()).kind!=='ready')throw fail('CODEX_STATE','Incomplete thread disposal');s.ready=true;break}
    if(terminal)throw fail('CODEX_STATE','Frame after terminal state');
    if(f.kind==='callback'&&!complete()&&!denied){try{guard();awaitingGrant=true;await lease.reply(f,r=>{guard();permit(model);s.send(r)});callbacks++;observe('delivered',{callId:f.callId,tool:f.tool});lastCallback=f.callId}catch(e){denied=e;s.send({kind:'interrupt'})}finally{awaitingGrant=false}}
    else if(f.kind==='answer'){if(complete()&&!denied)answer=f.text}
    else if(f.kind==='turn_complete'||f.kind==='turn_aborted'){terminal=true;if(f.kind==='turn_aborted')denied??=fail('CODEX_ABORTED','Codex task aborted')}
    else throw fail('CODEX_STATE','Unexpected tool or frame');
   }
   if(denied)throw denied;guard();return verifiedAnswer(complete(),answer);
  }catch(e){if(session&&!session.ready){const s=session;stop();await s.closed}if(signal.aborted)throw fail('CANCELLED','Codex run stopped');if(expired)throw fail('PROVIDER_TIMEOUT','Codex timed out');throw e}finally{clearTimeout(timer);signal.removeEventListener('abort',abort);busy=false}
 }};
}
