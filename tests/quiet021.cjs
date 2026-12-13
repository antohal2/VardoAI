const el=require('electron'), Module=require('node:module'),path=require('node:path');
const dir=process.env.QA_DIR,root=process.env.QA_ROOT;
if(!dir||dir!==process.env.HOME||!dir.includes('/workspace020-')||!process.execPath.includes('/Quiet.app/'))throw Error('test profile required');
el.app.setActivationPolicy('prohibited');el.app.focus=()=>{};el.app.setPath('userData',dir);el.app.setAppPath(root);
if(root.endsWith('.asar'))Object.defineProperty(process,'resourcesPath',{value:path.dirname(root)});
class Hidden extends el.BrowserWindow {
 constructor(o){super({...o,show:false,focusable:false,alwaysOnTop:false,webPreferences:{...o.webPreferences,backgroundThrottling:false}})}
 show(){} focus(){} showInactive(){}
}
const overrides={BrowserWindow:Hidden,Tray:class{setToolTip(){}on(){}destroy(){}},globalShortcut:{register:()=>false,isRegistered:()=>false,unregister(){},unregisterAll(){}},dialog:{showErrorBox(a,b){console.error(a,b)},showMessageBox:async()=>({response:global.qaConsent?1:0})},shell:{}};
const facade=new Proxy(el,{get:(t,k)=>overrides[k]??t[k]}),load=Module._load;
Module._load=function(id,...args){return id==='electron'?facade:load.call(this,id,...args)};
require(path.join(root,'desktop/main.cjs'));
