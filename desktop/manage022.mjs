import {el,button} from './surface020.mjs';
const panels={modules:['install'],skills:['skills'],mcp:['mcp'],terminal:['terminal'],security:['context','policy']};
export function manage(box,id,s,invoke,reload){
 if(!panels[id]||!s.folder)return;
 const host=el('section'),out=el('div');host.id='control022';out.id='receipt022';out.setAttribute('role','status');
 function more(label,text){const d=el('details',null,'more022');d.append(el('summary',label),el('pre',text));return d}
 const leaf=path=>path.split('/').filter(Boolean).pop()||path;
 host.append(more('Проект · '+leaf(s.folder),s.folder),out);box.append(host);
 for(const name of panels[id])host.append(document.querySelector('#forms022').content.querySelector('#'+name+'Panel').cloneNode(true));
 const $=key=>host.querySelector('#'+key),value=k=>$(k).value,json=k=>JSON.parse(value(k));
 const warnings={modules:'Новый модуль выключен. Включайте только проверенный код: он работает с вашими правами. Доступ модели — только на этот сеанс проекта.',skills:'Навык не даёт прав. Скрипты запускаются с вашими правами по точному правилу или согласию.',terminal:'Команда не изолирована и может изменить файлы вне проекта. Отката нет. Не вводите секреты. Точное разрешение действует без повторного запроса.',mcp:'Не вводите секреты в настройки. Локальный процесс работает с вашими правами. Подключение не разрешает вызовы автоматически.'};
 if(warnings[id]){
  const panel=host.lastElementChild,texts=[...panel.querySelectorAll('p')];
  const info=more('Технические подробности',texts.map(x=>x.textContent).join('\n\n'));
  texts[0].before(el('p',warnings[id]),info);texts.forEach(x=>x.remove());
 }
 function choices(key,rows){$(key).replaceChildren(...rows.map(([v,t])=>{const o=new Option(t||leaf(v),v);o.title=v;return o}))}
 async function act(key,...args){
  out.textContent='Проверка…';
  try{
   const result=await invoke(key,...args);
   if(['skillsRead','terminal','skillsScript','mcpCall','stop','mcpCredentialImport','mcpOAuthAuthorize'].includes(key)){
    if(result?.configuration)$('mcpConfig').value=JSON.stringify(result.configuration,null,2);
    const raw=JSON.stringify(result??'Запрошена остановка',null,2);
    const preview=result?.output?.stdout||result?.output?.stderr||result?.content?.[0]?.text;
    out.textContent=key==='stop'?'Остановка запрошена':result?.ok===false?'Не выполнено':result?.status==='succeeded'?'Выполнено':'Получен результат';
    if(typeof preview==='string'&&preview.trim())out.append(el('pre',preview.trim().slice(0,320)));
    out.append(more('Подробности результата',raw));out.scrollIntoView({block:'nearest'});
   }else await reload(result);
  }catch(e){out.textContent=/DENIED/.test(e.message)?'Действие запрещено':'Не удалось выполнить действие';out.append(more('Причина',e.message));out.scrollIntoView({block:'nearest'})}
 }
 const bind=(name,fn)=>{$(name).onclick=()=>Promise.resolve().then(fn).catch(e=>{out.textContent=e.message})};
 const direct=(...names)=>names.forEach(k=>bind(k,()=>act(k)));
 function row(list,title,...actions){const p=el('div',null,'adminRow');p.append(title.startsWith('/')?more(leaf(title),title):el('span',title));for(const [label,fn] of actions)p.append(button(label,fn));$(list).append(p)}
 if(id==='security'){
  const {roots,sources}=s.project;
  choices('sourceRoot',roots.filter(r=>r.enabled).map(r=>[r.folder]));direct('addRoot');
  bind('addSource',()=>act('addSource',{root:value('sourceRoot'),file:value('sourceFile')}));
  for(const r of roots)row('roots',r.folder,...r.enabled?[['Отозвать папку',()=>act('revokeRoot',r.folder)]]:[]);
  for(const x of sources)row('sources',x.root+'/'+x.file,[x.enabled?'Отозвать источник':'Восстановить явно',()=>act(x.enabled?'revokeSource':'restoreSource',x.id)]);
  $('autonomy').value=s.policy.mode;bind('setMode',()=>act('setMode',value('autonomy')));
  bind('setPolicy',()=>{const scope=value('policyScope');return act('setPolicy',{scope,project:scope==='global'?null:s.folder,tool:value('policyTool'),decision:value('policyDecision'),resource:['root','resource'].includes(scope)?value('policyResource'):''})});
  for(const r of s.policy.rules){row('policyRules',[...['policyScope','policyTool','policyDecision'].map((k,i)=>Array.from($(k).options).find(o=>o.value===[r.scope,r.tool,r.decision][i])?.text||[r.scope,r.tool,r.decision][i]),leaf(r.resource||r.project||'Все проекты')].join(' · '),['Удалить правило',()=>act('removePolicy',r.id)]);$('policyRules').lastChild.append(more('Точная область',JSON.stringify(r,null,2)))}
 }
 if(id==='modules'){
  const git=more('Установить из GitHub','');git.lastChild.remove();$('installLocal').after(git);
  for(const k of ['moduleOwner','moduleRepo','moduleCommit'])git.append($(k).parentElement);git.append($('installGitHub'));
  git.append(el('p','Только публичный репозиторий. Хеш фиксирует версию, но не гарантирует безопасность.'));
  direct('installLocal');bind('installGitHub',()=>act('installGitHub',{owner:value('moduleOwner'),repo:value('moduleRepo'),commit:value('moduleCommit')}));
  $('installLocal').before($('installedModules'));
  for(const m of s.modules){
   const active=s.moduleModel.some(x=>x.id===m.id&&x.state==='ready'),screen=s.moduleUI.some(x=>x.id===m.id);
   const actions=[[active?'Отозвать у модели':'Активировать для модели',()=>act(active?'moduleModelRevoke':'moduleModelActivate',m.id)]];
   if(m.settings?.length)actions.push(['Настройки',()=>window.openInstalledSettings(m,{moduleSettings:q=>invoke('moduleSettings',q)},()=>host.isConnected?s.folder:null)]);
   if(m.ui)actions.push([screen?'Отключить экран':'Открыть экран',()=>act(screen?'disableModuleUI':'openModuleUI',m.id)]);
   if(active||screen)actions.push(['Отключить модуль',()=>act('disableInstalledModule',m.id)]);
   row('installedModules',m.id+' · '+m.version+' · '+(active?'Активен для модели':'Не подключён к модели'),...actions);
  }
 }
 if(id==='terminal'){
  const extra=more('Рабочая папка, окружение и лимиты','');extra.lastChild.remove();
  $('terminalCwd').parentElement.before(extra);for(const k of ['terminalCwd','terminalEnv','terminalTimeout','terminalOutputLimit'])extra.append($(k).parentElement);
  $('terminalCwd').value=s.folder;bind('terminalCancel',()=>act('stop'));
  bind('terminalRun',()=>act('terminal',{executable:value('terminalExecutable'),argv:json('terminalArgv'),cwd:value('terminalCwd'),env:json('terminalEnv'),timeoutMs:Number(value('terminalTimeout')),maxOutputBytes:Number(value('terminalOutputLimit'))}));
 }
 if(id==='skills'){
  direct('skillsImport');choices('skillsChoice',s.skills.filter(x=>x.active).map(x=>[x.id,x.info.name]));
  choices('diagnosticFile',s.project.sources.filter(x=>x.enabled&&x.root===s.folder).map(x=>[x.file]));
  for(const x of s.skills)row('skillsList',x.info.name,[x.active?'Отозвать навык':'Включить навык',()=>act(x.active?'skillsRevoke':'skillsActivate',x.id)]);
  bind('skillsRead',()=>act('skillsRead',value('skillsChoice'),value('skillsPath')));bind('skillsStop',()=>act('stop'));
  bind('skillsRun',()=>act('skillsScript',{id:value('skillsChoice'),path:value('skillsPath'),argv:json('skillsArgv'),cwd:s.folder}));
  bind('diagnosticRule',()=>act('skillDiagnosticRule',{id:value('skillsChoice'),path:value('skillsPath'),file:value('diagnosticFile'),decision:value('diagnosticDecision')}));
 }
 if(id==='mcp'){
  choices('mcpConnection',s.mcp.map(x=>[x.id]));bind('mcpCancel',()=>act('stop'));
  bind('mcpCredentialImport',()=>{const c=json('mcpConfig');return act(c.auth?.type==='oauth'?'mcpOAuthAuthorize':'mcpCredentialImport',c)});
  bind('mcpConnect',()=>act('mcpConnect',json('mcpConfig')));
  bind('mcpCall',()=>act('mcpCall',{connectionId:value('mcpConnection'),tool:value('mcpTool'),args:json('mcpArgs')}));
  for(const c of s.mcp)row('mcpConnections',c.id,['Отозвать MCP',()=>act('mcpRevoke',c.id)],...c.configuration.auth?[['Отозвать доступ',()=>act('mcpCredentialRevoke',c.configuration.auth.credentialRef)]]:[]);
 }
}
