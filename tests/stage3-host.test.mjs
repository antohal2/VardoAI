import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {EventEmitter} from 'node:events';
import {fixture as wizard,deferred} from './stage3-home-fixture.mjs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{Store}=require('../desktop/store.cjs');
const source=fs.readFileSync(new URL('../desktop/main.cjs',import.meta.url),'utf8');
const line=prefix=>{const found=source.split('\n').find(l=>l.trimStart().startsWith(prefix));assert.ok(found,prefix);return found;};
const ipcScope=()=>({contextLabel025:()=>null,mainOnly:new Set(),gateIPC:null,hubs:undefined,quickAccess:undefined,projectBriefing:undefined,selectionScope:new (require('node:async_hooks').AsyncLocalStorage)()});
function service(options){const file=new URL('../desktop/appearance-health.cjs',import.meta.url);assert.ok(fs.existsSync(file),'host appearance/health service is implemented');return require(file.pathname).createAppearanceHealth(options);}
function native(){const n=new EventEmitter();let mode='system';n.osDark=false;Object.defineProperties(n,{themeSource:{get:()=>mode,set:value=>{mode=value;n.emit('updated');}},shouldUseDarkColors:{get:()=>mode==='dark'||mode==='system'&&n.osDark}});return n;}
function fixture(t,options={}){
 const dir=fs.realpathSync(fs.mkdtempSync(path.join(process.env.HOME,'.hermes/cache/scratch','vardo-host-'))),filename=path.join(dir,'store.sqlite'),store=new Store(filename),theme=native(),broadcasts=[],initialChanges=store.db.prepare('select total_changes() n').get().n;
 t.after(()=>{try{store.db.close();}catch{}fs.rmSync(dir,{recursive:true,force:true});});
 const s=service({store,nativeTheme:theme,version:'synthetic-host',broadcast:a=>broadcasts.push(a),fetch:()=>{throw Error('Unexpected provider access');},...options});
 return {dir,filename,store,theme,broadcasts,s,initialChanges};
}
function route(f,model='fixture-model',origin='http://127.0.0.1:1234'){
 const project=path.join(f.dir,'project');fs.mkdirSync(project);f.store.createProject(project);
 const connection=f.store.addLocalConnection(project,{model,origin}),dialog=f.store.createDialog(project);return {project,connection,dialog};
}
function windowDouble(){const sent=[];return {sent,show(){this.visible=true;},focus(){this.focused=true;},webContents:{send:(...a)=>sent.push(a)}};}

test('cold launch and ordinary main opens preserve the current route; explicit composer/panel still focus',()=>{
 const main=windowDouble(),panel=windowDouble(),handlers=new Map(),events=new Map();let startup;
 const context={main,panel,show:undefined,app:{on:(k,f)=>events.set(k,f)},bind:(k,f)=>handlers.set(k,f),win:compact=>compact?panel:main};
 main.once=(k,f)=>{assert.equal(k,'ready-to-show');startup=f;};
 vm.runInNewContext(line('function show('),context);
 vm.runInNewContext(line('main=win('),context);startup();assert.equal(main.visible,true);assert.equal(main.focused,true);assert.equal(main.sent.length,0,'startup must not force chat');
 vm.runInNewContext(line("app.on('second-instance'"),context);events.get('second-instance')();assert.equal(main.sent.length,0);
 vm.runInNewContext(line("app.on('activate'"),context);events.get('activate')();assert.equal(main.sent.length,0);
 let trayMenu;vm.runInNewContext(line('const mark=nativeImage.'),{...context,quickMenu:()=>[],nativeImage:{createFromPath:()=>({setTemplateImage(){}})},path,__dirname:'synthetic',Tray:class{setToolTip(){}on(){}},Menu:{buildFromTemplate:rows=>(trayMenu=rows)},openPanelFromUser(){}});trayMenu.find(i=>i.label==='Основное окно').click();assert.equal(main.sent.length,0);
 vm.runInNewContext(line("bind('panel'"),context);handlers.get('panel')();assert.deepEqual(panel.sent,[['v:composer-focus']]);handlers.get('main')();assert.deepEqual(main.sent,[['v:composer-focus']]);
});

