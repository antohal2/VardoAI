const v=window.vardo,$=id=>document.getElementById(id);let state={},catalog=[],compact=location.hash==='#panel',filesProject=null,filesPage=null,artifactBinding=null;
let productShell=null,incomingDraft=null;
const quickAccessUI=window.vardoQuickAccess?.create({document,api:v,compact,openSettings});

let drawGeneration=0,editGeneration=0,submitting=false,draftConflict=null,currentDraftKey=null;
const draftFields=['prompt','file','runMode','proposalDestination','modelFamily','mcpConnection','mcpModelTool','moduleModelChoice'],localDrafts=new Map();
function draftContext(){return {project:state.folder,dialog:state.dialogState?.activeDialogId??null}}
const exportNotes032=new Map();
function selectedDraftSource(){const s=state.draft?.source;if(!s)return {};if(s.projectId!==state.folder||s.path!==$('file').value||state.draft.sourceIssue)throw Error(state.draft.sourceIssue||'Привязка источника изменилась. Выберите файл заново.');return {source:s}}
function draftSourceAvailable(){const s=state.draft?.source,p=state.project;return s?!state.draft.sourceIssue&&s.projectId===state.folder&&s.path===$('file').value&&p?.sources.some(x=>x.id===s.sourceId&&x.enabled&&x.root===s.rootId&&x.file===s.path)&&p?.roots.some(r=>r.folder===s.rootId&&r.enabled):p?.sources.some(x=>x.enabled&&x.root===state.folder&&x.file===$('file').value)&&p?.roots.some(r=>r.folder===state.folder&&r.enabled)}
const sourceBinding=document.createElement('details');sourceBinding.id='draftSourceBinding';$('composerHint').after(sourceBinding);
const clearSource=document.createElement('button');clearSource.id='clearDraftSource';clearSource.type='button';clearSource.textContent='Убрать вложение';sourceBinding.after(clearSource);
clearSource.onclick=guard(async()=>{await flushDraft();const d=draftEntry();const r=await v.draftUpdate(d.project,d.dialog,{revision:d.revision,patch:{file:'',source:null}});if(!r.ok)throw Error('Черновик изменился');d.revision=r.draft.revision;await draw()});
const bindingTitle=document.createElement('summary'),bindingInfo=document.createElement('div');
sourceBinding.append(bindingTitle,bindingInfo);
function drawSourceBinding(){
 const s=state.draft?.source;
 sourceBinding.hidden=clearSource.hidden=!s;
 $('file').readOnly=!!s;
 clearSource.disabled=!!state.draft?.sending;
 const title=s?[s.rootId.split('/').pop()+'/'+s.path,state.draft.sourceIssue].filter(Boolean).join(' · '):'';
 const info=s?['Корень: '+s.rootId,'Источник: '+s.sourceId,'Ревизия: '+s.revision,'Чтение для модели только после отправки.'].join(' · '):'';
 if(bindingInfo.textContent!==info){
  sourceBinding.open=false;
  bindingInfo.textContent=info;
 }
 if(bindingTitle.textContent!==title)bindingTitle.textContent=title;
}
function draftEntry(){const context=draftContext(),key=JSON.stringify(context);if(!localDrafts.has(key))localDrafts.set(key,{...context,key,revision:state.draft?.revision??0,pending:{},saving:null,conflict:null});return localDrafts.get(key)}
function applySharedDraft(editing){
 if(!state.draft)return;const d=draftEntry(),changed=currentDraftKey!==d.key;currentDraftKey=d.key;draftConflict=d.conflict;
 if(!changed&&(editing!==editGeneration||d.saving||Object.keys(d.pending).length||d.conflict))return;
 if(state.draft.revision<d.revision)return;d.revision=state.draft.revision;
 for(const field of draftFields)if(typeof state.draft[field]==='string'&&$(field).value!==state.draft[field]){$(field).value=state.draft[field];if(field==='mcpConnection')drawMCPModelTools();}
 if(changed&&Object.keys(d.pending).length)for(const [field,value] of Object.entries(d.pending))$(field).value=value;
 // Keep the durable draft intact until Core confirms success. A rejected request restores it.
 if(state.draft.sending&&!state.draft.file&&!d.conflict)$('prompt').value='';
 resizePrompt();
}
function resizePrompt(){const el=$('prompt');if(!el.style)return;el.style.height='auto';el.style.height=Math.min(el.scrollHeight,compact?130:160)+'px'}
async function flushDraft(d=draftEntry()){
 if(!state.folder||!v.draftUpdate)return;if(d.saving){await d.saving;if(d.conflict)throw Error('Черновик изменён в другом окне');if(Object.keys(d.pending).length)return flushDraft(d);return}
 if(d.conflict)throw Error('Выберите, какой черновик сохранить');if(!Object.keys(d.pending).length)return;
 const patch={...d.pending};d.pending={};
 d.saving=(async()=>{try{const result=await v.draftUpdate(d.project,d.dialog,{revision:d.revision,patch});if(!result)return;if(!result.ok){d.revision=result.draft.revision;d.pending={...patch,...d.pending};d.conflict=result.draft;throw Error('Черновик изменён в другом окне')}d.revision=result.draft.revision;}catch(e){d.pending={...patch,...d.pending};throw e}finally{d.saving=null}})();
 try{await d.saving;if(Object.keys(d.pending).length)await flushDraft(d)}finally{await draw()}
}
function draftEdited(field){editGeneration++;if(state.folder){const d=draftEntry();d.pending[field]=$(field).value;flushDraft(d).catch(e=>{$('msg').textContent=e.message;drawWorkspace()})}resizePrompt();enable()}
// Only an awaited interactive refusal completion may return the cursor. Redraws
// never call this path; any later user intent cancels it, even if they return.
let composerIntent=0,resultIntent=0;
if(document.addEventListener)for(const type of ['pointerdown','keydown','focusin'])document.addEventListener(type,event=>{if(type!=='focusin'||!['send','prompt'].includes(event.target.id))composerIntent++},true);
async function returnComposer(completion,ticket){
 if(!completion?.composerReturn)return;
 const eligible=()=>ticket.intent===composerIntent&&ticket.context===JSON.stringify(draftContext())&&!document.hidden&&document.hasFocus?.()&&$('settingsDrawer').hidden&&!draftConflict&&(document.activeElement===document.body||document.activeElement===$('send')||document.activeElement===$('prompt'));
 if(eligible()&&await v.claimComposerReturn(completion.composerReturn)&&eligible())$('prompt').focus?.({preventScroll:true});
}
function openSettings(target){productShell?.settingsOpened();composerIntent++;resultIntent++;$('settingsDrawer').hidden=false;const el=target?$(target):$('closeSettings');if(el){let parent=el;while(parent&&parent!==$('settingsDrawer')){if(parent.tagName==='DETAILS')parent.open=true;parent=parent.parentElement}el.focus?.();el.scrollIntoView?.({block:'nearest'})}}
function leaveDrawer(next){
 if($('settingsDrawer').hidden)return next();
 const proceed=()=>{quickAccessUI?.close();$('settingsDrawer').hidden=true;next()};
 if(window.scheduleEditor?.leave)return window.scheduleEditor.leave(proceed);
 proceed();
}
function closeSettings(){leaveDrawer(()=>{if(!productShell?.settingsClosed())$('prompt').focus?.()})}
// Capture before navigation/async redraws: a textarea selection is local UI state,
// not a Core contract or permission. Keep the bookmark only in its owning panel.
let draftBookmark=null;
function captureDraftSelection(){
 if(!compact)return;const el=$('prompt');
 draftBookmark={context:JSON.stringify(draftContext()),prompt:el.value,start:el.selectionStart,end:el.selectionEnd,direction:el.selectionDirection};
}
if(document.addEventListener)for(const type of ['select','keyup','pointerup','focusout'])document.addEventListener(type,event=>{if(event.target===$('prompt'))captureDraftSelection()},true);
async function focusDraft(){
 if(compact){$('settingsDrawer').hidden=true;await draw()}
 else if(productShell)await productShell.navigate({route:'chat'});
 if(!$('settingsDrawer').hidden)return;
 const bookmark=draftBookmark;draftBookmark=null;
 $('prompt').focus?.({preventScroll:true});
 if(compact&&bookmark&&bookmark.context===JSON.stringify(draftContext())&&bookmark.prompt===$('prompt').value&&!draftConflict)$('prompt').setSelectionRange?.(bookmark.start,bookmark.end,bookmark.direction);
}
$('returnToDraft').onclick=guard(async()=>{await flushDraft();await v.panel()});
let selectedPending=null,pendingProject=null,pendingNavigation=null;
// ID fields remain in the DOM for copying, but are never the primary heading.
const inspectorIDs=$('inspectorRunId').parentElement;
if(inspectorIDs){const details=document.createElement('details'),label=document.createElement('summary');label.textContent='Технические ID';details.append(label,$('inspectorRunId'),$('inspectorCheckpoint'));inspectorIDs.append(details)}
function navigationContext(){
 const target=state.backgroundOpen,run=(state.runs??[]).find(r=>r.id===target?.runId);
 const valid=!!target&&(!target.projectId||target.projectId===state.folder)&&!!run;
 const request=state.backgroundRequest;
 const exact=valid&&!!request&&request.runId===target.runId&&request.id===target.checkpointId;
 return {target,run:valid?run:null,request:exact?request:null,valid};
}
let inspectorResult=null;
function drawInspectorArtifacts(run){
 const rows=run?window.vardoResultView.inspectorArtifacts(run):[];
 const key=rows.length?JSON.stringify(rows):null;
 if(key!==(inspectorResult?.key??null)){
  inspectorResult?.section.remove();inspectorResult=null;
  if(rows.length){
   const section=document.createElement('div');section.id='inspectorResult';
   const view={key,section,buttons:[],opening:false};inspectorResult=view;
   for(const {name,artifact,receipt} of rows){
    const item=document.createElement('section'),file=document.createElement('p');file.className='inspector-result-name';file.textContent=name;
    const open=action('Открыть результат',async()=>{
     if(inspectorResult!==view||view.opening||state.busy)return;
     view.opening=true;for(const button of view.buttons)button.disabled=true;
     try{await artifactCall({operation:'open',runId:run.id,artifactId:artifact.id},()=>inspectorResult===view)}
     finally{view.opening=false;if(inspectorResult===view)for(const button of view.buttons)button.disabled=!!state.busy}
    });
    const details=document.createElement('details'),summary=document.createElement('summary'),proof=document.createElement('pre');
    summary.textContent='Происхождение, SHA-256 и квитанция';proof.textContent=JSON.stringify({artifact,receipt},null,2);details.append(summary,proof);
    item.append(file,open,details);section.append(item);view.buttons.push(open);
   }
   $('inspectorReason').after(section);
  }
 }
 if(inspectorResult)for(const button of inspectorResult.buttons)button.disabled=!!state.busy||inspectorResult.opening;
 return rows.length>0;
}
function drawInspector(){
 const {target,run,request,valid}=navigationContext(),el=$('taskInspector');
 el.hidden=compact||!target;
 for(const field of ['inspectorTitle','inspectorStatus','inspectorReason','inspectorRunId','inspectorCheckpoint'])$(field).textContent='';
 delete el.dataset.runId;delete el.dataset.checkpointId;
 if(el.hidden){drawInspectorArtifacts(null);return;}
 el.dataset.runId=target.runId;el.dataset.checkpointId=target.checkpointId??'';
 $('inspectorRunId').textContent='Run ID · '+target.runId;
 $('inspectorCheckpoint').textContent=target.checkpointId?'Запрос · '+target.checkpointId:'';
 $('inspectorTitle').textContent=run?.prompt??'Поручение недоступно';
 const stale=!valid||(target.checkpointId&&!request);
 const view=request?requestPresentation(request):null;
 $('inspectorStatus').textContent=stale?'Контекст запроса изменился или больше недоступен':view?view.status:window.vardoResultView.taskLabel(run,state.queue);
 const resultRun=stale||view||run?.waitingApproval?null:run;
 const hasFile=drawInspectorArtifacts(resultRun);
 const result=resultRun?window.vardoResultView.summarizeRun({...resultRun,artifacts:[]}):null;
 $('inspectorReason').textContent=stale?'':view?view.reason:waitingReason(run)||(result&&result.outcome!=='active'&&!hasFile?result.summary:'');
}
function waitingReason(run){return window.vardoResultView.waitingReason(run)}
// A retained preview describes the original action, not a current permission ask.
// Both surfaces derive presentation from the same exact Core checkpoint state.
function requestPresentation(request){
 const waiting=request.state==='waiting_approval';
 const labels={waiting_approval:'Нужно ваше решение',denied:'Запрос отклонён',cancelled:'Запрос отменён',invalidated:request.reason==='DEADLINE_EXPIRED'?'Срок запроса истёк':'Запрос больше не действует',succeeded:'Действие завершено',responding:'Решение проверяется Core',dispatched:'Действие выполняется',unknown:'Исход неизвестен — нужна проверка'};
 const reasons={APPROVAL_DENIED:'Вы отклонили запрос.',DEADLINE_EXPIRED:'Время ожидания решения истекло.',USER_CANCELLED:'Вы отменили запрос.'};
 return {waiting,status:labels[request.state]??'Запрос больше не действует',reason:waiting?waitingReason({waitingApproval:request.preview??{}}):reasons[request.reason]??request.reason??''};
}
function drawRequest(){
 const {target,request,run}=navigationContext();
 const visible=!compact&&!!request;
 $('requestView').hidden=!visible;if(!visible){delete $('requestView').dataset.runId;delete $('requestView').dataset.checkpointId;$('requestReason').textContent='';$('requestDecision').hidden=true;$('requestDecision').disabled=true;$('requestDecision').onclick=null;return;}
 $('requestView').dataset.runId=run?.id??target.runId;$('requestView').dataset.checkpointId=request.id;
 $('requestTitle').textContent=run?.prompt??'Запрос поручения';
 const view=requestPresentation(request);
 $('requestStatus').textContent=view.status;
 $('requestReason').textContent=view.reason;
 $('requestDetails').textContent=JSON.stringify(request,null,2);
 $('requestDecision').hidden=!view.waiting;
 $('requestDecision').disabled=!view.waiting;
 $('requestDecision').onclick=view.waiting?guard(async()=>{await flushDraft();await v.backgroundReview(state.folder,{id:request.id,digest:request.digest});await draw()}):null;
}
$('pendingSelect').onchange=guard(async()=>{selectedPending=$('pendingSelect').value;await draw()});
let retryChat;
function primaryPlan(runs,dialog){
 const plans=(runs||[]).filter(r=>r.dialogId===dialog&&r.plan026);
 return plans.find(r=>r.plan026.state==='running')||plans[0];
}
function previewPlan(body,raw){
 let plan;
 try{
  const block=/^```(?:json)?[ \t]*\r?\n([\s\S]*)\r?\n[ \t]*```$/i.exec(raw.trim());
  plan=JSON.parse(block?block[1]:raw);
 }catch{return}
 if(plan?.schema!==1||typeof plan.goal!=='string'||!Array.isArray(plan.steps)||!plan.steps.length||plan.steps.length>8||
  !plan.steps.every(s=>typeof s?.action==='string'&&typeof s.id==='string'&&Array.isArray(s.dependsOn)&&s.dependsOn.every(id=>typeof id==='string')))return;
 const heading=document.createElement('strong'),list=document.createElement('ol');
 heading.textContent='Предложение модели · '+plan.goal;
 for(const step of plan.steps){
  const item=document.createElement('li');
  item.textContent=step.id+' · '+step.action+(step.dependsOn.length?' (после '+step.dependsOn.join(', ')+')':'');
  list.append(item);
 }
 const details=document.createElement('details'),summary=document.createElement('summary'),pre=document.createElement('pre');
 summary.textContent='Исходный ответ модели';pre.textContent=raw;details.append(summary,pre);
 body.replaceChildren(heading,list,details);
}
function renderRun(r){
 const a=document.createElement('article'),view=window.vardoResultView.summarizeRun(r);a.dataset.runId=r.id;a.dataset.outcome=view.outcome;
 if(!compact&&navigationContext().run?.id===r.id){
  a.setAttribute('aria-current','true');a.setAttribute('aria-label','Выбрано: '+r.prompt);
  const mark=document.createElement('p');mark.className='selection-marker';mark.textContent='Выбрано';a.append(mark);
 }
 const title=document.createElement('h3');title.textContent=r.prompt;const status=document.createElement('p');status.className='run-status';status.textContent=view.label;const body=document.createElement('div');body.className='result-summary';body.textContent=r.file===''&&r.result?r.result:view.summary;if(!compact&&r.file===''&&r.result&&r.status==='Завершено')window.vardoAnswers025?.format(body,r.result);body.hidden=view.outcome==='active'&&view.summary===view.label;a.append(title,status,body);
 if(!compact&&r.answerSource&&r.status==='Завершено'){
  const link=document.createElement('details'),caption=document.createElement('summary');
  caption.textContent='Источник · '+r.answerSource.path;
  link.className='source032';link.append(caption,r.answerSource.rootId+' · SHA-256 при ответе: '+r.answerSource.revision);a.append(link);
  if(r.dialogId===state.dialogState?.activeDialogId){
   const request={op:'saveAnswer',id:r.id,dialog:r.dialogId,folder:state.folder};
   a.append(action('Открыть источник',async()=>{
    const out=await v.steps026({...request,op:'openAnswerSource'});
    if(state.folder!==request.folder||state.dialogState?.activeDialogId!==request.dialog)return;
    if(!out||out.revision!==r.answerSource.revision){
     exportNotes032.set(r.id,out?.cancelled?'Просмотр отменён.':'Источник изменён или недоступен. Проверьте файл и права.');
     await draw();return;
    }
    const viewer=document.createElement('dialog'),content=document.createElement('pre');
    viewer.className='sourceView032';content.textContent=out.text;
    viewer.append(r.answerSource.path+' · SHA-256 '+out.revision,content,action('Вернуться к чату',()=>viewer.close()));
    viewer.onclose=()=>{viewer.remove();if(state.folder===request.folder&&state.dialogState?.activeDialogId===request.dialog)$('prompt').focus()};
    document.body.append(viewer);viewer.showModal();
   }));
   a.append(action('Сохранить результат…',async()=>{
    exportNotes032.set(r.id,await v.steps026(request));await draw();
   }));
   if(exportNotes032.has(r.id)){
    const note=document.createElement('p');note.setAttribute('role','status');note.textContent=exportNotes032.get(r.id);a.append(note);
   }
  }
 }
 if(!compact&&r.plan026&&r.dialogId===state.dialogState?.activeDialogId&&$('dialogHistory').value==='dialog'){
  const {id,pos,state:phase,version}=r.plan026;
  const label=r.plan026.paused?'План на паузе':{hidden:'Результаты скрыты',cancelled:'План отменён',draft:version?'Черновик плана':'Проверить и утвердить план',ready:'Запустить шаг '+(pos+1),running:'Выполняется шаг '+(pos+1),review:'Проверить результат',interrupted:'Шаг прерван',done:'План выполнен'}[phase];
  const folder=state.folder;
  if(r.id===id&&phase!=='hidden')previewPlan(body,r.result);
  if(!['draft','review'].includes(phase)||primaryPlan(state.dialogRuns,r.dialogId)?.plan026.id!==id)a.append(action(label,async()=>{await flushDraft();await window.openSteps026(v,folder,id,draw)}));
 }
 if(!compact&&r.plain025&&r.status==='Завершено'&&r.dialogId===state.dialogState?.activeDialogId&&$('dialogHistory').value==='dialog')window.pointMenu025?.(a,{project:state.folder,dialog:r.dialogId,answer:r.id});
 if(!compact&&!r.plain025&&r.file===''&&r.status==='Завершено'&&r.dialogId===state.dialogState?.activeDialogId&&$('dialogHistory').value==='dialog'){
  const info=document.createElement('details'),label=document.createElement('summary');label.textContent='Почему нет точки?';info.append(label,'В ответах с вложениями и старых проектных ответах 0.2.4 без отметки об отсутствии вложений контрольная точка недоступна.');a.append(info);
 }
 if(r.recovery&&!compact&&r.id===state.dialogRuns?.[0]?.id&&$('dialogHistory').value==='dialog'){
  if(r.recovery.finishReason==='length'){
   const tip=document.createElement('small');
   tip.textContent='Лимит можно изменить в настройках проекта. Повтор отправит тот же запрос выбранной модели с текущим лимитом.';
   a.append(tip);
  }
  if(r.recovery.action==='settings')a.append(action('Открыть настройки',()=>v.open020()));
  else if((r.recovery.action==='retry'||r.recovery.action==='resumePlan'&&retryChat?.profile026==='plan')&&retryChat?.dialog===r.dialogId&&retryChat.text===r.prompt){
   const attempt=retryChat;
   a.append(action(r.recovery.action==='resumePlan'?'Продолжить подготовку плана':'Повторить',async()=>{
    if(!a.isConnected||state.dialogRuns?.[0]?.id!==r.id)throw Error('Откройте последнюю попытку.');
    await sendProject(attempt);
   },submitting||!!state.draft?.sending));
  }
 }
 const facts=!compact&&$('dialogHistory').value==='dialog'&&r.dialogId===state.dialogState?.activeDialogId
  &&window.vardoFacts026?.append(a,r,state.dialogRuns);
 if(r.historyLimited){const hint=document.createElement('small');hint.className='history025';hint.textContent='Часть истории не вошла в запрос. ';
  if(!facts&&r.status==='Завершено'&&/\d/.test(r.result))hint.textContent+='Даты и суммы не проверены по первоисточнику. ';
  hint.textContent+='Чтобы уточнить ответ, повторите важные детали или приложите исходный файл.';a.append(hint)}
 if(r.validatedMCPResults?.length){const note=document.createElement('p');note.className='run-status';note.textContent='Данные инструмента · не проверены независимо';a.append(note)}
 const reason=waitingReason(r);if(reason){const pending=document.createElement('p');pending.className='pending-reason';pending.textContent=reason;a.append(pending)}
 const navigate=action('Открыть запуск',async()=>{await flushDraft();await v.focusRun(r.id)});navigate.dataset.focusRun=r.id;a.append(navigate);
 runArtifacts(a,r);
 evidenceActions(a,r);
 const technical=document.createElement('details'),label=document.createElement('summary');label.textContent='Технические детали';technical.className='run-technical';technical.append(label);
 const meta=document.createElement('pre');meta.textContent=JSON.stringify({runId:r.id,status:r.status,model:r.model,file:r.file,route:r.route??'Нет подтверждённой dialog-route привязки',result:r.result,proposal:r.proposal,partial:r.partial},null,2);technical.append(meta);
 if(r.result){const output=document.createElement('pre');output.className='run-output';output.textContent=r.result;technical.append(output)}
 if(r.proposal){const p=document.createElement('pre');p.className='proposal-provenance';p.textContent=JSON.stringify(r.proposal,null,2);technical.append(p)}
 for(const result of r.validatedMCPResults??[]){const proof=document.createElement('pre');proof.className='mcp-validated-result';proof.dataset.tool=result.tool;proof.dataset.callId=result.callId;proof.textContent='Проверенный Core результат MCP · '+result.tool+' · '+result.connectionId+'\nДанные инструмента, не утверждение модели\n'+JSON.stringify(result.structuredContent,null,2);technical.append(proof)}
 if(r.technicalEvidence?.length){const evidence=document.createElement('pre');evidence.className='run-evidence';evidence.textContent=JSON.stringify(r.technicalEvidence,null,2);const note=document.createElement('p');note.textContent='Сохранённые квитанции и данные инструмента · исторический журнал, не новое выполнение и не независимая проверка';technical.append(note,evidence)}
 if(r.events){const events=document.createElement('pre');events.className='run-events';events.textContent=r.events;technical.append(events)}a.append(technical);return a;
}
function drawWorkspace(){
 const route=dialogRoute();$('dialogNavigation').hidden=!(state.dialogState?.dialogs.length);$('connectionSummary').textContent=(compact?'':'Подключение чата: ')+(route?(route.model.length>32?route.model.slice(0,29)+'…':route.model):'Модель не подключена');$('projects').title=state.folder??'';$('connectionSummary').title=route?route.model+' · '+route.origin+' · '+route.connectionId:'';
 let step=null;if(!state.folder)step=['Выберите проект для нового поручения.','Выбрать проект',()=>v.choose()];
 else if(!state.dialogState?.defaultConnectionId&&!route)step=['Подключите локальную модель.','Подключить модель',()=>openSettings('localModel')];
 else if(!route)step=['Создайте диалог с выбранной моделью.','Новый диалог',()=>v.dialogCreate(state.folder)];
 else if(!$('file').value&&!state.draft?.source&&$('runMode').value==='result'&&$('modelFamily').value==='builtin'&&!$('memoryInclude').checked&&!$('skillsInclude').checked)step=null;
 else if(!state.project?.sources.some(s=>s.enabled&&s.root===state.folder))step=['Добавьте файл, который можно передать модели.','Добавить источник',()=>openSettings('sourceFile')];
 else if(!draftSourceAvailable())step=['Выберите разрешённый источник поручения.','Выбрать источник',()=>{$('file').focus?.();$('file').showPicker?.()}];
 if(pendingProject!==state.folder||pendingNavigation!==JSON.stringify(state.backgroundOpen)){selectedPending=null;pendingProject=state.folder;pendingNavigation=JSON.stringify(state.backgroundOpen)}
 const {active,pending}=window.vardoResultView.panelTask(state,selectedPending);
 // Setup for a new draft belongs beside its composer, not the existing Run.
 const besideComposer=compact&&!!pending.length&&!!step;
 $('setupNotice').hidden=!step||besideComposer;if(step){$('setupMessage').textContent=step[0];$('setupNext').textContent=step[1];$('setupNext').onclick=guard(async()=>{await flushDraft();await step[2]();await draw()})}
 $('composerHint').hidden=!(compact&&pending.length);$('composerHint').textContent=compact&&pending.length?(step?.[1]||'Отдельное сообщение')+' — для нового поручения.':'';
 $('activeTask').hidden=!active||(!compact&&!!navigationContext().run);$('taskReason').textContent=waitingReason(active);$('taskReason').hidden=!$('taskReason').textContent;
 $('pendingChoice').hidden=pending.length<2;$('pendingCount').textContent='Ждут решения: '+pending.length;
 const choices=pending.map(r=>[r.id,r.prompt+' · '+waitingReason(r)]),signature=JSON.stringify(choices);
 if($('pendingSelect').dataset.choices!==signature){$('pendingSelect').replaceChildren(...choices.map(([id,text])=>new Option(text,id)));$('pendingSelect').dataset.choices=signature}
 if(active){$('pendingSelect').value=active.id;$('activeTask').dataset.runId=active.id;$('activeTask').dataset.checkpointId=active.waitingApproval?.id??'';$('taskStatus').textContent=window.vardoResultView.taskLabel(active,state.queue);$('taskPrompt').textContent=active.prompt;$('openTask').textContent=active.waitingApproval?'Посмотреть запрос':'Открыть поручение';$('openTask').dataset.runId=active.id;$('openTask').dataset.checkpointId=active.waitingApproval?.id??'';$('openTask').onclick=guard(async()=>{captureDraftSelection();await flushDraft();await v.focusRun(active.id,...(active.waitingApproval?[active.waitingApproval.id]:[]))})}
 if(compact)for(const article of $('runs').children)article.hidden=article.dataset.runId===active?.id;
 $('emptyConversation').hidden=!![...$('runs').children].some(a=>!a.hidden)||!!active;
 drawRequest();drawInspector();
 const d=draftEntry();draftConflict=d.conflict;$('draftConflict').hidden=!d.conflict;if(d.conflict)$('draftConflictText').textContent='Черновик изменён в другом окне. Ваш ввод сохранён до выбора: '+(d.pending.prompt??$('prompt').value);
}

