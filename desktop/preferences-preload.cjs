const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('preferences',{request:(action,value=null)=>ipcRenderer.invoke('prefs020',action,value),onAppearance:fn=>ipcRenderer.on('prefs020:appearance',(_,a)=>fn(a))});
