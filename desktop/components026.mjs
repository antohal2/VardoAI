import {createHash,verify} from 'node:crypto';

// Exactly one text-only schema. No paths, commands, HTML, permissions or provider settings.
export const bundled={
 planHint:'Сначала только план. Выберите шаги и утвердите их перед запуском.',
 guide:'Шаблон добавляется в черновик. Проверьте текст перед отправкой.',
 templates:[{title:'План проекта',text:'Составь план проекта. Для каждого шага укажи действие, ожидаемый результат и способ проверки.'},
 {title:'Разбор документа',text:'Выдели ключевые факты, открытые вопросы и следующие действия. Отдельно отметь, каких данных не хватает.'}]
};
const limit=65536;
const hash=b=>createHash('sha256').update(b).digest('hex');
const coreLine=v=>v.match(/^(\d+\.\d+)\.\d+(?:[-+].*)?$/)?.[1];
function expect(ok){if(!ok)throw Error('Некорректный пакет компонентов')}
function exact(obj,keys){
 expect(obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).sort().join('|')===keys&&Object.keys(obj).every(k=>!k.includes('|')));
}
function text(s,n){
 expect(typeof s==='string'&&s.trim()&&s.length<=n&&!/[\x00-\x09\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069<>]/u.test(s));
}
export function encode(seq,line,data){
 expect(Number.isSafeInteger(seq)&&seq>0&&typeof line==='string'&&/^\d{1,8}\.\d{1,8}$/.test(line));
 exact(data,'guide|planHint|templates');
 text(data.planHint,180);text(data.guide,400);
 expect(Array.isArray(data.templates)&&data.templates.length>0&&data.templates.length<=12);
 const titles=new Set();
 for(const t of data.templates){
  exact(t,'text|title');text(t.title,60);text(t.text,1200);expect(!titles.has(t.title));titles.add(t.title);
 }
 const bytes=Buffer.from(JSON.stringify({schema:'antohal2/VardoAI/components/v1',seq,line,sha256:hash(JSON.stringify(data)),data}));
 expect(bytes.length<=limit);return bytes;
}
function decode(bytes,sig,key){
 expect(bytes.length<=limit&&sig.length===64&&key?.type==='public'&&key.asymmetricKeyType==='ed25519'&&verify(null,bytes,key,sig));
 const {seq,line,data}=JSON.parse(bytes.toString('utf8'));
 expect(encode(seq,line,data).equals(bytes));
 return {seq,line,data};
}
async function read(response,max){
 const parts=[];let n=0;
 for await(const part of response.body){
  n+=part.byteLength;expect(n<=max);parts.push(part);
 }
 return Buffer.concat(parts);
}
export function components({db,key,version,changed=()=>{}}){
 const line=coreLine(version),enabled=!!line&&key?.type==='public'&&key.asymmetricKeyType==='ed25519';
 db.exec(`CREATE TABLE IF NOT EXISTS component_state026(
 id INTEGER PRIMARY KEY CHECK(id=1),high INTEGER NOT NULL,active INTEGER NOT NULL,previous INTEGER,automatic INTEGER NOT NULL);
 INSERT OR IGNORE INTO component_state026 VALUES(1,0,0,NULL,1);
 CREATE TABLE IF NOT EXISTS component_pack026(seq INTEGER PRIMARY KEY,bytes BLOB NOT NULL,sig BLOB NOT NULL)`);
 const state=()=>db.prepare('SELECT * FROM component_state026 WHERE id=1').get();
 let message='',data=bundled;
 function load(seq){
  if(seq===0)return bundled;
  const row=db.prepare('SELECT * FROM component_pack026 WHERE seq=?').get(seq);
  const pack=decode(Buffer.from(row.bytes),Buffer.from(row.sig),key);
  expect(pack.seq===seq&&pack.line===line);return pack.data;
 }
 function commit(active,previous,automatic,pack){
  db.exec('SAVEPOINT apply_components026');
  try{
   if(pack)db.prepare('INSERT INTO component_pack026 VALUES(?,?,?)').run(active,pack.bytes,pack.sig);
   const next=load(active);
   db.prepare('UPDATE component_state026 SET high=max(high,?),active=?,previous=?,automatic=? WHERE id=1')
    .run(active,active,previous,automatic);
   db.prepare('DELETE FROM component_pack026 WHERE seq<>? AND seq<>?').run(active,previous??0);
   db.exec('RELEASE apply_components026');data=next;
  }catch(e){db.exec('ROLLBACK TO apply_components026; RELEASE apply_components026');throw e}
 }
 function restore(){
  const {previous}=state();
  let target=previous??0;
  try{load(target)}catch{target=0}
  commit(target,null,0);
  message='Восстановлена версия '+(target||'из приложения')+'. Автообновление компонентов приостановлено.';
 }
 if(enabled){
  try{data=load(state().active)}catch{restore()}
 }
 function snapshot(){
  const s=state();
  return {enabled,current:enabled?s.active:0,previous:enabled?s.previous:null,automatic:enabled&&!!s.automatic,
   message:enabled?message:'Встроенные компоненты. Для загрузки нужен ключ издателя в сборке.',guide:data.guide,templates:data.templates};
 }
 function manage(action,expected){
  if(!enabled)return;
  const s=state();
  if(action==='componentAuto'){
   db.prepare('UPDATE component_state026 SET automatic=1-automatic').run();
   message=s.automatic?'Проверяйте компоненты вручную.':'Компоненты будут обновляться вместе с проверкой приложения.';
  }
  if(action==='componentRollback'&&s.previous!==null&&expected===s.active){restore();changed()}
  if(action==='componentClear'&&expected===s.active){commit(s.active,null,s.automatic);message='Резервная копия удалена.'}
 }
 async function check(rows,get,signal,manual){
  if(!enabled||(!manual&&!state().automatic))return;
  message='';
  const {high,active,automatic}=state();
  const candidates=rows.filter(r=>r?.draft===false&&typeof r.tag_name==='string'&&
   /^components-[1-9]\d{0,14}$/.test(r.tag_name)&&Number(r.tag_name.slice(11))>high&&
   r.assets?.some?.(a=>a.name==='components-'+line+'.json'))
   .sort((a,b)=>Number(b.tag_name.slice(11))-Number(a.tag_name.slice(11)));
  if(!candidates.length){message='Новых совместимых компонентов нет.';return}
  const tag=candidates[0].tag_name;
  const url='https://github.com/antohal2/VardoAI/releases/download/'+tag+'/components-'+line+'.json';
  try{
   const sig=await read(await get(url+'.sig'),64);
   const bytes=await read(await get(url),limit);
   const p=decode(bytes,sig,key);
   expect(p.line===line&&tag==='components-'+p.seq&&p.seq>state().high);
   signal.throwIfAborted();
   commit(p.seq,active,automatic,{bytes,sig});
   message='Компоненты обновлены. Подпись и SHA-256 проверены.';
  }catch(e){
   if(signal.aborted){message='Загрузка компонентов остановлена.';throw e}
   message='Не удалось загрузить или проверить компоненты. Сохранена текущая версия.';return;
  }
  changed();
 }
 return {snapshot,manage,check,content:()=>data};
}