function clearArtifact(){$('artifactViewer').hidden=true;delete $('artifactViewer').dataset.runId;$('artifactText').textContent='';$('artifactMeta').textContent='';$('artifactFileName').textContent='';$('artifactTaskTitle').textContent='';artifactBinding=null;artifactOrigin=null;artifactFocus=null}
let artifactOrigin=null,artifactFocus=null,resultReturn=null,resultNotice=null,pendingRowsKey;
const artifactScope=()=>JSON.stringify({project:state.folder,epochs:state.artifactEpochs});
const targetKey=()=>JSON.stringify(state.backgroundOpen??null);
const artifactName=a=>a.path?.split('/').at(-1)??'Файл результата';
for(const type of ['pointerdown','keydown','focusin'])document.addEventListener?.(type,event=>{
 if(type!=='focusin'||event.target===$('prompt')||$('settingsDrawer').contains?.(event.target))resultIntent++;
 if(type==='focusin'&&$('artifactViewer').contains?.(event.target))artifactFocus=event.target;
},true);
function publishArtifact(origin,text,position=null){
 const viewer=$('artifactViewer');artifactOrigin=origin;artifactBinding=artifactScope();viewer.dataset.runId=origin.runId;
 $('artifactFileName').textContent=artifactName(origin.artifact);$('artifactTaskTitle').textContent=origin.title??'Поручение';
 $('artifactMeta').textContent=JSON.stringify(origin.artifact,null,2);$('artifactText').textContent=text;
 viewer.hidden=false;viewer.tabIndex=-1;
 const focus=position?.focus?.isConnected?position.focus:viewer;
 focus.focus?.({preventScroll:true});artifactFocus=focus;
 viewer.scrollTop=position?.outerOffset??0;
 $('artifactText').scrollTop=position?.offset??0;
 if(position?.conversation!==undefined)$('conversation').scrollTop=position.conversation;
}
function savedArtifactMatches(origin){
 const {project,runId,artifact}=origin,epochs=state.artifactEpochs;
 if(project!==state.folder||!Number.isSafeInteger(epochs?.contextEpoch)||!Number.isSafeInteger(epochs?.capabilityEpoch))return false;
 // Memory-derived results can require a separate live lease. No new read or
 // confirmation is permitted on return, so never restore those from memory.
 if(!Array.isArray(artifact.memoryLineage)||artifact.memoryLineage.length)return false;
 const row=state.runs?.find(r=>r.id===runId&&r.folder===project)??state.dialogRuns?.find(r=>r.id===runId&&r.folder===project);
 return (row?.artifacts??[]).some(a=>a.kind==='Artifact'&&a.id===artifact.id&&a.creatorRunId===runId&&a.projectId===project&&a.sha256===artifact.sha256&&a.identity===artifact.identity&&a.path===artifact.path);
}
function dropResultReturn(){if(resultReturn)resultReturn.snapshot=null;resultReturn=null}
function reconcileResultReturn(){
 const visit=resultReturn;
 if(visit){
  const {target}=navigationContext(),atB=target?.runId===visit.toRun&&target.checkpointId===visit.toCheckpoint;
  if(visit.origin.project!==state.folder||!(visit.phase==='going'?(targetKey()===visit.from||atB):visit.phase==='parked'?targetKey()===visit.parked:(targetKey()===visit.parked||target?.runId===visit.origin.runId)))dropResultReturn();
  else if(visit.scope!==artifactScope()||!savedArtifactMatches(visit.origin))visit.snapshot=null;
 }
 if(resultNotice&&(resultNotice.project!==state.folder||resultNotice.runId!==navigationContext().run?.id))resultNotice=null;
 $('resultNotice').hidden=!resultNotice;$('resultNotice').textContent=resultNotice?.text??'';
}
async function settledDraw(){let p=draw();await p;while(p!==latestDraw){p=latestDraw;await p}}
async function focusOther(runId,checkpointId){
 const from=targetKey(),project=state.folder,intent=resultIntent;
 const origin=artifactOrigin;
 const visit=origin&&navigationContext().run?.id===origin.runId?{origin,scope:artifactBinding,from,toRun:runId,toCheckpoint:checkpointId,phase:'going',snapshot:{text:$('artifactText').textContent,offset:$('artifactText').scrollTop,outerOffset:$('artifactViewer').scrollTop,conversation:$('conversation').scrollTop,focus:artifactFocus}}:null;
 dropResultReturn();resultReturn=visit;resultNotice=null;
 try{
  await flushDraft();if(resultIntent!==intent||state.folder!==project||targetKey()!==from||resultReturn!==visit)return;
  await v.focusRun(runId,checkpointId);await settledDraw();
  if(visit&&resultReturn===visit&&navigationContext().target?.runId===runId&&navigationContext().target?.checkpointId===checkpointId){visit.phase='parked';visit.parked=targetKey();drawOtherTasks()}
 }finally{if(visit&&resultReturn===visit&&visit.phase==='going'){dropResultReturn();drawOtherTasks()}}
}
$('resultReturnButton').onclick=guard(async()=>{
 const visit=resultReturn,intent=resultIntent;if(!visit||visit.phase!=='parked')return;
 // Reconcile against a fresh host snapshot before navigating at all. The
 // destination must still be B and the project must not have changed.
 try{await settledDraw()}catch{visit.snapshot=null;if(resultReturn===visit&&resultIntent===intent)throw Error('Не удалось подтвердить актуальный доступ. Просмотр закрыт.');return}
 if(resultIntent!==intent||resultReturn!==visit||visit.phase!=='parked'||targetKey()!==visit.parked)return;
 visit.phase='returning';visit.intent=intent;drawOtherTasks();
 try{
  await v.focusRun(visit.origin.runId);
  try{await settledDraw()}catch{visit.snapshot=null}
  if(resultReturn!==visit||resultIntent!==intent)return;
  if(navigationContext().run?.id!==visit.origin.runId)throw Error('Не удалось подтвердить доступ. Просмотр закрыт.');
  if(visit.snapshot&&visit.scope===artifactScope()&&savedArtifactMatches(visit.origin)){
   const snapshot=visit.snapshot,origin=visit.origin;
   publishArtifact({...origin,current:()=>navigationContext().run?.id===origin.runId&&savedArtifactMatches(origin)},snapshot.text,snapshot);
  }else resultNotice={project:state.folder,runId:visit.origin.runId,text:'Просмотр закрыт: доступ изменился или его актуальность не подтверждена. Открыть файл снова можно только явно.'};
 }finally{visit.snapshot=null;if(resultReturn===visit)resultReturn=null;reconcileResultReturn();drawOtherTasks()}
});
// Key by both navigation scope and checkpoint. Keep surviving nodes in place:
// even re-appending a focused node would detach it and lose keyboard focus.
const pendingCards=new Map();
function drawOtherTasks(){
 const selected=navigationContext().run?.id,project=state.folder;
 const pending=!compact&&selected?(state.runs??[]).filter(r=>r.id!==selected&&r.waitingApproval?.state==='waiting_approval'):[];
 const rows=pending.map(r=>[r.id,r.waitingApproval.id,r.prompt,waitingReason(r)]),key=JSON.stringify([project,selected,rows]);
 if(key!==pendingRowsKey){
  pendingRowsKey=key;const strip=$('otherPending');strip.hidden=!rows.length;
  const current=new Set();
  for(const [runId,checkpointId,title,reason] of rows){
   const identity=JSON.stringify([project,selected,runId,checkpointId]);current.add(identity);
   let card=pendingCards.get(identity);
   if(!card){
    const row=document.createElement('div'),copy=document.createElement('div'),label=document.createElement('strong');
    row.dataset.runId=runId;row.dataset.checkpointId=checkpointId;copy.className='pending-copy';label.textContent='Другое поручение ждёт решения';
    const name=document.createElement('span'),details=document.createElement('details'),summary=document.createElement('summary'),full=document.createElement('span'),why=document.createElement('p');
    why.className='pending-reason';details.append(summary,full);copy.append(label,name,details,why);
    const button=action('Перейти к поручению',async()=>{if(pendingCards.get(identity)===card)await focusOther(runId,checkpointId)});
    row.append(copy,button);card={row,name,details,summary,full,why,button};pendingCards.set(identity,card);strip.append(row);
   }
   if(card.title!==title){card.title=title;card.button.setAttribute('aria-description',title);
    card.name.hidden=title.length>72;card.details.hidden=!card.name.hidden;card.name.textContent=title;
    card.summary.textContent=title;card.summary.setAttribute('aria-label','Полное название: '+title);card.full.textContent=title;
   }
   if(card.why.textContent!==reason)card.why.textContent=reason;
  }
  for(const [id,card] of pendingCards)if(!current.has(id)){pendingCards.delete(id);card.row.remove()}
 }
 const visit=resultReturn,show=!compact&&visit?.phase==='parked';
 $('resultReturn').hidden=!show;$('resultReturnFile').textContent=show?artifactName(visit.origin.artifact):'';
}
$('artifactBack').onclick=guard(async()=>{const origin=artifactOrigin;clearArtifact();if(!origin||origin.project!==state.folder)return;if(![...$('runs').children].some(a=>a.dataset.runId===origin.runId)){$('dialogHistory').value='project';await draw()}const article=[...$('runs').children].find(a=>a.dataset.runId===origin.runId);if(article){article.tabIndex=-1;article.scrollIntoView?.({block:'start'});article.focus?.({preventScroll:true})}});
async function artifactCall(request,current=null){
 dropResultReturn();resultNotice=null;clearArtifact();drawOtherTasks();
 if(!compact&&!current&&request.operation==='open'){
  const project=state.folder;if(navigationContext().run?.id!==request.runId){await v.focusRun(request.runId);await settledDraw()}
  current=()=>state.folder===project&&navigationContext().run?.id===request.runId;
  if(!current())return;
  // The legacy schedule history can reopen an already-selected Run from a
  // different hub. No new focusRun broadcast is guaranteed in that case.
  if(productShell&&$('shellConversation').hidden)await productShell.navigate({route:'runs',projectId:project,runId:request.runId},{restore:true});
  if(!current())return;$('settingsDrawer').hidden=true;
 }
 const result=await v.artifact(request);if(current&&!current())return;if(!result.ok)throw Error(result.code);
 let refresh=draw();await refresh;
 // A discarded draw has not reconciled the selected Run. Wait for the newer
 // draw before publishing, without starting another read or stealing focus.
 while(current&&current()&&refresh!==latestDraw){refresh=latestDraw;await refresh}
 if(request.operation!=='open'||(current&&!current()))return;
 if(state.folder!==result.artifact.projectId||JSON.stringify(state.artifactEpochs)!==JSON.stringify(result.epochs))throw Error('STALE_ARTIFACT_VIEW');
 const run=state.runs?.find(r=>r.id===request.runId)??state.dialogRuns?.find(r=>r.id===request.runId);
 publishArtifact({project:state.folder,runId:request.runId,current,artifact:result.artifact,title:run?.prompt},result.text);
}
function runArtifacts(a,r){a.dataset.runId=r.id;if(r.extraction){const p=document.createElement('pre');p.className='extraction-bounds';p.textContent='Границы extraction · '+JSON.stringify(r.extraction,null,2)+'\nИзучены только выданные единицы поддержанного содержимого; это не подтверждает понимание моделью.';const bounds=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Границы извлечения';bounds.append(summary,p);a.append(bounds);for(const format of ['md','txt','csv']){const b=action('Сохранить extraction '+format.toUpperCase()+'…',()=>artifactCall({operation:'export',sourceRunId:r.id,format}),!!state.busy);b.dataset.export=format;a.append(b)}}for(const artifact of r.artifacts??[]){const p=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Метаданные файла · '+artifact.format;p.className='artifact-provenance';const meta=document.createElement('pre');meta.textContent=JSON.stringify(artifact,null,2);p.append(summary,meta);const b=action(artifact.format==='md'?'Открыть Markdown':'Открыть '+artifact.format.toUpperCase(),()=>artifactCall({operation:'open',runId:r.id,artifactId:artifact.id}),!!state.busy);b.dataset.artifactId=artifact.id;a.append(b,p)}}
let openedBackgroundRun=null;
let memorySelected=null,memoryBinding=null,memoryCandidateSelected=null;
function evidenceActions(container,run){
 const project=state.folder;
 if(run.extraction){const others=state.runs.filter(r=>r.folder===project&&r.id!==run.id&&r.extraction);if(others.length){const details=document.createElement('details'),title=document.createElement('summary');title.textContent='Сопоставить этот документ с другими…';details.append(title);const choices=[];
  for(const other of others){const label=document.createElement('label'),box=document.createElement('input');box.type='checkbox';choices.push([box,other.id]);label.append(box,document.createTextNode(other.file+' · '+other.id));details.append(label)}
  details.append(action('Сохранить сопоставление в Markdown…',()=>{if(state.folder!==project)throw Error('STALE_SCOPE');return artifactCall({operation:'compare',sourceRunIds:[run.id,...choices.filter(([b])=>b.checked).map(([,id])=>id)]})},!!state.busy));container.append(details)}}
 const source=state.project?.sources.find(s=>s.enabled&&s.root===project&&s.file===run.file);
 if(source&&run.status==='Завершено')for(const result of run.validatedMCPResults??[])container.append(action('Сохранить основания в память: '+source.file+' + '+result.tool+'…',()=>{if(state.folder!==project)throw Error('STALE_SCOPE');return memoryCall({operation:'captureEvidence',sourceId:source.id,runId:run.id,operationId:result.operationId})},!!state.busy));
}
function showCandidates(rows){$('memoryList').replaceChildren(...rows.map(r=>{const row=document.createElement('pre');row.dataset.candidateId=r.id;row.textContent=r.text+'\n'+r.status+' · '+r.assertion+'\n'+JSON.stringify(r.evidence,null,2);row.append(action('Выбрать / редактировать кандидат',()=>{memoryCandidateSelected=r;$('memoryText').value=r.text;$('memoryAccept').disabled=!!state.busy},!!state.busy),action('Отклонить…',()=>memoryCall({operation:'resolve',id:r.id,decision:'reject',text:null}),!!state.busy));return row}))}
$('memorySettings').onclick=guard(()=>memoryCall({operation:'settings'}));
$('memoryRule').onclick=guard(()=>memoryCall({operation:'rule',level:$('memoryRuleLevel').value,mode:$('memoryRuleMode').value,sourceId:$('memoryRuleLevel').value==='source'?$('memorySource').value||null:null}));
$('memoryCandidate').onclick=guard(()=>memoryCall({operation:'candidate',text:$('memoryText').value,sourceId:$('memorySource').value||null,assertion:$('memoryAssertion').value,targetId:memorySelected?.id??null,targetRevision:memorySelected?.revision??null}));
$('memoryCandidates').onclick=guard(()=>memoryCall({operation:'candidates'}));
$('memoryAccept').onclick=guard(()=>memoryCall({operation:'resolve',id:memoryCandidateSelected.id,decision:'accept',text:$('memoryText').value}));
function clearMemory(){memoryCandidateSelected=null;$('memoryAccept').disabled=true;$('memoryModesResult').textContent='';memorySelected=null;memoryBinding=null;$('memoryInclude').checked=false;$('memoryGenerate').checked=false;$('memoryList').replaceChildren();$('memoryEvidence').textContent='';$('memoryText').value='';$('memoryQuery').value='';$('memoryEdit').disabled=true}
function showMemory(rows){$('memoryList').replaceChildren(...rows.map(r=>{const row=document.createElement('pre');row.dataset.memoryId=r.id;row.textContent=r.text+'\n'+r.scope+' · revision '+r.revision+' · '+r.mode+'\n'+JSON.stringify(r.evidence,null,2);row.append(action('Выбрать для правки',()=>{memorySelected=r;$('memoryText').value=r.text;$('memoryEvidence').textContent=JSON.stringify(r,null,2);$('memoryEdit').disabled=r.project!==state.folder},r.project!==state.folder),action('Удалить запись…',()=>memoryCall({operation:'delete',id:r.id,revision:r.revision}),r.project!==state.folder),action('Создать производный локальный вид…',()=>memoryCall({operation:'derive',id:r.id,revision:r.revision}),r.project!==state.folder));
 if(r.evidence.kind==='receipt-snapshot')row.append(action('Создать Markdown из проверенного снимка…',()=>memoryCall({operation:'reportEvidence',id:r.id,revision:r.revision,path:'evidence-'+crypto.randomUUID()+'.md'}),r.project!==state.folder));return row}))}
