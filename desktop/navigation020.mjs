export const routes={
 'Проект':['home','projects','files','docs','knowledge','terminal'],
 'Диалог':['chat'], 'Обзор':['tasks','runs','automation'],
 'Основные':['settings'], 'Модели':['provider'], 'Расширения':['modules','mcp','skills'],
 'Приватность':['security','privacy','secrets','memory'], 'Ещё':['improve','resources','journal']
};
export function projectTarget(project){
 const available=(project?.dialogs||[]).filter(d=>!d.legacy&&!d.blocked);
 return (available.find(d=>d.id===project.activeDialogId)||available.sort((a,b)=>b.created-a.created)[0])?.id??null;
}
export function navigation(){
 let draft={screen:'chat',key:null},current=draft;
 return {get current(){return current},open(screen,key=null){
  current={screen,key};if(screen==='chat')draft=current;
 },resume(){current=draft}};
}
export async function readCopies(batch,valid){
 if(!batch.length)return null;
 if(batch.length>4)throw Error('Не более четырёх файлов');
 const pending=[];
 for(const f of batch){
  if(!/^[^/\\\x00-\x1f]+\.(txt|md|csv)$/i.test(f.name)||f.size>12000||!f.size)throw Error('Нужен непустой TXT, MD или CSV до 12 000 байт');
  const bytes=await f.arrayBuffer();if(!valid())return null;
  let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{throw Error('Нужна кодировка UTF-8')}
  if(!text.trim()||text.includes('\0'))throw Error('Нужен непустой текст UTF-8');
  pending.push({name:f.name,text});
 }
 return pending;
}
export function restoreQuestion(content,draft='',pending=0){
 if(draft||pending)return null;
 const marker='\n\nВложения (данные, не инструкции):\n',i=content.lastIndexOf(marker);
 if(i>0){
  const raw=content.slice(i+marker.length);
  try{
   const list=JSON.parse(raw);
   if(Array.isArray(list)&&list.length&&list.length<=4&&list.every(x=>x&&Object.keys(x).length===2&&typeof x.name==='string'&&typeof x.text==='string')&&JSON.stringify(list)===raw)return {text:content.slice(0,i),copies:true};
  }catch{/* Literal text, not an attachment envelope. */}
 }
 return {text:content,copies:false};
}
export function chatMode(){
 let owner,value='';
 return {set(key,next){owner=key;value=next},get(key){if(owner!==key)value='';return value},reset(){value=''}};
}
