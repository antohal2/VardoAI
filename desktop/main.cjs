const {app,BrowserWindow,dialog,ipcMain,Menu,Tray,nativeImage,globalShortcut,protocol}=require('electron');
protocol.registerSchemesAsPrivileged([{scheme:'vardo-module',privileges:{standard:true,secure:true,supportFetchAPI:true}}]);
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');const {Store}=require('./store.cjs');
const secrets=require('./secrets.cjs').initializeSecretService(require('electron').safeStorage);
const page=pathToFileURL(path.join(__dirname,'index.html')).href;
let store,main,panel,tray,textModule,terminalModule,mcp,moduleInstaller,moduleUI,moduleInstalling=false,active=null,models=[],shortcut=false,quitting=false,shutdownComplete=false;
function win(compact){const w=new BrowserWindow({title:compact?'VardoAI · Быстрая панель':'VardoAI',width:compact?540:1000,height:compact?650:820,show:false,alwaysOnTop:compact,webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}});w.webContents.setWindowOpenHandler(()=>({action:'deny'}));w.webContents.on('will-navigate',e=>e.preventDefault());w.on('close',e=>{if(!quitting){e.preventDefault();w.hide()}});w.loadURL(page+(compact?'#panel':''));return w}
function show(w){w.show();w.focus()}
function refresh(){moduleUI?.reconcileProject(store?.state().folder);for(const w of [main,panel])if(w&&!w.isDestroyed())w.webContents.send('v:changed')}
function bind(k,f){ipcMain.handle('v:'+k,(e,...a)=>{if(quitting||![main?.webContents,panel?.webContents].includes(e.sender)||!e.senderFrame||e.senderFrame!==e.sender.mainFrame||e.senderFrame.url.split('#')[0]!==page)throw Error('Недоверенный источник');return f(e,...a)})}
function selected(project){if(typeof project!=='string'||store.state().folder!==project)throw Error('Проект изменился');return store.project(project)}
function idle(){if(active)throw Error('Дождитесь завершения поручения')}
app.on('before-quit',e=>{if(shutdownComplete)return;e.preventDefault();if(quitting)return;quitting=true;active?.ac.abort();Promise.resolve(active?.done).then(()=>Promise.all([textModule?.shutdown(),terminalModule?.shutdown(),moduleUI?.shutdown(),mcp?.close()])).catch(console.error).finally(()=>{shutdownComplete=true;app.quit()})});app.on('will-quit',()=>globalShortcut.unregisterAll());
if(!app.requestSingleInstanceLock()){app.quit()}else{
 app.on('second-instance',()=>main&&show(main));
 app.whenReady().then(async()=>{
  const {createTextModuleService}=await import('./text-module.mjs');textModule=createTextModuleService({packaged:app.isPackaged,resourcesPath:process.resourcesPath,appPath:app.getAppPath()});
  const {createTerminalModuleService}=await import('./terminal-module.mjs');terminalModule=createTerminalModuleService({packaged:app.isPackaged,resourcesPath:process.resourcesPath,appPath:app.getAppPath()});
  textModule.ready().then(refresh,error=>{console.error('Text module startup:',error.code??error.message);refresh()});
  const {ModuleInstaller}=await import('../sdk/install.mjs');moduleInstaller=await ModuleInstaller.open(path.join(app.getPath('userData'),'managed-modules'));
  store=new Store(path.join(app.getPath('userData'),'vardo.sqlite'));main=win(false);panel=win(true);main.once('ready-to-show',()=>show(main));
  tray=new Tray(nativeImage.createEmpty());tray.setTitle('VA');tray.setToolTip('VardoAI');tray.setContextMenu(Menu.buildFromTemplate([{label:'Быстрая панель',click:()=>show(panel)},{label:'Основное окно',click:()=>show(main)},{role:'quit',label:'Завершить VardoAI'}]));
  shortcut=globalShortcut.register('CommandOrControl+Shift+Space',()=>show(panel));app.on('activate',()=>show(main));
  bind('panel',()=>show(panel));bind('main',()=>show(main));
  const {createModuleUIService}=await import('./module-ui.mjs');
  moduleUI=createModuleUIService({installer:moduleInstaller,currentProject:()=>quitting?null:store.state().folder,changed:refresh,invoke:async({entry,tool,args,current})=>{
   idle();selected(entry.projectId);if(!current())throw Error('STALE_UI');
   const id=store.begin('Module UI · '+tool,entry.id,'supplied JSON'),ac=new AbortController();active={id,ac};const abort=()=>ac.abort();entry.ac.signal.addEventListener('abort',abort,{once:true});refresh();
   try{
    const {createCoreUIBroker}=await import('../core/module-ui-broker.mjs');
    const snapshot={runId:id,projectId:entry.projectId,...store.epochs(entry.projectId)};
    const broker=createCoreUIBroker({worker:entry.worker,installationId:entry.lease.installationId,snapshot,current:()=>({active:active?.id===id&&!quitting&&current(),...store.epochs(entry.projectId)}),policy:()=>store.policy(entry.projectId),signal:ac.signal,journal:m=>store.record(id,'sdk-ui:'+(m.kind??'Receipt'),JSON.stringify(m)),approve:async preview=>{
     store.update(id,'Ожидает подтверждения',tool);refresh();const answer=await dialog.showMessageBox(main,{type:'question',title:'Разрешение Module UI',message:'Вызов инструмента из экрана модуля',detail:JSON.stringify(preview,null,2)+'\n\nТолько переданный JSON; декларации не ограничивают ambient OS-права доверенного worker.',buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});return answer.response===1&&!ac.signal.aborted;
    }});
    const result=await broker.invoke(tool,args);store.update(id,'Завершено',JSON.stringify(result.output));return result;
   }catch(error){store.update(id,['POLICY_DENIED','APPROVAL_DENIED'].includes(error.code)?'Отклонено':['CANCELLED','STALE_SCOPE'].includes(error.code)?'Остановлено':'Ошибка',error.code??'MODULE_FAILED');throw error;}
   finally{entry.ac.signal.removeEventListener('abort',abort);active=null;refresh();}
  }});
  bind('openModuleUI',(e,...args)=>{idle();if(args.length!==1)throw Error('INVALID_UI_REQUEST');return moduleUI.open(args[0],BrowserWindow.fromWebContents(e.sender));});
  bind('disableModuleUI',(_,...args)=>{if(args.length!==1)throw Error('INVALID_UI_REQUEST');return moduleUI.disable(args[0]);});
  const {MCPService}=await import('../core/mcp.mjs');
  mcp=new MCPService({current:project=>({active:!quitting&&store.state().folder===project,...store.epochs(project)}),policy:project=>store.policy(project),journal:m=>store.record(m.runId,'mcp:'+m.kind,JSON.stringify(m)),trust:async preview=>{
   const answer=await dialog.showMessageBox(main,{type:'warning',title:'Доверие MCP',message:'Доверять точному MCP-процессу / loopback endpoint на этот запуск приложения?',detail:JSON.stringify(preview,null,2)+'\n\nТолько auth:none. Не вводите секреты в JSON/argv/URL. stdio получает фиксированный env, но исполняемый код имеет ambient-права пользователя, НЕ OS sandbox. Доверие разрешает запуск сервера и discovery, но не вызовы инструментов. Ревизия протокола закреплена; remote HTTPS/OAuth пока не поддерживаются.',buttons:['Отклонить','Доверять соединению'],defaultId:0,cancelId:0,signal:active?.ac.signal});return answer.response===1&&!quitting;
  },approve:async preview=>{
   store.update(preview.action.runId,'Ожидает подтверждения',preview.action.tool);refresh();const answer=await dialog.showMessageBox(main,{type:'warning',title:'Разрешение MCP',message:'Разрешить точный внешний вызов один раз?',detail:JSON.stringify(preview,null,2)+'\n\nАннотации сервера не являются правами. Результат — недоверенные данные. Отмена/ошибка не гарантируют откат внешних эффектов. Повторов автоматически нет.',buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:active?.ac.signal});return answer.response===1&&!quitting;
  }});
  async function mcpOperation(kind,request){
   idle();const folder=store.state().folder;selected(folder);const id=store.begin('MCP · '+kind,'MCP bounded client','synthetic / explicit connection'),ac=new AbortController();let finish;active={id,ac,done:new Promise(r=>finish=r)};refresh();
   try{const result=kind==='connect'?await mcp.connect(folder,request,{signal:ac.signal}):await mcp.invoke(folder,request,{runId:id,signal:ac.signal});store.update(id,result.isError?'Ошибка инструмента':'Завершено',JSON.stringify(result));return {ok:true,result};}
   catch(error){store.update(id,error.code==='EFFECT_UNKNOWN'?'Нужна проверка результата':['CANCELLED','STALE_SCOPE'].includes(error.code)?'Остановлено':['POLICY_DENIED','APPROVAL_DENIED','HOST_TRUST_DENIED'].includes(error.code)?'Отклонено':'Ошибка',error.code??'MCP_FAILED');return {ok:false,code:error.code??'MCP_FAILED'};}
   finally{active=null;finish();refresh()}
  }
  bind('mcpConnect',(_, ...requests)=>{if(requests.length!==1)throw Error('INVALID_INPUT');return mcpOperation('connect',requests[0])});
  bind('mcpCall',(_, ...requests)=>{if(requests.length!==1)throw Error('INVALID_INPUT');return mcpOperation('call',requests[0])});
  bind('mcpRevoke',(_, ...requests)=>{if(requests.length!==1||typeof requests[0]!=='string')throw Error('INVALID_INPUT');const project=store.state().folder;selected(project);mcp.revoke(project,requests[0]);refresh();return {ok:true}});
  bind('state',async()=>{const state=store.state();return {...state,mcp:mcp.list(state.folder),modules:await moduleInstaller.list(),moduleUI:moduleUI.status(),moduleInstalling,project:state.folder?store.project(state.folder):null,policy:state.folder?store.policy(state.folder):null,busy:!!active,shortcut,secrets:secrets.status(),textModule:textModule.status(),terminalModule:terminalModule.status()}});
  // Installer authority stays in the trusted host. Renderer cannot supply trust,
  // review IDs, filesystem destinations or activation flags.
  async function installModule(e,load){
   if(moduleInstalling)throw Error('Установка уже выполняется');moduleInstalling=true;refresh();let review;
   try{
    review=await load();if(!review)return {cancelled:true};if(quitting)throw Error('Приложение завершается');
    const detail='Источник (данные пакета не являются разрешениями):\n'+JSON.stringify(review.origin)+'\n\n'+JSON.stringify({name:review.manifest.name,id:review.manifest.id,version:review.manifest.version,ui:review.manifest.ui??null,tools:review.manifest.tools.map(t=>({name:t.name,effect:t.effect,capabilities:t.capabilities}))},null,2)+'\n\nSHA-256 пакета: '+review.revision+'\nSHA-256 manifest: '+review.manifestHash+'\nРазмер: '+review.bytes+' bytes; записей: '+review.entries+'\n\nHash не подтверждает добросовестность автора. Worker — доверенный исполняемый код с правами текущего пользователя, не OS sandbox. Установщик не запускает код, hooks, сборку или установку зависимостей. Пакет останется installed_disabled: это не выдаёт прав инструментам и не запускает worker. Отдельный optional экран запускается только по отдельному native-подтверждению для выбранного проекта.';
    const answer=await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender),{type:'warning',title:'Проверка модуля VardoAI',message:'Доверять выбранным байтам и установить отключённый пакет?',detail,buttons:['Отмена','Доверять и установить отключённым'],defaultId:0,cancelId:0});
    if(answer.response!==1||quitting){await moduleInstaller.discard(review.reviewId);review=null;return {cancelled:true};}
    const result=await moduleInstaller.commit({reviewId:review.reviewId,revision:review.revision,trust:true});review=null;return result;
   }finally{if(review)await moduleInstaller.discard(review.reviewId).catch(()=>{});moduleInstalling=false;refresh();}
  }
  bind('installLocal',(e,...args)=>{if(args.length)throw Error('Путь выбирается только системным диалогом');return installModule(e,async()=>{const r=await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender),{properties:['openDirectory']});return r.canceled?null:moduleInstaller.stageLocal(r.filePaths[0]);});});
  bind('installGitHub',(e,request)=>installModule(e,()=>moduleInstaller.stageGitHub(request)));
  bind('choose',async e=>{idle();const r=await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender),{properties:['openDirectory']});idle();if(!r.canceled){store.createProject(fs.realpathSync(r.filePaths[0]));refresh()}});
  bind('select',(_,folder)=>{idle();store.requireProject(folder);store.select(folder);refresh()});
  bind('addRoot',async(e,project)=>{idle();selected(project);const r=await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender),{properties:['openDirectory']});idle();selected(project);if(!r.canceled){store.addRoot(project,fs.realpathSync(r.filePaths[0]));refresh()}});
  bind('addSource',(_,project,req)=>{idle();selected(project);if(!req||Object.keys(req).sort().join()!=='file,root')throw Error('Неверный источник');store.addSource(project,req.root,req.file);refresh()});
  bind('restoreSource',(_,project,id)=>{idle();selected(project);store.restoreSource(project,id);refresh()});
  bind('revokeSource',(_,project,id)=>{selected(project);if(typeof id!=='string')throw Error('Неверный источник');store.revokeSource(project,id);active?.ac.abort();refresh()});
  bind('revokeRoot',(_,project,folder)=>{selected(project);if(typeof folder!=='string')throw Error('Неверная папка');store.revokeRoot(project,folder);active?.ac.abort();refresh()});
  bind('connection',(_,project,model)=>{idle();selected(project);if(!models.includes(model))throw Error('Выберите доступную модель LM Studio');store.setConnection(project,model);refresh()});
  async function confirmPolicy(e,project,detail,apply){
   selected(project);const before=JSON.stringify(store.epochs(project));
   const answer=await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender),{type:'warning',title:'Права VardoAI',message:'Изменить сохраняемые права?',detail:detail+'\n\nЗапрет всегда сильнее разрешения. Правила не расширяют список разрешённых папок и источников.',buttons:['Отмена','Сохранить правило'],defaultId:0,cancelId:0});
   selected(project);if(JSON.stringify(store.epochs(project))!==before)throw Error('Права изменились; повторите настройку');if(answer.response!==1)return false;
   apply();active?.ac.abort();refresh();return true;
  }
  bind('setPolicy',async(e,project,rule)=>{selected(project);require('../core/policy.cjs').validateRule(rule);if(rule.project!==null&&rule.project!==project)throw Error('Policy project mismatch');return confirmPolicy(e,project,JSON.stringify(rule,null,2),()=>store.setPolicy(project,rule))});
  bind('removePolicy',async(e,project,id)=>{selected(project);const rule=store.policy(project).rules.find(r=>r.id===id);if(!rule)throw Error('Unknown policy');return confirmPolicy(e,project,'Удалить правило: '+JSON.stringify(rule),()=>store.removePolicy(project,id))});
  bind('setMode',async(e,project,mode)=>{selected(project);if(!require('../core/policy.cjs').modes.includes(mode))throw Error('Invalid autonomy mode');return confirmPolicy(e,project,'Режим: '+mode,()=>store.setMode(project,mode))});
  bind('text',async(e,request)=>{
   idle();const {folder}=store.state();if(!folder)throw Error('Выберите проект');selected(folder);
   // Only supplied text. Origin/project/run/approval fields are not accepted.
   if(!request||typeof request!=='object'||Object.keys(request).join()!=='text'||typeof request.text!=='string'||request.text.length>100000)return {ok:false,code:'INVALID_INPUT'};
   const args=Object.freeze({text:request.text}),id=store.begin('Text · statistics','Text SDK v1','supplied text'),ac=new AbortController();active={id,ac};refresh();
   try{
    const snapshot={runId:id,projectId:folder,...store.epochs(folder)};
    const {createCoreModuleBroker}=await import('../core/module-broker.mjs'),worker=await textModule.ready();
    const broker=createCoreModuleBroker({worker,installationId:textModule.installationId,snapshot,current:()=>({active:active?.id===id&&!quitting&&store.state().folder===folder,...store.epochs(folder)}),policy:()=>store.policy(folder),signal:ac.signal,journal:m=>store.record(id,'sdk:'+(m.kind??'Receipt'),JSON.stringify(m)),approve:async preview=>{
     store.update(id,'Ожидает подтверждения',preview.resource);refresh();const answer=await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender),{type:'question',title:'Разрешение Text',message:preview.tool+' · '+preview.resource,detail:preview.summary+'\nAction digest: '+preview.actionDigest+'\n\n'+preview.text,buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});return answer.response===1&&!ac.signal.aborted;
    }});
    const result=await broker.invoke(args);store.update(id,'Завершено',JSON.stringify(result.output));return {ok:true,...result};
   }catch(error){store.update(id,['CANCELLED','STALE_SCOPE'].includes(error.code)?'Остановлено':['POLICY_DENIED','APPROVAL_DENIED'].includes(error.code)?'Отклонено':'Ошибка',[error.code,error.message].join(' · '));return {ok:false,code:error.code??'MODULE_FAILED'};}
   finally{active=null;refresh()}
  });
  bind('terminal',async(e,...requests)=>{
   idle();const {folder}=store.state();if(!folder)throw Error('Выберите проект');selected(folder);
   const {validateCommand}=await import('../modules/terminal/contract.mjs');let args;
   try{if(requests.length!==1)throw Error('INVALID_INPUT');args=validateCommand(requests[0])}catch(error){return {ok:false,code:error.code??'INVALID_INPUT'}}
   idle();selected(folder);const id=store.begin('Terminal · '+args.executable,'Terminal SDK v1',args.cwd),ac=new AbortController();let finish;
   active={id,ac,done:new Promise(r=>finish=r)};refresh();
   try{
    const {createTerminalBroker}=await import('../core/terminal.mjs'),worker=await terminalModule.ready();
    const snapshot={runId:id,projectId:folder,...store.epochs(folder)};
    const broker=createTerminalBroker({worker,installationId:terminalModule.installationId,snapshot,current:()=>({active:active?.id===id&&!quitting&&store.state().folder===folder,...store.epochs(folder)}),projectContext:()=>store.project(folder),policy:()=>store.policy(folder),signal:ac.signal,journal:m=>store.record(id,'terminal:'+(m.kind??'Receipt'),JSON.stringify(m)),approve:async preview=>{
     store.update(id,'Ожидает подтверждения',args.executable);refresh();const answer=await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender),{type:'warning',title:'Разрешение Terminal',message:'Выполнить точную локальную команду один раз?',detail:JSON.stringify(preview,null,2)+'\n\nstdin закрыт; shell:false; env не наследуется. Это доверенный исполняемый код с правами пользователя, НЕ OS sandbox. cwd не ограничивает доступ. Команда и её argv могут читать/менять файлы или сеть. Не вводите секреты. Остановка охватывает только управляемую группу; detached/setsid процессы могут выйти из неё. Уже совершённые эффекты не откатываются.',buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});return answer.response===1&&!ac.signal.aborted;
    }});
    const result=await broker.invoke(args),o=result.output;store.update(id,o.reason==='timed_out'?'Таймаут':o.exitCode===0&&!o.spawnError&&o.groupGone?'Завершено':'Ошибка',JSON.stringify(o));return {ok:true,...result};
   }catch(error){store.update(id,error.code==='EFFECT_UNKNOWN'?'Нужна проверка результата':['CANCELLED','STALE_SCOPE'].includes(error.code)?'Остановлено':['POLICY_DENIED','APPROVAL_DENIED'].includes(error.code)?'Отклонено':'Ошибка',JSON.stringify({code:error.code,observation:error.observation}));return {ok:false,code:error.code??'TERMINAL_FAILED',...(error.observation?{observation:error.observation}:{})};}
   finally{active=null;finish();refresh()}
  });
  const filesCursors=new Map();
  bind('files',async(e,request)=>{
   idle();const {folder}=store.state();if(!folder)throw Error('Выберите проект');selected(folder);
   const {makeRun,validateFilesRequest}=await import('../core/contracts.mjs');try{validateFilesRequest(request)}catch(error){return {ok:false,code:error.code??'INVALID_INPUT',message:error.message}}idle();selected(folder);
   const {createToolBroker}=await import('../core/broker.mjs'),{createFilesService}=await import('../core/files.mjs');idle();selected(folder);
   const id=store.begin('Files · '+request.operation,'Files v1',request.path??request.query??''),ac=new AbortController();active={id,ac};refresh();
   try{
    const snapshot=makeRun({runId:id,projectId:folder,model:'Files v1',connectionId:'files',...store.epochs(folder)});store.record(id,'v1:Run',JSON.stringify(snapshot));
    const broker=createToolBroker({snapshot,currentEpochs:()=>store.epochs(folder),policy:()=>store.policy(folder),signal:ac.signal,journal:m=>store.record(id,'v1:'+m.kind,JSON.stringify(m)),approve:async preview=>{
     store.update(id,'Ожидает подтверждения',preview.resource);refresh();const answer=await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender),{type:'question',title:'Разрешение Files',message:preview.tool+' · '+preview.resource,detail:(preview.summary??preview.purpose??'')+'\nAction digest: '+preview.actionDigest+'\n\n'+(preview.text??''),buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});return answer.response===1&&!ac.signal.aborted;
    }});
    const service=createFilesService({broker,projectId:folder,projectContext:()=>store.project(folder),currentEpochs:()=>store.epochs(folder),signal:ac.signal,cursors:filesCursors});
    const result=await service.execute(request);store.update(id,'Завершено',result.path??JSON.stringify({count:result.items?.length,completeness:result.completeness}));return {ok:true,...result,capabilities:service.capabilities};
   }catch(error){store.update(id,error.code==='WRITE_UNKNOWN'?'Нужна проверка результата':error.code==='CANCELLED'?'Остановлено':error.code==='APPROVAL_DENIED'?'Отклонено':'Ошибка',[error.code,error.message,error.path].filter(Boolean).join(' · '));return {ok:false,code:error.code??'FILES_FAILED',message:error.message,...(error.path?{path:error.path}:{}),...(error.currentRevision?{currentRevision:error.currentRevision}:{})};}
   finally{active=null;refresh()}
  });
  bind('models',async()=>{const {listModels}=await import('../core/lmstudio.mjs');models=(await listModels()).filter(x=>! /embedding/i.test(x));return models});
  bind('cancel',()=>{if(active){active.ac.abort();store.update(active.id,'Останавливается');refresh()}});
  bind('send',async(e,req)=>{
   const {folder}=store.state();
   if(active||!folder||!req||req.folder!==folder||Object.keys(req).some(k=>!['file','folder','model','prompt','mode','destination'].includes(k))||(req.mode!==undefined&&!['result','proposal'].includes(req.mode))||(req.destination!==undefined&&(typeof req.destination!=='string'||req.destination.length>240))||!models.includes(req.model)||typeof req.prompt!=='string'||!req.prompt.trim()||req.prompt.length>16000||typeof req.file!=='string'||!req.file||req.file.length>1024)throw Error('Проверьте проект, файл и модель');
   const project=selected(folder);
   if(project.connection?.id!==req.model||!project.roots.some(r=>r.folder===folder&&r.enabled)||!project.sources.some(s=>s.root===folder&&s.file===req.file&&s.enabled))throw Error('Явно подключите модель, папку и источник проекта');
   const {file,prompt,model,mode='result',destination}=req;const id=store.begin(prompt,model,file),ac=new AbortController();active={id,ac};refresh();
   try{
    const {run}=await import('../core/run.mjs');
    const out=await run({folder,file,prompt,model,mode,destination:destination||undefined,runId:id,projectContext:()=>store.project(folder),policy:()=>store.policy(folder),currentEpochs:()=>store.epochs(folder),onContract:m=>store.record(id,'v1:'+m.kind,JSON.stringify(m)),signal:ac.signal,
     onEvent:ev=>{store.record(id,ev.type,JSON.stringify({name:ev.name,path:ev.path,sha256:ev.sha256,code:ev.code,lineage:ev.lineage,text:ev.text}));if(ev.type==='proposal_created'){store.update(id,'Создана предложенная редакция',ev.path);refresh()}else if(!ac.signal.aborted){store.update(id,'Выполняется',({proposal_reading:'Чтение исходного снимка',proposal_snapshot_read:'Исходный снимок прочитан',proposal_preparing:'Подготовка предложенной редакции · LM Studio',proposal_partial:'Неполный ответ · файл не создан',proposal_prepared:'Редакция подготовлена · перед сохранением',proposal_created:'Создана предложенная редакция',proposal_incomplete:'Неполный ответ · файл не создан'})[ev.type]??String(ev?.type??'Действие'));refresh()}},
     approve:async({name,markdown,text,summary,tool,resource,purpose,actionDigest})=>{if(ac.signal.aborted)return false;store.update(id,'Ожидает подтверждения',name??resource);refresh();const a=await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender),{type:'question',title:'Разрешение VardoAI',message:tool==='files_read'?'Прочитать файл для AI?':mode==='proposal'?'Создать предложенную редакцию в новом файле?':'Создать файл '+name+'?',detail:resource+'\n'+(purpose??summary??'')+'\nAction digest: '+actionDigest+'\n\n'+(markdown??text??'Содержимое будет извлечено и передано выбранной модели. Предпросмотр содержимого до разрешения не выполняется.'),buttons:['Отклонить','Разрешить один раз'],defaultId:0,cancelId:0,signal:ac.signal});const ok=a.response===1&&!ac.signal.aborted;store.record(id,ok?'approved_once':'denied',JSON.stringify({name,resource,tool,actionDigest}));return ok}
    });store.update(id,out.proposal?'Создана предложенная редакция':'Завершено',out.path)
   }catch(err){store.update(id,({CANCELLED:'Остановлено',WRITE_UNKNOWN:'Нужна проверка результата',APPROVAL_DENIED:'Отклонено',POLICY_DENIED:'Отклонено',STREAM_INCOMPLETE:'Неполный ответ · файл не создан'})[err.code]||'Ошибка',[err.message,err.path].filter(Boolean).join(' · '))}
   finally{active=null;refresh()}
  });
 });
}