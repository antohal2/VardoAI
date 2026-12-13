const {BrowserWindow,ipcMain,Menu}=require('electron');
const path=require('node:path');const {pathToFileURL}=require('node:url');
exports.install=({store,main,panel,bind,personal,appearance,refresh,quitting})=>{
 let win,owner;
 const page=pathToFileURL(path.join(__dirname,'settings020.html')).href;
 const starts=['new','last','overview'];
 const start=()=>starts[store.db.prepare("select value from preferences where key='ui.start'").get()?.value]||'new';
 const read=()=>({start:start(),...appearance.appearance()});
 function open(parent=main){
  if(quitting())return;
  if(win){win.show();win.focus();return}
  owner=parent;
  win=new BrowserWindow({width:680,height:510,minWidth:490,minHeight:380,show:false,title:'Настройки',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,preload:path.join(__dirname,'preferences-preload.cjs')}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
  win.once('ready-to-show',()=>win?.show());win.on('closed',()=>{win=null;if(!quitting()&&!owner.isDestroyed()){owner.focus();owner.webContents.send('v:restore020')}});win.loadURL(page);
 }
 bind('open020',(e,...args)=>{if(args.length)throw Error('INVALID_INPUT');open(BrowserWindow.fromWebContents(e.sender))});
 bind('start020',(_, ...args)=>{if(args.length)throw Error('INVALID_INPUT');return start()});
 function navigate(route){main.show();main.focus();main.webContents.send('v:navigate020',route)}
 ipcMain.handle('prefs020',async(e,...args)=>{
  if(quitting()||!win||e.sender!==win.webContents||!e.senderFrame||e.senderFrame!==win.webContents.mainFrame||e.senderFrame.url!==page||args.length!==2)throw Error('INVALID_SETTINGS_SENDER');
  const [action,value]=args;
  if(action==='read'&&value===null)return read();
  if(action==='theme')return appearance.setTheme(value);
  if(action==='start'&&starts.includes(value)){
   store.db.prepare("insert or replace into preferences values ('ui.start',?)").run(starts.indexOf(value));return start();
  }
  if(action==='connections'&&value===null){const {connections,defaultId}=personal.state();return {connections,defaultId}}
  if(action==='personal'&&['connect','default','login','models'].includes(value?.action)){
   if(value.action==='login')require('./stage4-admission.cjs').requireAdmission(store);
   const result=await personal.request(value);refresh();return result;
  }
  if(action==='route'&&['settings','provider','mcp','modules','skills','terminal','privacy','memory','security','secrets','journal','resources','improve','recovery'].includes(value)){
   owner=main;win.close();navigate(value);return;
  }
  throw Error('INVALID_SETTINGS_REQUEST');
 });
 Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'VardoAI',submenu:[{role:'about'},{label:'Настройки…',accelerator:'CmdOrCtrl+,',click:()=>open(BrowserWindow.getFocusedWindow()===panel?panel:main)},{type:'separator'},{role:'hide'},{role:'quit'}]},
 {role:'editMenu'},{role:'viewMenu'},{label:'Библиотека',submenu:[{label:'Документы',click:()=>navigate('docs')},{label:'Знания',click:()=>navigate('knowledge')}]},{role:'windowMenu'}]));
 return a=>win?.webContents.send('prefs020:appearance',a);
};
