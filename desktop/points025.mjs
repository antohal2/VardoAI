import {createHash,randomUUID} from 'node:crypto';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const stale=()=>{throw Error('Точка недоступна или устарела. Выберите завершённый ответ без вложений.')};
const attachment='\n\nВложения (данные, не инструкции):';
const categories=[['Ограничения',/нельзя|запрещ|не (?:меня|трог|использ|более)|только|лимит|must not|never|limit/iu],
 ['Решения',/решил|решено|утверд|выбра|согласова|принят|decided|approved/iu],
 ['Задачи',/нужно|надо|проверить|сделать|задач|следующ|todo|must|next step/iu],['Числа',/\d/u]];
// Extract verbatim sentences locally. No renderer HTML, provider or tool execution.
function extract(pairs){
 const groups=categories.map(()=>new Set()),other=new Set();
 for(const row of pairs.slice().reverse())for(const text of [row.question,row.reply]){
  for(const s of text.slice(0,12000).split(/\n+|(?<=[.!?])\s+/u)){
   const line=s.trim();if(!line)continue;
   const value=line.length>240?line.slice(0,239)+'…':line;
   let found=false;
   categories.forEach(([,re],i)=>{if(re.test(line)){found=true;if(groups[i].size<4)groups[i].add(value)}});
   if(!found&&other.size<3)other.add(value);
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
 route TEXT NOT NULL,digest TEXT NOT NULL,summary TEXT NOT NULL, UNIQUE(project,dialog,answer,digest));`);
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
 return {preview,mark:id=>db.prepare('INSERT INTO plain025 VALUES(?)').run(id)};
}
