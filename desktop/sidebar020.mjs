// Only navigation metadata crosses this boundary. Selecting a result still goes through Core.
export function sidebar(store,personal,metadata=()=>null){
 const db=store.db;
 db.exec('CREATE TABLE IF NOT EXISTS ui_pins(key TEXT PRIMARY KEY)');
 function pin(kind,id,value){
  if(typeof value!=='boolean'||typeof id!=='string'||!(kind==='project'?db.prepare('SELECT id FROM dialogs WHERE id=?').get(id):kind==='personal'&&personal.state().dialogs.some(x=>x.id===id)))throw Error('Неизвестный чат');
  db.prepare(value?'INSERT OR IGNORE INTO ui_pins VALUES(?)':'DELETE FROM ui_pins WHERE key=?').run(kind+':'+id);
 }
 function projectLabels(projects){
  const counts=new Map();
  const entries=projects.map(({folder,name:stored})=>{
   const name=stored?.trim()||folder.split('/').filter(Boolean).at(-1)||folder;
   const key=name.normalize('NFC');
   counts.set(key,(counts.get(key)||0)+1);
   return [folder,name,key];
  });
  return Object.fromEntries(entries.map(([folder,name,key])=>[folder,counts.get(key)>1?name+' · '+folder:name]));
 }
 function read(){
  const pins=db.prepare('SELECT key FROM ui_pins ORDER BY rowid DESC').all().map(x=>x.key);
  const projects=db.prepare('SELECT folder, (SELECT dialog FROM dialog_selection WHERE project=projects.folder) AS activeDialogId FROM projects ORDER BY folder').all().map(({folder,activeDialogId})=>({folder,activeDialogId,meta:metadata(folder),dialogs:db.prepare(`SELECT d.id,d.legacy,d.created,c.model,c.origin,
   (SELECT substr(r.prompt,1,80) FROM runs r JOIN run_dialog_bindings b ON b.run=r.id WHERE b.dialog=d.id AND r.folder=d.project ORDER BY r.created LIMIT 1) AS title
   FROM dialogs d LEFT JOIN local_connections c ON c.id=d.connection AND c.project=d.project WHERE d.project=? ORDER BY d.created DESC`).all(folder).map(({origin,...d})=>{
    if(!d.legacy){try{store.checkCatalogModel?.(folder,{model:d.model,origin})}catch{d.blocked=true}}
    return d;
   })}));
  if(db.prepare("SELECT 1 FROM sqlite_schema WHERE name='branch_labels025'").get()){
   const branches=new Map(db.prepare("SELECT b.dialog,l.title FROM branches025 b JOIN branch_labels025 l ON b.dialog=l.dialog WHERE b.project<>''").all().map(row=>[row.dialog,row.title]));
   for(const project of projects)for(const d of project.dialogs)if(branches.has(d.id))d.title=branches.get(d.id);
  }
  return {pins,projects,projectLabels:projectLabels(projects.map(({folder,meta})=>({folder,name:meta?.name})))};
 }
 return {pin,read,projectLabels};
}