test('default theme reads do not write SQLite, migrate schema or populate preferences',async t=>{
 const f=fixture(t),before=f.store.db.prepare('select total_changes() n').get().n,version=f.store.db.prepare('pragma user_version').get().user_version;
 assert.deepEqual(f.s.appearance(),{theme:'system',effectiveTheme:'light'});f.s.appearance();
 await f.s.snapshot(f.store.state());assert.equal(before,f.initialChanges);assert.equal(f.store.db.prepare('select total_changes() n').get().n,before);assert.equal(f.store.db.prepare('select count(*) n from preferences').get().n,0);assert.equal(f.store.db.prepare('pragma user_version').get().user_version,version);
});

test('explicit theme commit persists/readbacks, applies native source and broadcasts before receipt; restart restores it',t=>{
 const f=fixture(t);for(const theme of ['dark','light','system']){
  const receipt=f.s.setTheme(theme);assert.equal(receipt.theme,theme);assert.equal(f.theme.themeSource,theme);assert.deepEqual(f.broadcasts.at(-1),receipt);
 }
 f.s.setTheme('dark');const reopened=new Store(f.filename),theme=native();try{const next=service({store:reopened,nativeTheme:theme,broadcast(){}});assert.deepEqual(next.appearance(),{theme:'dark',effectiveTheme:'dark'});assert.equal(theme.themeSource,'dark');}finally{reopened.db.close();}
});

test('invalid theme payloads/extra arguments cannot write or alter native appearance',t=>{
 const f=fixture(t),before=f.store.db.prepare('select total_changes() n').get().n;
 for(const args of [[],['blue'],[{}],[null],['dark','extra'],[{theme:'dark',effectiveTheme:'dark'}]])assert.throws(()=>f.s.setTheme(...args),/INVALID_THEME/);
 assert.equal(f.store.db.prepare('select total_changes() n').get().n,before);assert.equal(f.theme.themeSource,'system');assert.equal(f.broadcasts.length,0);
});

test('system-native updates broadcast the effective theme without persisting OS colors',t=>{
 const f=fixture(t),before=f.store.db.prepare('select total_changes() n').get().n;f.theme.osDark=true;f.theme.emit('updated');
 assert.deepEqual(f.broadcasts.at(-1),{theme:'system',effectiveTheme:'dark'});assert.equal(f.store.db.prepare('select total_changes() n').get().n,before);
});

test('SQLite write refusal never produces an appearance receipt or native change',t=>{
 const f=fixture(t);f.store.db.exec('pragma query_only=ON');assert.throws(()=>f.s.setTheme('dark'));assert.equal(f.theme.themeSource,'system');assert.equal(f.broadcasts.length,0);
});

test('preload applies host appearance to main AND panel without renderer-owned persistence',async()=>{
 const preload=fs.readFileSync(new URL('../desktop/preload.cjs',import.meta.url),'utf8');
 for(const hash of ['', '#panel']){
  const listeners=new Map(),domEvents=new Map(),dataset={},calls=[];let api;
  const document={documentElement:{dataset},addEventListener:(k,fn)=>domEvents.set(k,fn)};
  vm.runInNewContext(preload,{document,window:{addEventListener:(k,f)=>domEvents.set(k,f)},location:{hash},require:()=>({contextBridge:{exposeInMainWorld:(_,value)=>api=value},ipcRenderer:{on:(k,f)=>listeners.set(k,f),invoke:async(...a)=>{calls.push(a);return a[0]==='v:state'?{appearance:{theme:'dark',effectiveTheme:'dark'}}:{theme:'light',effectiveTheme:'light'};}}})});
  assert.equal(typeof api.stage3Theme,'function');assert.equal(typeof api.stage3Appearance,'function');await api.state();assert.deepEqual(dataset,{theme:'dark',effectiveTheme:'dark'});
  listeners.get('v:appearance')({}, {theme:'system',effectiveTheme:'light'});assert.deepEqual(dataset,{theme:'system',effectiveTheme:'light'});
  await api.stage3Theme('light');assert.deepEqual(dataset,{theme:'light',effectiveTheme:'light'});assert.deepEqual(calls.at(-1),['v:stage3Theme','light']);
 }
});