async function memoryCall(req){clearMemory();const r=await v.memory(req);await draw();if(!r.ok)throw Error(r.code);/* A changed-event draw may supersede this draw before it updates renderer state. Recheck the authoritative current scope, not the previous render. */const current=await v.state();if(current.folder!==r.project||JSON.stringify(current.artifactEpochs)!==JSON.stringify(r.epochs))throw Error('STALE_MEMORY_VIEW');memoryBinding=JSON.stringify({project:r.project,epochs:r.epochs});if(req.operation==='candidates')showCandidates(r.result);else if(Array.isArray(r.result))showMemory(r.result);else if(r.result.status==='active')showMemory([r.result]);else if(['pending','conflict'].includes(r.result.status))showCandidates([r.result]);else $('memoryModesResult').textContent=JSON.stringify(r.result,null,2);}
$('memorySearch').onclick=guard(()=>memoryCall({operation:'search',query:$('memoryQuery').value}));
$('memoryCreate').onclick=guard(()=>memoryCall({operation:'create',scope:$('memoryScope').value,text:$('memoryText').value,sourceId:$('memorySource').value||null}));
$('memoryEdit').onclick=guard(()=>memoryCall({operation:'edit',id:memorySelected.id,revision:memorySelected.revision,text:$('memoryText').value}));
$('memoryClear').onclick=clearMemory;
const filesControls=['filesRoot','filesPath','filesRead','filesExtract','filesList','filesRevision','filesText','filesWrite','filesDestinationRoot','filesDestination','filesMove','filesQuery','filesSearchPaths','filesSearchText'];
function filesEnable(){for(const id of filesControls)$(id).disabled=!state.folder;$('filesNext').disabled=!filesPage;}
let legacyBinding=null,legacyGeneration=0;
const legacyScope=s=>JSON.stringify([s?.folder,s?.artifactEpochs,s?.core?.available!==false]);
function reconcileLegacy(s){const key=legacyScope(s);if(key===legacyBinding)return;
 const prior=legacyBinding;legacyBinding=key;legacyGeneration++;if(prior===null)return;
 filesPage=null;for(const id of ['filesResult','skillsResult','terminalResult','mcpResult'])$(id).textContent='';
 for(const id of ['filesRevision','filesText'])$(id).value='';$('skillsInclude').checked=false;clearMemory();clearArtifact();
 incomingDraft=null;const transfer=$('shellDraftTransfer');if(transfer){transfer.hidden=true;transfer.replaceChildren();}
}
async function scopedResult(invoke){const owner=legacyScope(state),generation=legacyGeneration,result=await invoke(),fresh=await v.state();
 if(generation!==legacyGeneration||fresh.core?.available===false||legacyScope(fresh)!==owner)throw Error('Контекст изменился. Результат скрыт; операция не повторялась.');return result;
}
async function filesCall(operation,cursor=null){
 let request=cursor?{...filesPage,cursor}:{operation,rootId:$('filesRoot').value};
 if(!cursor){if(['extract_document','read_text','write_text','move','list'].includes(operation))request.path=$('filesPath').value;if(operation==='extract_document')request.expectedRevision=$('filesRevision').value||null;if(operation==='write_text')Object.assign(request,{text:$('filesText').value,expectedRevision:$('filesRevision').value||null});if(operation==='move')Object.assign(request,{destinationRootId:$('filesDestinationRoot').value,destination:$('filesDestination').value,expectedRevision:$('filesRevision').value});if(['list','search_paths','search_text'].includes(operation))Object.assign(request,{limit:25,cursor:null});if(operation.startsWith('search_'))request.query=$('filesQuery').value;}
 const result=await scopedResult(()=>v.files(request));$('filesResult').textContent=JSON.stringify(result,null,2);filesPage=result.ok&&result.continuation?{...request,cursor:result.continuation}:null;
 if(result.ok&&operation==='read_text'){$('filesText').value=result.text;$('filesRevision').value=result.revision;}
 if(result.ok&&operation==='write_text')$('filesRevision').value=result.revision;
 filesEnable();if(!result.ok)throw Error(result.code+' · '+result.message);
}
for(const [id,operation] of Object.entries({filesExtract:'extract_document',filesRead:'read_text',filesList:'list',filesWrite:'write_text',filesMove:'move',filesSearchPaths:'search_paths',filesSearchText:'search_text'}))$(id).onclick=guard(()=>filesCall(operation));
$('skillsImport').onclick=guard(async()=>{$('skillsResult').textContent=JSON.stringify(await v.skillsImport(),null,2);await draw()});
$('skillsRead').onclick=guard(async()=>{$('skillsResult').textContent=JSON.stringify(await scopedResult(()=>v.skillsRead($('skillsChoice').value,$('skillsPath').value)),null,2)});
$('skillsRun').onclick=guard(async()=>{$('skillsResult').textContent=JSON.stringify(await scopedResult(()=>v.skillsScript({id:$('skillsChoice').value,path:$('skillsPath').value,argv:JSON.parse($('skillsArgv').value),cwd:state.folder})),null,2);await draw()});
$('diagnosticRule').onclick=guard(async()=>{$('skillsResult').textContent=JSON.stringify(await v.skillDiagnosticRule({file:$('file').value,id:$('skillsChoice').value,path:$('skillsPath').value,decision:$('diagnosticDecision').value}),null,2);await draw()});
$('skillsStop').onclick=guard(()=>v.cancel());
$('terminalRun').onclick=guard(async()=>{const result=await scopedResult(()=>v.terminal({executable:$('terminalExecutable').value,argv:JSON.parse($('terminalArgv').value),cwd:$('terminalCwd').value,env:JSON.parse($('terminalEnv').value),timeoutMs:Number($('terminalTimeout').value),maxOutputBytes:Number($('terminalOutputLimit').value)}));$('terminalResult').textContent=JSON.stringify(result,null,2);await draw()});
$('mcpConnect').onclick=guard(async()=>{const r=await v.mcpConnect(JSON.parse($('mcpConfig').value));$('mcpResult').textContent=JSON.stringify(r,null,2);await draw()});
 $('mcpCredentialImport').onclick=guard(async()=>{const config=JSON.parse($('mcpConfig').value);const r=await (config.auth?.type==='oauth'?v.mcpOAuthAuthorize(config):v.mcpCredentialImport(config));if(r.ok)$('mcpConfig').value=JSON.stringify(r.configuration,null,2);$('mcpResult').textContent=JSON.stringify(r,null,2);await draw()});
