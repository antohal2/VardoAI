// Trusted harness only: observation does not choose answers or focus windows.
export const postCloseExpression=`(()=>{const e=document.activeElement;return {at:Date.now(),documentHasFocus:document.hasFocus(),activeElement:e?{tag:e.tagName,id:e.id,role:e.getAttribute('role'),type:e.getAttribute('type')}:null,visibleText:document.body?.innerText?.slice(0,16000)??null}})()`;
export function installReturnObserver(electron,builtins,config){
 const {app,dialog,BrowserWindow}=electron,{fs,cp,module}=builtins;
 const data={schema:1,physicalKey:'UNKNOWN_USER_ATTESTATION_REQUIRED',dialogs:[],opens:[],helpers:[],fetch:[],appEvents:[],errors:[]};
 const clock=()=>({wallISO:new Date().toISOString(),wallMs:Date.now(),monotonicNs:process.hrtime.bigint().toString()});
 const describe=w=>!w?null:w.isDestroyed()?{id:w.id,destroyed:true}:{id:w.id,nativeWindowHandleHex:w.getNativeWindowHandle?.().toString('hex')??null,webContentsId:w.webContents.id,url:w.webContents.getURL(),visible:w.isVisible(),focused:w.isFocused(),modal:w.isModal(),title:w.getTitle(),bounds:w.getBounds()};
 const status=()=>({clock:clock(),appHidden:app.isHidden(),focusedWindow:describe(BrowserWindow.getFocusedWindow()),windows:BrowserWindow.getAllWindows().map(describe)});
 const save=()=>{try{data.sample=status();const target=config.evidence+'/native-observer.json';fs.writeFileSync(target+'.tmp',JSON.stringify(data,null,2));fs.renameSync(target+'.tmp',target)}catch(e){data.errors.push(String(e))}};
 const original=dialog.showMessageBox;
 dialog.showMessageBox=async function(...args){
  const options=args.at(-1),parent=args.length>1?args[0]:null;
  const row={callId:data.dialogs.length+1,called:clock(),presentationMeaning:'native API invocation; actual onscreen appearance clock unavailable',parent:describe(parent),atCall:status(),title:options.title,message:options.message,detail:options.detail,buttons:options.buttons,defaultId:options.defaultId,cancelId:options.cancelId,syntheticResponse:false};data.dialogs.push(row);
  const abort=()=>{row.aborted=clock();save()};options.signal?.addEventListener('abort',abort,{once:true});if(options.signal?.aborted)abort();save();
  try{const answer=await original.apply(this,args);row.returned=clock();row.response=answer.response;row.button=options.buttons?.[answer.response];row.returnedAfterAbort=!!row.aborted;row.atReturn=status();save();return answer}catch(error){row.threw=clock();row.error=String(error);save();throw error}finally{options.signal?.removeEventListener('abort',abort)}
 };
 const open=fs.openSync;fs.openSync=function(file,...args){if(String(file)===config.protectedPath)data.opens.push({clock:clock(),file:String(file),flags:args[0]});return open.call(this,file,...args)};
 const spawn=cp.spawnSync;cp.spawnSync=function(file,args,options){if(String(file).endsWith('/files-helper'))data.helpers.push({clock:clock(),file:String(file),input:String(options?.input??'')});return spawn.call(this,file,args,options)};
 const fetchOriginal=globalThis.fetch;globalThis.fetch=function(url,options){data.fetch.push({clock:clock(),url:String(url),method:options?.method??'GET'});return fetchOriginal.call(this,url,options)};
 module.syncBuiltinESMExports();
 const events=['activate','browser-window-focus','browser-window-blur','will-quit'];const listeners=events.map(event=>{const fn=()=>{data.appEvents.push({event,clock:clock()});save()};app.on(event,fn);return [event,fn]});
 const timer=setInterval(save,250);timer.unref();save();
 const probe={data,status,save,stop(){clearInterval(timer);for(const [e,f]of listeners)app.removeListener(e,f);dialog.showMessageBox=original;fs.openSync=open;cp.spawnSync=spawn;globalThis.fetch=fetchOriginal;module.syncBuiltinESMExports();save()}};
 globalThis.__returnProbe=probe;return probe;
}