test('host guards theme/state IPC using the existing trusted sender/main-frame gate',async t=>{
 const f=fixture(t),sender={mainFrame:{url:'file:///trusted/index.html#panel'}},handlers=new Map(),context={...ipcScope(),quitting:false,main:{webContents:sender},panel:null,page:'file:///trusted/index.html',ipcMain:{handle:(k,fn)=>handlers.set(k,fn)},scheduler:{scoped:fn=>fn},composerReturn:{invalidate(){}},appearanceHealth:f.s};
 vm.runInNewContext(line('function bind(')+";bind('stage3Theme',(_, ...args)=>appearanceHealth.setTheme(...args));bind('state',()=>({folder:null,projects:[],runs:[],dialogState:null}));",context);
 const theme=handlers.get('v:stage3Theme');for(const e of [{sender:{}},{sender,senderFrame:{}},{sender,senderFrame:{url:'https://evil/'}}])assert.throws(()=>theme(e,'dark'),/Недоверенный/);
 const event={sender,senderFrame:sender.mainFrame};theme(event,'dark');assert.equal(f.theme.themeSource,'dark');const state=await handlers.get('v:state')(event);assert.equal(state.context025,null);assert.equal(state.core.available,true);assert.equal(state.appearance.theme,'dark');
});

test('successful current host state supplies coherent Core metadata; absent route is not readiness',async t=>{
 const f=fixture(t,{now:()=>1700000000000}),state=await f.s.snapshot(f.store.state());assert.equal(state.core.available,true);assert.equal(state.core.code,'CORE_STATE_OK');assert.equal(state.core.version,'synthetic-host');assert.equal(state.core.dataState,'current');assert.equal(state.core.checkedAt,1700000000000);assert.equal(state.aiStatus.state,'not_configured');assert.equal(state.aiStatus.code,'AI_ROUTE_MISSING');
});

test('health resolves active dialog, not the project default; probes only exact numeric-loopback GET/models',async t=>{
 const requests=[],f=fixture(t,{fetch:async(url,options)=>{requests.push({url,options});return new Response(JSON.stringify({data:[{id:'fixture-model'}]}));}}),r=route(f);
 f.store.addLocalConnection(r.project,{model:'wrong-default',origin:'http://127.0.0.1:4567'});const state=await f.s.snapshot(f.store.state());
 assert.equal(state.aiStatus.state,'ready');assert.equal(state.aiStatus.connectionId,r.connection.connectionId);assert.equal(state.aiStatus.projectId,r.project);assert.match(state.aiStatus.reason,/каталог|инференс/i);assert.equal(requests.length,1);assert.equal(requests[0].url,'http://127.0.0.1:1234/v1/models');assert.equal(requests[0].options.method,'GET');assert.equal(requests[0].options.redirect,'error');assert.equal(requests[0].options.body,undefined);
});

test('health distinguishes measured missing model, auth, unreachable, HTTP and malformed catalogues; never leaks raw errors',async t=>{
 const cases=[
  [async()=>new Response('{"data":[] }'),'no_model','AI_MODEL_NOT_FOUND'],
  [async()=>new Response('',{status:401}),'auth_required','AI_AUTH_REQUIRED'],
  [async()=>new Response('',{status:403}),'auth_required','AI_AUTH_REQUIRED'],
  [async()=>{throw Error('synthetic-sensitive-error');},'unavailable','AI_UNREACHABLE'],
  [async()=>new Response('',{status:503}),'unavailable','AI_HTTP_ERROR'],
  [async()=>new Response('{"data":[{}]}'),'unavailable','AI_PROTOCOL_ERROR'],
  [async()=>new Response('not json'),'unavailable','AI_PROTOCOL_ERROR'],
  [async()=>new Response('x'.repeat(1024*1024+1)),'unavailable','AI_PROTOCOL_ERROR']
 ];
 for(const [fetch,want,code]of cases){const f=fixture(t,{fetch});route(f);const state=await f.s.snapshot(f.store.state());assert.equal(state.aiStatus.state,want);assert.equal(state.aiStatus.code,code);assert.ok(Number.isSafeInteger(state.aiStatus.checkedAt));assert.equal(JSON.stringify(state.aiStatus).includes('synthetic-sensitive-error'),false);}
});

