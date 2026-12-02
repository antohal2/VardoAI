const {app,BrowserWindow,ipcMain,utilityProcess,MessageChannelMain}=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const {pathToFileURL}=require('node:url');
const scratch='/Users/apetrenko/.hermes/cache/scratch';
const run=fs.mkdtempSync(path.join(scratch,'vardo-b004-electron-'));
app.setPath('userData',path.join(run,'userData'));
let window,worker,port,ready=false,grant=true,nextId=0;
const pending=new Map(),receipts=[];
const hostHash=crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex');
const packageRoot=path.join(run,'installed','fixture.native-echo','0.1.0');
const entry=path.join(packageRoot,'ui','index.html');
function startWorker(){return new Promise((resolve,reject)=>{
 ready=false;
 worker=utilityProcess.fork(path.join(packageRoot,'worker.cjs'),[],{cwd:packageRoot,env:{PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8'},stdio:'pipe',serviceName:'Vardo fixture worker'});
 worker.stdout.on('data',()=>{});worker.stderr.on('data',()=>{});
 worker.once('exit',code=>{ready=false;for(const [id,p] of pending){clearTimeout(p.timer);p.reject(new Error('worker_exited:'+code));}pending.clear();});
 const {port1,port2}=new MessageChannelMain();port=port1;
 port.on('message',event=>{const message=event.data;const item=pending.get(message.correlationId);if(!item)return;clearTimeout(item.timer);pending.delete(message.correlationId);item.resolve(message);});
 port.start();
 const timeout=setTimeout(()=>reject(new Error('worker_start_timeout')),5000);
 worker.once('message',message=>{clearTimeout(timeout);if(message.status!=='ready')return reject(new Error('invalid_worker_ready'));ready=true;resolve();});
 worker.postMessage({kind:'initialize'},[port2]);
});}
function call(method,args){return new Promise((resolve,reject)=>{
 if(!ready)return reject(new Error('worker_unavailable'));
 const id=++nextId;
 const timer=setTimeout(()=>{pending.delete(id);reject(new Error('worker_timeout'));},3000);
 pending.set(id,{resolve,reject,timer});port.postMessage({protocolVersion:1,id,method,args});
});}
async function invoke(actor,args){
 if(!args||Object.keys(args).length!==1||typeof args.text!=='string'||args.text.length>1024){receipts.push({status:'denied',reason:'invalid_args',actor});return {status:'denied',reason:'invalid_args'};}
 if(!grant||args.text!=='native fixture'){receipts.push({status:'denied',reason:'approval_required',actor});return {status:'denied',reason:'approval_required'};}
 grant=false;
 try{const result=await call('invoke',args);if(result.protocolVersion!==1||result.status!=='success'||typeof result.output!=='string')throw new Error('invalid_output');receipts.push({status:'success',actor,args});return result;}
 catch(error){receipts.push({status:'error',actor,reason:error.message});return {status:'error',reason:error.message};}
}
app.whenReady().then(async()=>{
 // Runtime exists and host source is fixed before installing a separate module.
 fs.mkdirSync(path.dirname(packageRoot),{recursive:true});
 fs.cpSync(process.env.VARDO_FIXTURE_MODULE || path.join(__dirname,'..','electron-module'),packageRoot,{recursive:true});
 await startWorker();
 ipcMain.handle('fixture:invoke',(event,args)=>{
  if(!window||event.sender!==window.webContents||event.senderFrame!==window.webContents.mainFrame||event.senderFrame.url!==pathToFileURL(entry).href)return {status:'denied',reason:'wrong_sender'};
  return invoke('module_ui',args);
 });
 const options={show:true,width:800,height:450,webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,webviewTag:false}};
 window=new BrowserWindow(options);
 window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 window.webContents.on('will-navigate',event=>event.preventDefault());
 window.webContents.session.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
 await window.loadFile(entry);
 globalThis.__b004={receipts,hostHash,packageRoot,run,options,call,startWorker,get ready(){return ready;},get workerPid(){return worker?.pid;},createForeign:async()=>{const other=new BrowserWindow({...options,show:false});await other.loadFile(entry);return other.webContents.id;},hostHashNow:()=>crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex')};
}).catch(error=>{console.error(error);app.exit(1);});
app.on('before-quit',()=>{worker?.kill();port?.close();});
