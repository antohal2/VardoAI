const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('vardo',{invoke:args=>ipcRenderer.invoke('fixture:invoke',args)});
