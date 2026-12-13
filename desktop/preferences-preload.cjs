const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('preferences',{onStale:fn=>ipcRenderer.on('prefs020:stale',()=>fn()),request:(action,value=null)=>ipcRenderer.invoke('prefs020',action,value),onAppearance:fn=>ipcRenderer.on('prefs020:appearance',(_,a)=>fn(a))});