test('health rejects unsafe route spellings before transport and treats empty models separately',async t=>{
 const f=fixture(t);const r=route(f);let index=0;for(const [origin,model,want]of [['http://localhost:1234','fixture-model','no_adapter'],['https://example.com','fixture-model','no_adapter'],['http://127.0.0.1:1234/path','fixture-model','no_adapter'],['http://127.0.0.1:1234','','no_model']]){
  const id='invalid-fixture-'+index++;f.store.db.prepare('insert into local_connections values(?,?,?,?)').run(id,r.project,model,origin);f.store.setDialogDefault(r.project,id);f.store.createDialog(r.project);const s=await f.s.snapshot(f.store.state());assert.equal(s.aiStatus.state,want);
 }
});

test('Codex reports adapter/auth observations without starting, signing in, or dispatching a request',async t=>{
 let available=false,authenticated=false;const f=fixture(t,{getCodexStatus:()=>({available,authenticated})}),r=route(f);const c=f.store.addCodexConnection(r.project,'gpt-6.2-sol');f.store.createDialog(r.project);
 let s=await f.s.snapshot(f.store.state());assert.equal(s.aiStatus.connectionId,c.connectionId);assert.equal(s.aiStatus.state,'no_adapter');available=true;s=await f.s.snapshot(f.store.state());assert.equal(s.aiStatus.state,'auth_required');authenticated=true;s=await f.s.snapshot(f.store.state());assert.equal(s.aiStatus.state,'unverified');assert.match(s.aiStatus.reason,/Вход подтверждён/);assert.match(s.aiStatus.reason,/завершённый ответ обычного диалога/);assert.match(s.aiStatus.reason,/AI-брифинги учитываются отдельно/);assert.doesNotMatch(s.aiStatus.reason,/инференс.*не подтверждён/);
});
test('B060 status wording follows exact dialog provider_completed query, not S01 success or saved artifact',async t=>{
 const f=fixture(t,{getCodexStatus:()=>({available:true,authenticated:true})}),r=route(f),c=f.store.addCodexConnection(r.project,'gpt-6.2-sol'),d=f.store.createDialog(r.project);
 const briefing=f.store.begin('synthetic briefing',c.model,'',r.project);f.store.record(briefing,'briefing:Success',JSON.stringify({runId:briefing,projectId:r.project,recipient:c}));f.store.update(briefing,'Завершено');
 let s=await f.s.snapshot(f.store.state(),{probe:false});assert.equal(s.aiStatus.code,'AI_SESSION_OBSERVED');assert.match(s.aiStatus.reason,/AI-брифинги учитываются отдельно/);
 const other=f.store.createDialog(r.project),run=f.store.beginDialogRun(r.project,{dialogId:other.id,prompt:'fixture',model:c.model,file:''});f.store.db.prepare('insert into privacy_facts values(?,?,?,?,?,?)').run(r.project,run,42,1000,'codex-subscription','provider_completed');
 f.store.selectDialog(r.project,d.id);s=await f.s.snapshot(f.store.state(),{probe:false});assert.equal(s.aiStatus.code,'AI_COMPLETION_OBSERVED');assert.equal(s.aiStatus.runId,run);assert.match(s.aiStatus.reason,/обычного диалога этого проекта с этим подключением/);assert.match(s.aiStatus.reason,/не проверка сохранения результата или текущей доступности/);
});

test('a delayed probe cannot bless an obsolete project/dialog/route snapshot',async t=>{
 let release;const f=fixture(t,{fetch:()=>new Promise(r=>release=r)}),r=route(f),pending=f.s.snapshot(f.store.state());
 f.store.addLocalConnection(r.project,{model:'other',origin:'http://127.0.0.1:1234'});f.store.createDialog(r.project);release(new Response('{"data":[{"id":"fixture-model"}]}'));await assert.rejects(pending,/STALE_STATE/);
});

