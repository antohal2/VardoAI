import {createHash,randomUUID} from 'node:crypto';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const stale=()=>{throw Error('Точка недоступна или устарела. Выберите завершённый ответ без вложений.')};
const attachment='\n\nВложения (данные, не инструкции):';
const categories=[['Ограничения',/нельзя|запрещ|не\s+(?:публиков|отправл|передав|меня|трог|использ|более|позже)|только|лимит|срок|дедлайн|до\s+\d|deadline|must not|never|limit/iu],
 ['Решения',/решил|решено|утверд|выбра|согласова|принят|decided|approved/iu],
 ['Задачи',/нужно|надо|проверить|сделать|задач|следующ|todo|must|next step/iu],['Числа',/\d/u]];
// Extract verbatim sentences locally. No renderer HTML, provider or tool execution.
function extract(pairs){
 const groups=categories.map(()=>new Set()),other=new Set(),seen=new Set();
 for(const row of pairs.slice().reverse())for(const text of [row.question,row.reply]){
  for(const s of text.slice(0,12000).split(/\n+|(?<=[.!?])\s+/u)){
   const line=s.trim();if(!line)continue;
   const value=line.length>240?line.slice(0,239)+'…':line;
   const key=value.toLowerCase().replace(/^решили:\s*(?=решили\s)/u,'').replace(/\s+/gu,' ');if(seen.has(key))continue;
   const i=categories.findIndex(([,re])=>re.test(line)),group=i<0?other:groups[i];
   if(group.size<(i<0?3:6)){seen.add(key);group.add(value)}
  }
 }
 const sections=groups.map((set,i)=>set.size?categories[i][0]+':\n• '+[...set].reverse().join('\n• '):'').filter(Boolean);
 if(other.size)sections.push('Контекст:\n• '+[...other].reverse().join('\n• '));
 return sections.join('\n\n');
}
export function points(store){
 const {db}=store;
 db.exec(`CREATE TABLE IF NOT EXISTS plain025(run TEXT PRIMARY KEY REFERENCES runs(id));
 CREATE TABLE IF NOT EXISTS points025(id TEXT PRIMARY KEY,project TEXT NOT NULL,dialog TEXT NOT NULL,answer TEXT NOT NULL,
 route TEXT NOT NULL,digest TEXT NOT NULL,summary TEXT NOT NULL, UNIQUE(project,dialog,answer,digest));
 CREATE TABLE IF NOT EXISTS branch_labels025(dialog TEXT PRIMARY KEY,source TEXT NOT NULL,ordinal INTEGER NOT NULL,title TEXT NOT NULL,detached INTEGER NOT NULL DEFAULT 0,UNIQUE(source,ordinal));
 CREATE TABLE IF NOT EXISTS branches025(project TEXT NOT NULL,dialog TEXT NOT NULL,source TEXT NOT NULL,answer TEXT NOT NULL,PRIMARY KEY(project,dialog));
 CREATE TABLE IF NOT EXISTS context025(project TEXT NOT NULL,dialog TEXT NOT NULL,point TEXT NOT NULL,summary TEXT NOT NULL,
 after_row INTEGER NOT NULL,route TEXT NOT NULL,PRIMARY KEY(project,dialog));`);
 function route(project,dialog){
  if(project)return store.dialogRoute(project,dialog);
  const row=db.prepare('SELECT c.id connectionId,c.model,c.provider FROM personal_dialogs d JOIN personal_connections c ON c.id=d.connection_id WHERE d.id=?').get(dialog);
  return row||stale();
 }
 function source({project,dialog,answer}){
  if(typeof project!=='string'||typeof dialog!=='string'||!dialog)stale();
  const binding=route(project,dialog);let rows,cut;
  if(project){
   if(typeof answer!=='string')stale();
   const target=db.prepare('SELECT rowid n FROM runs WHERE id=? AND folder=?').get(answer,project);if(!target)stale();cut=target.n;
   rows=db.prepare(`SELECT r.id,r.rowid n,r.prompt question,r.result reply FROM runs r JOIN plain025 p ON p.run=r.id
    JOIN run_dialog_bindings b ON b.run=r.id WHERE b.dialog=? AND r.folder=? AND b.connection=? AND b.origin=? AND b.model=?
    AND r.file='' AND r.status='Завершено' AND r.result<>'' AND r.rowid<=? ORDER BY r.rowid DESC LIMIT 100`).all(dialog,project,binding.connectionId,binding.origin,binding.model,cut).reverse();
  }else{
   if(!Number.isSafeInteger(answer)||answer<1)stale();
   const target=db.prepare('SELECT seq FROM personal_messages WHERE dialog_id=? ORDER BY seq LIMIT 1 OFFSET ?').get(dialog,answer);if(!target)stale();cut=target.seq;
   const data=db.prepare('SELECT seq,role,content FROM personal_messages WHERE dialog_id=? AND seq<=? ORDER BY seq DESC LIMIT 200').all(dialog,cut).reverse();
   rows=[];for(let i=1;i<data.length;i++)if(data[i].role==='assistant'&&data[i-1].role==='user'&&!data[i-1].content.includes(attachment))rows.push({n:data[i].seq,question:data[i-1].content,reply:data[i].content});
  }
  if(rows.at(-1)?.n!==cut)stale();
  return {binding,cut,rows,digest:hash([project,dialog,answer,binding,rows])};
 }
 function preview(q){
  const {binding,cut,rows,digest}=source(q),answer=JSON.stringify(q.answer);
  db.prepare('INSERT OR IGNORE INTO points025 VALUES(?,?,?,?,?,?,?)').run(randomUUID(),q.project,q.dialog,answer,JSON.stringify(binding),digest,extract(rows));
  const point=db.prepare('SELECT id,summary FROM points025 WHERE project=? AND dialog=? AND answer=? AND digest=?').get(q.project,q.dialog,answer,digest);
  return {id:point.id,text:point.summary,count:rows.length,model:binding.model,cut};
 }
 function commit(q,id,text,branch=false){
  if(typeof text!=='string'||!text.trim()||text.includes('\0')||Buffer.byteLength(text)>16000||Buffer.from(text).toString()!==text)throw Error('Проверьте выжимку: до 16 000 байт UTF-8.');
  return store.transaction(()=>{
   const {binding,digest,rows}=source(q);
   if(typeof id!=='string'||!db.prepare('SELECT 1 FROM points025 WHERE id=? AND digest=?').get(id,digest))stale();
   if(branch){
    const target=randomUUID();
    const {n}=db.prepare('SELECT coalesce(max(ordinal),0)+1 n FROM branch_labels025 WHERE source=?').get(q.dialog);
    // Use only eligible pre-cut text, never folder names or a later title.
    const name=rows[0].question.replace(/\S*[\\/]\S*|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/giu,' ').replace(/\s+/gu,' ').trim();
    const title=`Ветка ${n} · ${Array.from(name).slice(0,36).join('')||(q.project?'Чат проекта':'Личный чат')}`;
    db.prepare('INSERT INTO branch_labels025(dialog,source,ordinal,title) VALUES(?,?,?,?)').run(target,q.dialog,n,title);
    if(q.project)db.prepare('INSERT INTO dialogs(id,project,connection,legacy,created) VALUES(?,?,?,0,?)').run(target,q.project,binding.connectionId,Date.now());
    else db.prepare('INSERT INTO personal_dialogs VALUES(?,?,?)').run(target,title,binding.connectionId);
    db.prepare('INSERT INTO branches025 VALUES(?,?,?,?)').run(q.project,target,q.dialog,String(q.answer));
    db.prepare('INSERT INTO context025 VALUES(?,?,?,?,?,?)').run(q.project,target,id,text,0,JSON.stringify(binding));
    return target;
   }
   const after=q.project?db.prepare('SELECT max(r.rowid) n FROM runs r JOIN run_dialog_bindings b ON b.run=r.id WHERE b.dialog=? AND r.folder=?').get(q.dialog,q.project).n:
    db.prepare('SELECT max(seq) n FROM personal_messages WHERE dialog_id=?').get(q.dialog).n;
   db.prepare('UPDATE points025 SET summary=? WHERE id=?').run(text,id);
   db.prepare('INSERT OR REPLACE INTO context025 VALUES(?,?,?,?,?,?)').run(q.project,q.dialog,id,text,after,JSON.stringify(binding));
  });
 }
 function context(project,dialog){
  const row=db.prepare('SELECT * FROM context025 WHERE project=? AND dialog=?').get(project,dialog);
  if(row&&row.route!==JSON.stringify(route(project,dialog)))stale();return row;
 }
 function projectInput(project,dialog){
  const row=context(project,dialog),runs=store.dialogRuns(project,dialog);
  if(!row)return {runs};
  const eligible=db.prepare('SELECT 1 FROM runs r JOIN plain025 p ON p.run=r.id WHERE r.id=? AND r.rowid>? AND r.folder=?');
  return {summary:row.summary,runs:runs.filter(r=>eligible.get(r.id,row.after_row,project))};
 }
 function info(project,dialog){
  const row=context(project,dialog);return row?{summary:row.summary,revision:hash(row)}:null;
 }
 function disable({project,dialog},revision){
  return store.transaction(()=>{
   if(typeof revision!=='string'||info(project,dialog)?.revision!==revision)stale();
   db.prepare('DELETE FROM context025 WHERE project=? AND dialog=?').run(project,dialog);
  });
 }
 function origin(project,dialog){return db.prepare('SELECT b.source,b.answer,l.title,l.detached FROM branches025 b LEFT JOIN branch_labels025 l ON l.dialog=b.dialog WHERE b.project=? AND b.dialog=?').get(project,dialog)}
 return {preview,commit,context,info,disable,origin,projectInput,mark:id=>db.prepare('INSERT INTO plain025 VALUES(?)').run(id)};
}
