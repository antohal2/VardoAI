const v=window.vardo,$=id=>document.getElementById(id);let state={},catalog=[],compact=location.hash==='#panel',filesProject=null,filesPage=null;
const filesControls=['filesRoot','filesPath','filesRead','filesList','filesRevision','filesText','filesWrite','filesDestinationRoot','filesDestination','filesMove','filesQuery','filesSearchPaths','filesSearchText'];
function filesEnable(){for(const id of filesControls)$(id).disabled=!!state.busy||!state.folder;$('filesNext').disabled=!!state.busy||!filesPage;}
async function filesCall(operation,cursor=null){
 let request=cursor?{...filesPage,cursor}:{operation,rootId:$('filesRoot').value};
 if(!cursor){if(['read_text','write_text','move','list'].includes(operation))request.path=$('filesPath').value;if(operation==='write_text')Object.assign(request,{text:$('filesText').value,expectedRevision:$('filesRevision').value||null});if(operation==='move')Object.assign(request,{destinationRootId:$('filesDestinationRoot').value,destination:$('filesDestination').value,expectedRevision:$('filesRevision').value});if(['list','search_paths','search_text'].includes(operation))Object.assign(request,{limit:25,cursor:null});if(operation.startsWith('search_'))request.query=$('filesQuery').value;}
 const result=await v.files(request);$('filesResult').textContent=JSON.stringify(result,null,2);filesPage=result.ok&&result.continuation?{...request,cursor:result.continuation}:null;
 if(result.ok&&operation==='read_text'){$('filesText').value=result.text;$('filesRevision').value=result.revision;}
 if(result.ok&&operation==='write_text')$('filesRevision').value=result.revision;
 filesEnable();if(!result.ok)throw Error(result.code+' · '+result.message);
}
for(const [id,operation] of Object.entries({filesRead:'read_text',filesList:'list',filesWrite:'write_text',filesMove:'move',filesSearchPaths:'search_paths',filesSearchText:'search_text'}))$(id).onclick=guard(()=>filesCall(operation));
$('filesNext').onclick=guard(()=>filesCall(filesPage.operation,filesPage.cursor));
$('swap').textContent=compact?'Основное окно':'Быстрая панель';if(compact)document.querySelector('h1').textContent='Быстрая панель';
function options(el,arr,val){el.replaceChildren(...arr.map(x=>new Option(x,x)));if(arr.includes(val))el.value=val}
function enable(){const p=state.project;const bound=p?.sources.some(s=>s.enabled&&s.root===state.folder&&s.file===$('file').value)&&p?.roots.some(r=>r.folder===state.folder&&r.enabled);$('send').disabled=!bound||state.busy||!p?.connection||!catalog.includes(p.connection.id)||!$('prompt').value.trim();for(const id of ['choose','projects','model','addRoot','addSource'])$(id).disabled=!!state.busy||(!state.folder&&!['choose','projects'].includes(id));$('cancel').disabled=!state.busy;filesEnable()}
function guard(fn){return async()=>{try{await fn();$('msg').textContent=''}catch(e){$('msg').textContent=e.message;enable()}}}
function action(label,fn,disabled=false){const button=document.createElement('button');button.textContent=label;button.disabled=disabled;button.onclick=guard(fn);return button}
async function draw(){
 state=await v.state();options($('projects'),state.projects,state.folder);
 const current=state.project?.connection?.id??'';options($('model'),['',...new Set([...catalog,...(current?[current]:[])])],current);
 $('autonomy').value=state.policy?.mode??'rules';
 for(const id of ['autonomy','setMode','setPolicy','policyScope','policyResource','policyTool','policyDecision'])$(id).disabled=!state.folder;
 $('policyRules').replaceChildren(...(state.policy?.rules??[]).map(r=>{const row=document.createElement('div');row.textContent=[r.scope,r.resource||r.project||'Все проекты',r.tool,r.decision].join(' · ')+' ';row.append(action('Удалить правило…',()=>v.removePolicy(state.folder,r.id)));return row}));
 const roots=state.project?.roots??[],sources=state.project?.sources??[];
 if(filesProject!==state.folder){filesProject=state.folder;filesPage=null;for(const id of ['filesPath','filesRevision','filesText','filesDestination','filesQuery'])$(id).value='';$('filesResult').textContent='';}
 for(const id of ['filesRoot','filesDestinationRoot'])options($(id),roots.filter(r=>r.enabled).map(r=>r.folder),$(id).value);
 options($('sourceRoot'),roots.filter(r=>r.enabled).map(r=>r.folder),$('sourceRoot').value);
 $('roots').replaceChildren(...roots.map(r=>{const row=document.createElement('div');row.textContent=r.folder+(r.enabled?' · разрешена ':' · отозвана ');if(r.enabled)row.append(action('Отозвать папку',()=>v.revokeRoot(state.folder,r.folder)));return row}));
 $('sources').replaceChildren(...sources.map(s=>{const row=document.createElement('div');row.textContent=s.root+'/'+s.file+(s.enabled?' · активен ':' · отозван ');row.append(action(s.enabled?'Отозвать источник':'Восстановить явно',()=>s.enabled?v.revokeSource(state.folder,s.id):v.restoreSource(state.folder,s.id),!s.enabled&&state.busy));return row}));
 options($('sourceChoices'),sources.filter(s=>s.enabled&&s.root===state.folder).map(s=>s.file));
 $('runs').replaceChildren(...state.runs.map(r=>{const a=document.createElement('article');a.textContent=r.prompt+' · '+r.status+'\n'+r.model+' · '+r.file+'\n'+r.result;if(r.events){const d=document.createElement('details'),h=document.createElement('summary');h.textContent='Ход поручения';d.append(h,document.createTextNode(r.events));a.append(d)}return a}));enable();
}
async function models(){catalog=await v.models();await draw();if(!catalog.length)$('msg').textContent='Модели не найдены'}
for(const [id,fn] of Object.entries({choose:()=>v.choose(),swap:()=>compact?v.main():v.panel(),cancel:()=>v.cancel(),reload:models,addRoot:()=>v.addRoot(state.folder),addSource:()=>v.addSource(state.folder,{root:$('sourceRoot').value,file:$('sourceFile').value}),setMode:()=>v.setMode(state.folder,$('autonomy').value),setPolicy:()=>{const scope=$('policyScope').value;return v.setPolicy(state.folder,{project:scope==='global'?null:state.folder,scope,resource:['root','resource'].includes(scope)?$('policyResource').value:'',tool:$('policyTool').value,decision:$('policyDecision').value})},send:()=>v.send({folder:state.folder,prompt:$('prompt').value,file:$('file').value,model:state.project.connection.id})}))$(id).onclick=guard(fn);
$('projects').onchange=guard(()=>v.select($('projects').value));$('model').onchange=guard(()=>v.connection(state.folder,$('model').value));for(const id of ['file','prompt'])$(id).oninput=enable;v.changed(guard(draw));guard(draw)();guard(models)();