test('T01: only explicit AI retry probes the selected endpoint; passive reads retain its terminal failure',async t=>{
 const calls=[],f=fixture(t,{fetch:async(url,init)=>{calls.push([url,init.method,init.redirect]);throw Error('refused');}}),{project}=route(f);
 const state=()=>f.s.snapshot({...f.store.state(),dialogState:f.store.dialogState(project)},{probe:false});const handlers=new Map();
 vm.runInNewContext(line("bind('checkAI',"),{store:f.store,appearanceHealth:f.s,bind:(k,fn)=>handlers.set(k,fn),refresh:()=>f.s.reconcile()});
 const ui=wizard({snapshot:await state(),profileReady:false,checkAI:revision=>handlers.get('checkAI')({},revision)});ui.setRead(state);
 await ui.home.refresh();await ui.click('next');await ui.click('retry');await ui.click('next');assert.deepEqual(calls,[]);
 const old=(await state()).aiStatus.scopeRevision;await ui.click('retry');assert.match(ui.text(),/AI: нет связи/);
 for(let i=0;i<2;i++){const {aiStatus}=await state();assert.equal(aiStatus.code,'AI_UNREACHABLE');assert.equal(aiStatus.scopeRevision,old);}
 f.store.addLocalConnection(project,{model:'other',origin:'http://127.0.0.1:4567'});f.store.createDialog(project);
 await assert.rejects(handlers.get('checkAI')({},old),/STALE_STATE/);assert.equal((await state()).aiStatus.state,'not_checked');
 assert.deepEqual(calls,[['http://127.0.0.1:1234/v1/models','GET','error']]);
});

test('T01: an in-flight check cannot resurrect its result after A→B→A',async t=>{
 const wait=deferred(),f=fixture(t,{fetch:()=>wait.promise}),{project,dialog}=route(f);
 const state=()=>f.s.snapshot(f.store.state(),{probe:false});const a=await state();const pending=f.s.snapshot(a,{expectedRevision:a.aiStatus.scopeRevision});
 f.store.createDialog(project);f.s.reconcile();f.store.selectDialog(project,dialog.id);f.s.reconcile();
 wait.resolve(new Response('',{status:503}));await assert.rejects(pending,/STALE_STATE/);assert.equal((await state()).aiStatus.state,'not_checked');
});

test('exact Run navigation still opens only its requested identity without composer focus',()=>{
 const handlers=new Map(),main=windowDouble();let target,hidden=false,activated=false,refreshes=0;
 vm.runInNewContext(line('function show(')+line("bind('focusRun',"),{bind:(k,f)=>handlers.set(k,f),store:{db:{prepare:()=>({get:()=>({folder:'project-a'})})}},scheduler:{project:()=> 'project-a'},selected:p=>assert.equal(p,'project-a'),projectTasks:null,app:{focus:({steal})=>activated=steal===true},runNavigation:{open:t=>target=t},panel:{hide:()=>hidden=true},main,refresh:()=>refreshes++});
 handlers.get('focusRun')({},'run-exact','checkpoint-exact');assert.equal(target.runId,'run-exact');assert.equal(target.id,'checkpoint-exact');assert.equal(target.projectId,'project-a');assert.equal(hidden,true);assert.equal(activated,true);assert.equal(refreshes,1);assert.equal(main.sent.length,0);
});

test('real main theme wiring broadcasts both windows before resolving the explicit IPC receipt',t=>{
 const f=fixture(t),main=windowDouble(),panel=windowDouble(),handlers=new Map();let refreshed=0;
 main.isDestroyed=panel.isDestroyed=()=>false;
 let settingsReceipt;
 const context={notifyPreferences:a=>{settingsReceipt=a},store:f.store,nativeTheme:f.theme,app:{getVersion:()=> 'synthetic-host'},codexHost:{available:()=>false,isAuthenticated:()=>false},require:id=>require(path.resolve('desktop',id)),main,panel,refresh:()=>refreshed++,bind:(k,fn)=>handlers.set(k,fn)};
 vm.runInNewContext(line("appearanceHealth=require(")+line("bind('stage3Theme'")+line("bind('stage3Appearance'"),context);
 const receipt=handlers.get('stage3Theme')({},'dark');assert.equal(receipt.theme,'dark');assert.equal(f.theme.themeSource,'dark');assert.equal(refreshed,1);
 for(const w of [main,panel]){assert.equal(w.sent.length,1);assert.equal(w.sent[0][0],'v:appearance');assert.deepEqual(w.sent[0][1],receipt);}
 assert.deepEqual(settingsReceipt,receipt);
 assert.deepEqual(handlers.get('stage3Appearance')({}),receipt);assert.throws(()=>handlers.get('stage3Appearance')({},'dark'),/INVALID_THEME/);
});

