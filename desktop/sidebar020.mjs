// Only navigation metadata crosses this boundary. Selecting a result still goes through Core.
export function sidebar(store,personal,metadata=()=>null){
 const db=store.db;
 db.exec('CREATE TABLE IF NOT EXISTS ui_pins(key TEXT PRIMARY KEY)');
 function pin(kind,id,value){
  if(typeof value!=='boolean'||typeof id!=='string'||!(kind==='project'?db.prepare('SELECT id FROM dialogs WHERE id=?').get(id):kind==='personal'&&personal.state().dialogs.some(x=>x.id===id)))throw Error('Неизвестный чат');
  db.prepare(value?'INSERT OR IGNORE INTO ui_pins VALUES(?)':'DELETE FROM ui_pins WHERE key=?').run(kind+':'+id);
 }
 function read(){
  const pins=db.prepare('SELECT key FROM ui_pins ORDER BY rowid DESC').all().map(x=>x.key);
  const projects=db.prepare('SELECT folder FROM projects ORDER BY folder').all().map(({folder})=>({folder,meta:metadata(folder),dialogs:db.prepare(`SELECT d.id,d.legacy,d.created,c.model,
   (SELECT substr(r.prompt,1,80) FROM runs r JOIN run_dialog_bindings b ON b.run=r.id WHERE b.dialog=d.id AND r.folder=d.project ORDER BY r.created LIMIT 1) AS title
   FROM dialogs d LEFT JOIN local_connections c ON c.id=d.connection AND c.project=d.project WHERE d.project=? ORDER BY d.created DESC`).all(folder)}));
  return {pins,projects};
 }
 return {pin,read};
}
