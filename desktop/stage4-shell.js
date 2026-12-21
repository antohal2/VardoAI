/* Renderer adapters only. Stage4 components never receive generic invoke, Store, or the panel bridge. */
(function(root){
 'use strict';
 const routes=Object.freeze({files:'Stage4Docs',docs:'Stage4Docs',automation:'Stage4Automation',schedules:'Stage4Automation',provider:'Stage4Connections',modules:'Stage4Extensions',mcp:'Stage4Extensions',skills:'Stage4Extensions',memory:'Stage4Memory',knowledge:'Stage4Knowledge',security:'Stage4ShellSecurity',privacy:'Stage4Privacy',secrets:'Stage4Secrets',improve:'Stage4Improve',recovery:'Stage4Recovery'});
 const methods={Stage4Docs:['stage4Docs','cancel'],Stage4Automation:['automationStatus','automationHistory','automationConfigure','eventStatus','eventHistory','eventConfigure'],Stage4Connections:['connectionsHub'],Stage4Memory:['memoryHub'],Stage4Knowledge:['knowledge'],Stage4ShellSecurity:['securityPause'],Stage4Improve:['improve']};
 const legacy={files:'filesPath',docs:'filesPath',automation:'schedulePanel',schedules:'schedulePanel',provider:'localModel',modules:'installPanel',mcp:'mcpPanel',skills:'skillsPanel',memory:'memoryPanel',knowledge:'sourceFile',security:'autonomy',privacy:'sourceFile',secrets:'mcpPanel'};
 const list=x=>Array.isArray(x)?x:[];
 function scope(s){const e=s?.artifactEpochs??s?.epochs;return JSON.stringify([s?.folder,e?.contextEpoch,e?.capabilityEpoch,s?.dialogState?.activeDialogId,s?.core?.available!==false,list(s?.project?.roots).map(r=>[r.folder,r.enabled,r.dev,r.ino]),list(s?.project?.sources).map(r=>[r.id,r.enabled,r.root,r.file])]);}
 function transferSource(s,t){const p=s?.folder,d=s?.dialogState?.activeDialogId,src=t.source,matches=list(s.project?.sources).filter(r=>r.root===src?.rootId&&r.enabled&&r.file===src?.path&&(!src?.sourceId||r.id===src.sourceId));if(t.route!=='chat'||t.launch!==false||s.core?.available===false||p!==t.projectId||!d||!src||!list(s.project?.roots).some(r=>r.folder===src.rootId&&r.enabled)||matches.length!==1)throw Error('Для черновика нужен разрешённый источник текущего проекта и выбранный диалог.');
  const source={version:1,projectId:p,rootId:src.rootId,sourceId:matches[0].id,path:src.path,revision:src.revision,identity:src.identity??null};
  if(!s.draft||s.draft.sending||!Number.isSafeInteger(s.draft.revision)||s.draft.file&&(s.draft.file!==src.path||(s.draft.source?.rootId??p)!==src.rootId||(s.draft.source&&s.draft.source.sourceId!==source.sourceId)))throw Error('В черновике уже выбран другой источник либо идёт отправка. Уберите прежнее вложение явно.');return {project:p,dialog:d,request:{revision:s.draft.revision,patch:{file:src.path,source}}};}
 // Focus descriptors hold no text, refs or data payload. Match only a surviving control within the current surface.
 function focusKey(node,container){if(!node||!container.contains(node))return null;const a=Array.from(node.attributes||[]).find(x=>/^data-[\w-]+(?:key|action|tab)$/.test(x.name));return a?[a.name,a.value]:node.id?['id',node.id]:null;}
 function findFocus(node,key){return key&&Array.from(node.querySelectorAll('button,input,textarea,select,summary,[tabindex]')).find(x=>x.getAttribute(key[0])===key[1]&&!x.disabled);}
 function create({doc,api,getSnapshot,getState,refresh,navigate,openLegacy,openRun,openSchedule,flushDraft}){
  let active=null,securityTab=null;
  function leave(){const a=active;if(!a)return;active=null;a.closing=true;try{if(typeof a.view==='function')a.view();else if(a.view?.destroy)a.view.destroy();else a.view?.dispose?.()}finally{a.closing=false;a.node.replaceChildren();if(a.route==='recovery'&&api.recoveryRoute)Promise.resolve(api.recoveryRoute(false)).catch(()=>{});}}
  function show(parent,route,s){const globalName=routes[route];if(!globalName){leave();return false}const binding=scope(s);
   // The two document tabs share one editor, draft queue and selected version.
   // Switching tabs is presentation only: no reopen, reload, or source read.
   if(active?.view&&globalName==='Stage4Docs'&&routes[active.route]===globalName&&active.binding===binding&&active.route!==route){active.route=route;active.node.parentElement.dataset.stage4Route=route;if(active.legacyButton)active.legacyButton.dataset.shellKey='legacy-'+route;active.view.update({...s,route});return true;}
   if(active&&active.route===route&&binding===active.binding){const a=active;const field=doc.activeElement,key=focusKey(field,a.node),selection=typeof field?.selectionStart==='number'?[field.value,field.selectionStart,field.selectionEnd,field.selectionDirection]:null;
    a.view?.update?.(s);
    if(key&&doc.activeElement===doc.body){const n=findFocus(a.node,key);n?.focus({preventScroll:true});if(n&&selection&&n.value===selection[0])n.setSelectionRange?.(...selection.slice(1));}return true;}
   leave();const node=doc.createElement('section'),wrap=doc.createElement('section');wrap.className='stage4-shell-page';wrap.dataset.stage4Route=route;node.className='stage4-shell-body';wrap.append(node);parent.replaceChildren(wrap);
   const a={route,node,binding,view:null,closing:false,factory:null},current=()=>active===a&&scope(getSnapshot())===binding;active=a;
   const ensure=()=>{if(!current())throw Error('Контекст изменился. Откройте раздел заново.')};
   const safe=fn=>(...args)=>{ensure();return fn(...args)};
   if(legacy[route]){const b=doc.createElement('button');b.type='button';b.dataset.shellKey='legacy-'+route;b.textContent='Открыть управление…';b.onclick=()=>{if(current())openLegacy(legacy[a.route])};a.legacyButton=b;wrap.prepend(b);}
   function error(text){const p=doc.createElement('p');p.setAttribute('role','status');p.textContent=text;node.replaceChildren(p)}
   if(s?.core?.available===false&&route!=='security'){error('Нет связи с Core. Данные прежнего контекста скрыты.');return true;}
   const factory=root[globalName];if(!factory?.mount){error('Специализированное представление не загружено. Откройте штатные настройки или проверьте состав сборки.');return true;}
   const narrow={};for(const m of methods[globalName]||[])if(typeof api[m]==='function')narrow[m]=safe((...args)=>api[m](...args));
   const h={api:narrow,getState:globalName==='Stage4Docs'?safe(getState):getSnapshot,refresh:safe(refresh),navigate:safe(target=>target.focusRunId&&target.focusRunId===target.runId?openRun({runId:target.runId,projectId:target.projectId}):navigate(target,{boundScope:binding})),openLegacy:safe(openLegacy)};
   if(globalName==='Stage4Docs'&&api.stage4Files)h.registerViewed=safe(async runId=>{
    const r=await api.stage4Files(s.folder,{operation:'registerViewed',runId});if(!r.ok)return false;
    await refresh();const next=getSnapshot();
    if(next.folder===s.folder&&next.dialogState?.activeDialogId===r.dialog&&active?.route==='files'){
     await navigate({route:'chat',focus:'prompt'},{boundScope:scope(next)});
     if(scope(getSnapshot())===scope(next))doc.getElementById('prompt')?.focus();
    }
    return true;
   });
   if(globalName==='Stage4Automation'){h.openRun=safe(openRun);h.openSchedule=safe(openSchedule);}
   if(globalName==='Stage4Connections'&&flushDraft)h.flushDraft=safe(flushDraft);
   if(globalName==='Stage4ShellSecurity'){h.initialTab=securityTab?.binding===binding?securityTab.tab:null;h.rememberTab=safe(tab=>{securityTab={binding,tab};});}
   if(globalName==='Stage4Extensions')h.route=route;
   if(globalName==='Stage4Extensions'&&api.extensionsInspect)h.inspect=safe(r=>api.extensionsInspect(r));if(globalName==='Stage4Docs'&&api.stage4Files)h.files=safe((p,r)=>api.stage4Files(p,r));
   for(const name of ['privacy','secrets'])if(route===name&&api[name])h[name]=r=>{if(!a.closing||r?.operation!=='cancel')ensure();return api[name](r)};
   if(route==='recovery'&&api.recovery&&api.recoveryRoute){const entered=Promise.resolve(api.recoveryRoute(true));entered.catch(()=>{});h.recovery=async r=>{await entered;ensure();return api.recovery(r)}}
   a.helpers=h;a.factory=factory;try{a.view=factory.mount(node,globalName==='Stage4Docs'?{...s,route}:s,h)}catch{leave();error('Не удалось открыть представление. Проверьте подключение Core и вернитесь в раздел.');}return true;
  }
  return {show,leave,invalidate(){securityTab=null;leave();},flush:()=>active?.view?.flush?.()};
 }
 const exports={routes,scope,transferSource,focusKey,findFocus,create};root.Stage4Shell=Object.freeze(exports);if(typeof module!=='undefined')module.exports=exports;
})(typeof window==='undefined'?globalThis:window);
