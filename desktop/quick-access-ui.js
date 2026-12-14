(function(root){
 'use strict';
 const messages={conflict:'Не удалось подтвердить, возможно сочетание занято. Выберите другое.',verification_timeout:'Не удалось подтвердить, возможно сочетание занято. Время проверки истекло; прежняя настройка сохранена.',registration_failed:'macOS не подтвердила регистрацию. Попробуйте другое сочетание.',save_failed:'Не удалось сохранить выбор. Проверка отменена; прежнее сохранённое значение не изменено.',read_failed:'Не удалось прочитать сохранённое сочетание.',invalid_saved:'Сохранённое сочетание не распознано. Выберите вариант заново.',release_failed:'Не удалось освободить прежнюю регистрацию. Старый callback отключён; завершите приложение и повторите.'};
 function create({document,api,compact,openSettings}){
  const $=id=>document.getElementById(id),el=(tag,id,text)=>{const e=document.createElement(tag);if(id)e.id=id;if(text)e.textContent=text;return e};
  const section=el('section','quickAccessSettings'),title=el('h3',null,'Быстрый доступ'),status=el('p','quickAccessStatus');
  section.setAttribute('aria-label','Системное сочетание Быстрого доступа');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const label=el('label',null,'Системное сочетание'),select=el('select','quickAccessChoice');label.htmlFor=select.id;select.size=4;
  const apply=el('button','quickAccessApply','Проверить сочетание'),reset=el('button','quickAccessDefault','Вернуть ⌘⇧Space'),save=el('button','quickAccessSave','Сохранить'),reject=el('button','quickAccessCancel','Выбрать другое / отменить');for(const b of [apply,reset,save,reject])b.type='button';
  const verification=el('p','quickAccessVerification');verification.setAttribute('role','status');verification.setAttribute('aria-live','polite');
  const note=el('p',null,'Сначала проверочное нажатие, затем явное сохранение. Во время проверки выбранная клавиша не открывает панель и не запускает AI. Если реагирует другое приложение, выберите другое сочетание. Регистрация не эксклюзивна и не обнаруживает всех чужих наблюдателей. Значок в строке меню открывает панель; правый клик — настройки.');
  section.append(title,status,label,select,apply,reset,verification,save,reject,note);$('settingsDrawer').querySelector('.drawer-heading').after(section);
  const banner=el('section','quickAccessWarning'),warning=el('p'),fix=el('button',null,'Настроить Быстрый доступ');banner.setAttribute('aria-label','Сочетание Быстрого доступа недоступно');banner.hidden=true;warning.setAttribute('role','status');fix.type='button';banner.append(warning,fix);$('workspace').before(banner);
  fix.onclick=()=>compact?api.quickAccessSettings():openSettings('quickAccessChoice');
  let busy=false,dirty=false,latest=null,failure='',closeRequested=false;
  select.onchange=()=>{dirty=true};
  function render(s){
   if(!s)return;latest=s;
   if(!select.options.length)for(const c of s.choices){const option=el('option',null,c.label);option.value=String(c.id);select.append(option)}
   if(s.verification)select.value=String(s.verification.candidateId);else if(!dirty)select.value=String(s.savedId??s.defaultId);
   const name=id=>s.choices.find(c=>c.id===id)?.label??'нет';
   status.textContent='Установлено: '+name(s.activeId)+'. Сохранено: '+name(s.savedId)+'. '+(failure||(s.issue?(messages[s.issue]??'Сочетание недоступно.'):(s.activeId!==null?'При необходимости проверьте сочетание из другого окна.':'Открывайте панель через меню.')));
   const trial=s.verification;verification.hidden=!trial;verification.textContent=trial?(trial.phase==='received'?'Нажатие получено. Если другое приложение тоже отреагировало — выберите другое сочетание. Иначе нажмите «Сохранить».':'Нажмите '+name(trial.candidateId)+' в течение 45 секунд. Прежняя настройка не изменена.') :'';
   banner.hidden=s.activeId!==null;warning.textContent=status.textContent+' Откройте настройки, чтобы выбрать другое сочетание.';
   const locked=busy||s.stopped||compact;select.disabled=apply.disabled=reset.disabled=locked||!!trial;save.disabled=locked||trial?.phase!=='received';reject.disabled=locked||!trial;save.hidden=reject.hidden=!trial;
   if(compact){label.hidden=select.hidden=apply.hidden=reset.hidden=save.hidden=reject.hidden=verification.hidden=true;note.textContent='Переназначение — в настройках основного окна.'}
  }
  async function commit(method,arg){
   if(busy)return;busy=true;failure='';render(latest);
   try{let state=await api[method](arg);if(closeRequested&&state.verification&&!compact)state=await api.quickAccessCancel(state.verification.token);dirty=!!state.issue;render(state)}
   catch{failure='Изменение не подтверждено. Повторно откройте настройки и проверьте установленное сочетание.'}
   finally{closeRequested=false;busy=false;render(latest)}
  }
  apply.onclick=()=>commit('quickAccessSet',Number(select.value));reset.onclick=()=>commit('quickAccessSet',latest.defaultId);
  save.onclick=()=>commit('quickAccessConfirm',latest.verification?.token);reject.onclick=()=>commit('quickAccessCancel',latest.verification?.token);
  return {render,close(){if(compact)return;if(busy){closeRequested=true;return}if(latest?.verification)void commit('quickAccessCancel',latest.verification.token)}};
 }
 root.vardoQuickAccess={create};
})(typeof window==='undefined'?globalThis:window);
