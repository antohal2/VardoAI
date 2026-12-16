const {BrowserWindow,ipcMain,Menu}=require('electron');
const path=require('node:path');const {pathToFileURL}=require('node:url');
const operations={
 "modules": {
  "installLocal": 0,
  "installGitHub": 1,
  "moduleSettings": 1,
  "moduleModelActivate": 1,
  "moduleModelRevoke": 1,
  "openModuleUI": 1,
  "disableModuleUI": 1,
  "disableInstalledModule": 1
 },
 "skills": {
  "skillsImport": 0,
  "skillsActivate": 1,
  "skillsRevoke": 1,
  "skillsRead": 2,
  "skillsScript": 1,
  "skillDiagnosticRule": 1
 },
 "mcp": {
  "mcpConnect": 1,
  "mcpRevoke": 1,
  "mcpCall": 1,
  "mcpCredentialImport": 1,
  "mcpCredentialRevoke": 1,
  "mcpOAuthAuthorize": 1
 },
 "security": {
  "setMode": 1,
  "setPolicy": 1,
  "removePolicy": 1,
  "addRoot": 0,
  "addSource": 1,
  "restoreSource": 1,
  "revokeSource": 1,
  "revokeRoot": 1
 },
 "terminal": {
  "terminal": 1
 }
};
exports.managed=key=>Object.values(operations).some(group=>Object.hasOwn(group,key));
exports.install=({store,globalCatalog,registry,updates,installCatalog,main,panel,bind,stop,personal,handlers,generation,extra,quick,recoveryOptions,appearance,refresh,quitting})=>{
 let win,owner,session,recovery,login;
 async function signIn(e){
  const gate=()=>{registry.guard('codex');require('./stage4-admission.cjs').requireAdmission(store);if(personal.state().busy||!accepts(e))throw Error('Вход недоступен')};
  gate();if(login)throw Error('Вход уже начат');
  const attempt=login={};
  try{
   const {response}=await require('electron').dialog.showMessageBox(win,{message:'Войти через ChatGPT?',detail:'Codex проверит отдельный профиль и при необходимости откроет системный браузер. Учётные данные сохранит Codex в Связке ключей macOS.',buttons:['Отмена','Продолжить'],defaultId:0,cancelId:0});
   if(response!==1||attempt.cancelled||!accepts(e))return 'Вход отменён';
   gate();const cwd=path.join(process.resourcesPath,'vardo-codex');
   const code=await new Promise(resolve=>{
    const child=require('node:child_process').spawn(path.join(cwd,'vardo-codex'),['browser-login'],{cwd,env:{PATH:'/usr/bin:/bin'},stdio:['pipe','ignore','ignore']});
    attempt.pipe=child.stdin;child.stdin.on('error',()=>{});child.once('error',()=>resolve(2));child.once('close',resolve);
    child.stdin.write('confirmed-chatgpt\n');
   });
   if(code===3||attempt.cancelled)return 'Ожидание остановлено. Проверьте состояние подключения.';
   if(code!==0)throw Error('Не удалось войти. Проверьте доступ к Связке ключей и повторите.');
   registry.invalidate('codex');return 'Вход подтверждён. Нажмите «Проверить» для выбора модели.';
  }finally{login=null}
 }
 function cancelLogin(){if(login){login.cancelled=true;login.pipe?.end()}}
 const methods={settings:['quickAccessSet','quickAccessCancel','quickAccessConfirm'],resources:['queueLimit'],provider:['connectionsHub'],privacy:['privacy'],secrets:['secrets'],security:['securityPause'],memory:['memoryHub'],improve:['improve'],modules:['extensionsInspect'],skills:['extensionsInspect'],mcp:['extensionsInspect'],terminal:[],journal:[],recovery:['recovery','recoveryRoute']};
 const accepts=e=>!!win&&!quitting()&&e.sender===win.webContents&&e.senderFrame===e.sender.mainFrame&&e.senderFrame?.url===page;
 const invalidate=()=>{
  const old=session;session=null;recovery?.invalidate();
  if(old?.running)try{stop(old.folder,old.running)}catch{/* already settled */}
 };
 async function snapshot(e,id){
  invalidate();const ticket=session={id,epoch:generation(),token:require('node:crypto').randomUUID()};
  const state=await handlers.get('state')(e);
  if(!accepts(e)||session!==ticket||ticket.epoch!==generation())throw Error('STALE_SETTINGS');
  ticket.folder=state.folder;
  const s={...state,...extra(state)},result={};
  const fields={security:['securityGate','securitySources','policy','project'],resources:['queue'],terminal:['terminalModule'],settings:['quickAccess'],provider:['connectionsHub','codexStatus'],memory:['project'],secrets:['secrets','mcp']};
  const keys=['modules','skills','mcp'].includes(id)?['modules','skills','mcp','moduleModel','moduleUI','policy','project']:fields[id]||[];
  for(const key of ['folder','artifactEpochs',...keys])result[key]=s[key];
  result.dialogState={activeDialogId:s.dialogState?.activeDialogId};
  if(id==='journal')result.events=s.runs.map(({status,created})=>({status,created}));
  return {token:ticket.token,state:result};
 }
 const page=pathToFileURL(path.join(__dirname,'settings020.html')).href;
 const starts=['new','last','overview'];
 const start=()=>starts[store.db.prepare("select value from preferences where key='ui.start'").get()?.value]||'new';
 const read=()=>({start:start(),quickAccess:quick(),...appearance.appearance()});
 function open(parent=main){
  if(quitting())return;
  if(win){win.show();win.focus();return}
  owner=parent;
  win=new BrowserWindow({width:680,height:510,minWidth:490,minHeight:380,show:false,title:'Настройки',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,preload:path.join(__dirname,'preferences-preload.cjs')}});
  win.webContents.on('before-input-event',(event,k)=>{
   if(k.type==='keyDown'&&k.meta&&!k.shift&&!k.control&&!k.alt&&!k.isComposing&&k.code==='KeyW'){
    event.preventDefault();
    if(!k.isAutoRepeat)win?.webContents.send('prefs020:close');
   }
  });
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
  win.once('ready-to-show',()=>win?.show());win.webContents.on('did-start-loading',invalidate);win.on('closed',()=>{cancelLogin();invalidate();win=null;if(!quitting()&&!owner.isDestroyed()){owner.focus();owner.webContents.send('v:restore020')}});win.loadURL(page);
 }
 bind('open020',(e,...args)=>{if(args.length&&(args.length!==1||args[0]!=='models'))throw Error('INVALID_INPUT');
  open(BrowserWindow.fromWebContents(e.sender));
  if(args.length&&win){
   const target=win.webContents,show=()=>target.send('prefs020:models');
   if(target.isLoading())target.once('did-finish-load',show);else show();
  }});
 bind('start020',(_, ...args)=>{if(args.length)throw Error('INVALID_INPUT');return start()});
 function navigate(route){main.show();main.focus();main.webContents.send('v:navigate020',route)}
 ipcMain.handle('prefs020',async(e,...args)=>{
  if(quitting()||!win||e.sender!==win.webContents||!e.senderFrame||e.senderFrame!==win.webContents.mainFrame||e.senderFrame.url!==page||args.length!==2)throw Error('INVALID_SETTINGS_SENDER');
  const [action,value]=args;
  if(action==='read'&&value===null)return read();
  if(action==='updates'&&value==='manual'){
   const s=await updates.request('state');
   if(!s.restriction||!s.available||s.busy)return s;
   const answer=await require('electron').dialog.showMessageBox(win,{
    message:'Скачать VardoAI '+s.available+' в «Загрузки»?',
    detail:s.signed?'Подпись выпуска проверена. После проверки SHA-256 откроется Finder. Установка вручную.':'После проверки SHA-256 файл появится в Finder. Подпись издателя не подтверждена. Автоматическая установка отключена.',
    buttons:['Отмена','Скачать DMG'],defaultId:0,cancelId:0});
   if(answer.response!==1||!accepts(e))return updates.request('state');
   return updates.request('manual',s.manualId);
  }
  if(action==='updates'&&['componentRollback','componentClear','imageAuto'].includes(value)){
   const s=await updates.request('state');
   if(s.busy||!s.signed)return s;
   if(value==='imageAuto'&&s.imageAuto)return updates.request(value);
   if(value!=='imageAuto'&&s.components.previous===null)return s;
   const message={componentRollback:'Восстановить компоненты и приостановить их автообновление?',componentClear:'Удалить резервную копию компонентов?',imageAuto:'Автоматически сохранять проверенные DMG в «Загрузки»? Установка останется ручной.'}[value];
   const answer=await require('electron').dialog.showMessageBox(win,{message,buttons:['Отмена','Продолжить'],defaultId:0,cancelId:0});
   if(answer.response!==1||!accepts(e))return updates.request('state');
   return updates.request(value,s.components.current);
  }
  if(action==='updates'&&['componentAuto','componentCheck','releases','state','check','fetch','install','cancel','later','auto','preview','download'].includes(value)){
   if(value==='install'){
    const answer=await require('electron').dialog.showMessageBox(win,{message:'Установить обновление и перезапустить VardoAI?',buttons:['Отмена','Установить'],defaultId:0,cancelId:0});
    if(answer.response!==1||!accepts(e))return updates.request('state');
   }
   return updates.request(value);
  }
  if(action==='importSkill023'&&value===null){
   const {dialog}=require('electron');
   const pick=await dialog.showOpenDialog(win,{title:'Импорт текста SKILL.md',properties:['openFile'],filters:[{name:'SKILL.md',extensions:['md']}]});
   if(pick.canceled||!accepts(e))return;
   const {name,content}=await globalCatalog.readSkill(pick.filePaths[0]);
   if(!accepts(e))return;
   const answer=await dialog.showMessageBox(win,{type:'warning',message:'Сохранить отключённый навык «'+name+'»?',detail:'Проверьте текст на секреты. Только этот текст, без скриптов и соседних файлов. Включение отдельно для каждого контекста.\n\n'+content,buttons:['Отмена','Импортировать'],defaultId:0,cancelId:0});
   if(answer.response===1&&accepts(e)){globalCatalog.install('skill',name,content);refresh()}
   return;
  }
  if(action==='installCatalog'&&value===null)return installCatalog(e);
  if(action==='discoverMcp'&&typeof value==='string'){
   const owner=e.sender,frame=e.senderFrame;
   return globalCatalog.discover(value,async url=>{
    const answer=await require('electron').dialog.showMessageBox(win,{message:'Запросить список инструментов MCP?',detail:url+'\nТолько подключение и список. Текст чата не отправляется. Инструменты не запускаются.',buttons:['Отмена','Запросить'],defaultId:0,cancelId:0});
    return answer.response===1;
   },()=>!quitting()&&win?.webContents===owner&&!owner.isDestroyed()&&owner.mainFrame===frame&&frame.url===page);
  }
  if(action==='chooseMcp'&&value&&Object.keys(value).sort().join()==='name,token'){
   globalCatalog.chooseMcp(value.token,value.name);refresh();return;
  }
  if(action==='providers026')return registry.request(value);
  if(action==='catalog'){
   if(value===null)return globalCatalog.list('');
   const keys=Object.keys(value).sort().join(),{id,enabled,scope,kind,name,content}=value;
   if(keys==='enabled,id,scope'&&(scope===''||scope===null&&!personal.connections().some(c=>c.id===id)))globalCatalog.set(scope,id,enabled);
   else if(keys==='content,kind,name'&&kind==='skill')globalCatalog.install(kind,name,content);
   else if(keys==='id')globalCatalog.remove(id);
   else throw Error('Неверная операция каталога');
   refresh();return;
  }
  if(action==='theme')return appearance.setTheme(value);
  if(action==='start'&&starts.includes(value)){
   store.db.prepare("insert or replace into preferences values ('ui.start',?)").run(starts.indexOf(value));return start();
  }
  if(action==='connections'&&value===null){const {connections,defaultId}=personal.state();return {connections,defaultId}}
  if(action==='signIn'&&value===null)return signIn(e);
  if(action==='cancelLogin'&&value===null)return cancelLogin();
  if(action==='personal'&&['connect','default','models'].includes(value?.action)){
   const result=await personal.request(value);refresh();return result;
  }
  if(action==='route'&&['settings','provider','mcp','modules','skills','terminal','privacy','memory','security','secrets','journal','resources','improve','recovery'].includes(value)){
   return snapshot(e,value);
  }
  if(action==='leave'&&value===null){globalCatalog.forgetMcp();cancelLogin();invalidate();return}
  if(action==='manage'&&session?.folder&&session.epoch===generation()&&value?.token===session.token&&Object.keys(value).sort().join()==='args,key,token'){
   const ticket=session,{key,args}=value,group=operations[ticket.id];
   if(typeof key!=='string'||!Array.isArray(args)||!group)throw Error('INVALID_CONTROL');
   if(key==='stop'&&!args.length&&ticket.running)return stop(ticket.folder,ticket.running);
   if(!Object.hasOwn(group,key)||group[key]!==args.length||ticket.pending)throw Error('INVALID_CONTROL');
   const params=ticket.id==='security'?[ticket.folder,...args]:args;
   ticket.pending=true;ticket.event=e;
   try{
    const result=await handlers.get(key)(e,...params);
    if(!accepts(e)||session!==ticket||ticket.folder!==store.state().folder)throw Error('STALE_SETTINGS');
    return result;
   }finally{ticket.pending=false;ticket.running=null;ticket.event=null}
  }
  if(action==='control'&&session&&session.epoch===generation()&&value?.token===session.token&&Object.keys(value).sort().join()==='args,key,token'&&methods[session.id].includes(value.key)&&Array.isArray(value.args)&&value.args.length===1){
   const {key,args}=value,ticket=session;
   if(key==='recoveryRoute'){
    if(typeof args[0]!=='boolean')throw Error('INVALID_ROUTE');
    recovery?.invalidate();ticket.active=args[0];return;
   }
   if(key==='recovery'){
    const {createRecoveryHost}=await import('./stage4-recovery-host.mjs');
    const scope=()=>{if(!accepts(e)||ticket!==session||!ticket.active||ticket.epoch!==generation())throw Error('STALE_SCOPE');return ticket.token};
    scope();recovery??=createRecoveryHost({store,directory:recoveryOptions.directory,scope:()=>{
     if(!session?.active||!win||quitting()||session.epoch!==generation())throw Error('STALE_SCOPE');return session.token;
    },confirm:r=>recoveryOptions.review(win,'Резервная копия и восстановление','Незашифрованная локальная БД всех проектов и прав, без Keychain. Восстановление меняет лимит истории с обратной копией.\n'+JSON.stringify(r))});
    const out=await recovery.handle(args[0]);if(out.status==='applied')refresh();return out;
   }
   return handlers.get(key)(e,...args);
  }
  throw Error('INVALID_SETTINGS_REQUEST');
 });
 Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'VardoAI',submenu:[{role:'about'},{label:'Проверить обновления…',click:()=>{open();void updates.request('check');if(!win.webContents.isLoading())win.webContents.send('prefs020:updates')}},{label:'Настройки…',accelerator:'CmdOrCtrl+,',click:()=>open(BrowserWindow.getFocusedWindow()===panel?panel:main)},{type:'separator'},{role:'hide'},{role:'quit'}]},
 {role:'editMenu'},{role:'viewMenu'},{label:'Библиотека',submenu:[{label:'Документы',click:()=>navigate('docs')},{label:'Знания',click:()=>navigate('knowledge')}]},{role:'windowMenu'}]));
 return Object.assign(a=>win?.webContents.send('prefs020:appearance',a),{accepts,track(e,id){if(accepts(e)&&session?.event===e)session.running=id},reconcile(){if(session&&session.epoch!==generation()&&(!session.pending||session.folder!==store.state().folder)){invalidate();win?.webContents.send('prefs020:stale')}}});
};
