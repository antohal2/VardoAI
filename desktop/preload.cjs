const {contextBridge,ipcRenderer}=require('electron');const api={};for(const k of ['steps026','point025','catalog023','project023','open020','start020','move020','pin020','personal','connectionsHub','privacy','recoveryRoute','recovery','checkAI','securityPause','extensionsInspect','memoryHub','knowledge','stage4Files','stage4Docs','secrets','automationStatus','automationHistory','automationConfigure','improve','stage3Theme','stage3Appearance','taskList','taskCreate','taskUpdate','taskStart','taskCancel','taskReview','claimComposerReturn','focusRun','draftUpdate','localConnection','dialogCreate','dialogSelect','dialogDefault','moduleSettings','disableInstalledModule','moduleModelActivate','moduleModelRevoke','lifecycleStatus','lifecycleConfigure','loginItemConfigure','backgroundApprovals','backgroundReview','scheduleHistory','scheduleRunNow','schedule','queueLimit','memory','artifact','skillsImport','skillsActivate','skillsRevoke','skillsRead','skillDiagnosticRule','skillsScript','state','choose','select','models','send','cancel','panel','main','addRoot','addSource','restoreSource','revokeSource','revokeRoot','connection','setPolicy','removePolicy','setMode','files','terminal','mcpConnect','mcpCall','mcpRevoke','mcpOAuthAuthorize','mcpCredentialImport','mcpCredentialRevoke','text','installLocal','installGitHub','openModuleUI','disableModuleUI'])api[k]=(...a)=>ipcRenderer.invoke('v:'+k,...a);api.newProject023=fn=>ipcRenderer.on('v:new-project023',fn);api.onRoute020=fn=>ipcRenderer.on('v:navigate020',(_,route)=>fn(route));api.restore020=fn=>ipcRenderer.on('v:restore020',()=>fn());api.onComposerFocus=fn=>ipcRenderer.on('v:composer-focus',()=>fn());api.changed=fn=>ipcRenderer.on('v:changed',()=>fn());
for(const key of ['quickAccessSet','quickAccessConfirm','quickAccessCancel','quickAccessSettings'])api[key]=(...args)=>ipcRenderer.invoke('v:'+key,...args);
for(const key of ['eventStatus','eventHistory','eventConfigure'])api[key]=(...args)=>ipcRenderer.invoke('v:'+key,...args);
api.briefingGenerate=(...args)=>ipcRenderer.invoke('v:briefingGenerate',...args);
api.onClose=fn=>ipcRenderer.on('v:close-top',()=>fn());
api.onQuickAccessSettings=fn=>ipcRenderer.on('v:quick-access-settings',()=>fn());
// Host is the only theme authority. This bridge runs in both main and #panel;
// it updates CSS data attributes only, never localStorage or native preferences.
let latestAppearance;
function applyAppearance(appearance){
 if(!appearance||!['system','light','dark'].includes(appearance.theme)||!['light','dark'].includes(appearance.effectiveTheme))return;
 latestAppearance=appearance;
 if(typeof document!=='undefined'&&document.documentElement){document.documentElement.dataset.theme=appearance.theme;document.documentElement.dataset.effectiveTheme=appearance.effectiveTheme;}
}
for(const key of ['state','stage3Theme','stage3Appearance']){const invoke=api[key];api[key]=async(...args)=>{const result=await invoke(...args);applyAppearance(key==='state'?result?.appearance:result);return result;};}
ipcRenderer.on('v:appearance',(_,appearance)=>applyAppearance(appearance));
if(typeof document!=='undefined')document.addEventListener('DOMContentLoaded',()=>{applyAppearance(latestAppearance);void api.stage3Appearance().catch(()=>{});});
contextBridge.exposeInMainWorld('vardo',api);