test('Core failures propagate rather than inventing an available metadata snapshot',async t=>{
 const f=fixture(t),sender={mainFrame:{url:'file:///trusted/index.html'}},handlers=new Map();
 vm.runInNewContext(line('function bind(')+";bind('state',async()=>{throw Error('SYNTHETIC_STORE_FAILURE')});",{...ipcScope(),quitting:false,main:{webContents:sender},panel:null,page:'file:///trusted/index.html',ipcMain:{handle:(k,fn)=>handlers.set(k,fn)},scheduler:{scoped:fn=>fn},appearanceHealth:f.s});
 await assert.rejects(handlers.get('v:state')({sender,senderFrame:sender.mainFrame}),/SYNTHETIC_STORE_FAILURE/);
});

test('catalogue timeout is bounded and distinguishable from unreachable',async t=>{
 const f=fixture(t,{timeout:5,fetch:(_,options)=>new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>resolve(new Response('{"data":[]}')),100);
  options.signal.addEventListener('abort',()=>{clearTimeout(timer);reject(Error('synthetic timeout'));},{once:true});
 })});route(f);const state=await f.s.snapshot(f.store.state());assert.equal(state.aiStatus.code,'AI_TIMEOUT');assert.equal(state.aiStatus.state,'unavailable');
});

test('an already obsolete dialog snapshot is rejected before probing its replacement',async t=>{
 let requests=0;const f=fixture(t,{fetch:async()=>{requests++;return new Response('{"data":[]}');}}),r=route(f),old={...f.store.state(),dialogState:f.store.dialogState(r.project)};
 f.store.addLocalConnection(r.project,{model:'replacement',origin:'http://127.0.0.1:4567'});f.store.createDialog(r.project);
 await assert.rejects(f.s.snapshot(old),/STALE_STATE/);assert.equal(requests,0);
});

test('project switch while checking cannot return a healthy snapshot for the old project',async t=>{
 let release;const f=fixture(t,{fetch:()=>new Promise(r=>release=r)});route(f);const pending=f.s.snapshot(f.store.state()),other=path.join(f.dir,'other');fs.mkdirSync(other);f.store.createProject(other);
 release(new Response('{"data":[{"id":"fixture-model"}]}'));await assert.rejects(pending,/STALE_STATE/);
});

test('native apply refusal cannot leave a persisted theme claiming a different effective source',t=>{
 const theme=new EventEmitter();Object.defineProperties(theme,{themeSource:{get:()=> 'system',set(){}},shouldUseDarkColors:{get:()=>false}});
 const f=fixture(t,{nativeTheme:theme});assert.throws(()=>f.s.setTheme('dark'),/THEME_NATIVE_FAILED/);assert.deepEqual(f.s.appearance(),{theme:'system',effectiveTheme:'light'});assert.equal(f.store.db.prepare('select count(*) n from preferences').get().n,0);assert.equal(f.broadcasts.length,0);
});

test('preference write readback mismatch rejects receipt and does not change native source',t=>{
 const f=fixture(t);f.store.db.exec("create trigger synthetic_reject_theme before insert on preferences begin select raise(ignore); end");
 assert.throws(()=>f.s.setTheme('dark'),/THEME_PERSISTENCE_FAILED/);assert.equal(f.theme.themeSource,'system');assert.equal(f.broadcasts.length,0);assert.equal(f.store.db.prepare('select count(*) n from preferences').get().n,0);
});
test('S10 explicit catalogue result projects onto that connection only, with no second transport',async t=>{const f=fixture(t),r=route(f);const view=()=>f.s.snapshot(f.store.state(),{probe:false});assert.equal((await view()).aiStatus.code,'AI_NOT_CHECKED');const packet={projectId:r.project,connectionId:r.connection.connectionId,state:'ready',method:'catalogue',checkedAt:177,latencyMs:19};assert.equal(f.s.observeCatalogue({...packet,connectionId:'foreign'}),false);assert.equal(f.s.observeCatalogue(packet),true);assert.equal((await view()).aiStatus.checkedAt,177);assert.equal((await view()).aiStatus.catalogueLatencyMs,19);f.store.addLocalConnection(r.project,{model:'fixture-next',origin:'http://127.0.0.1:1236'});f.store.createDialog(r.project);assert.equal((await view()).aiStatus.code,'AI_NOT_CHECKED');assert.equal((await view()).aiStatus.catalogueLatencyMs,undefined)});