$('mcpCall').onclick=guard(async()=>{const r=await scopedResult(()=>v.mcpCall({connectionId:$('mcpConnection').value,tool:$('mcpTool').value,args:JSON.parse($('mcpArgs').value)}));$('mcpResult').textContent=JSON.stringify(r,null,2);await draw()});
$('mcpCancel').onclick=guard(()=>v.cancel());
$('terminalCancel').onclick=guard(()=>v.cancel());
$('filesNext').onclick=guard(()=>filesCall(filesPage.operation,filesPage.cursor));
$('swap').hidden=!compact;$('swap').textContent='Основное окно';if(compact)document.querySelector('h1').textContent='Быстрая панель';
function options(el,arr,val){el.replaceChildren(...arr.map(x=>new Option(el.id==='projects'?(state.projectLabels?.[x]||x.split('/').filter(Boolean).at(-1)||x):x,x)));if(arr.includes(val))el.value=val}
function drawMCPModelTools(){const c=(state.mcp??[]).find(c=>c.id===$('mcpConnection').value&&c.state==='ready');options($('mcpModelTool'),(c?.tools??[]).filter(t=>t.modelEligible===true).map(t=>t.name),$('mcpModelTool').value);$('mcpModelTool').dataset.catalogueRevision=c?.catalogueRevision??'';$('mcpModelTool').disabled=!c||!$('mcpModelTool').value;}
$('mcpConnection').onchange=drawMCPModelTools;
function activeDialog(){return state.dialogState?.dialogs.find(d=>d.id===state.dialogState.activeDialogId)}
function dialogRoute(){const d=activeDialog();return !d?.legacy?state.dialogState?.connections.find(c=>c.connectionId===d?.connectionId):null}
function drawDialogs(){
 const ds=state.dialogState,dialogs=ds?.dialogs??[],connections=ds?.connections??[];
 codexConnect.disabled=!state.folder||!state.codexStatus?.available;codexInfo.textContent=!state.codexStatus?.available?'Codex: адаптер не установлен':state.codexStatus.authenticated?'Codex: подписочная сессия подтверждена':'Codex: сессия не проверена. Проверка при запуске поручения.';
 $('dialogSelect').replaceChildren(...dialogs.map((d,i)=>new Option((d.legacy?'Архив · только просмотр':'Диалог '+(i+1)+' · '+(connections.find(c=>c.connectionId===d.connectionId)?.model??'модель')),d.id)));if(ds?.activeDialogId)$('dialogSelect').value=ds.activeDialogId;
 $('dialogDefault').replaceChildren(...connections.map(c=>new Option(c.model+' · '+c.origin+' · '+c.connectionId,c.connectionId)));if(ds?.defaultConnectionId)$('dialogDefault').value=ds.defaultConnectionId;
 $('dialogRoute').textContent=activeDialog()?.legacy?'Legacy history · endpoint неизвестен; продолжение запрещено':dialogRoute()?JSON.stringify({dialogId:ds.activeDialogId,...dialogRoute()},null,2):'Создайте новый диалог с явной локальной привязкой';
 for(const id of ['localModel','localOrigin','localConnection','dialogDefault','dialogHistory'])$(id).disabled=!state.folder;$('dialogSelect').disabled=!dialogs.length;$('dialogCreate').disabled=!ds?.defaultConnectionId;
}
$('localConnection').onclick=guard(async()=>{await v.localConnection(state.folder,{model:$('localModel').value,origin:$('localOrigin').value});await draw()});
const codexConnect=document.createElement('button');codexConnect.id='codexConnection';codexConnect.textContent='Подключить Codex по подписке…';codexConnect.onclick=guard(async()=>{if(!state.folder)throw Error('Выберите проект');await v.localConnection(state.folder,'codex:subscription');await draw()});$('dialogsPanel').append(codexConnect);
const codexInfo=document.createElement('p');codexInfo.id='codexAuthStatus';$('dialogsPanel').append(codexInfo);
$('dialogCreate').onclick=guard(async()=>{await flushDraft();await v.dialogCreate(state.folder);await draw()});
$('dialogSelect').onchange=guard(async()=>{const target=$('dialogSelect').value;await flushDraft();await v.dialogSelect(state.folder,target);await draw()});
$('dialogDefault').onchange=guard(async()=>{await v.dialogDefault(state.folder,$('dialogDefault').value);await draw()});
$('dialogHistory').onchange=guard(draw);
function enable(){for(const id of ['mcpConfig','mcpConnect','mcpCredentialImport','mcpConnection','mcpTool','mcpArgs','mcpCall'])$(id).disabled=!state.folder;$('mcpCancel').disabled=!state.busy;for(const id of ['terminalExecutable','terminalArgv','terminalCwd','terminalEnv','terminalTimeout','terminalOutputLimit','terminalRun'])$(id).disabled=!state.folder;$('terminalCancel').disabled=!state.busy;const p=state.project;const bound=draftSourceAvailable()||(!$('file').value&&!state.draft?.source&&$('runMode').value==='result'&&$('modelFamily').value==='builtin'&&!$('memoryInclude').checked&&!$('skillsInclude').checked);drawSourceBinding();$('send').disabled=!bound||!dialogRoute()||!$('prompt').value.trim()||!!state.draft?.sending||submitting||!!draftConflict;for(const id of ['choose','projects','model','addRoot','addSource','runMode','proposalDestination'])$(id).disabled=(!state.folder&&!['choose','projects'].includes(id));$('prompt').readOnly=!!state.draft?.sending&&!state.draft.file;$('cancel').disabled=!state.busy;filesEnable()}
function guard(fn){return async()=>{try{await fn();$('msg').textContent=''}catch(e){$('msg').textContent=e.message.replace(/^Error invoking remote method 'v:send': Error: /,'');enable()}}}
function action(label,fn,disabled=false){const button=document.createElement('button');button.textContent=label;button.disabled=disabled;button.onclick=guard(fn);return button}
let latestDraw;
function draw(){return latestDraw=drawState()}
async function drawState(){
 const generation=++drawGeneration,editing=editGeneration;let next;try{next=await v.state();}catch(error){if(generation===drawGeneration)productShell?.unavailable();throw error;}if(generation!==drawGeneration)return;
 // The reader can scroll while the state request is in flight.
 const shellBookmark=productShell?.capture();
 state=next;drawDialogs();window.scheduleEditor.render(state);$('queueLimit').value=String(state.queue.limit);$('queueState').textContent='Исполняются: '+state.queue.running+' / '+state.queue.limit+' · ожидают: '+state.queue.jobs.filter(j=>j.state!=='running').length;$('queueJobs').replaceChildren(...state.queue.jobs.map(j=>{const row=document.createElement('div');row.dataset.queueRun=j.id;row.textContent=j.id+' · '+j.state;row.append(action('Остановить запуск',()=>v.cancel(j.id),j.projectId!==state.folder));return row}));if(memoryBinding&&memoryBinding!==JSON.stringify({project:state.folder,epochs:state.artifactEpochs}))clearMemory();for(const id of ['memoryRuleLevel','memoryRuleMode','memoryRule','memorySettings','memoryAssertion','memoryCandidate','memoryCandidates','memorySearch','memoryCreate','memoryScope','memorySource','memoryText','memoryQuery'])$(id).disabled=!state.folder;$('memoryAccept').disabled=!memoryCandidateSelected;$('memoryEdit').disabled=!memorySelected||memorySelected.project!==state.folder;const memSources=(state.project?.sources??[]).filter(s=>s.enabled);const oldSource=$('memorySource').value;$('memorySource').replaceChildren(new Option('Ручное утверждение пользователя',''),...memSources.map(s=>new Option(s.file+' · '+s.root,s.id)));if(memSources.some(s=>s.id===oldSource))$('memorySource').value=oldSource;if(filesProject!==state.folder)clearMemory();if(artifactBinding&&artifactBinding!==JSON.stringify({project:state.folder,epochs:state.artifactEpochs}))clearArtifact();
 reconcileLegacy(state);options($('skillsChoice'),(state.skills??[]).filter(s=>s.active).map(s=>s.id),$('skillsChoice').value);
 options($('moduleModelChoice'),(state.moduleModel??[]).filter(m=>m.state==='ready').map(m=>m.id),$('moduleModelChoice').value);
 $('skillsList').replaceChildren(...(state.skills??[]).map(s=>{const row=document.createElement('pre');row.textContent=s.info.name+' · '+(s.active?'активен в этом проекте':'отключён')+'\n'+s.info.description+'\nSHA-256: '+s.revision+'\n'+JSON.stringify(s.origin)+'\n'+s.manifest.map(f=>f.path+' · '+f.sha256).join('\n');row.append(document.createElement('br'),action(s.active?'Отозвать навык':'Включить навык…',()=>s.active?v.skillsRevoke(s.id):v.skillsActivate(s.id),!state.folder||(!s.active&&!!state.busy)));return row}));
 for(const id of ['skillsImport','skillsChoice','skillsPath','skillsArgv','skillsRead','skillsRun','diagnosticRule','diagnosticDecision'])$(id).disabled=!state.folder;$('skillsStop').disabled=!state.busy;
options($('mcpConnection'),(state.mcp??[]).map(c=>c.id),$('mcpConnection').value);drawMCPModelTools();$('mcpConnections').replaceChildren(...(state.mcp??[]).map(c=>{const row=document.createElement('pre');row.textContent=JSON.stringify(c,null,2);row.append(document.createElement('br'),action('Отозвать MCP соединение',()=>v.mcpRevoke(c.id)));if(c.configuration.auth)row.append(action('Отозвать credential и все его соединения',()=>v.mcpCredentialRevoke(c.configuration.auth.credentialRef)));return row}));for(const id of ['installLocal','installGitHub','moduleOwner','moduleRepo','moduleCommit'])$(id).disabled=!!state.moduleInstalling;
 $('installedModules').replaceChildren(...(state.modules??[]).map(m=>{const row=document.createElement('pre');row.textContent=m.id+' · '+m.version+' · '+m.state+'\nSHA-256: '+m.revision+'\nManifest: '+m.manifestHash+'\n'+JSON.stringify(m.origin)+'\nTrust: '+m.trust+' · '+m.installedAt+(m.pendingRevision?'\nОжидает освобождения старой ревизии: '+m.pendingRevision:'');if((state.moduleUI??[]).some(e=>e.id===m.id)||(state.moduleModel??[]).some(e=>e.id===m.id))row.append(action('Отключить модуль для экрана и чата',()=>v.disableInstalledModule(m.id)));if(m.settings?.length)row.append(action('Настройки модуля…',()=>openInstalledSettings(m),!state.folder||!!m.pendingRevision));const modelActive=(state.moduleModel??[]).some(e=>e.id===m.id&&e.state==='ready');row.append(action(modelActive?'Отозвать модуль у модели':'Активировать для модели…',()=>modelActive?v.moduleModelRevoke(m.id):v.moduleModelActivate(m.id),!state.folder||!!m.pendingRevision));const screen=(state.moduleUI??[]).find(e=>e.id===m.id);if(screen)row.append(document.createTextNode('\nЭкран: '+screen.state));if(m.ui){row.append(document.createElement('br'),action('Открыть экран…',()=>v.openModuleUI(m.id),!state.folder||!!m.pendingRevision),action('Отключить экран',()=>v.disableModuleUI(m.id),!(state.moduleUI??[]).some(e=>e.id===m.id)));}return row}));options($('projects'),state.projects,state.folder);
 const current=state.project?.connection?.id??'';options($('model'),['',...new Set([...catalog,...(current?[current]:[])])],current);
 $('autonomy').value=state.policy?.mode??'rules';
 for(const id of ['autonomy','setMode','setPolicy','policyScope','policyResource','policyTool','policyDecision'])$(id).disabled=!state.folder;
 $('policyRules').replaceChildren(...(state.policy?.rules??[]).map(r=>{const row=document.createElement('div');row.textContent=[r.scope,r.resource||r.project||'Все проекты',r.tool,r.decision,...(r.action?[JSON.stringify(r.action)]:[])].join(' · ')+' ';row.append(action('Удалить правило…',()=>v.removePolicy(state.folder,r.id)));return row}));
 const roots=state.project?.roots??[],sources=state.project?.sources??[];
 if(filesProject!==state.folder){$('modelFamily').value='builtin';$('skillsInclude').checked=false;$('skillsResult').textContent='';$('terminalCwd').value=state.folder??'';$('terminalResult').textContent='';filesProject=state.folder;filesPage=null;for(const id of ['filesPath','filesRevision','filesText','filesDestination','filesQuery'])$(id).value='';$('filesResult').textContent='';}
 for(const id of ['filesRoot','filesDestinationRoot'])options($(id),roots.filter(r=>r.enabled).map(r=>r.folder),$(id).value);
 options($('sourceRoot'),roots.filter(r=>r.enabled).map(r=>r.folder),$('sourceRoot').value);
 $('roots').replaceChildren(...roots.map(r=>{const row=document.createElement('div');row.textContent=r.folder+(r.enabled?' · разрешена ':' · отозвана ');if(r.enabled)row.append(action('Отозвать папку',()=>v.revokeRoot(state.folder,r.folder)));return row}));
 $('sources').replaceChildren(...sources.map(s=>{const row=document.createElement('div');row.textContent=s.root+'/'+s.file+(s.enabled?' · активен ':' · отозван ');row.append(action(s.enabled?'Отозвать источник':'Восстановить явно',()=>s.enabled?v.revokeSource(state.folder,s.id):v.restoreSource(state.folder,s.id),!s.enabled&&state.busy));return row}));
 options($('sourceChoices'),sources.filter(s=>s.enabled&&s.root===state.folder).map(s=>s.file));
 const activePanel=compact?window.vardoResultView.panelTask(state,pendingProject===state.folder&&pendingNavigation===JSON.stringify(state.backgroundOpen)?selectedPending:null).active:null;
 const thread=$('conversation'),inChat=!compact&&$('dialogHistory').value==='dialog'&&!state.backgroundOpen;
 const follow=inChat&&thread.scrollHeight-thread.scrollTop-thread.clientHeight<24;
 // A run bookmark controls scrolling, not the active dialog’s plan actions.
 renderWork026(!compact&&$('dialogHistory').value==='dialog'?state.dialogRuns:[]);
 const turns=compact?state.dialogRuns??[]:[...(state.dialogRuns??[])].reverse();
 $('runs').replaceChildren(...($('dialogHistory').value==='project'?state.runs:[...turns,...state.runs.filter(r=>r.id===state.backgroundOpen?.runId&&!(state.dialogRuns??[]).some(d=>d.id===r.id))]).filter(r=>r.id!==activePanel?.id).map(renderRun));applySharedDraft(editing);drawWorkspace();enable();
 if(artifactOrigin?.current&&!artifactOrigin.current())clearArtifact();
 reconcileResultReturn();drawOtherTasks();
 window.vardoStage3Shell?.applyAppearance(document,state);productShell?.render(state);quickAccessUI?.render(state.quickAccess);
 const target=state.backgroundOpen,opening=!compact&&target&&openedBackgroundRun!==JSON.stringify(target);if(opening){const article=!$('requestView').hidden?$('requestView'):[...$('runs').children].find(a=>a.dataset.runId===target.runId);if(article){openedBackgroundRun=JSON.stringify(target);article.dataset.backgroundOpened='true';const obsoleteReturn=resultReturn?.phase==='returning'&&resultReturn.origin.runId===target.runId&&resultReturn.intent!==resultIntent;if(!obsoleteReturn){$('settingsDrawer').hidden=true;article.tabIndex=-1;article.scrollIntoView?.({block:'start'});article.focus?.({preventScroll:true})}}}
 if(!opening)productShell?.restore(shellBookmark);
 if(window.vardoAnswers025){
  const key=!compact&&$('dialogHistory').value==='dialog'&&state.dialogState?.activeDialogId?JSON.stringify([state.folder,state.dialogState.activeDialogId]):null;
  const latest=key&&state.dialogRuns?.find(r=>r.status==='Завершено'&&r.result)?.id;
  window.vardoAnswers025.track(thread,key,latest,follow);
 }
 if(follow)thread.scrollTop=thread.scrollHeight;
}
async function models(){catalog=await v.models();await draw();if(!catalog.length)$('msg').textContent='Модели не найдены'}
function renderWork026(runs){
 let bar=$('work026');
 if(!bar){
  bar=document.createElement('div');bar.id='work026';
  bar.setAttribute('aria-live','polite');$('composer').prepend(bar);
 }
 const folder=state.folder,dialog=state.dialogState?.activeDialogId;
 const plans=(runs||[]).filter(r=>r.dialogId===dialog&&r.plan026);
 const opened=$('steps026');
 if(opened&&plans.some(r=>r.plan026.id===opened.dataset.plan&&r.plan026.state==='hidden'))opened.close();
 const run=primaryPlan(plans,dialog);
 const p=run?.plan026;
 bar.hidden=!p||p.state==='done';
 const key=JSON.stringify([folder,dialog,run?.id,p]);
 if(bar.dataset.key===key)return;
 bar.dataset.key=key;bar.replaceChildren();
 if(bar.hidden)return;
 const title=document.createElement('strong');
 title.textContent='Работа'+(p.total?' · '+(p.pos+1)+' из '+p.total:'');
 if(p.action)bar.append(document.createTextNode([p.action,p.source,p.provider].filter(Boolean).join(' · ')));
 const label=p.paused?'Пауза · открыть':{hidden:'Результаты скрыты',cancelled:'План отменён',draft:p.version?'Утвердить или изменить':'Проверить и утвердить план',running:'Выполняется',review:'Проверить результат',ready:'Перейти к шагу',interrupted:'Шаг прерван · открыть'}[p.state];
 bar.append(title,action(label,async()=>{
  await flushDraft();
  if(bar.dataset.key===key)await window.openSteps026(v,folder,p.id,draw);
 }));
 if(p.state==='running'){
  const phases={prepare:'Подготовка запроса',read:'Чтение источников и проверка доступа',approval:'Ожидание согласия',model:'Ожидание ответа модели',review:'Ожидание оценки модели'};
  if(phases[p.phase])bar.append(document.createTextNode(' · '+phases[p.phase]+' '));
  const control=op=>v.steps026({folder,id:p.id,rev:p.rev,op});
  if(!p.paused)bar.append(action('Пауза после шага',()=>control('pause')));
  bar.append(action('Отменить план',()=>control('cancel')));
  if(run.id!==p.id)bar.append(action('Остановить шаг',()=>v.cancel(run.id)));
 }
}
async function sendProject(retry){
 const ensureRetry=()=>{
  if(!retry)return;
  if(submitting||state.draft?.sending)throw Error('Отправка уже выполняется.');
  if(draftConflict||retry!==retryChat||!retry.matches())throw Error('Черновик, модель или вложения изменились. Проверьте их перед отправкой.');
 };
 ensureRetry();
 if(submitting||state.draft?.sending||draftConflict||!dialogRoute())return;
 const profile026=window.projectProfile026?.();
 const connection=dialogRoute().connectionId,before=JSON.stringify(draftContext()),text=$('prompt').value;
 await flushDraft();
 ensureRetry();
 if(profile026!==window.projectProfile026?.()||before!==JSON.stringify(draftContext())||text!==$('prompt').value||submitting||state.draft?.sending||draftConflict||!dialogRoute())return;
 const focusTicket={context:JSON.stringify(draftContext()),intent:composerIntent};let completion;submitting=true;enable();try{const memory=$('memoryInclude').checked?{ids:[{id:memorySelected?.id,revision:memorySelected?.revision}],candidate:$('memoryGenerate').checked}:undefined;$('memoryInclude').checked=false;$('memoryGenerate').checked=false;const skillResource=$('skillsInclude').checked?{id:$('skillsChoice').value,path:$('skillsPath').value}:undefined;$('skillsInclude').checked=false;const modelFamily=$('modelFamily').value;const skillSelection=modelFamily==='skill'?{id:$('skillsChoice').value,path:$('skillsPath').value}:undefined;const mcpSelection=modelFamily==='mcp'?{connectionId:$('mcpConnection').value,tool:$('mcpModelTool').value,catalogueRevision:$('mcpModelTool').dataset.catalogueRevision}:undefined;const moduleSelection=modelFamily==='installed'?{id:$('moduleModelChoice').value}:undefined;$('modelFamily').value='builtin';
 const batch=window.projectAttachments023?.();
 retryChat=$('file').value?null:{profile026,dialog:state.dialogState.activeDialogId,text,matches:()=>
  connection===dialogRoute()?.connectionId&&profile026===window.projectProfile026?.()&&before===JSON.stringify(draftContext())&&text===$('prompt').value&&batch?.suffix===window.projectAttachments023?.().suffix&&
  !$('file').value&&$('runMode').value==='result'&&$('modelFamily').value==='builtin'&&!$('memoryInclude').checked&&!$('skillsInclude').checked};
 if(!compact&&$('dialogHistory').value==='dialog'&&!state.backgroundOpen)$('conversation').scrollTop=$('conversation').scrollHeight;
 completion=await v.send({draftRevision:draftEntry().revision,...(profile026?{profile026}:{}),...selectedDraftSource(),...(batch?.suffix?{attachmentText:batch.suffix}:{}),modelFamily,...(moduleSelection?{moduleSelection}:{}),...(skillSelection?{skillSelection}:{}),...(mcpSelection?{mcpSelection}:{}),folder:state.folder,dialogId:state.dialogState.activeDialogId,prompt:$('prompt').value,file:$('file').value,model:dialogRoute().model,mode:$('runMode').value,...(memory?{memory}:{}),...(skillResource?{skillResource}:{}),...($('runMode').value==='proposal'&&$('proposalDestination').value?{destination:$('proposalDestination').value}:{})})
 if(!completion?.stopped)batch?.clear();
 }finally{submitting=false;await draw();await returnComposer(completion,focusTicket)}}
