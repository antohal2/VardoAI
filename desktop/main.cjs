const {app,BrowserWindow,dialog:nativeDialog,ipcMain,Menu,Tray,nativeImage,nativeTheme,globalShortcut,protocol}=require('electron');
protocol.registerSchemesAsPrivileged([{scheme:'vardo-module',privileges:{standard:true,secure:true,supportFetchAPI:true}}]);
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');const {Store}=require('./store.cjs');
const secrets=require('./secrets.cjs').initializeSecretService(require('electron').safeStorage);
const mcpCredentials=new (require('./mcp-credentials.cjs').MCPCredentials)(secrets);
const page=pathToFileURL(path.join(__dirname,'index.html')).href;
let runNavigation,mcpOAuth,appearanceHealth,hubs,stage4Secrets,privacy,gateIPC,retentionTimer,quickAccess;
let drafts,notifyPreferences;
function submitDraft(send){return async(e,req)=>{try{return await drafts.submit(req?.folder,req?.dialogId,req?.prompt,async()=>{refresh();return send(e,req)})}finally{refresh()}}}
let projectTasks,projectTaskHost,managedEvents,projectBriefing;
let contextLabel025=()=>null;
let store,main,panel,tray,installedModels,textModule,terminalModule,mcp,skills,moduleInstaller,moduleUI,moduleInstalling=false,scheduler,backgroundLifecycle,backgroundApproval,filesResources,fileResource,shortcut=false,quitting=false,shutdownComplete=false;
const composerReturn=require('./composer-return.cjs').createComposerReturn({context:()=>{const project=store?.state().folder;return {project,dialog:project?store.dialogState(project).activeDialogId:null}}});
const nativeAnswers=new WeakMap();
const {present,inspectText}=require('./native-review.cjs');
// Observe all host native dialogs, including other feature confirmations/pickers.
const dialog=new Proxy(nativeDialog,{get(target,key){const fn=target[key];if(!['showMessageBox','showOpenDialog','showSaveDialog','showMessageBoxSync','showOpenDialogSync','showSaveDialogSync'].includes(key))return typeof fn==='function'?fn.bind(target):fn;return (...args)=>{const serial=composerReturn.nativeStart();try{const [parent,options]=args;const result=key==='showMessageBox'?present(options,o=>fn.call(target,parent,o),(text,signal,cloud)=>inspectText(parent,text,signal,cloud)):fn.apply(target,args);if(result?.then)return result.then(answer=>{if(answer&&typeof answer==='object')nativeAnswers.set(answer,serial);return answer}).finally(()=>composerReturn.nativeEnd(serial));composerReturn.nativeEnd(serial);return result}catch(error){composerReturn.nativeEnd(serial);throw error}}}});
app.on('browser-window-blur',()=>composerReturn.invalidate());
app.on('browser-window-focus',()=>composerReturn.invalidate());
function win(compact){const w=new BrowserWindow({title:compact?'VardoAI · Быстрая панель':'VardoAI',width:compact?540:1000,height:compact?650:820,show:false,alwaysOnTop:compact,webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}});w.webContents.setWindowOpenHandler(()=>({action:'deny'}));w.webContents.on('will-navigate',e=>e.preventDefault());w.on('close',e=>{if(!quitting){e.preventDefault();w.hide()}});w.webContents.on('before-input-event',(event,k)=>{
 if(k.type!=='keyDown'||!k.meta||k.control||k.alt||k.shift||k.isComposing||k.code!=='KeyW')return;
 event.preventDefault();if(!k.isAutoRepeat)w.webContents.send('v:close-top');
});w.loadURL(page+(compact?'#panel':''));return w}
// Showing the main window is not a request to navigate to Chat. Only explicit
// composer entry points and the quick panel send the focus/navigation signal.
function show(w,composer=false){w.show();w.focus();if(composer)w.webContents.send('v:composer-focus')}
function refresh(){if(quitting)return;appearanceHealth?.reconcile();privacy?.reconcileContext();stage4Secrets?.reconcileContext();hubs?.reconcile();notifyPreferences?.reconcile?.();installedModels?.reconcileProject(store?.state().folder);moduleUI?.reconcileProject(store?.state().folder);for(const w of [main,panel])if(w&&!w.isDestroyed())w.webContents.send('v:changed')}
const selectionScope=new (require('node:async_hooks').AsyncLocalStorage)();
const mainOnly=new Set(['steps026','point025','briefingGenerate','quickAccessSet','quickAccessConfirm','quickAccessCancel','privacy','secrets','connectionsHub','checkAI','extensionsInspect','memoryHub','knowledge','improve','stage4Files','stage4Docs','securityPause','recovery','recoveryRoute','automationConfigure']);
const preferenceHandlers=new Map();
function registerPreference(k,f){
 if(!require('./settings020.cjs').managed(k)&&!['state','memoryHub','privacy','secrets','connectionsHub','extensionsInspect','improve','securityPause','quickAccessSet','quickAccessConfirm','quickAccessCancel','queueLimit'].includes(k))return;
 preferenceHandlers.set(k,(e,...a)=>{
  const invoke=()=>selectionScope.run(hubs?.generation(),()=>scheduler.scoped(f)(e,...a));
  return gateIPC(store.db.prepare('select folder from selection where id=1').get()?.folder,k,a,invoke);
 });
}
const viewed=new WeakMap();
function bind(k,f){if(typeof registerPreference==='function')registerPreference(k,f);ipcMain.handle('v:'+k,(e,...a)=>{if(quitting&&(k==='state'&&!a.length||k==='personal'&&a.length===1&&a[0]?.action==='state'&&Object.keys(a[0]).length===1)&&[main,panel].some(w=>w&&!w.isDestroyed()&&w.webContents===e.sender)&&e.senderFrame&&e.senderFrame===e.sender.mainFrame&&e.senderFrame.url.split('#')[0]===page)return null;if(quitting||mainOnly.has(k)&&e.sender!==main?.webContents||![main?.webContents,panel?.webContents].includes(e.sender)||!e.senderFrame||e.senderFrame!==e.sender.mainFrame||e.senderFrame.url.split('#')[0]!==page)throw Error('Недоверенный источник');if(['select','choose','dialogSelect','dialogCreate','focusRun','main','panel'].includes(k)||k==='connectionsHub'&&a[0]?.operation==='dialog'){composerReturn.invalidate();if(main)viewed.delete(main.webContents)}const call=()=>selectionScope.run(hubs?.generation(),()=>scheduler.scoped(f)(e,...a));const result=gateIPC?gateIPC(store.db.prepare('select folder from selection where id=1').get()?.folder,k,a,call):call();return k==='state'?Promise.resolve(result).then(state=>appearanceHealth.snapshot({...state,context025:contextLabel025(state),...hubs?.extra(state),briefing:projectBriefing?.snapshot(state.folder),quickAccess:quickAccess?.snapshot()},{probe:false})):result})}
function selected(project){if(typeof project!=='string'||scheduler.project()!==project||store.db.prepare('select folder from selection where id=1').get()?.folder!==project||selectionScope.getStore()!==undefined&&selectionScope.getStore()!==hubs?.generation())throw Error('Проект изменился');return store.project(project)}
function beginRun(...args){return store.begin(...args,scheduler.project())}
const approval=(w,o)=>scheduler.approval(w,o,dialog);
// Presentation only: the broker still authorizes each exact read independently.
function artifactViewApprovalLabel(request,preview,readReview){
 let title='Разрешение артефакта',explanation='';
 if(request.operation==='open'&&preview.tool==='files_read_text'&&preview.purpose==='read_text'){
  const final=readReview>1;title=final?'Открыть артефакт · проверка перед показом':'Открыть артефакт · проверка файла';
  explanation=final?'Это отдельное повторное чтение файла перед показом, после проверки источников. Оно защищает от подмены во время ожидания согласия. Разрешение только на это точное действие.':'Первое чтение сохранённого файла: проверить его содержимое и хеш по квитанции. Затем Core проверит актуальность источников и отдельно запросит финальное чтение перед показом.';
 }else if(request.operation==='open'&&preview.purpose==='Source revision validation for derived artifact'){title='Открыть артефакт · проверка источника';explanation='Проверить текущую ревизию исходного источника отчёта. Это чтение источника, не файла результата; его разрешение проверяется отдельно.'}
 return {title,message:preview.tool+' · '+preview.resource,detail:(explanation?explanation+'\n\n':'')+(preview.purpose??preview.summary??'')+'\nAction digest: '+preview.actionDigest+'\n\n'+(preview.text??'')};
}
app.on('before-quit',e=>{if(shutdownComplete)return;e.preventDefault();if(quitting)return;quitting=true;quickAccess?.stop();clearInterval(retentionTimer);privacy?.close();hubs?.stop();stage4Secrets?.close();backgroundApproval?.stop();scheduler?.abort();Promise.all([projectTasks?.stop(),backgroundLifecycle?.stop(),scheduler?.settled()]).then(()=>Promise.all([textModule?.shutdown(),terminalModule?.shutdown(),installedModels?.shutdown(),moduleUI?.shutdown(),mcp?.close()])).catch(console.error).finally(()=>{mcpOAuth?.close();mcpCredentials.close();shutdownComplete=true;app.quit()})});app.on('will-quit',()=>quickAccess?.stop());
if(!app.requestSingleInstanceLock()){app.quit()}else{
 app.on('second-instance',()=>main&&show(main));
 app.whenReady().then(async()=>{
  const {createTextModuleService}=await import('./text-module.mjs');textModule=createTextModuleService({packaged:app.isPackaged,resourcesPath:process.resourcesPath,appPath:app.getAppPath()});
  const {createTerminalModuleService}=await import('./terminal-module.mjs');terminalModule=createTerminalModuleService({packaged:app.isPackaged,resourcesPath:process.resourcesPath,appPath:app.getAppPath()});
  const {ModuleInstaller}=await import('../sdk/install.mjs');moduleInstaller=await ModuleInstaller.open(path.join(app.getPath('userData'),'managed-modules'));
  store=new Store(path.join(app.getPath('userData'),'vardo.sqlite'));
  const {resolveSourceSelection}=require('../core/source-selection.cjs');
  drafts=require('./draft-session.cjs').createDraftSession({db:store.db,validateSource:(p,f,s)=>resolveSourceSelection(store.project(p),f,s)});
  appearanceHealth=require('./appearance-health.cjs').createAppearanceHealth({store,nativeTheme,version:app.getVersion(),getCodexStatus:()=>({available:codexHost.available(),authenticated:codexHost.isAuthenticated()}),broadcast:appearance=>{notifyPreferences?.(appearance);for(const w of [main,panel])if(w&&!w.isDestroyed())w.webContents.send('v:appearance',appearance);refresh()}});
  runNavigation=require('./run-navigation.cjs').createRunNavigation({store,filename:path.join(app.getPath('userData'),'run-navigation.json')});
  const queueModule=await import('./run-queue.mjs');({filesResources,fileResource}=queueModule);scheduler=queueModule.createRunScheduler({store,changed:refresh,isQuitting:()=>quitting});
  bind('stage3Theme',(_, ...args)=>appearanceHealth.setTheme(...args));
  bind('stage3Appearance',(_, ...args)=>{if(args.length)throw Error('INVALID_THEME');return appearanceHealth.appearance()});
  const {personalCodex,subscriptionLogin,reviewedPersonal}=await import('./personal-codex.mjs');
  const {recovery,failureCodeFor}=await import('./chat-recovery.mjs');
  const {projectWindow,pinRecipient,dispatchChat}=await import('../core/chat-v1.mjs');
  store.db.exec('CREATE TABLE IF NOT EXISTS project_limited025(run TEXT PRIMARY KEY REFERENCES runs(id))');
  store.db.exec('CREATE TABLE IF NOT EXISTS chat_failure025(run TEXT PRIMARY KEY REFERENCES runs(id),code TEXT NOT NULL)');
  const planTools=require('./plan-tool026.cjs');
  const steps=require('./steps026.cjs').createSteps(store,(folder,dialog)=>drafts.read(folder,dialog),folder=>planTools.choices(store,globalCatalog,folder));
  const reports=require('./report026.cjs').createReports(store,steps);
  const tickets=new WeakMap();
  const failureCode=store.db.prepare('SELECT code FROM chat_failure025 WHERE run=?');
  const stepAttempt=store.db.prepare('SELECT 1 FROM attempts026 WHERE run=?');
  const limitedRun=store.db.prepare('SELECT 1 FROM project_limited025 WHERE run=?');
  const codexRoute=require('./codex-route.cjs'),codexHost=(await import('./codex-host.mjs')).codexService(process.resourcesPath,m=>store.providerGuard('codex',m));
  const adapter=personalCodex(()=>codexHost,subscriptionLogin(process.resourcesPath));
  const personal=(await import('./personal.mjs')).createPersonal({db:store.db,userData:app.getPath('userData'),guard:(...a)=>store.providerGuard(...a)},{codex:reviewedPersonal(adapter,
   (owner,model,raw,signal)=>stageReview(BrowserWindow.fromWebContents(owner),'Передать сообщения в Codex?',raw,signal,{model,goal:'Личный чат'}),
   (id,owner,model)=>{
    if(quitting||!owner||owner.isDestroyed())throw Error('Окно закрыто');
    globalCatalog.check('',id);store.providerGuard('codex',model);
   })});
  const {overview}=await import('./overview020.mjs');
  let catalogCalls=0;
  const activeRoutes=new Map();
  function revoke(scope,item){
   if(item.kind==='model'){
    if(scope===null||scope==='')personal.revoke(item.id);
    for(const [ac,{folder,route}] of activeRoutes)if(scope===null||scope===folder){
     try{globalCatalog.model(folder,route)}catch{ac.abort()}
    }
   }
   if(item.kind==='sdk'&&(scope===null||scope===store.state().folder)){
    installedModels.invalidate(item.name).catch(()=>console.error('Module shutdown failed'));
    moduleUI.revoke(item.name).catch(()=>console.error('Module UI shutdown failed'));
   }
  }
  const globalCatalog=(await import('./catalog023.mjs')).catalog({store,personal,textModule,installer:moduleInstaller,transport:'electron',revoke});
  const {providers,runtimeAdapters}=await import('./providers026.mjs');
  const registry=providers({store,personal,catalog:globalCatalog,adapters:runtimeAdapters(adapter),notify:refresh});
  store.providerStatus=(id,model)=>registry.snapshot().providers.some(p=>p.id===id&&p.phase==='connected'&&p.models.some(m=>m.id===model&&m.found));
  store.providerGuard=registry.guard;registry.install();
  const pointService=(await import('./points025.mjs')).points(store);
  contextLabel025=s=>{
   const id=s?.dialogState?.activeDialogId;if(!s?.folder||!id)return null;
   return {active:!!pointService.context(s.folder,id),origin:pointService.origin(s.folder,id)};
  };
  bind('point025',(_,...args)=>{
   const q=args[0];if(![1,3].includes(args.length)&&!(args.length===4&&args[3]==='branch'&&q?.answer!=='active')||!q||Object.keys(q).sort().join()!=='answer,dialog,project'||typeof q.project!=='string')throw Error('INVALID_INPUT');
   if(q.project){selected(q.project);if(store.dialogState(q.project).activeDialogId!==q.dialog)throw Error('STALE_DIALOG')}
   if(q.answer==='active'){
    if(args.length===1)return pointService.info(q.project,q.dialog);
    if(args[1]!=='disable'||(q.project?scheduler.state().jobs.some(j=>j.projectId===q.project):personal.state().busy))throw Error('INVALID_OR_BUSY');
    pointService.disable(q,args[2]);refresh();return;
   }
   if(args.length===1)return pointService.preview(q);
   if(q.project){
    if(scheduler.state().jobs.some(j=>j.projectId===q.project))throw Error('BUSY');
    globalCatalog.model(q.project,store.dialogRoute(q.project,q.dialog));
   }else{
    if(personal.state().busy)throw Error('BUSY');
    globalCatalog.check('',personal.state().dialogs.find(d=>d.id===q.dialog)?.connectionId);
   }
   const result=pointService.commit(q,args[1],args[2],args[3]==='branch');refresh();return result;
  });
  if(globalCatalog.textAllowed(null))textModule.ready().then(refresh,error=>{console.error('Text module startup:',error.code??error.message);refresh()});
  bind('catalog023',async(e,...args)=>{
   const q=args[0],keys=Object.keys(q||{}).sort().join();
   if(args.length!==1||typeof q?.scope!=='string')throw Error('Неверный контекст');
   const {scope,id,enabled,text}=q;
   if(keys==='scope')return globalCatalog.list(scope);
   const confirm=async detail=>(await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender),{message:'Разрешить действие?',detail,buttons:['Отмена','Разрешить'],defaultId:0,cancelId:0})).response===1;
   if(keys==='enabled,id,scope'&&scope){
    const item=globalCatalog.list(scope).find(x=>x.id===id);if(!item||typeof enabled!=='boolean')throw Error('Нет элемента');
    if(await confirm([scope,item.name,enabled?'Включить':'Отключить'].join('\n'))&&!quitting&&!e.sender.isDestroyed()){globalCatalog.set(scope,id,enabled);refresh()}return;
   }
   if(keys!=='id,scope,text')throw Error('Неверная операция');
   const current=()=>{if(scope)selected(scope);return !quitting&&!e.sender.isDestroyed()};
   current();const item=globalCatalog.check(scope,id);
   const invoke=()=>globalCatalog.call(scope,id,text,confirm,current);
   catalogCalls++;
   try{
    if(scope&&['sdk','mcp'].includes(item.kind))return await gateIPC(scope,'catalogTool',[],invoke);
    return await invoke();
   }finally{catalogCalls--}
  });
  const projects023=require('./project023.cjs').projects({store,personal,guard:(...args)=>privacy.guard(...args),documents:app.getPath('documents'),dialog,parent:w=>BrowserWindow.fromWebContents(w),refresh});
  bind('project023',projects023.request);
  const sidebar=(await import('./sidebar020.mjs')).sidebar(store,personal,projects023.metadata);
  const {moveDialog}=await import('./move-dialog.mjs');
  bind('move020',async(e,...args)=>{
   if(args.length!==3||args.some(x=>typeof x!=='string'))throw Error('INVALID_INPUT');
   const [from,to,id]=args;
   const safe=()=>{
    const draft=drafts.read(from,id);
    if(draft.prompt||draft.file||draft.sending)throw Error('Сохраните или очистите черновик перед переносом');
    if(scheduler.state().jobs.some(j=>[from,to].includes(j.projectId)))throw Error('MOVE_ACTIVE');
   };
   safe();const result=await moveDialog({store,from,to,id,confirm:async detail=>{
    const answer=await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender),{title:'Перенос чата',type:'warning',message:'Переместить чат?',detail,buttons:['Отмена','Переместить'],defaultId:0,cancelId:0});
    if(quitting||answer.response!==1||e.sender.isDestroyed())return false;safe();return true;
   }});if(result.ok)refresh();return result;
  });
  bind('pin020',(_, ...args)=>{if(args.length!==3)throw Error('INVALID_INPUT');sidebar.pin(...args);refresh()});
  bind('personal',async(e,...args)=>{
   if(args.length!==1||!args[0]||typeof args[0]!=='object')throw Error('INVALID_PERSONAL_REQUEST');
   const input=args[0];
   if(input.action==='state'&&Object.keys(input).length===1){
    const view=personal.state(e.sender),access=new Set(globalCatalog.list('').filter(x=>x.enabled&&x.global).map(x=>x.id));
    for(const c of view.connections)c.disabled=!access.has(c.id)||!registry.allowed(c.provider,c.model);
    return {...view,...sidebar.read(),overview:overview(store,scheduler.state().jobs,p=>[...(backgroundApproval?.list(p)??[]),...(projectTasks?.approvals(p)??[])])};
   }
   if(input.action==='send')globalCatalog.check('',input.connectionId);
   if(input.action==='send'||input.action==='login')require('./stage4-admission.cjs').requireAdmission(store);
   // Acknowledge the persisted turn before inference; never navigate on completion.
   if(input.action==='send'&&!personal.state().busy){
    const task=personal.request(input,e.sender),started=personal.state(e.sender).active;
    if(!started){try{return await task}finally{refresh()}}
    void task.then(refresh,refresh);refresh();return started.dialogId;
   }
   try{return await personal.request(input,e.sender)}
   finally{if(input.action!=='models')refresh()}
  });
  main=win(false);panel=win(true);main.once('ready-to-show',()=>show(main));
  const updateService=(await import('./update023.mjs')).updates({app,changed:refresh,reveal:file=>require('electron').shell.showItemInFolder(file),openExternal:url=>require('electron').shell.openExternal(url),updater:require('electron').autoUpdater,db:store.db,idle:async()=>{
    const free=()=>!quitting&&!catalogCalls&&!scheduler.busy()&&!personal.state().busy&&!moduleInstalling&&!composerReturn.hasNative();
    if(!free())return false;
    for(const w of [main,panel])if(w.isDestroyed()||!await w.webContents.executeJavaScript('window.idleForUpdate023?.()'))return false;
    return free();
   }});
  notifyPreferences=require('./settings020.cjs').install({store,globalCatalog,registry,updates:updateService,installCatalog:async e=>{const result=await preferenceHandlers.get('installLocal')(e);if(result?.revision&&!result.pending)globalCatalog.register(result);refresh()},main,panel,bind,stop:(p,id)=>scheduler.abort(p,id),personal,handlers:preferenceHandlers,
   quick:()=>quickAccess.snapshot(),generation:()=>hubs.generation(),extra:s=>({...hubs.extra(s),quickAccess:quickAccess.snapshot()}),
   recoveryOptions:{directory:path.join(app.getPath('userData'),'stage4-recovery'),review:(...args)=>stageReview(...args)},appearance:appearanceHealth,refresh,quitting:()=>quitting});
  const modalOpen=()=>composerReturn.hasNative()||BrowserWindow.getAllWindows().some(w=>w.isModal()&&w.isVisible());
  const canOpenPanel=()=>!quitting&&!panel.isDestroyed()&&panel.isEnabled()&&!modalOpen();
  const openPanelFromUser=()=>{activation.cancel();if(canOpenPanel()){app.focus({steal:true});show(panel,true)}};
  const activation=require('./panel-activation.cjs').createPanelActivation({safe:canOpenPanel,open:openPanelFromUser});
  app.on('did-resign-active',activation.cancel);app.on('browser-window-focus',activation.cancel);
  for(const w of [main,panel])for(const event of ['close','hide','blur'])w.on(event,activation.cancel);
  const prefs=require('electron').systemPreferences;
  const subscription=prefs.subscribeWorkspaceNotification('NSWorkspaceDidActivateApplicationNotification',activation.cancel);
  app.once('will-quit',()=>prefs.unsubscribeWorkspaceNotification(subscription));
  const openQuickAccessSettings=()=>{activation.cancel();if(quitting||main.isDestroyed()||modalOpen())return;panel.hide();app.focus({steal:true});show(main);main.webContents.send('v:quick-access-settings')};
  const quickMenu=()=>[{label:'Быстрая панель',click:openPanelFromUser},{label:'Настройки Быстрого доступа…',click:openQuickAccessSettings}];
  const mark=nativeImage.createFromPath(path.join(__dirname,'VardoTemplate.png'));mark.setTemplateImage(true);tray=new Tray(mark);tray.setToolTip('VardoAI');const trayMenu=Menu.buildFromTemplate([...quickMenu(),{label:'Основное окно',click:()=>show(main)},{role:'quit',label:'Завершить VardoAI'}]);tray.on('click',openPanelFromUser);tray.on('right-click',()=>tray.popUpContextMenu(trayMenu));

  quickAccess=require('./quick-access.cjs').createQuickAccess({store,shortcuts:globalShortcut,activate:activation.begin,cancel:activation.cancel,isQuitting:()=>quitting,changed:s=>{shortcut=s.activeId!==null;refresh()}});quickAccess.start();
  bind('quickAccessSet',(_,...args)=>quickAccess.set(...args));
  bind('quickAccessConfirm',(_,...args)=>quickAccess.confirm(...args));
  bind('quickAccessCancel',(_,...args)=>quickAccess.cancel(...args));
  bind('quickAccessSettings',(_,...args)=>{if(args.length)throw Error('INVALID_QUICK_ACCESS');openQuickAccessSettings()});
  app.on('activate',()=>show(main));
  bind('panel',()=>show(panel,true));bind('main',()=>show(main,true));
  bind('focusRun',(_, ...args)=>{if(args.length<1||args.length>2||typeof args[0]!=='string'||(args.length===2&&(typeof args[1]!=='string'||!args[1])))throw Error('INVALID_RUN_TARGET');const [runId,id]=args,project=scheduler.project();selected(project);if(store.db.prepare('select folder from runs where id=?').get(runId)?.folder!==project)throw Error('RUN_PROJECT_MISMATCH');const target={projectId:project,runId,...(id?{id}:{})};if(projectTasks?.ownsRun(project,runId)){if(id&&!store.db.prepare('select 1 from task_checkpoints where id=? and occurrenceId=? and projectId=?').get(id,runId,project))throw Error('CHECKPOINT_RUN_MISMATCH');delete target.id}runNavigation.open(target);panel.hide();app.focus({steal:true});show(main,false);refresh()});
  const {registerInstalledModelHost}=await import('./installed-model-host.mjs');installedModels=registerInstalledModelHost({access:globalCatalog.packageAllowed,installer:moduleInstaller,store,scheduler,bind,selected,refresh,approval,windowFor:e=>BrowserWindow.fromWebContents(e.sender),isQuitting:()=>quitting});
  const {createModuleUIService}=await import('./module-ui.mjs');
  moduleUI=createModuleUIService({dialog,access:globalCatalog.packageAllowed,installer:moduleInstaller,currentProject:()=>quitting?null:store.state().folder,changed:refresh,invoke:scheduler.scoped(async({entry,tool,args,current})=>{
   selected(entry.projectId);if(!current())throw Error('STALE_UI');
   const id=beginRun('Module UI · '+tool,entry.id,'supplied JSON'),ac=new AbortController();scheduler.activate({id,ac});const abort=()=>ac.abort();entry.ac.signal.addEventListener('abort',abort,{once:true});refresh();
   try{
    await scheduler.start([{key:'module:'+entry.id+':'+entry.projectId,mode:'exclusive'}]);
    const {createCoreUIBroker}=await import('../core/module-ui-broker.mjs');
    const snapshot={runId:id,projectId:entry.projectId,...scheduler.epochs()};
    const {readSettings}=await import('./module-settings.mjs');
    const broker=createCoreUIBroker({settings:readSettings(store,entry.projectId,{installationId:entry.lease.installationId,revision:entry.worker.revision,settings:entry.worker.manifest.settings}),worker:entry.worker,installationId:entry.lease.installationId,snapshot,current:()=>({active:scheduler.current()?.id===id&&!quitting&&current(),...store.epochs(entry.projectId)}),policy:()=>store.policy(entry.projectId),signal:ac.signal,journal:m=>store.record(id,'sdk-ui:'+(m.kind??'Receipt'),JSON.stringify(m)),approve:async preview=>{
     store.update(id,'Ожидает подтверждения',tool);refresh();const answer=await approval(main,{type:'question',title:'Разрешение Module UI',message:'Вызов инструмента из экрана модуля',detail:JSON.stringify(preview,null,2)+'\n\nТолько переданный JSON; декларации не ограничивают ambient OS-права доверенного worker.',buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});return answer.response===1&&!ac.signal.aborted;
    }});
    const result=await broker.invoke(tool,args);store.update(id,'Завершено',JSON.stringify(result.output));return result;
   }catch(error){store.update(id,['POLICY_DENIED','APPROVAL_DENIED'].includes(error.code)?'Отклонено':['CANCELLED','STALE_SCOPE'].includes(error.code)?'Остановлено':'Ошибка',error.code??'MODULE_FAILED');throw error;}
   finally{entry.ac.signal.removeEventListener('abort',abort);scheduler.finish();refresh();}
  })});
  bind('openModuleUI',(e,...args)=>{if(args.length!==1)throw Error('INVALID_UI_REQUEST');return moduleUI.open(args[0],BrowserWindow.fromWebContents(e.sender));});
  bind('disableInstalledModule',async(_,...args)=>{if(args.length!==1||typeof args[0]!=='string')throw Error('INVALID_INPUT');const p=scheduler.project();selected(p);const id=args[0];globalCatalog.disablePackage(id);store.transaction(()=>{store.bump(p,'contextEpoch');store.bump(p,'capabilityEpoch')});scheduler.abort(p);await Promise.all([moduleUI.disable(id),installedModels.invalidate(id)]);refresh();return {disabled:true}});
  bind('disableModuleUI',(_,...args)=>{if(args.length!==1)throw Error('INVALID_UI_REQUEST');return moduleUI.disable(args[0]);});
  const {MCPOAuth}=await import('./mcp-oauth.mjs');mcpOAuth=new MCPOAuth({secrets,openAuthorization:url=>require('electron').shell.openExternal(url)});
  const {MCPService}=await import('../core/mcp.mjs');
  mcp=new MCPService({validateResponse:(project,config,response)=>config.auth?.type==='oauth'?mcpOAuth.assertSafeResponse(project,config,response):undefined,authorization:(project,config,options)=>config.auth?.type==='oauth'?mcpOAuth.authorization(project,config,options):mcpCredentials.authorization(project,config),current:project=>({active:!quitting&&scheduler.current()?.projectId===project,...store.epochs(project)}),policy:project=>store.policy(project),journal:m=>store.record(m.runId,'mcp:'+m.kind,JSON.stringify(m)),trust:async preview=>{
   const answer=await approval(scheduler.current()?.parent??main,{type:'warning',title:'Доверие MCP',message:'Доверять точному MCP-процессу / loopback endpoint на этот запуск приложения?',detail:JSON.stringify(preview,null,2)+'\n\nAuth:none или Bearer с host credentialRef и явным allowInsecureLoopback:true. Не вводите секреты в JSON/argv/URL/env. stdio получает фиксированный env, но исполняемый код имеет ambient-права пользователя, НЕ OS sandbox. Доверие разрешает запуск сервера и discovery, но не вызовы инструментов. Ревизия протокола закреплена; OAuth поддерживает только numeric-loopback HTTPS, заранее зарегистрированный public client, точные issuer/resource/redirect. Системное TLS-доверие не меняется; другие remote endpoints пока не поддерживаются.',buttons:['Отклонить','Доверять соединению'],defaultId:0,cancelId:0,signal:scheduler.current()?.ac.signal});return answer.response===1&&!quitting;
  },approve:async preview=>{
   store.update(preview.action.runId,'Ожидает подтверждения',preview.action.tool);refresh();const answer=await approval(scheduler.current()?.parent??main,{type:'warning',title:'Разрешение MCP',message:'Разрешить точный внешний вызов один раз?',detail:JSON.stringify(preview,null,2)+'\n\nАннотации сервера не являются правами. Результат — недоверенные данные. Отмена/ошибка не гарантируют откат внешних эффектов. Повторов автоматически нет.',buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:scheduler.current()?.ac.signal});return answer.response===1&&!quitting;
  }});
  async function mcpOperation(kind,request,event){
   const folder=scheduler.project();selected(folder);const id=beginRun('MCP · '+kind,'MCP bounded client','synthetic / explicit connection'),ac=new AbortController();scheduler.activate({id,ac,parent:BrowserWindow.fromWebContents(event.sender)});notifyPreferences.track(event,id);refresh();
   try{await scheduler.start([{key:'mcp:'+folder+':'+(request.connectionId??request.id??'connect'),mode:'exclusive'}]);const result=kind==='connect'?await mcp.connect(folder,request,{signal:ac.signal}):await mcp.invoke(folder,request,{runId:id,signal:ac.signal});store.update(id,result.isError?'Ошибка инструмента':'Завершено',JSON.stringify(result));return {ok:true,result};}
   catch(error){store.update(id,error.code==='EFFECT_UNKNOWN'?'Нужна проверка результата':['CANCELLED','STALE_SCOPE'].includes(error.code)?'Остановлено':['POLICY_DENIED','APPROVAL_DENIED','HOST_TRUST_DENIED'].includes(error.code)?'Отклонено':'Ошибка',error.code??'MCP_FAILED');return {ok:false,code:error.code??'MCP_FAILED'};}
   finally{scheduler.finish();refresh()}
  }
  bind('mcpConnect',(_, ...requests)=>{if(requests.length!==1)throw Error('INVALID_INPUT');return mcpOperation('connect',requests[0],_)});
  bind('mcpCall',(_, ...requests)=>{if(requests.length!==1)throw Error('INVALID_INPUT');return mcpOperation('call',requests[0],_)});
  bind('mcpRevoke',(_, ...requests)=>{if(requests.length!==1||typeof requests[0]!=='string')throw Error('INVALID_INPUT');const project=scheduler.project();selected(project);mcp.revoke(project,requests[0]);refresh();return {ok:true}});
  const {registerStage4Secrets}=await import('./stage4-secrets-host.mjs');stage4Secrets=registerStage4Secrets({bind,scheduler,store,secrets,credentials:mcpCredentials,oauth:mcpOAuth,mcp,selected,dialog,approval,main,refresh,beginRun,windowFor:e=>BrowserWindow.fromWebContents(e.sender),isQuitting:()=>quitting,clipboard:require('electron').clipboard});
  const {Skills}=await import('../core/skills.mjs');
  skills=new Skills(path.join(app.getPath('userData'),'managed-skills'),{permission:(projectId,resource)=>require('../core/policy.cjs').effectivePermission({projectId,resource,tool:'skills_read',policy:store.policy(projectId)})});
  const skillEpoch=project=>store.transaction(()=>{store.bump(project,'contextEpoch');store.bump(project,'capabilityEpoch')});
  const skillReadOptions=(e,project)=>{const epoch=JSON.stringify(store.epochs(project)),run=scheduler.current();return {current:()=>!quitting&&(!run||!run.ac.signal.aborted&&scheduler.current()?.id===run.id)&&store.state().folder===project&&scheduler.project()===project&&JSON.stringify(store.epochs(project))===epoch,approve:async preview=>{const a=await approval(BrowserWindow.fromWebContents(e.sender),{type:'question',title:'Навык · чтение данных',message:'Прочитать точный ресурс навыка?',detail:JSON.stringify(preview,null,2),buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0});return a.response===1}}};
  bind('skillsImport',async(e,...args)=>{if(args.length)throw Error('INVALID_INPUT');const r=await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender),{title:'Импорт отключённого навыка',properties:['openDirectory']});if(r.canceled)return {cancelled:true};const result=skills.importLocal(r.filePaths[0]);refresh();return result});
  bind('skillsActivate',async(e,...args)=>{if(args.length!==1)throw Error('INVALID_INPUT');const project=scheduler.project();selected(project);const before=JSON.stringify(store.epochs(project)),review=skills.review(project,args[0]);const a=await approval(BrowserWindow.fromWebContents(e.sender),{type:'warning',title:'Активация навыка',message:'Включить точную ревизию только для выбранного проекта на этот запуск приложения?',detail:JSON.stringify({project,...review},null,2)+'\n\nИнструкция и allowed-tools — данные, не права. Активация — доверие к точной ревизии, не разрешение действия. Для чтения policy allow/ask/deny проверяется отдельно. Никакой код не запускается. Скрипты только вручную через Terminal с точным scope команды и ревизии. Не импортируйте секреты.',buttons:['Отмена','Включить данные навыка'],defaultId:0,cancelId:0});selected(project);if(quitting||JSON.stringify(store.epochs(project))!==before)throw Error('STALE_SCOPE');if(a.response!==1)return {cancelled:true};skills.activate(project,args[0]);skillEpoch(project);refresh();return {ok:true}});
  bind('skillsRevoke',(_,...args)=>{if(args.length!==1)throw Error('INVALID_INPUT');const project=scheduler.project();selected(project);skills.revoke(project,args[0]);skillEpoch(project);scheduler.abort(project);refresh();return {ok:true}});
  bind('skillsRead',async(e,...args)=>{if(args.length!==2)throw Error('INVALID_INPUT');const project=scheduler.project();selected(project);const id=beginRun('Skills · read','Core skills v1',String(args[1])),ac=new AbortController();scheduler.activate({id,ac});refresh();try{await scheduler.start();const lease=await skills.authorizeRead(project,...args,skillReadOptions(e,project));const result=lease.fresh();store.record(id,'skill:Read',JSON.stringify({handle:result.handle,revision:result.revision,sha256:result.sha256}));store.update(id,'Завершено','Skill data');return result}catch(error){store.update(id,'Отклонено',error.code??'SKILL_FAILED');throw error}finally{scheduler.finish();refresh()}});
  bind('skillsScript',(e,...args)=>terminalOperation(e,args,true));
  bind('skillDiagnosticRule',async(e,...args)=>{
   if(args.length!==1)throw Error('INVALID_INPUT');const request=structuredClone(args[0]),project=scheduler.project();selected(project);
   if(!request||Object.keys(request).sort().join()!=='decision,file,id,path'||!['allow','ask','deny'].includes(request.decision)||!store.project(project).sources.some(s=>s.enabled&&s.root===project&&s.file===request.file))throw Error('INVALID_INPUT');
   const id=beginRun('Diagnostic · exact policy','Core policy v1',request.file),ac=new AbortController();scheduler.activate({id,ac});refresh();
   try{
    await scheduler.start([fileResource(project,request.file)]);
    const {createToolBroker}=await import('../core/broker.mjs'),{scopedFiles}=await import('../core/files.mjs'),{makeRun}=await import('../core/contracts.mjs'),{prepareSkillDiagnostic}=await import('../core/model-tools.mjs');
    const epochs=scheduler.epochs(),snapshot=makeRun({runId:id,projectId:project,model:'Core policy v1',connectionId:'files',...epochs});
    store.record(id,'v1:Run',JSON.stringify(snapshot));
    const broker=createToolBroker({snapshot,signal:ac.signal,currentEpochs:()=>store.epochs(project),policy:()=>store.policy(project),journal:m=>store.record(id,'v1:'+m.kind,JSON.stringify(m)),approve:async preview=>{const a=await approval(BrowserWindow.fromWebContents(e.sender),{title:'Источник точного правила',message:'Прочитать выбранные байты для scope команды?',detail:JSON.stringify(preview,null,2),buttons:['Отмена','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});return a.response===1&&!ac.signal.aborted}});
    const file=scopedFiles(project,request.file),source=await broker.execute('files_read',{path:request.file},path.join(project,request.file),()=>file.read(ac.signal));
    const pinned=await prepareSkillDiagnostic({skills,selection:{id:request.id,path:request.path},projectId:project,source,scriptOptions:skillReadOptions(e,project)});
    const rule={scope:'resource',project,resource:project,tool:'terminal_execute',decision:request.decision,action:{command:pinned.command,skill:{handle:pinned.source.handle,revision:pinned.source.revision,sha256:pinned.source.sha256}}};
    const ok=await confirmPolicy(e,project,JSON.stringify({rule,source:{file:request.file,sha256:source.sha256},warning:'Exact bytes/argv/revision only; trust is separate; not OS sandbox'},null,2),()=>{broker.fresh();pinned.fresh();if(file.read(ac.signal).sha256!==source.sha256)throw Error('STALE_SOURCE');store.setPolicy(project,rule,id);scheduler.finish()});
    if(!ok)store.update(id,'Отклонено','Exact diagnostic policy');return {ok,rule};
   }catch(error){store.update(id,'Отклонено',error.code??error.message);throw error}finally{scheduler.finish();refresh()}
  });
  const {createArtifacts}=await import('../core/artifacts.mjs');
  const runEvents=id=>store.db.prepare('select type,detail from events where run=? order by seq').all(id).map(e=>{try{return {...JSON.parse(e.detail),eventType:e.type}}catch{return {eventType:e.type}}});
  const artifactsFor=(projectId,prepareMemory)=>createArtifacts({projectId,getRun:id=>store.db.prepare('select * from runs where id=?').get(id),getEvents:runEvents,record:(id,e)=>store.record(id,'artifact:'+e.kind,JSON.stringify(e)),projectContext:()=>store.project(projectId),prepareMemory});
  const {validateMCPSelection,validatedMCPResults}=require('./mcp-model.cjs');
  let visibleApprovals=[];
  const artifactState=r=>{if(steps.hidden(r.id))return {id:r.id,folder:r.folder,dialogId:r.dialogId,status:r.status,prompt:'Доступ отозван',result:'',file:'',artifacts:[],technicalEvidence:[],validatedMCPResults:[]};const events=runEvents(r.id),e=events.find(e=>e.kind==='ExtractionSnapshot');const taskBinding=store.db.prepare('select taskId,snapshot from task_attempts where runId=?').get(r.id);const binding=store.db.prepare('select dialog as dialogId,connection as connectionId,model,origin from run_dialog_bindings where run=?').get(r.id)??(taskBinding?JSON.parse(taskBinding.snapshot).route:null);const waitingApproval=visibleApprovals.find(a=>a.runId===r.id);const failure=r.file===''&&failureCode.get(r.id);return {...r,answerSource:events.find(x=>x.eventType==='chat:source')?.ref,userPrompt026:r.file===''&&!taskBinding&&!stepAttempt.get(r.id),plan026:steps.badge(r.id),plain025:r.file===''&&!!store.db.prepare('SELECT 1 FROM plain025 WHERE run=?').get(r.id),...failure?{recovery:recovery(failure.code)}:{},...r.file===''&&limitedRun.get(r.id)?{historyLimited:true}:{},taskId:taskBinding?.taskId??null,waitingApproval:waitingApproval?{...waitingApproval,tool:waitingApproval.preview.tool,resource:waitingApproval.preview.resource}:null,technicalEvidence:events.filter(e=>['Receipt','MCPReceipt','ModelToolResult'].includes(e.kind)),validatedMCPResults:validatedMCPResults(r,events),route:binding?.connectionId?{...binding}:null,artifacts:events.filter(e=>e.kind==='Artifact'),extraction:e?{status:e.result.status,completeness:e.result.completeness,truncated:e.result.truncated,warnings:e.result.warnings,units:e.result.units.length,revision:e.result.revision}:null}};
  const {registerBackgroundApproval}=await import('./background-approval.mjs');
  backgroundApproval=registerBackgroundApproval({bind:(key,handler)=>bind(key,(e,...args)=>{if(key==='backgroundReview'&&projectTasks?.ownsCheckpoint(args[1]?.id))return projectTaskHost.review(e,...args);const result=handler(e,...args);return key==='backgroundApprovals'?[...result,...(projectTasks?.approvals(args[0])??[])]:result}),store,queue:scheduler.queue,selected,refresh,dialog,windowFor:e=>BrowserWindow.fromWebContents(e.sender),Notification:require('electron').Notification,showMain:target=>{if(!target)return show(main);const row=store.db.prepare('select folder from runs where id=?').get(target.runId);if(row?.folder!==target.projectId)return;runNavigation.open(target);panel.hide();app.focus({steal:true});show(main,false);refresh()},isQuitting:()=>quitting});
  const {registerStage4Privacy}=await import('./stage4-privacy-host.mjs');
  privacy=registerStage4Privacy({store,profileDir:app.getPath('userData'),bind,approval,windowFor:sender=>BrowserWindow.fromWebContents(sender),refresh});
  const {privacyAdmission}=await import('./stage4-admission-privacy.mjs');gateIPC=privacyAdmission({policy:privacy,consumers:p=>mcp.list(p).length||installedModels.status(p).length||moduleUI.status().some(m=>m.projectId===p)});
  privacy.sweep();retentionTimer=setInterval(()=>{try{privacy.sweep()}catch{console.error('Privacy retention unavailable')}},3600000);retentionTimer.unref();
  const {registerStage4Automation}=await import('./stage4-automation-host.mjs');
  backgroundLifecycle=registerStage4Automation({bind,store,queue:scheduler.queue,background:backgroundApproval,getCodexService:p=>p?privacy.codexFor(p,codexHost):codexHost,powerMonitor:require('electron').powerMonitor,refresh,selected,dialog,windowFor:e=>BrowserWindow.fromWebContents(e.sender),app,isQuitting:()=>quitting});
  const {registerScheduleActions}=await import('./schedule-actions.mjs');
  const scheduleActions=registerScheduleActions({bind,store,scheduler,selected,refresh,approval,windowFor:e=>BrowserWindow.fromWebContents(e.sender),artifactsFor});
  bind('claimComposerReturn',(e,token)=>typeof token==='string'&&composerReturn.claim(BrowserWindow.fromWebContents(e.sender),token));
  bind('draftUpdate',(_,...args)=>{if(args.length!==3)throw Error('INVALID_DRAFT');const [project,dialogId,request]=args;selected(project);if(store.dialogState(project).activeDialogId!==dialogId)throw Error('STALE_DIALOG');const result=drafts.update(project,dialogId,request);refresh();return result});
  bind('state',async()=>{const folder=store.state().folder;visibleApprovals=folder?[...backgroundApproval.list(folder),...(projectTasks?.approvals(folder)??[])]:[];const state=store.state();state.components026=updateService.content();if(state.folder&&store.checkCatalogModel)state.blocked026=store.dialogState(state.folder).connections.filter(c=>{try{store.checkCatalogModel(state.folder,c);return false}catch{return true}}).map(c=>c.connectionId);for(const request of visibleApprovals)if(!state.runs.some(r=>r.id===request.runId)){const pending=store.db.prepare('select * from runs where id=? and folder=?').get(request.runId,state.folder);if(pending)state.runs.unshift(pending)}let backgroundOpen=runNavigation.read();const taskCheckpoint=backgroundOpen?store.db.prepare('select id from task_checkpoints where occurrenceId=? and projectId=?').get(backgroundOpen.runId,state.folder):null;if(taskCheckpoint)backgroundOpen={...backgroundOpen,checkpointId:taskCheckpoint.id};const backgroundRequest=backgroundOpen?.checkpointId?(projectTasks?.ownsCheckpoint(backgroundOpen.checkpointId)?projectTasks.inspect(state.folder,backgroundOpen.checkpointId):backgroundApproval.inspect(state.folder,backgroundOpen.checkpointId)):null;if(backgroundOpen&&!state.runs.some(r=>r.id===backgroundOpen.runId)){const target=store.db.prepare('select * from runs where id=? and folder=?').get(backgroundOpen.runId,state.folder);if(target)state.runs.unshift(target)}const dialogState=state.folder?store.dialogState(state.folder):null;if(state.folder&&dialogState?.activeDialogId)drafts.adopt(state.folder,dialogState.activeDialogId);const projectLabels=sidebar.projectLabels(projects023.names());return {...state,scheduleTargets:scheduleTargets(state.folder),projectLabels,projectName:state.folder&&projectLabels[state.folder],codexStatus:{available:codexHost.available(),authenticated:codexHost.isAuthenticated()},draft:state.folder?drafts.read(state.folder,dialogState?.activeDialogId??null):null,dialogState,dialogRuns:dialogState?.activeDialogId?store.dialogRuns(state.folder,dialogState.activeDialogId).map(artifactState):[],backgroundOpen,backgroundRequest,tasks:state.folder?(projectTasks?.list(state.folder)??[]):[],schedules:state.folder?scheduleActions.definitions(state.folder):[],artifactEpochs:state.folder?store.epochs(state.folder):null,runs:state.runs.map(r=>({...artifactState(r),dialogId:store.db.prepare('select dialog from run_dialog_bindings where run=?').get(r.id)?.dialog??null})),skills:skills.list(state.folder),mcp:mcp.list(state.folder),modules:await moduleInstaller.list(),moduleModel:installedModels.status(state.folder),moduleUI:moduleUI.status(),moduleInstalling,project:state.folder?store.project(state.folder):null,policy:state.folder?store.policy(state.folder):null,busy:scheduler.busy(),queue:scheduler.state(),shortcut,secrets:secrets.status(),textModule:textModule.status(),terminalModule:terminalModule.status()}});
  // Installer authority stays in the trusted host. Renderer cannot supply trust,
  // review IDs, filesystem destinations or activation flags.
  async function installModule(e,load){
   if(moduleInstalling)throw Error('Установка уже выполняется');moduleInstalling=true;refresh();let review;
   try{
    review=await load();if(!review)return {cancelled:true};if(quitting)throw Error('Приложение завершается');
    const detail='Источник (данные пакета не являются разрешениями):\n'+JSON.stringify(review.origin)+'\n\n'+JSON.stringify({name:review.manifest.name,id:review.manifest.id,version:review.manifest.version,ui:review.manifest.ui??null,tools:review.manifest.tools.map(t=>({name:t.name,effect:t.effect,capabilities:t.capabilities}))},null,2)+'\n\nSHA-256 пакета: '+review.revision+'\nSHA-256 manifest: '+review.manifestHash+'\nРазмер: '+review.bytes+' bytes; записей: '+review.entries+'\n\nHash не подтверждает добросовестность автора. Worker — доверенный исполняемый код с правами текущего пользователя, не OS sandbox. Установщик не запускает код, hooks, сборку или установку зависимостей. Пакет останется installed_disabled: это не выдаёт прав инструментам и не запускает worker. Отдельный optional экран запускается только по отдельному native-подтверждению для выбранного проекта.';
    const answer=await approval(BrowserWindow.fromWebContents(e.sender),{type:'warning',title:'Проверка модуля VardoAI',message:'Доверять выбранным байтам и установить отключённый пакет?',detail,buttons:['Отмена','Доверять и установить отключённым'],defaultId:0,cancelId:0});
    if(answer.response!==1||quitting){await moduleInstaller.discard(review.reviewId);review=null;return {cancelled:true};}
    const result=await moduleInstaller.commit({reviewId:review.reviewId,revision:review.revision,trust:true});await installedModels.invalidate(result.id);review=null;return result;
   }finally{if(review)await moduleInstaller.discard(review.reviewId).catch(()=>{});moduleInstalling=false;refresh();}
  }
  bind('installLocal',(e,...args)=>{if(args.length)throw Error('Путь выбирается только системным диалогом');return installModule(e,async()=>{const r=await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender),{properties:['openDirectory']});return r.canceled?null:moduleInstaller.stageLocal(r.filePaths[0]);});});
  bind('installGitHub',(e,request)=>installModule(e,()=>moduleInstaller.stageGitHub(request)));
  bind('choose',e=>{e.sender.send('v:new-project023')});
  // Match the recipients accepted by background-lifecycle, without starting a provider.
  function scheduleTargets(folder){
   if(!folder)return [];
   const {connections,defaultConnectionId}=store.dialogState(folder),targets=[];
   const id=store.project(folder).connection?.id;
   if(id)targets.push({model:id,origin:'http://127.0.0.1:1234'});
   const pinned=store.schedules(folder).some(s=>s.definition.connection==='lmstudio:project'&&s.definition.model===id);
   targets.push(...connections.filter(c=>(pinned||c.model!==id)&&c.origin==='http://127.0.0.1:1234'));
   if(codexHost.isAuthenticated())targets.push(...connections.filter(c=>codexRoute.isCodex(c)));
   const preferred=connections.find(c=>c.connectionId===defaultConnectionId);
   return targets.flatMap(c=>{
    try{store.checkCatalogModel(folder,c)}catch{return []}
    const cloud=codexRoute.isCodex(c);
    return [{model:c.model,connection:cloud?c.origin:c.connectionId?'lmstudio:project':'lmstudio',preferred:preferred?preferred.model===c.model&&preferred.origin===c.origin:!cloud}];
   });
  }
  bind('schedule',(_,...args)=>{
   if(args.length!==2)throw Error('INVALID_SCHEDULE_REQUEST');
   const [project,request]=args;selected(project);
   const disabling=request?.definition?.enabled===false&&store.schedules(project).some(row=>row.id===request.id&&require('node:util').isDeepStrictEqual({...row.definition,enabled:false},request.definition));
   if(!disabling&&!scheduleTargets(project).some(t=>t.model===request?.definition?.model&&t.connection===request.definition.connection))throw Error('Получатель недоступен. Проверьте подключение и модель.');
   const result=store.saveSchedule(project,request);refresh();return result;
  });
  bind('select',(_,folder)=>{store.requireProject(folder);store.select(folder);refresh()});
  bind('addRoot',async(e,project)=>{selected(project);const r=await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender),{properties:['openDirectory']});selected(project);if(!r.canceled){store.addRoot(project,fs.realpathSync(r.filePaths[0]));refresh()}});
  bind('addSource',(_,project,req)=>{selected(project);if(!req||Object.keys(req).sort().join()!=='file,root')throw Error('Неверный источник');store.addSource(project,req.root,req.file);refresh()});
  bind('restoreSource',(_,project,id)=>{selected(project);store.restoreSource(project,id);refresh()});
  bind('revokeSource',(_,project,id)=>{selected(project);if(typeof id!=='string')throw Error('Неверный источник');store.revokeSource(project,id);scheduler.abort(project);refresh()});
  bind('revokeRoot',(_,project,folder)=>{selected(project);if(typeof folder!=='string')throw Error('Неверная папка');store.revokeRoot(project,folder);scheduler.abort(project);refresh()});

  async function confirmPolicy(e,project,detail,apply){
   selected(project);const before=JSON.stringify(store.epochs(project));
   const answer=await approval(BrowserWindow.fromWebContents(e.sender),{type:'warning',title:'Права VardoAI',message:'Изменить сохраняемые права?',detail:detail+'\n\nЗапрет всегда сильнее разрешения. Правила не расширяют список разрешённых папок и источников.',buttons:['Отмена','Сохранить правило'],defaultId:0,cancelId:0});
   selected(project);if(JSON.stringify(store.epochs(project))!==before)throw Error('Права изменились; повторите настройку');if(answer.response!==1)return false;
   apply();scheduler.abort(project);refresh();return true;
  }
  bind('setPolicy',async(e,project,rule)=>{selected(project);require('../core/policy.cjs').validateRule(rule);if(rule.project!==null&&rule.project!==project)throw Error('Policy project mismatch');return confirmPolicy(e,project,JSON.stringify(rule,null,2),()=>store.setPolicy(project,rule))});
  bind('removePolicy',async(e,project,id)=>{selected(project);const rule=store.policy(project).rules.find(r=>r.id===id);if(!rule)throw Error('Unknown policy');return confirmPolicy(e,project,'Удалить правило: '+JSON.stringify(rule),()=>store.removePolicy(project,id))});
  bind('setMode',async(e,project,mode)=>{selected(project);if(!require('../core/policy.cjs').modes.includes(mode))throw Error('Invalid autonomy mode');return confirmPolicy(e,project,'Режим: '+mode,()=>store.setMode(project,mode))});
  bind('text',async(e,request)=>{
   const folder=scheduler.project();if(!folder)throw Error('Выберите проект');selected(folder);
   const textFresh=globalCatalog.textLease(folder);if(!textFresh())throw Error('Модуль отключён');
   // Only supplied text. Origin/project/run/approval fields are not accepted.
   if(!request||typeof request!=='object'||Object.keys(request).join()!=='text'||typeof request.text!=='string'||request.text.length>100000)return {ok:false,code:'INVALID_INPUT'};
   const args=Object.freeze({text:request.text}),id=beginRun('Text · statistics','Text SDK v1','supplied text'),ac=new AbortController();scheduler.activate({id,ac});refresh();
   try{
    await scheduler.start();
    const snapshot={runId:id,projectId:folder,...scheduler.epochs()};
    const {createCoreModuleBroker}=await import('../core/module-broker.mjs');
    if(!textFresh())throw Error('Модуль отключён');const worker=await textModule.ready();
    const broker=createCoreModuleBroker({worker,installationId:textModule.installationId,snapshot,current:()=>({active:textFresh()&&scheduler.current()?.id===id&&!quitting&&scheduler.current()?.projectId===folder,...store.epochs(folder)}),policy:()=>store.policy(folder),signal:ac.signal,journal:m=>store.record(id,'sdk:'+(m.kind??'Receipt'),JSON.stringify(m)),approve:async preview=>{
     store.update(id,'Ожидает подтверждения',preview.resource);refresh();const answer=await approval(BrowserWindow.fromWebContents(e.sender),{type:'question',title:'Разрешение Text',message:preview.tool+' · '+preview.resource,detail:preview.summary+'\nAction digest: '+preview.actionDigest+'\n\n'+preview.text,buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});return answer.response===1&&!ac.signal.aborted;
    }});
    const result=await broker.invoke(args);store.update(id,'Завершено',JSON.stringify(result.output));return {ok:true,...result};
   }catch(error){store.update(id,['CANCELLED','STALE_SCOPE'].includes(error.code)?'Остановлено':['POLICY_DENIED','APPROVAL_DENIED'].includes(error.code)?'Отклонено':'Ошибка',[error.code,error.message].join(' · '));return {ok:false,code:error.code??'MODULE_FAILED'};}
   finally{scheduler.finish();refresh()}
  });
  bind('terminal',(e,...requests)=>terminalOperation(e,requests));
  async function terminalOperation(e,requests,isSkill=false){
   const folder=scheduler.project();if(!folder)throw Error('Выберите проект');selected(folder);
   const {validateCommand}=await import('../modules/terminal/contract.mjs');let args,pinned;
   try{if(requests.length!==1)throw Error('INVALID_INPUT');if(!isSkill)args=validateCommand(requests[0])}catch(error){return {ok:false,code:error.code??'INVALID_INPUT'}}
   selected(folder);const id=beginRun('Terminal · '+(args?.executable??'skill script'),'Terminal SDK v1',args?.cwd??'skill script'),ac=new AbortController();
   scheduler.activate({id,ac});notifyPreferences.track(e,id);refresh();
   try{
    await scheduler.start([{key:'terminal:'+folder,mode:'exclusive'}]);
    if(isSkill){pinned=await skills.authorizeScript(folder,requests[0],skillReadOptions(e,folder));args=validateCommand(pinned.command)}
    const {createTerminalBroker}=await import('../core/terminal.mjs'),worker=await terminalModule.ready();
    const snapshot={runId:id,projectId:folder,...scheduler.epochs()};
    if(pinned)store.record(id,'skill:Source',JSON.stringify({projectId:folder,id:requests[0].id,revision:pinned.source.revision,handle:pinned.source.handle,sha256:pinned.source.sha256}));
    const broker=createTerminalBroker({skillScope:pinned?{handle:pinned.source.handle,revision:pinned.source.revision,sha256:pinned.source.sha256}:null,validateResources:pinned?.fresh,worker,installationId:terminalModule.installationId,snapshot,current:()=>({active:scheduler.current()?.id===id&&!quitting&&scheduler.current()?.projectId===folder,...store.epochs(folder)}),projectContext:()=>store.project(folder),policy:()=>store.policy(folder),signal:ac.signal,journal:m=>store.record(id,'terminal:'+(m.kind??'Receipt'),JSON.stringify(m)),approve:async preview=>{
     store.update(id,'Ожидает подтверждения',args.executable);refresh();const answer=await approval(BrowserWindow.fromWebContents(e.sender),{type:'warning',title:'Разрешение Terminal',message:'Выполнить точную локальную команду один раз?',detail:JSON.stringify({...preview,...(pinned?{skillSource:{handle:pinned.source.handle,revision:pinned.source.revision,sha256:pinned.source.sha256}}:{})},null,2)+'\n\nstdin закрыт; shell:false; env не наследуется. Это доверенный исполняемый код с правами пользователя, НЕ OS sandbox. cwd не ограничивает доступ. Команда и её argv могут читать/менять файлы или сеть. Не вводите секреты. Остановка охватывает только управляемую группу; detached/setsid процессы могут выйти из неё. Уже совершённые эффекты не откатываются.',buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});return answer.response===1&&!ac.signal.aborted;
    }});
    const result=await broker.invoke(args),o=result.output;store.update(id,o.reason==='timed_out'?'Таймаут':o.exitCode===0&&!o.spawnError&&o.groupGone?'Завершено':'Ошибка',JSON.stringify(o));return {ok:true,...result};
   }catch(error){store.update(id,error.code==='EFFECT_UNKNOWN'?'Нужна проверка результата':['CANCELLED','STALE_SCOPE'].includes(error.code)?'Остановлено':['POLICY_DENIED','APPROVAL_DENIED'].includes(error.code)?'Отклонено':'Ошибка',JSON.stringify({code:error.code,observation:error.observation}));return {ok:false,code:error.code??'TERMINAL_FAILED',...(error.observation?{observation:error.observation}:{})};}
   finally{scheduler.finish();refresh()}
  }
  const filesCursors=new Map();
  bind('files',(e,request)=>performFiles(e,request));
  // Only a completed read in this window supplies the path and revision. No renderer path is accepted.
  // The pending choice is invalidated even if navigation later returns to the same ID.
  bind('stage4Files',async(e,...a)=>{
   if(a.length!==2)throw Error('INVALID_INPUT');
   const [project,r]=a,sender=e.sender,previous=viewed.get(sender);
   selected(project);viewed.delete(sender);
   const dialog=store.dialogState(project).activeDialogId;
   if(r?.operation==='registerViewed'){
    const stale=()=>{throw Error('Файл, диалог или доступ изменился. Откройте файл заново.')};
    if(!previous||Object.keys(r).sort().join()!=='operation,runId'||r.runId!==previous.runId||previous.project!==project||!dialog||dialog!==previous.dialog)stale();
    const {rootId,path,identity,revision}=previous;
    const verify=()=>{
     const p=selected(project),d=drafts.read(project,dialog);
     if(quitting||sender.isDestroyed()||store.dialogState(project).activeDialogId!==dialog||d.sending||d.file||d.source||d.revision!==previous.draft||
       !require('node:util').isDeepStrictEqual(store.epochs(project),previous.epochs)||p.sources.some(s=>s.root===rootId&&s.file===path))stale();
     const root=p.roots.find(x=>x.enabled&&x.folder===rootId);if(!root)stale();
     const absolute=require('../core/bindings.cjs').sourcePath(root,path);
     if(require('../core/source-selection.cjs').identity(require('node:fs').lstatSync(absolute,{bigint:true}))!==identity)stale();
     return absolute;
    };
    const absolute=verify();viewed.set(sender,previous);
    const answer=await approval(BrowserWindow.fromWebContents(sender),{type:'question',message:'Зарегистрировать источник и добавить ссылку в черновик?',
     detail:'Проект: '+JSON.stringify(project)+'\nФайл: '+JSON.stringify(absolute)+'\nБез выдачи прав, копирования текста и отправки модели.',buttons:['Отмена','Зарегистрировать'],defaultId:0,cancelId:0});
    if(viewed.get(sender)!==previous)stale();
    if(answer.response!==1)return {ok:false,code:'CANCELLED'};
    viewed.delete(sender);verify();
    store.addSource(project,rootId,path,sourceId=>{
     const source={version:1,projectId:project,rootId,sourceId,path,identity,revision};
     if(!drafts.update(project,dialog,{revision:previous.draft,patch:{file:path,source}}).ok)stale();
    });
    refresh();return {ok:true,dialog};
   }
   const result=await performFiles(e,r,project);
   if(result.ok&&r.operation==='read_text'&&dialog&&/\.(txt|csv|md)$/i.test(r.path)&&result.identity&&store.dialogState(project).activeDialogId===dialog){
    const {identity,revision,runId,epochs}=result;
    viewed.set(sender,{project,dialog,rootId:r.rootId,path:r.path,identity,revision,runId,epochs,draft:drafts.read(project,dialog).revision});
   }
   return result;
  });
  async function performFiles(e,request,expected=null,report=null,guardPlan=null){
   const checkExpected=()=>{if(expected!==null)selected(expected);guardPlan?.();
    if(report){require('./stage4-admission.cjs').requireAdmission(store);report.fresh()}};checkExpected();
   const folder=scheduler.project();if(!folder)throw Error('Выберите проект');selected(folder);
   const {makeRun,validateFilesRequest}=await import('../core/contracts.mjs');
   const compare=expected!==null&&request?.operation==='compare_text';
   try{if(compare)(await import('../core/stage4-file-compare.mjs')).validateTextComparison(request);else validateFilesRequest(request)}catch(error){return {ok:false,code:error.code??'INVALID_INPUT',message:error.message}}selected(folder);
   const {createToolBroker}=await import('../core/broker.mjs'),{createFilesService}=await import('../core/files.mjs');selected(folder);
   const id=beginRun('Files · '+request.operation,'Files v1',request.path??request.query??''),ac=new AbortController();scheduler.activate({id,ac});refresh();
   const saving=report?.plan?steps.phases(id,report.plan):null;let saveOutcome='failed';
   try{
    if(report){report.started(id);saving?.enter('save')}
    await scheduler.start(compare?[request.left,request.right].flatMap(s=>filesResources({operation:'read_text',rootId:s.rootId,path:s.path},store.project(folder))):filesResources(request,store.project(folder)));
    checkExpected();const snapshot=makeRun({runId:id,projectId:folder,model:'Files v1',connectionId:'files',...scheduler.epochs()});store.record(id,'v1:Run',JSON.stringify(snapshot));
    const broker=createToolBroker({snapshot,singleSearch:expected!==null&&request.operation==='search_text'&&!request.cursor,currentEpochs:()=>store.epochs(folder),policy:report?.policy??(()=>store.policy(folder)),signal:ac.signal,journal:m=>store.record(id,'v1:'+m.kind,JSON.stringify(m)),approve:async preview=>{
     checkExpected();store.update(id,'Ожидает подтверждения',preview.resource);refresh();
     if(preview.tool==='files_read_text'&&!preview.search&&(compare||request.operation==='read_text')){
      const side=compare?(preview.resource===path.join(request.left.rootId,request.left.path)?'A':'B'):'';
      const options=require('./native-review.cjs').readOptions(preview,{side});
      const answer=await approval(BrowserWindow.fromWebContents(e.sender),{...options,signal:ac.signal});
      return answer.response===1&&!ac.signal.aborted;
     }
     if(preview.tool==='files_list'&&!preview.search){
      const options=require('./native-review.cjs').folderOptions(preview);
      const answer=await approval(BrowserWindow.fromWebContents(e.sender),{...options,signal:ac.signal});
      return answer.response===1&&!ac.signal.aborted;
     }
     const answer=await approval(BrowserWindow.fromWebContents(e.sender),{type:'question',title:'Доступ к файлам',message:report?'Создать итоговый документ «'+request.path+'»?':preview.search?'Один локальный поиск по тексту в папке и подпапках':preview.tool+' · '+preview.resource,detail:report?.answer?preview.resource+'\nНовый Markdown, без замены. Точный текст:\n'+request.text:report?[preview.resource,'Новый файл Markdown · '+Buffer.byteLength(request.text)+' байт','Существующие файлы не будут заменены.'].join('\n'):(preview.search?'Папка: '+JSON.stringify(preview.resource)+'\nЗапрос: '+preview.summary+'\nСписки и чтение текста: ≤512 элементов, глубина 8, ≤1 МиБ/файл. Без записи и передачи модели.':preview.summary??preview.purpose??'')+'\nAction digest: '+preview.actionDigest+'\n\n'+(preview.text??''),buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});return answer.response===1&&!ac.signal.aborted;
    }});
    const service=createFilesService({broker,projectId:folder,projectContext:()=>{checkExpected();return store.project(folder)},currentEpochs:()=>{checkExpected();return store.epochs(folder)},signal:ac.signal,cursors:filesCursors});
    const result=compare?await service.compareText(request):await service.execute(request,false,()=>{if(report){checkExpected();report.before(id)}});if(request.operation==='extract_document')artifactsFor(folder).captureExtraction(id,request,result);if(request.operation==='write_text')artifactsFor(folder).register(id,{...result,rootId:request.rootId,relativePath:request.path});const documentStatus={text:'Завершено',partial:'Частично извлечено',empty:'Пустой документ',no_text_layer:'Нет текстового слоя',limit:'Достигнут лимит',no_supported_content:'Нет поддержанного содержимого'};store.update(id,request.operation==='extract_document'?documentStatus[result.status]:'Завершено',result.path??JSON.stringify({count:result.items?.length,completeness:result.completeness,...(compare?{different:result.different,left:result.left.source,right:result.right.source}:{})}));checkExpected();saveOutcome='done';return {ok:true,...result,runId:id,epochs:store.epochs(folder),receipts:runEvents(id).filter(e=>e.kind==='Receipt'),capabilities:service.capabilities};
   }catch(error){store.update(id,error.code==='WRITE_UNKNOWN'?'Нужна проверка результата':error.code==='CANCELLED'?'Остановлено':error.code==='APPROVAL_DENIED'?'Отклонено':'Ошибка',[error.code,error.message,error.path].filter(Boolean).join(' · '));return {ok:false,code:error.code??'FILES_FAILED',message:error.message,...(error.path?{path:error.path}:{}),...(error.currentRevision?{currentRevision:error.currentRevision}:{})};}
   finally{saving?.finish(ac.signal.aborted?'cancelled':saveOutcome);scheduler.finish();refresh()}
  }
  bind('artifact',async(e,...args)=>{
   const folder=scheduler.project();selected(folder);const request=args[0],keys=request&&typeof request==='object'?Object.keys(request).sort().join(','):'';
   const compare=request?.operation==='compare'&&keys==='operation,sourceRunIds'&&Array.isArray(request.sourceRunIds)&&request.sourceRunIds.length>=2&&request.sourceRunIds.length<=8&&request.sourceRunIds.every(x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x));
   if(args.length!==1||!request||!(compare||request.operation==='open'&&keys==='artifactId,operation,runId'&&[request.runId,request.artifactId].every(x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x))||request.operation==='export'&&keys==='format,operation,sourceRunId'&&typeof request.sourceRunId==='string'&&/^[a-f0-9-]{36}$/.test(request.sourceRunId)&&['md','txt','csv'].includes(request.format)))return {ok:false,code:'INVALID_INPUT'};
   const {makeRun}=await import('../core/contracts.mjs'),{createToolBroker}=await import('../core/broker.mjs'),{createFilesService}=await import('../core/files.mjs');selected(folder);
   const id=beginRun('Artifact · '+request.operation,'Core artifacts v1',request.runId??request.sourceRunId??request.sourceRunIds.join(', ')),ac=new AbortController();let artifactReadReview=0;scheduler.activate({id,ac});refresh();
   try{
    await scheduler.start();
    const snapshot=makeRun({runId:id,projectId:folder,model:'Core artifacts v1',connectionId:'files',...scheduler.epochs()});store.record(id,'v1:Run',JSON.stringify(snapshot));
    const broker=createToolBroker({snapshot,currentEpochs:()=>store.epochs(folder),policy:()=>store.policy(folder),signal:ac.signal,journal:m=>store.record(id,'v1:'+m.kind,JSON.stringify(m)),approve:async preview=>{
     if(request.operation==='open'&&preview.tool==='files_read_text'&&preview.purpose==='read_text')artifactReadReview++;
     store.update(id,'Ожидает подтверждения',preview.resource);refresh();const a=await approval(BrowserWindow.fromWebContents(e.sender),{type:'question',...artifactViewApprovalLabel(request,preview,artifactReadReview),buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});return a.response===1&&!ac.signal.aborted;
    }}),files=createFilesService({broker,projectId:folder,projectContext:()=>store.project(folder),signal:ac.signal}),artifacts=artifactsFor(folder,async(ids,files)=>{
     const {createLiveMemory}=await import('../core/live-memory.mjs');
     if(store.db.prepare("select 1 from events where run=? and type='memory:LiveMemoryReceipt' and json_extract(detail,'$.purpose')='historical evidence report'").get(request.runId)){
      const {createEvidenceMemory}=await import('../core/evidence-memory.mjs');return createEvidenceMemory({store,files,current:p=>!ac.signal.aborted&&scheduler.current()?.id===id&&p===folder,mcpEvidenceState:(p,c)=>mcp.list(p).find(x=>x.id===c),approve:async preview=>(await approval(BrowserWindow.fromWebContents(e.sender),{type:'question',title:'Прочитать основания исторического отчёта?',message:preview.purpose??'Проверка оснований',detail:JSON.stringify(preview,null,2),buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal})).response===1}).prepareEvidenceUse(folder,ids);
     }
     const lease=await createLiveMemory({store,project:folder,runId:id,current:p=>!ac.signal.aborted&&scheduler.current()?.id===id&&p===folder,files,journal:r=>store.record(id,'memory:'+r.kind,JSON.stringify(r)),approve:async preview=>{
      const answer=await approval(BrowserWindow.fromWebContents(e.sender),{type:'question',title:'Разрешение памяти отчёта',message:'Прочитать точные текущие записи памяти для производного отчёта?',detail:JSON.stringify(preview,null,2),buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});return answer.response===1&&!ac.signal.aborted;
     }}).authorize({ids,candidate:false});return lease.prepare('memory-derived artifact open');
    });
    const result=request.operation==='open'?await artifacts.open(request.runId,request.artifactId,files):{artifact:compare?await artifacts.compare(request,id,files):await artifacts.exportExtraction(request,id,files)};broker.fresh();selected(folder);store.update(id,'Завершено',result.artifact.path);return {ok:true,...result,epochs:store.epochs(folder)};
   }catch(error){store.update(id,error.code==='WRITE_UNKNOWN'?'Нужна проверка результата':['POLICY_DENIED','APPROVAL_DENIED','SOURCE_REVOKED'].includes(error.code)?'Отклонено':error.code==='CANCELLED'?'Остановлено':'Ошибка',[error.code,error.path].filter(Boolean).join(' · '));return {ok:false,code:error.code??'ARTIFACT_FAILED',...(error.path?{path:error.path}:{})}}
   finally{scheduler.finish();refresh()}
  });
  bind('memory',async(e,...args)=>{
   if(args.length!==1)return {ok:false,code:'INVALID_INPUT'};const project=scheduler.project();selected(project);
   const {createMemory}=await import('../core/memory.mjs'),{makeRun}=await import('../core/contracts.mjs'),{createToolBroker}=await import('../core/broker.mjs'),{createFilesService}=await import('../core/files.mjs');selected(project);
   const id=beginRun('Memory · '+String(args[0]?.operation),'Core memory v1','explicit local memory'),ac=new AbortController();scheduler.activate({id,ac});refresh();
   try{
    await scheduler.start([{key:'memory:'+project,mode:'exclusive'}]);
    const consent=async preview=>{const a=await approval(BrowserWindow.fromWebContents(e.sender),{type:'question',title:'Память · точное согласие',message:'Локальная память: '+args[0]?.operation,detail:JSON.stringify(preview,null,2)+(args[0]?.operation==='rule'?'\n\nПостоянное правило памяти. При auto явно отправленные кандидаты этой области сохраняются без проверки предложения, только если Core разрешает memory_write; ask/deny и права источника остаются обязательными. default влияет на все проекты; source имеет приоритет над project и default. Никакого фонового сбора.':'')+'\n\nТолько локальная операция. Модель не вызывается. Сохранение не подтверждает истинность факта. Общее предпочтение будет доступно другим проектам после нового согласия. Источник проверяется отдельно с текущими правами.',buttons:['Отклонить',args[0]?.operation==='rule'?'Сохранить постоянное правило':'Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});return a.response===1&&!ac.signal.aborted};
    const snapshot=makeRun({runId:id,projectId:project,model:'Core memory v1',connectionId:'files',...scheduler.epochs()});store.record(id,'v1:Run',JSON.stringify(snapshot));
    const broker=createToolBroker({snapshot,currentEpochs:()=>store.epochs(project),policy:()=>store.policy(project),signal:ac.signal,journal:m=>store.record(id,'v1:'+m.kind,JSON.stringify(m)),approve:consent});
    const files=createFilesService({broker,projectId:project,projectContext:()=>store.project(project),signal:ac.signal});
    const memory=createMemory({store,runId:id,mcpEvidenceState:(p,c)=>mcp.list(p).find(x=>x.id===c),current:p=>!quitting&&!ac.signal.aborted&&scheduler.current()?.id===id&&scheduler.current()?.projectId===p,approve:consent,files,readSource:async(p,s)=>files.execute({operation:'read_text',rootId:s.root,path:s.file})});
    let result=await memory.execute(project,args[0]);if(args[0].operation==='reportEvidence'){const artifact=artifactsFor(project).register(id,result,result.document);result={artifactId:artifact.id,path:artifact.path,runId:id}}
    store.record(id,'memory:Result',JSON.stringify({operation:args[0].operation,id:result?.id,revision:result?.revision,count:Array.isArray(result)?result.length:undefined}));store.update(id,'Завершено',result?.path??'Local memory; no provider request');return {ok:true,result,project,epochs:store.epochs(project)};
   }catch(error){store.update(id,error.code==='WRITE_UNKNOWN'?'Нужна проверка результата':'Отклонено',error.code??'MEMORY_FAILED');return {ok:false,code:error.code??'MEMORY_FAILED'}}finally{scheduler.finish();refresh()}
  });
  const {registerLocalProjectModel}=await import('./stage4-local-model.mjs'),localLM=await import('../core/lmstudio.mjs');
  registerLocalProjectModel({bind,selected,store,listModels:()=>localLM.withoutLocalLMRoute(()=>localLM.listModels({baseURL:localLM.DEFAULT_BASE_URL})),refresh});
  bind('cancel',(_,...args)=>{if(args.length>1)throw Error('INVALID_INPUT');const id=args[0]??null;if(id!==null&&typeof id!=='string')throw Error('INVALID_INPUT');const project=scheduler.project();if(id&&projectTasks?.ownsRun(project,id)){projectTasks.cancelRun(project,id);refresh();return}if(id&&(backgroundApproval?.cancelWaiting(project,id)||backgroundLifecycle?.cancelRun(project,id)))return;scheduler.abort(project,id)});
  bind('queueLimit',(_,...args)=>{if(args.length!==1)throw Error('INVALID_INPUT');const [n]=args;store.setPreference('parallelLimit',n);scheduler.queue.setLimit(n);refresh();return scheduler.queue.state()});
  const {registerDialogHost,routeDialogSend,dialogProjectContext,checkChatScope}=await import('./dialog-host.mjs');
  const {withLocalLMRoute}=await import('../core/lmstudio.mjs');
  const {createAIObservations,supportsAIObservation}=await import('../core/ai-observation.mjs'),aiObservations=createAIObservations();
  app.once('will-quit',()=>aiObservations.close());

  app.once('will-quit',()=>{void codexHost.close()});
  const {registerHubs}=await import('./stage4-host.mjs');
  const stageReview=async(w,title,detail,signal,cloud)=>{const a=await approval(w,{type:'question',title,message:title,detail,cloud,buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal});return a.response===1&&!quitting&&!w.isDestroyed()&&!signal?.aborted};
  hubs=registerHubs({settingsSender:e=>notifyPreferences.accepts(e),store,scheduler,bind,selected,refresh,isQuitting:()=>quitting,review:stageReview,windowFor:e=>BrowserWindow.fromWebContents(e.sender),main,userData:app.getPath('userData'),installer:moduleInstaller,mcp,skills,artifactsFor,privacy,aiObservations,observeCatalogue:appearanceHealth.observeCatalogue,getCodexStatus:()=>({available:codexHost.available(),authenticated:codexHost.isAuthenticated()}),onManagedCommitted:()=>managedEvents?.notify()});
  bind('checkAI',async(_,...args)=>{if(args.length>1||args.length&&(!Number.isSafeInteger(args[0])||args[0]<1))throw Error('INVALID_INPUT');const p=store.state().folder;const s=await appearanceHealth.snapshot({folder:p,dialogState:p?store.dialogState(p):null},{probe:true,expectedRevision:args[0]});refresh();return s.aiStatus});
  const {createProjectTasks,registerProjectTasks}=await import('./project-tasks.mjs');
  projectTasks=createProjectTasks({store,queue:scheduler.queue,changed:refresh,getCodexService:p=>p?privacy.codexFor(p,codexHost):codexHost});
  projectTaskHost=registerProjectTasks({service:projectTasks,bind,selected,currentProject:()=>store.state().folder,refresh,dialog,windowFor:e=>BrowserWindow.fromWebContents(e.sender),isQuitting:()=>quitting});
  const {createManagedEvents,registerManagedEvents}=await import('./managed-events.mjs');
  managedEvents=createManagedEvents({store,tasks:projectTasks,changed:refresh,getCodexService:()=>codexHost,guardRoute:privacy.guard});
  registerManagedEvents({bind,service:managedEvents,selected,review:(e,v)=>stageReview(BrowserWindow.fromWebContents(e.sender),'Событийное правило · сохранить и включить',JSON.stringify(v,null,2)),isQuitting:()=>quitting});
  app.on('before-quit',()=>managedEvents.stop());
  const {createProjectBriefing}=await import('./project-briefing-host.mjs');
  projectBriefing=createProjectBriefing({store,scheduler,selected,scopeVersion:()=>hubs.generation(),privacy,getCodexService:p=>privacy.codexFor(p,codexHost),changed:refresh,isQuitting:()=>quitting,review:(e,v,signal)=>stageReview(BrowserWindow.fromWebContents(e.sender),'AI-брифинг · передача метаданных',JSON.stringify(v,null,2),signal)});
  bind('briefingGenerate',projectBriefing.generate);
  registerDialogHost({store,bind,selected,refresh,guardRoute:privacy.guard,reviewDefault:async(e,p,id)=>{const view=hubs.connections.snapshot(p);if(view.defaultId===id)return {ok:true};await hubs.connections.request(e,{operation:'default',projectId:p,connectionId:id,key:view.key});return {ok:true}},codexAvailable:codexHost.available,confirm:(e,options)=>approval(BrowserWindow.fromWebContents(e.sender),options)});
  const dispatchDialog=submitDraft(routeDialogSend({store,project:()=>scheduler.project(),withRoute:withLocalLMRoute,send:async(e,req)=>{
   const ticket=tickets.get(req);
   const folder=scheduler.project();
   if(typeof req?.prompt==='string'&&req.prompt.length>16000)throw Error('Сократите запрос до 16 000 символов.');
   const refs=folder&&typeof req?.dialogId==='string'?hubs.knowledge.draft(folder,req.dialogId).attachments:[];
   if(ticket){
    steps.check(ticket);
    if(refs.length)throw Error('Уберите вложения из базы знаний перед запуском шага.');
   }
   const {planning,planPrompt,research,researchPrompt}=require('./plan026.cjs');
   if(!ticket&&req?.dialogId){
    const {plan026:mode,revision}=drafts.read(folder,req.dialogId);
    const {draftRevision,...payload}=req;req=payload;
    if(draftRevision!==undefined?(revision!==draftRevision||mode!==(req.profile026||'')):(mode&&mode!==req.profile026))throw Error('Режим черновика изменился. Откройте диалог заново.');
   }
   const studying=req?.profile026==='research'&&research(req,refs,!ticket?.input.source&&codexRoute.isCodex(store.dialogRoute(folder,req.dialogId)));
   const planOnly=req&&!studying&&planning(req,refs);
   if(planOnly||studying){const {profile026,...ordinary}=req;req=ordinary}
   if(!folder||!req||req.folder!==folder||Object.keys(req).some(k=>!['attachmentText','source','dialogId','file','folder','model','prompt','mode','destination','skillResource','memory','modelFamily','mcpSelection','skillSelection','moduleSelection'].includes(k))||(req.mode!==undefined&&!['result','proposal'].includes(req.mode))||(req.skillResource!==undefined&&req.mode==='proposal')||(req.destination!==undefined&&(typeof req.destination!=='string'||req.destination.length>240))||typeof req.prompt!=='string'||!req.prompt.trim()||typeof req.file!=='string'||req.file.length>1024)throw Error('Проверьте проект, файл и модель');
   require('./stage4-admission.cjs').requireAdmission(store);const project=selected(folder);
   if(refs.length&&(codexRoute.isCodex(store.dialogRoute(folder,req.dialogId))||req.mode==='proposal'||req.modelFamily&&req.modelFamily!=='builtin'||req.memory||req.skillResource||req.destination))throw Error('Знания: выберите локальный LM Studio и режим нового Markdown без дополнительных инструментов');
   const sourceSelection=req.source===undefined?undefined:require('../core/source-selection.cjs').validateSourceSelection(req.source);
   const attached=drafts.read(folder,req.dialogId).source;if(attached&&(!ticket||ticket.input.source)&&!require('node:util').isDeepStrictEqual(attached,sourceSelection))throw Error('Привязка черновика изменилась. Уберите вложение или выберите источник заново.');
   const sourceChat=!!attached && !ticket && !studying && !planOnly && !refs.length &&
    ['.txt','.csv','.md'].includes(path.extname(req.file).toLowerCase()) &&
    (req.mode??'result')==='result' && (req.modelFamily??'builtin')==='builtin' &&
    !['destination','skillResource','memory','attachmentText'].some(k=>Object.hasOwn(req,k));
   const studyFile=(studying||sourceChat)&&!!sourceSelection;
   if(studyFile&&!attached)throw Error('Выберите источник через «Файлы» → «В чат».');
   const chatOnly=!refs.length&&!req.file;
   const chatResponse=chatOnly||studyFile;
   const copies=require('../core/chat-copies.cjs').chatCopies(req,chatOnly);
   if(chatOnly&&(req.mode&&req.mode!=='result'||req.modelFamily&&req.modelFamily!=='builtin'||['source','destination','memory','skillResource','skillSelection','moduleSelection','mcpSelection'].some(k=>Object.hasOwn(req,k))))throw Error('Для этого режима выберите разрешённый источник');
   if(!refs.length&&!chatOnly)resolveSourceSelection(project,req.file,sourceSelection);
   if(sourceSelection&&(refs.length||req.memory!==undefined))throw Error('Точный источник нельзя подменять памятью или цитатами. Уберите вложение явно.');
   if(req.memory!==undefined&&(req.mode==='proposal'||req.skillResource!==undefined||req.destination!==undefined))throw Error('Memory: result only, no Skills or destination');
   const {file,prompt,model,mode='result',destination}=req,documentRun=['.pdf','.docx','.xlsx'].includes(path.extname(file).toLowerCase());
   globalCatalog.model(folder,store.dialogRoute(folder,req.dialogId));
   const codex=codexRoute.isCodex(store.dialogRoute(folder,req.dialogId));
   if(codex)privacy.guard(folder,{kind:'codex-subscription'});

   if(codex&&(mode!=='result'||documentRun||Object.keys(req).some(k=>!['source','dialogId','file','folder','model','prompt','mode','modelFamily','moduleSelection','mcpSelection'].includes(k))||req.modelFamily&&!['builtin','installed','mcp','terminal'].includes(req.modelFamily)))throw Error('Codex: только выбранный текстовый источник → Markdown; дополнительные интеграции не подключены');
   if(documentRun&&(mode!=='result'||req.skillResource!==undefined||destination!==undefined))throw Error('Документы: только анализ выбранного источника в новый Markdown; без редактирования и навыков');
   if(req.modelFamily!==undefined&&!['builtin','terminal','mcp','skill','installed'].includes(req.modelFamily))throw Error('UNSUPPORTED_MODEL_TOOL');
   if(req.modelFamily&&req.modelFamily!=='builtin'&&(mode!=='result'||documentRun||req.memory!==undefined||req.skillResource!==undefined))throw Error('UNSUPPORTED_MODEL_TOOL');
   if(req.moduleSelection!==undefined&&req.modelFamily!=='installed'||req.mcpSelection!==undefined&&req.modelFamily!=='mcp'||req.skillSelection!==undefined&&req.modelFamily!=='skill')throw Error('INVALID_INPUT');
   // Renderer contributes identity/revision only. Resolve authority from the
   // current project's trusted observed catalogue, then pin it again in Core.
   const mcpSelection=req.modelFamily==='mcp'?validateMCPSelection(req.mcpSelection):null;
   if(mcpSelection){const c=mcp.list(folder).find(c=>c.id===mcpSelection.connectionId);if(c?.state!=='ready'||c.catalogueRevision!==mcpSelection.catalogueRevision||!c.tools.some(t=>t.name===mcpSelection.tool&&t.modelEligible===true))throw Error('UNSUPPORTED_MODEL_TOOL')}
   const focusTicket=composerReturn.begin(BrowserWindow.fromWebContents(e.sender),folder,req.dialogId);
   const id=store.beginDialogRun(folder,{dialogId:req.dialogId,prompt,model,file:studyFile?'':file}),ac=new AbortController(),liveStatus=require('./live-run-status.cjs').createLiveRunStatus({store,id,signal:ac.signal,refresh});if(!chatResponse)drafts.consume(folder,req.dialogId,prompt);scheduler.activate({id,ac});refresh();
   const guidance=projects023.metadata(folder)?.instructions;
   const filePrompt=guidance?`${guidance}\n\n${prompt}`:prompt;
   const measuredRoute=store.runRoute(id),measuredEpochs=store.epochs(folder);
   const execute=async()=>{
   const timing=ticket?steps.phases(id,ticket.id,refresh):null;
   let timedOut=false,phaseResult='failed';
   const deadlineTimer=ticket?setTimeout(()=>{if(!ac.signal.aborted){timedOut=true;ac.abort()}},Math.max(0,ticket.deadline-Date.now())):null;
   activeRoutes.set(ac,{folder,route:measuredRoute});
   try{
    if(ticket){steps.link(ticket,id);timing.enter('prepare')}
    if(sourceSelection)store.record(id,'source:Selection',JSON.stringify(sourceSelection));
    await scheduler.start([...(ticket?.input.sources??[]).map(s=>fileResource(s.rootId,s.path)),...(refs.length||chatOnly?[]:[fileResource(sourceSelection?.rootId??folder,file)]),...(codex?[{key:'codex:subscription',mode:'exclusive'}]:[]),...(req.memory!==undefined?[{key:'memory:'+folder,mode:'exclusive'}]:[]),...(mode==='proposal'&&destination?[fileResource(folder,destination,'exclusive')]:[])]);
    globalCatalog.model(folder,measuredRoute);
    if(chatResponse){
     const offered=planOnly&&!codex?planTools.choices(store,globalCatalog,folder).slice(0,32):[];
     // planning() has already rejected extra fields, attachments and sources.
     const localProposal=planOnly&&!codex&&!ticket&&chatOnly&&!offered.length;
     let prepared=false,dispatched=false;
     const check=()=>{
      scheduler.fresh();
      if(ticket)steps.check(ticket);
      if(offered.length&&!require('node:util').isDeepStrictEqual(offered,planTools.choices(store,globalCatalog,folder).slice(0,32)))throw Error('Каталог изменился.');
      checkChatScope({store,selected,folder,id,route:measuredRoute,req,ticket,studying,planOnly,chatOnly,prepared});
      globalCatalog.model(folder,measuredRoute);require('./stage4-admission.cjs').requireAdmission(store);
      // Source questions keep selected(folder), the pinned route and live file lease.
      // Only local POST removes the active-dialog requirement for that read.
      const background=steps.isSentText(ticket)||dispatched&&!ticket&&!planOnly&&!studying&&(chatOnly||(sourceChat&&!codex));
      if(localProposal){
       const now=store.dialogRoute(folder,req.dialogId);
       if(['model','origin','connectionId'].some(k=>now[k]!==measuredRoute[k]))throw Error('STALE_DIALOG');
       if(!require('node:util').isDeepStrictEqual(measuredEpochs,store.epochs(folder)))throw Object.assign(Error('STALE_SCOPE'),{code:'STALE_SCOPE'});
      }
      if(!background&&store.dialogState(folder).activeDialogId!==req.dialogId){
       if(!localProposal)throw Error('STALE_DIALOG');
       if(!dispatched)throw Object.assign(Error('PLAN_LEFT_BEFORE_SEND'),{code:'PLAN_LEFT_BEFORE_SEND'});
      }
      if(codex)privacy.guard(folder,{kind:'codex-subscription'});
     };
     const signal=ac.signal,maxTokens=projects023.budget(folder);
     const {fitPlan,ground,planWindow,checkWindow}=ticket?await import('../core/plan-context.mjs'):{};
     const windowFor=async()=>{check();const size=await planWindow({model,cloud:codex,signal});check();return size};
     const contextLength=ticket?await windowFor():null;
     if(ticket)fitPlan({model,system:guidance,text:ticket.text,maxTokens,cloud:codex,contextLength});
     let extra='';
     if(ticket?.input.tool){
      catalogCalls++;
      try{
       extra=await planTools.runTool({folder,input:ticket.input,automatic:ticket.automatic,
        effects:{before:key=>steps.effect(ticket,key),after:key=>steps.completeEffect(ticket,key)},catalog:globalCatalog,check,model:codex?'Codex (облако) · '+model:model,gate:gateIPC,
        confirm:(title,detail)=>stageReview(BrowserWindow.fromWebContents(e.sender),title,detail,ac.signal)});
      }catch(error){
       if(!ac.signal.aborted&&error.code!=='STEP_DECLINED')throw Object.assign(Error('Расширение недоступно'),{code:'STEP_TOOL'});
       throw error;
      }finally{catalogCalls--}
     }
     let study;
     if(studyFile||ticket?.input.sources){
      const {researchSource}=await import('./research026.mjs');
      timing?.enter('read');
      study=await researchSource({folder,model,id,step:ticket?.input,cloud:codex,source:sourceSelection,signal:ac.signal,check,
       epochs:measuredEpochs,currentEpochs:()=>store.epochs(folder),policy:()=>store.policy(folder),
       projectContext:()=>dialogProjectContext(store,folder,id),
       journal:m=>store.record(id,'v1:'+m.kind,JSON.stringify(m)),
       approve:preview=>stageReview(BrowserWindow.fromWebContents(e.sender),sourceChat?'Прочитать источник для ответа в чате?':'Прочитать файл для исследования?',
        [preview.resource,preview.purpose,'Модель · '+model].join('\n'),ac.signal)});
     }
     const recipient={...measuredRoute,scope:folder,provider:codex?'codex':'lm'};
     const current=()=>({...store.dialogRoute(folder,req.dialogId),dialogId:req.dialogId,scope:folder,provider:recipient.provider});
     const fresh=pinRecipient(recipient,current,signal,()=>{(study?.fresh??check)()});
     const planContext=ticket?fitPlan({
      items:study?.items,model,contextLength,system:guidance,text:ticket.text+extra+(study?.suffix??''),maxTokens,cloud:codex
     }):null;
     if(codex&&study&&!ticket){
      const {confirmPlanSource}=await import('./personal-codex.mjs');
      await confirmPlanSource({suffix:study.suffix??planContext.suffix,fresh,confirm:(title,detail)=>
       stageReview(BrowserWindow.fromWebContents(e.sender),title,detail,ac.signal)});
     }
     fresh();
     const {summary,runs}=ticket?{runs:[]}:pointService.projectInput(folder,req.dialogId);
     const {messages,limited}=planContext??projectWindow({summary,warnOnMissingFacts:!ticket&&!planOnly&&!studying,provider:codex?'codex':'lm',model,system:projects023.metadata(folder)?.instructions,
      text:planOnly?planPrompt(prompt,offered):studying?researchPrompt(prompt,study?.suffix??req.attachmentText):sourceChat?prompt+study.suffix:prompt+copies},runs);
     if(limited)store.db.prepare('INSERT INTO project_limited025 VALUES(?)').run(id);
     const complete=async(messages,usage,phase='answer')=>{
      const dispatch=()=>{fresh();dispatched=true;if(ticket){steps.dispatch(ticket,id,phase);timing.enter(phase==='review'?'review':'model')}};
      timing?.enter(codex?'approval':'prepare');
      const cloud=projection=>{
       dispatch();return personalCodex(()=>privacy.codexFor(folder,codexHost),null).complete({model,messages:projection,signal,fresh});
      };
      const value=await dispatchChat({provider:recipient.provider,model,signal,fresh,messages,maxTokens,
       review:(title,detail)=>stageReview(BrowserWindow.fromWebContents(e.sender),title+' · '+model,detail,signal,{model,goal:planOnly?'Составить план':ticket?'Выполнить шаг плана':'Чат проекта'}),
       send:codex?cloud:async(projection,authorize)=>(await localLM.complete(localLM.connection(model),projection,[],signal,undefined,{maxTokens,authorizeSend:async send=>{
        if(ticket){
         const current=await windowFor();
         checkWindow(usage.input,maxTokens,current??contextLength);
        }
        if(sourceChat||localProposal)return authorize(()=>{fresh();const result=send();dispatched=true;return result});
        dispatch();return authorize(()=>{fresh();const result=send();if(ticket)steps.textSent(ticket);return result});
       }})).content});
      if(ticket)steps.received(ticket,id,phase);
      return value;
     };
     prepared=true;
     const answer=await complete(messages,planContext?.usage);
     fresh();if(typeof answer!=='string'||!answer.trim())throw Error('EMPTY_RESPONSE');
     if(planContext)steps.recordUsage(ticket,id,ground(planContext,answer,ticket.input));
     if(ticket?.verify){
      const verdict=await require('./review026.cjs').assess(ticket.criteria,answer,async text=>{
       fresh();
       const review=fitPlan({model,text,maxTokens,cloud:codex,contextLength:await windowFor()??contextLength});
       return complete(review.messages,review.usage,'review');
      });
      fresh();steps.recordReview(ticket,id,verdict);
     }
     if(sourceChat){study.verifyBytes();fresh()}
     if(sourceChat)store.record(id,'chat:source',JSON.stringify({ref:sourceSelection}));
     if(!ticket&&!studying&&!sourceChat&&!req.attachmentText)pointService.mark(id);
     if(planOnly)steps.tag(id,folder,offered);
     store.update(id,'Завершено',answer);phaseResult='done';
     if(!ticket)drafts.consume(folder,req.dialogId,prompt);
     return {composerReturn:composerReturn.complete(focusTicket)};
    }
    if(refs.length){const {answerFragments}=await import('./stage4-fragment-run.mjs');const out=await answerFragments({knowledge:hubs.knowledge,store,scheduler,project:folder,dialogId:req.dialogId,model,id,prompt:filePrompt,signal:ac.signal,approve:preview=>stageReview(BrowserWindow.fromWebContents(e.sender),'Источники локального ответа',JSON.stringify(preview,null,2),ac.signal),artifacts:artifactsFor(folder),refs});store.update(id,'Завершено',out.path);return {composerReturn:composerReturn.complete(focusTicket)}}
    async function selectedModelTools(initialEpochs,validateResources){
     let modelTools;
    if(req.modelFamily==='installed'){
     modelTools=installedModels.registry(req.moduleSelection,{snapshot:{runId:id,projectId:folder,...initialEpochs},signal:ac.signal,current:()=>({active:scheduler.current()?.id===id&&!quitting&&scheduler.current()?.projectId===folder,...store.epochs(folder)}),policy:()=>store.policy(folder),validateResources,journal:m=>store.record(id,'model-tool:'+(m.kind??'Receipt'),JSON.stringify(m)),approve:async preview=>{
      store.update(id,'Ожидает подтверждения',preview.tool);refresh();const a=await approval(BrowserWindow.fromWebContents(e.sender),{type:'warning',title:'Разрешение установленного инструмента модели',message:'Точный вызов установленной ревизии',detail:JSON.stringify(preview,null,2)+'\nТолько переданный JSON; декларации не являются OS sandbox. Без файловых handles/секретов/сетевых capabilities.',buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});return a.response===1&&!ac.signal.aborted;
     }});
    }
    if(req.modelFamily==='skill'){
     const {createSkillModelTools}=await import('../core/model-tools.mjs');
     modelTools=createSkillModelTools({skills,selection:req.skillSelection,scriptOptions:skillReadOptions(e,folder),snapshot:{runId:id,projectId:folder,...initialEpochs},signal:ac.signal,worker:await terminalModule.ready(),installationId:terminalModule.installationId,current:()=>({active:scheduler.current()?.id===id&&!quitting&&scheduler.current()?.projectId===folder,...store.epochs(folder)}),policy:()=>store.policy(folder),projectContext:()=>store.project(folder),validateResources,journal:m=>store.record(id,'model-tool:'+(m.kind??'Receipt'),JSON.stringify(m)),approve:async preview=>{store.update(id,'Ожидает подтверждения','Skill diagnostic');refresh();const a=await approval(BrowserWindow.fromWebContents(e.sender),{type:'warning',title:'Разрешение диагностики навыка',message:'Точный скрипт установленной ревизии на выбранных байтах',detail:JSON.stringify(preview,null,2)+'\nДоверенный код с правами пользователя; НЕ OS sandbox. Модель не выбирает команду, путь или argv.',buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});return a.response===1&&!ac.signal.aborted;}});
    }
    if(req.modelFamily==='terminal'||req.modelFamily==='mcp'){
     const {createTerminalModelTools,createMCPModelTools}=await import('../core/model-tools.mjs');
     const shared={snapshot:{runId:id,projectId:folder,...initialEpochs},signal:ac.signal,validateResources,journal:m=>store.record(id,'model-tool:'+(m.kind??'Receipt'),JSON.stringify(m))};
     if(req.modelFamily==='mcp'){
      modelTools=createMCPModelTools({...shared,service:mcp,...mcpSelection,receipts:()=>runEvents(id).filter(e=>e.eventType.startsWith('mcp:'))});
     }else modelTools=createTerminalModelTools({...shared,worker:await terminalModule.ready(),installationId:terminalModule.installationId,current:()=>({active:scheduler.current()?.id===id&&!quitting&&scheduler.current()?.projectId===folder,...store.epochs(folder)}),policy:()=>store.policy(folder),projectContext:()=>store.project(folder),approve:async preview=>{
      const a=await approval(BrowserWindow.fromWebContents(e.sender),{type:'question',title:'Разрешение диагностического инструмента модели',message:'Фиксированный inert Terminal diagnostic',detail:JSON.stringify(preview,null,2)+'\nТолько фиксированный printf synthetic marker; модель не выбирает команды, аргументы, файлы или сеть. Worker не OS sandbox.',buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});return a.response===1&&!ac.signal.aborted;
     }});
    }
     return modelTools;
    }
    if(codex){
     const {makeRun}=await import('../core/contracts.mjs'),{createToolBroker}=await import('../core/broker.mjs'),{selectedCodexSource}=await import('../core/codex-selected-source.mjs');
     const journal=m=>{store.record(id,'v1:'+m.kind,JSON.stringify(m));if(m.kind==='Receipt'&&m.outcome==='unknown')liveStatus.onEvent({type:'needs_reconciliation',runId:id,code:'WRITE_UNKNOWN',path:m.detail?.path})};const snapshot=makeRun({runId:id,projectId:folder,model,connectionId:'codex-subscription',...scheduler.epochs()});journal(snapshot);
     let episode,registryFresh=()=>{};const broker=createToolBroker({snapshot,signal:ac.signal,currentEpochs:()=>{registryFresh();return store.epochs(folder)},policy:()=>store.policy(folder),journal,approve:async preview=>{const a=await approval(BrowserWindow.fromWebContents(e.sender),{title:'Права Codex · '+preview.tool,message:preview.name?'Сохранить результат Codex?':'Разрешить точное чтение для Codex?',detail:preview.resource+'\n'+preview.actionDigest+'\n'+(preview.markdown??preview.purpose),buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});return a.response===1&&!ac.signal.aborted}});
     try{const {codexDerived}=await import('./codex-derived.mjs');const derived=await codexDerived({store,folder,file,sourceRoot:sourceSelection?.rootId??folder,runId:id,broker,signal:ac.signal,current:p=>scheduler.current()?.id===id&&p===folder&&!ac.signal.aborted,artifactsFor,approve:async preview=>(await approval(BrowserWindow.fromWebContents(e.sender),{title:'Память · производный отчёт Codex',message:'Разрешить использование точных записей памяти?',detail:JSON.stringify(preview,null,2),buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal})).response===1});const lease=selectedCodexSource({snapshot,file,sourceSelection,broker,signal:ac.signal,journal,derived,projectContext:()=>{scheduler.fresh();if(scheduler.current()?.id!==id||scheduler.project()!==folder||store.dialogState(folder).activeDialogId!==req.dialogId)throw Error('STALE_DIALOG');return store.project(folder)}});
      const {codexProjection}=await import('./codex-projection.mjs');lease.fresh();const continuity=codexProjection(store,folder,id,lease.sourceId);store.record(id,'codex:source',JSON.stringify({sourceId:lease.sourceId}));if(continuity)store.record(id,'codex:continuation',JSON.stringify(continuity));
      if(req.modelFamily&&req.modelFamily!=='builtin'){const {codexModelEpisode}=await import('./codex-model-episode.mjs');const registry=await selectedModelTools({contextEpoch:snapshot.contextEpoch,capabilityEpoch:snapshot.capabilityEpoch},lease.checkSource);episode=codexModelEpisode({source:lease,registry,snapshot});registryFresh=episode.registryFresh;lease.fresh()}
      globalCatalog.model(folder,measuredRoute);const answer=await privacy.codexFor(folder,codexHost).run({model,lease:episode??lease,prompt:continuity?'Продолжение диалога в новом потоке. Используй только текущий выбранный источник.\n'+filePrompt:filePrompt,signal:ac.signal,observe:(name,value)=>store.record(id,'codex:'+name,JSON.stringify(value))});journal(broker.event('provider_completed'));const proof=episode?.toolLineage();const out=await lease.save(proof?answer+'\n\n## Verified tool result\n\n'+JSON.stringify({tool:proof.tool,callId:proof.callId,operationId:proof.operationId,sha256:proof.sha256}):answer);artifactsFor(folder).register(id,out,out.document);store.update(id,'Завершено',out.path);return {composerReturn:composerReturn.complete(focusTicket)};
     }catch(err){broker.cancelPending(err);if(episode?.needsReconciliation())liveStatus.onEvent({type:'needs_reconciliation',runId:id,code:'MCP_OUTCOME_UNKNOWN'});throw err}
    }
    if(req.memory!==undefined){
     const {runLiveMemory}=await import('../core/live-memory-run.mjs');
     const out=await runLiveMemory({store,folder,model,prompt:filePrompt,selection:req.memory,runId:id,signal:ac.signal,current:p=>!quitting&&scheduler.current()?.id===id&&scheduler.current()?.projectId===p,
      onContract:m=>store.record(id,'v1:'+m.kind,JSON.stringify(m)),onEvent:ev=>{store.record(id,ev.type,JSON.stringify(ev));refresh()},
      approve:async preview=>{store.update(id,'Ожидает подтверждения',preview.tool??'memory');refresh();const a=await approval(BrowserWindow.fromWebContents(e.sender),{type:'question',title:'Память · LM Studio',message:preview.tool??'Точное действие памяти',detail:JSON.stringify(preview,null,2),buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});return a.response===1&&!ac.signal.aborted}});
     artifactsFor(folder).register(id,out,out.document);store.update(id,'Завершено',out.path+' · candidate: '+out.memory.candidate.status);return;
    }
    const {run}=await import('../core/run.mjs');
    const initialEpochs=scheduler.epochs();let modelTools;
    const skillLease=documentRun?{value:[],fresh:()=>[]}:await skills.authorizeContext(folder,skillReadOptions(e,folder),req.skillResource===undefined?[]:[req.skillResource]),skillSnapshot=skillLease.value;
    store.record(id,'skill:Context',JSON.stringify({runId:id,projectId:folder,skills:skillSnapshot.map(({id,revision,resources})=>({id,revision,...(resources?{resources:resources.map(({handle,revision,sha256,path})=>({handle,revision,sha256,path}))}:{})})),authority:'data-only'}));
    for(const s of skillSnapshot)for(const r of s.resources??[])store.record(id,'skill:Read',JSON.stringify({runId:id,projectId:folder,id:s.id,handle:r.handle,revision:r.revision,sha256:r.sha256,path:r.path,authority:r.authority,purpose:'explicit resource transmission to selected model'}));
    if(mode==='result'&&!documentRun&&globalCatalog.textAllowed(folder)){
     const textFresh=globalCatalog.textLease(folder),{createBuiltinModelTools}=await import('../core/model-tools.mjs');
     if(!textFresh())throw Error('Модуль отключён');const worker=await textModule.ready();
     modelTools=createBuiltinModelTools({worker,installationId:textModule.installationId,snapshot:{runId:id,projectId:folder,...initialEpochs},current:()=>({active:textFresh()&&scheduler.current()?.id===id&&!quitting&&scheduler.current()?.projectId===folder,...store.epochs(folder)}),policy:()=>store.policy(folder),signal:ac.signal,validateResources:skillLease.fresh,skillSources:skillSnapshot,journal:m=>store.record(id,'model-tool:'+(m.kind??'Receipt'),JSON.stringify(m)),approve:async preview=>{
      store.update(id,'Ожидает подтверждения',preview.tool);refresh();const a=await approval(BrowserWindow.fromWebContents(e.sender),{type:'question',title:'Разрешение инструмента модели',message:preview.tool+' · '+preview.resource,detail:preview.summary+'\nAction digest: '+preview.actionDigest+'\n\n'+preview.text+'\n\nТолько переданный текст; никакого shell/файлов/сети. Доверенный встроенный worker, НЕ OS sandbox.',buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});return a.response===1&&!ac.signal.aborted;
     }});
    }

    if(req.modelFamily&&req.modelFamily!=='builtin')modelTools=await selectedModelTools(initialEpochs,skillLease.fresh);
    const out=await run({folder,file,sourceSelection,prompt:filePrompt,model,mode,modelTools,skillContext:()=>skillLease.fresh(),destination:destination||undefined,runId:id,initialEpochs,projectContext:()=>dialogProjectContext(store,folder,id),policy:()=>store.policy(folder),currentEpochs:()=>store.epochs(folder),onContract:m=>store.record(id,'v1:'+m.kind,JSON.stringify(m)),signal:ac.signal,
     onEvent:liveStatus.onEvent,
     approve:async({name,markdown,text,summary,tool,resource,purpose,actionDigest})=>{if(ac.signal.aborted)return false;store.update(id,'Ожидает подтверждения',name??resource);refresh();const a=await approval(BrowserWindow.fromWebContents(e.sender),['files_read','files_extract_document'].includes(tool)?{...require('./native-review.cjs').readOptions({resource,tool,summary,purpose,actionDigest,text},{recipient:'LM Studio · '+model,cancel:true}),signal:ac.signal}:{type:'question',title:'Разрешение VardoAI',message:mode==='proposal'?'Создать предложенную редакцию в новом файле?':(tool==='files_create_markdown'?'Создать Markdown-файл ':'Создать файл ')+(name??path.basename(resource))+'?',detail:resource+'\nИнструмент: '+tool+'\n'+(purpose??summary??'')+'\nAction digest: '+actionDigest+'\n\n'+(markdown??text??'Содержимое будет извлечено и передано выбранной модели. Предпросмотр содержимого до разрешения не выполняется.'),buttons:['files_read','files_extract_document'].includes(tool)?['Отклонить','Разрешить один раз','Отмена']:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:['files_read','files_extract_document'].includes(tool)?2:0,signal:ac.signal});const ok=a.response===1&&!ac.signal.aborted;if(!ok&&!ac.signal.aborted&&['files_read','files_extract_document'].includes(tool)&&[0,2].includes(a.response))composerReturn.denied(focusTicket,nativeAnswers.get(a));store.record(id,ok?'approved_once':'denied',JSON.stringify({name,resource,tool,actionDigest}));return ok}
    });const lineageEvent=runEvents(id).find(e=>['context_assembled','proposal_snapshot_read'].includes(e.eventType));const lineage=(lineageEvent?.lineage??[]).map(s=>({sourceId:s.sourceId,rootId:s.root,path:s.path,revision:s.sha256,document:false,readTool:'files_read',completeness:'complete',scope:'bounded UTF-8 snapshot; not a claim of model comprehension'}));artifactsFor(folder).register(id,out,out.document??{lineage,basis:out.proposal?'model proposed edition of immutable snapshots':'model result from verified source snapshots',completeness:'complete'});store.update(id,out.proposal?'Создана предложенная редакция':'Завершено',out.path)
   }catch(err){
    if(chatResponse){
     const stopped=ac.signal.aborted||err?.code==='CANCELLED';
     const code=timedOut?'PROVIDER_TIMEOUT':stopped?'CANCELLED':failureCodeFor(err),info=recovery(code);
     phaseResult=code==='PROVIDER_TIMEOUT'?'timeout':stopped?'cancelled':'failed';
     if(ticket&&['APPROVAL_DENIED','POLICY_DENIED','STEP_DECLINED','CANCELLED'].includes(code))steps.refuse(ticket,code);
     store.db.prepare('INSERT INTO chat_failure025 VALUES(?,?)').run(id,code);
     liveStatus.failed(Object.assign(Error(info.message),{code:stopped&&!timedOut?'CANCELLED':'CHAT_FAILED'}));
     if(stopped)return {stopped:true};
     throw Error(info.message);
    }
    liveStatus.failed(err)
   }
   finally{clearTimeout(deadlineTimer);timing?.finish(phaseResult);activeRoutes.delete(ac);scheduler.finish();refresh()}
   return {composerReturn:!ac.signal.aborted?composerReturn.complete(focusTicket):null};
   };
   if(ticket||studyFile||!supportsAIObservation(req,refs))return execute();
   const result=await aiObservations.capture({projectId:folder,...measuredRoute,model,kind:codex?'codex-subscription':'lmstudio',runId:id,signal:ac.signal},()=>!quitting&&store.db.prepare('select status from runs where id=?').get(id)?.status==='Завершено'&&require('node:util').isDeepStrictEqual(store.epochs(folder),measuredEpochs)&&require('node:util').isDeepStrictEqual(store.runRoute(id),measuredRoute),execute);
   refresh();return result;
  }}));
  bind('send',dispatchDialog);
  bind('steps026',async(e,q)=>{
   const folder=scheduler.project();
   if(!folder||q?.folder!==folder||typeof q.id!=='string')throw Error('Выберите текущий проект.');
   selected(folder);
   if(q.op==='saveAnswer'||q.op==='openAnswerSource'){
    const id=q.id,dialog=q.dialog;
    if(!/^[a-f0-9-]{36}$/.test(id)||typeof dialog!=='string')throw Error('Проверьте диалог.');
    const ref=runEvents(id).find(x=>x.eventType==='chat:source')?.ref;
    const answer=()=>store.db.prepare(`SELECT result FROM runs JOIN run_dialog_bindings ON run=id
     WHERE id=? AND folder=? AND dialog=? AND status='Завершено' AND file=''`).get(id,folder,dialog)?.result;
    const text=answer(),name='answer-'+id+'.md',resource=path.join(folder,name);
    const {effectivePermission}=require('../core/policy.cjs');
    const denied=(tool,resource)=>effectivePermission({tool,resource,projectId:folder,policy:store.policy(folder)})==='deny';
    const fresh=()=>{
     if(!ref?.identity||!text||answer()!==text||store.dialogState(folder).activeDialogId!==dialog||
        ['files_read','files_read_text'].some(t=>denied(t,path.join(ref.rootId,ref.path))))throw Error('Проверьте доступ к источнику.');
     resolveSourceSelection(selected(folder),ref.path,ref);
    };
    if(q.op==='openAnswerSource'){
     try{
      fresh();
      const policy=()=>{
       fresh();const base=store.policy(folder);
       return {...base,rules:[...base.rules,{scope:'resource',project:folder,
        resource:path.join(ref.rootId,ref.path),tool:'files_read_text',decision:'ask'}]};
      };
      const out=await performFiles(e,{operation:'read_text',rootId:ref.rootId,path:ref.path},folder,
       {fresh,policy,before:fresh,started:fresh});
      fresh();
      if(out.ok&&out.revision===ref.revision&&out.sha256===ref.revision)return {text:out.text,revision:ref.revision};
      if(out.code==='APPROVAL_DENIED')return {cancelled:true};
     }catch{}
     return null;
    }
    const policy=()=>{const base=store.policy(folder);return {...base,rules:[...base.rules,
     {scope:'resource',project:folder,resource,tool:'files_write_text',decision:denied('files_create_markdown',resource)||denied('files_write_text',resource)?'deny':'ask'}]}};
    try{
     const out=await performFiles(e,{operation:'write_text',rootId:folder,path:name,text,expectedRevision:null},folder,
      {answer:true,fresh,policy,before:fresh,started:fresh});
     if(out.ok&&out.sha256===require('node:crypto').createHash('sha256').update(text).digest('hex'))return 'Результат сохранён.';
     if(out.code==='APPROVAL_DENIED')return 'Сохранение отменено. Ответ остался в чате.';
     if(out.code==='DESTINATION_EXISTS')return 'Файл уже существует. Замена запрещена.';
    }catch{}
    return 'Сохранение не подтверждено. Проверьте файл и доступ к источнику.';
   }
   if(q.op==='findSources'||q.op==='pinSource'||q.op==='comparisonLine'){
    const project=()=>{
     const p=selected(folder);
     require('./stage4-admission.cjs').requireAdmission(store);
     if(steps.command(folder,{id:q.id,op:'view'}).rev!==q.rev)throw Error('План изменился.');
     return p;
    };
    const host={folder,project,plan:()=>steps.command(folder,{id:q.id,op:'view'}),
     policy:()=>store.policy(folder),currentEpochs:()=>store.epochs(folder),
     files:(req,check=project)=>performFiles(e,req,folder,null,check)};
    return require('../core/plan-sources.cjs')[q.op](q.body,host);
   }
   if(q.op==='cancelExport')return reports.cancel(folder,q,(project,run)=>scheduler.abort(project,run));
   if(q.op==='preview')return reports.preview(folder,q);
   if(q.op==='export'){
    try{return await reports.save(folder,q,(request,report)=>performFiles(e,request,folder,report))}
    finally{refresh()}
   }
   const execute=async p=>{
    let ok=false;
    try{
     if(codexRoute.isCodex(p.route)){
     privacy.guard(folder,{kind:'codex-subscription'});
     if(!codexHost.available())throw Error('Для Codex нужна сборка с подписочным адаптером.');
    }
    const req={folder,dialogId:p.route.dialogId,model:p.route.model,prompt:p.prompt,mode:'result',modelFamily:'builtin',
      ...(p.input.source?{profile026:'research',file:p.input.source.path,source:p.input.source}:{file:''})};
     tickets.set(req,p);
     refresh();
     const response=await dispatchDialog(e,req);
     ok=!response?.stopped;
    }finally{steps.finish(p,ok);refresh()}
    return ok;
   };
   if(q.op==='auto'||q.op==='autoLocal'){
    const confirmLocal=q.op==='autoLocal'?detail=>stageReview(BrowserWindow.fromWebContents(e.sender),
     'Разрешить один подсчёт и передачу статистики локальной модели с проверкой ответа?',detail):undefined;
    return require('./auto026.cjs').advance({folder,id:q.id,rev:q.rev,steps,execute,refresh,confirmLocal,current:()=>{
     selected(folder);
     if(quitting||e.sender.isDestroyed()||e.sender!==main?.webContents)throw Error('Окно закрыто');
     require('./stage4-admission.cjs').requireAdmission(store);
    }});
   }
   if(q.op==='start'&&q.body!==undefined&&(!q.body||Object.keys(q.body).length!==1||typeof q.body.verify!=='boolean'))throw Error('Проверьте параметры запуска.');
   const p=steps.command(folder,q);
   if(q.op==='cancel'&&p.cancelRun)scheduler.abort(folder,p.cancelRun);
   if(!p.hidden&&p.state==='done'){p.exported=reports.history(p);if(p.exported?.state==='unknown')p.goalState='unknown'}
   if(q.op!=='start'){if(q.op!=='view')refresh();return p}
   p.verify=q.body?.verify===true;
   await execute(p);
   if(steps.isSentText(p)&&store.dialogState(folder).activeDialogId!==p.route.dialogId)return {id:p.id,background:true};
   return steps.command(folder,{id:q.id,op:'view'});
  });
 });
}