// Trusted host preload only. No raw IPC, policy, approvals, paths or module preload.
const {contextBridge,ipcRenderer}=require('electron');
if(process.isMainFrame)contextBridge.exposeInMainWorld('vardoModule',Object.freeze({state:()=>ipcRenderer.invoke('module-ui:request',{method:'state'}),invoke:(tool,args)=>ipcRenderer.invoke('module-ui:request',{method:'invoke',tool,args})}));