for(const [id,fn] of Object.entries({choose:()=>v.choose(),swap:async()=>{await flushDraft();return compact?v.main():v.panel()},cancel:()=>v.cancel(),reload:models,addRoot:()=>v.addRoot(state.folder),addSource:()=>v.addSource(state.folder,{root:$('sourceRoot').value,file:$('sourceFile').value}),setMode:()=>v.setMode(state.folder,$('autonomy').value),setPolicy:()=>{const scope=$('policyScope').value;return v.setPolicy(state.folder,{project:scope==='global'?null:state.folder,scope,resource:['root','resource'].includes(scope)?$('policyResource').value:'',tool:$('policyTool').value,decision:$('policyDecision').value})},send:()=>sendProject()}))$(id).onclick=guard(fn);
$('installLocal').onclick=guard(async()=>{$('moduleInstallResult').textContent='Проверка staging…';const result=await v.installLocal();$('moduleInstallResult').textContent=JSON.stringify(result,null,2);await draw()});
$('installGitHub').onclick=guard(async()=>{$('moduleInstallResult').textContent='Получение неизменяемой ревизии…';const result=await v.installGitHub({owner:$('moduleOwner').value,repo:$('moduleRepo').value,commit:$('moduleCommit').value});$('moduleInstallResult').textContent=JSON.stringify(result,null,2);await draw()});
$('queueApply').onclick=guard(()=>v.queueLimit(Number($('queueLimit').value)));$('projects').onchange=guard(async()=>{const target=$('projects').value;if(target!==state.folder){dropResultReturn();clearArtifact();drawOtherTasks()}await flushDraft();await v.select(target);await draw()});$('model').onchange=guard(()=>v.connection(state.folder,$('model').value));
for(const field of draftFields)$(field).oninput=()=>draftEdited(field);
$('mcpConnection').onchange=()=>{drawMCPModelTools();draftEdited('mcpConnection');draftEdited('mcpModelTool')};
$('openSettings').onclick=()=>openSettings();$('closeSettings').onclick=closeSettings;
$('keepDraft').onclick=guard(async()=>{const d=draftEntry();d.conflict=null;draftConflict=null;await flushDraft();await draw()});
$('useSharedDraft').onclick=guard(async()=>{const d=draftEntry();d.pending={};d.conflict=null;draftConflict=null;await draw()});
if(document.body)document.body.classList.toggle('compact',compact);
$('prompt').onkeydown=event=>{if(!event.shiftKey&&!event.altKey&&!event.ctrlKey&&!event.repeat&&event.key==='Enter'&&!event.isComposing&&event.keyCode!==229){if(!event.metaKey&&($('file').value||state.draft?.source||$('runMode').value!=='result'||$('modelFamily').value!=='builtin'||$('memoryInclude').checked||$('skillsInclude').checked))return;event.preventDefault();if(!$('send').disabled)$('send').onclick()}};
if(document.addEventListener)document.addEventListener('keydown',event=>{if(event.key==='Escape'){if(!$('settingsDrawer').hidden)closeSettings();else $('runOptions').open=false}});
v.onComposerFocus?.(guard(focusDraft));
v.onQuickAccessSettings?.(()=>openSettings('quickAccessChoice'));
// The main shell retains existing B052–B054 DOM/handlers and draft ownership.
// Compact Quick Access never instantiates it. All object opens use existing IPC.
if(!compact&&window.vardoStage3Shell?.create){
 let storage;try{storage=window.localStorage;}catch{/* Layout remains in memory. */}
 productShell=window.vardoStage3Shell.create({document,api:v,storage,getState:()=>v.state(),refresh:settledDraw,beforeNavigate:()=>flushDraft(),openSettings,openArtifact:request=>artifactCall(request),readDraft:()=>$('prompt').value,transferDraft:async text=>{
  if($('prompt').value&&$('prompt').value!==text){
   incomingDraft={text,context:JSON.stringify(draftContext())};let box=$('shellDraftTransfer');
   if(!box){box=document.createElement('section');box.id='shellDraftTransfer';box.setAttribute('role','alert');$('composer').prepend(box);}
   box.replaceChildren();const copy=document.createElement('p');copy.textContent='В чате уже есть черновик. Новый текст не заменил его. Выберите явно:';box.append(copy,action('Оставить текущий черновик',()=>{incomingDraft=null;box.hidden=true;}),action('Заменить новым текстом',async()=>{const pending=incomingDraft;if(!pending||pending.context!==JSON.stringify(draftContext()))throw Error('Контекст черновика изменился');$('prompt').value=pending.text;draftEdited('prompt');await flushDraft();incomingDraft=null;box.hidden=true;$('prompt').focus?.();}));box.hidden=false;return false;
  }
  $('prompt').value=text;draftEdited('prompt');await flushDraft();$('prompt').focus?.();return true;
 }});
}
// Opening either window is not a request to probe a provider. The existing
// «Обновить модели» control remains the explicit catalogue refresh.
v.changed(guard(draw));guard(draw)();
if(typeof v.personal==='function'&&location.protocol==='file:')import('./workspace020.mjs').catch(error=>console.error(error.message));
// Metadata-only Core refresh keeps an open panel truthful as requests expire.
// This never starts work and draw() never focuses the composer on an arrival.
if(typeof setInterval==='function')setInterval(()=>{if(!document.hidden&&(state.runs??[]).some(r=>r.waitingApproval))guard(draw)()},1000);
