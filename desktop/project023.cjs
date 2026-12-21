const fs=require('node:fs'),path=require('node:path');
const {rootIdentity}=require('../core/bindings.cjs');
exports.projects=({store,personal,documents,dialog,parent,refresh,guard=()=>{}})=>{
 const {db}=store,picked=new WeakMap();
 db.exec('CREATE TABLE IF NOT EXISTS project_meta023(folder TEXT PRIMARY KEY REFERENCES projects(folder),name TEXT,description TEXT,instructions TEXT)');
 db.exec(`CREATE TABLE IF NOT EXISTS inherited024(folder TEXT PRIMARY KEY,connection TEXT NOT NULL);
 CREATE TRIGGER IF NOT EXISTS explicit024 AFTER INSERT ON project_dialog_defaults BEGIN DELETE FROM inherited024 WHERE folder=NEW.project; END`);
 // A project may constrain generation, never change the request history or tool limits.
 db.exec('CREATE TABLE IF NOT EXISTS project_budget026(folder TEXT PRIMARY KEY REFERENCES projects(folder) ON DELETE CASCADE,tokens INTEGER NOT NULL CHECK(tokens IN (1024,2048,4096,8192)))');
 const limits=[1024,2048,4096,8192];
 const budget=folder=>db.prepare('SELECT tokens FROM project_budget026 WHERE folder=?').get(folder)?.tokens??4096;
 const describe=c=>({model:c.model,origin:c.provider==='codex'?'codex:subscription':'http://127.0.0.1:1234'});
 function allowed(folder,c){
  store.checkCatalogModel?.(folder||null,describe(c));
  if(folder&&c.provider==='codex')guard(folder,{kind:'codex-subscription'});
 }
 const metadata=folder=>db.prepare('SELECT name,description,instructions FROM project_meta023 WHERE folder=?').get(folder);
 const base=path.join(documents,'VardoAI Project');
 async function request(e,...args){
  if(args.length!==1)throw Error('Неверная форма');
  const q=args[0],keys=Object.keys(q||{}).sort().join();
  if(keys==='action'&&q.action==='start'){picked.delete(e.sender);return {base}}
  if(keys==='action'&&q.action==='pick'){
   const r=await dialog.showOpenDialog(parent(e.sender),{properties:['openDirectory','createDirectory']});if(r.canceled)return null;
   const folder=fs.realpathSync(r.filePaths[0]);picked.set(e.sender,{folder,...rootIdentity(folder)});return folder;
  }
  if(keys==='action,folder'&&q.action==='options'&&typeof q.folder==='string'){
   const state=q.folder?store.dialogState(q.folder):null;
   const current=state?.connections.find(c=>c.connectionId===state.defaultConnectionId);
   const inherited=!!current&&!!db.prepare('SELECT 1 FROM inherited024 WHERE folder=? AND connection=?').get(q.folder,current.connectionId);
   const {connections,defaultId}=personal.state();
   return {current,inherited,defaultId,limits,generationTokens:budget(q.folder),connections:connections.map(c=>{
    try{allowed(q.folder,c);return c}catch{return {...c,disabled:true}}
   })};
  }
  const withBudget=keys==='action,connection,description,folder,generationTokens,instructions,name';
  if((withBudget?!limits.includes(q.generationTokens):keys!=='action,connection,description,folder,instructions,name')||!['create','edit','editOpen'].includes(q.action)||[q.name,q.folder,q.description,q.instructions,q.connection].some(v=>typeof v!=='string'||v.length>4096||v.includes('\0')))throw Error('Проверьте поля проекта');
  const name=q.name.trim().normalize('NFC');if(!name||name.startsWith('.')||/[\/:\x00-\x1f]/.test(name)||Buffer.byteLength(name)>180)throw Error('Недопустимое имя проекта');
  const open=q.action==='editOpen',editing=open||q.action==='edit',chosen=picked.get(e.sender),folder=q.folder||path.join(base,name);
  if(editing)store.requireProject(folder);
  else if(q.folder&&chosen?.folder!==folder)throw Error('Выберите папку повторно');
  const resolve=()=>{const p=personal.state();const id=q.connection==='default'?p.defaultId:q.connection;const c=p.connections.find(x=>x.id===id);if(id&&!c)throw Error('Модель недоступна');return c};
  const model=resolve();if(open&&!model)throw Error('Выберите доступную модель');
  const check=()=>{
   if(model?.id!==resolve()?.id)throw Error('Модель изменилась');
   if(model)allowed(editing?folder:null,model);
  };
  check();
  const duplicate=()=>{if(!editing&&(store.state().projects.includes(folder)||!q.folder&&fs.existsSync(folder)))throw Error('Папка уже существует. Выберите её явно или измените имя.')};duplicate();
  const answer=await dialog.showMessageBox(parent(e.sender),{message:editing?'Сохранить параметры проекта?':'Создать проект?',detail:[name,folder,...withBudget?['Лимит генерации LM Studio · '+q.generationTokens+' токенов']:[],'Корень проекта не даёт разрешения на чтение всех файлов.',model?model.provider+' · '+model.model+' — для новых чатов':editing?'Без изменения модели':'Без модели · выбрать позже',q.instructions?'Инструкции передаются модели в новых сообщениях проекта.':''].join('\n'),buttons:['Отмена','Подтвердить'],cancelId:0,defaultId:0});
  if(answer.response!==1||e.sender.isDestroyed())return null;
  check();
  if(model){
   const models=await personal.request({action:'models',provider:model.provider});
   if(!models.includes(model.model))throw Error('Модель недоступна. Проверьте подключение.');
   check();if(e.sender.isDestroyed())return null;
  }
  duplicate();
  if(!editing){
   if(!q.folder){
    if(fs.realpathSync(documents)!==documents)throw Error('Проверьте папку документов');
    if(!fs.existsSync(base))fs.mkdirSync(base,{mode:0o700});
    if(fs.realpathSync(base)!==base)throw Error('Проверьте расположение');
    fs.mkdirSync(folder,{mode:0o700});
   }else{
    const now=rootIdentity(folder);if(chosen!==picked.get(e.sender)||chosen.ino!==now.ino||chosen.dev!==now.dev)throw Error('Папка изменилась');
   }
   fs.accessSync(folder,fs.constants.W_OK|fs.constants.R_OK|fs.constants.X_OK);
   store.createProject(folder);
  }
  store.transaction(()=>{
   db.prepare('INSERT OR REPLACE INTO project_meta023 VALUES(?,?,?,?)').run(folder,name,q.description,q.instructions);
   if(withBudget)db.prepare('INSERT OR REPLACE INTO project_budget026 VALUES(?,?)').run(folder,q.generationTokens);
  });
  if(model){
   const origin=model.provider==='codex'?'codex:subscription':'http://127.0.0.1:1234';
   const route=store.dialogState(folder).connections.find(c=>c.origin===origin&&c.model===model.model);
   if(route)store.setDialogDefault(folder,route.connectionId);else if(model.provider==='codex')store.addCodexConnection(folder,model.model);else store.addLocalConnection(folder,{model:model.model,origin});
   if(q.connection==='default')db.prepare('INSERT OR REPLACE INTO inherited024 VALUES(?,?)').run(folder,store.dialogState(folder).defaultConnectionId);
   if(open||!store.dialogState(folder).activeDialogId)store.createDialog(folder);
  }
  picked.delete(e.sender);refresh();return open?{folder,dialogId:store.dialogState(folder).activeDialogId}:folder;
 }
 const names=db.prepare('SELECT folder,name FROM projects LEFT JOIN project_meta023 USING(folder)');
 return {metadata,request,budget,names:()=>names.all()};
};
