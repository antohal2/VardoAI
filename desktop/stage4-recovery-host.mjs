// Main only. A backup is private application data, not a portable grant or an external file backup.
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import schema from './storage-schema.cjs';

const digest=data=>createHash('sha256').update(data).digest('hex');
const key='historyLimit', filename='store.sqlite', manifestName=filename+'.json';
const idPattern=/^\d{13}-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}-[0-9a-f]{64}$/;
const fail=code=>{throw new RecoveryError(code)};
class RecoveryError extends Error {}
function exact(value,keys){return value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===keys.slice().sort().join(',')}
function limit(db){const n=db.prepare('select value from preferences where key=?').get(key)?.value??null;
 if(n!==null&&(!Number.isInteger(n)||n<1||n>500))fail('INVALID_HISTORY_LIMIT');return n}
const catalogue=db=>db.prepare("select type,name,tbl_name,sql from sqlite_schema where name not glob 'sqlite_*' order by type,name").all();
const ledger=db=>db.prepare('select version,checksum from migrations order by version').all();
const version=db=>db.prepare('pragma user_version').get().user_version;
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function privateDir(dir){const s=fs.lstatSync(dir);if(!s.isDirectory()||s.uid!==process.getuid()||(s.mode&0o077)!==0)fail('UNSAFE_DIRECTORY')}
function member(file){const s=fs.lstatSync(file);if(!s.isFile()||s.nlink!==1||s.uid!==process.getuid()||(s.mode&0o077)!==0)fail('UNSAFE_MEMBER')}
function fileHash(file){const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);try{const hash=createHash('sha256'),buf=Buffer.alloc(64*1024);let n;while((n=fs.readSync(fd,buf,0,buf.length,null))>0)hash.update(buf.subarray(0,n));return hash.digest('hex')}finally{fs.closeSync(fd)}}
const record=id=>({id,createdAt:new Date(Number(id.slice(0,13))).toISOString(),status:'created',scope:'database-only'});

export function recoveryReview(r){
 if(r.op==='create')return ['Создать незашифрованную локальную копию базы',
  'В папке stage4-recovery текущего профиля VardoAI на этом Mac появится отдельный снимок всех проектов, чатов, планов, настроек и прав. Внешние файлы и секреты Keychain в него не входят. Текущие данные и настройки не изменятся.'];
 if(r.op!=='apply')throw Error('INVALID_RECOVERY_REQUEST');
 return ['Вернуть только лимит истории','Сначала будет создана обратная незашифрованная копия базы всех проектов, истории и прав в папке stage4-recovery текущего профиля, без внешних файлов и секретов Keychain. Изменится только лимит истории. Чаты и планы не восстанавливаются.\n'+JSON.stringify(r,null,2)];
}
export function createRecoveryHost({store,directory,scope,confirm}){
 if(!path.isAbsolute(directory)||typeof scope!=='function'||typeof confirm!=='function')throw Error('INVALID_RECOVERY_HOST');
 // Canonical numbered migrations, not whatever version/checksums a candidate declares.
 const reference=new DatabaseSync(':memory:');let expectedVersion,expectedLedger,required;
 try{schema.migrate(reference,':memory:');expectedVersion=version(reference);expectedLedger=ledger(reference);required=catalogue(reference)}finally{reference.close()}
 let pending=null,generation=0,busy=false;
 function identity(){let s;try{s=scope()}catch{fail('STALE_SCOPE')}if(typeof s!=='string'||!s)fail('STALE_SCOPE');return JSON.stringify([generation,s])}
 function guard(s){if(identity()!==s)fail('STALE_SCOPE')}
 function root(create){if(!fs.existsSync(directory)){if(!create)return false;fs.mkdirSync(directory,{mode:0o700})}privateDir(directory);return true}
 function create(){root(true);const stamp=String(Date.now()),uuid=randomUUID(),temp=path.join(directory,'.creating-'+uuid);
  try{const sqlite=store.snapshot(temp);fs.chmodSync(sqlite,0o600);const id=stamp+'-'+uuid+'-'+fileHash(sqlite+'.json');fs.renameSync(temp,path.join(directory,id));return record(id)}
  finally{fs.rmSync(temp,{recursive:true,force:true})}}
 function inspect(id){if(typeof id!=='string'||!idPattern.test(id))fail('INVALID_BACKUP_ID');if(!root(false))fail('BACKUP_MISSING');
  const dir=path.join(directory,id);if(!fs.existsSync(dir))fail('BACKUP_MISSING');privateDir(dir);
  // Reject sidecars as well as symlinks. The verified hash is for the standalone DB.
  if(!equal(fs.readdirSync(dir).sort(),[filename,manifestName]))fail('UNEXPECTED_MEMBERS');
  const file=path.join(dir,filename),meta=file+'.json';member(file);member(meta);
  if(fileHash(meta)!==id.slice(-64))fail('MANIFEST_CHANGED');const m=JSON.parse(fs.readFileSync(meta,'utf8'));
  if(m.format!==1||m.scope!=='database-only'||!Array.isArray(m.externalResults))fail('INVALID_MANIFEST');
  if(fileHash(file)!==m.sha256)fail('CHECKSUM_MISMATCH');const db=new DatabaseSync(file,{readOnly:true});
  try{db.exec('pragma query_only=ON; pragma trusted_schema=OFF');const v=version(db);
   if(v!==expectedVersion||v!==m.version||version(store.db)!==v)fail('INCOMPATIBLE_VERSION');
   const objects=catalogue(db),known=new Set(objects.map(r=>JSON.stringify(r)));
   if(!required.every(r=>known.has(JSON.stringify(r)))||!equal(objects,catalogue(store.db))||!equal(expectedLedger,ledger(db))||!equal(expectedLedger,ledger(store.db)))fail('INCOMPATIBLE_SCHEMA');
   if(!equal(db.prepare('pragma integrity_check').all(),[{integrity_check:'ok'}])||db.prepare('pragma foreign_key_check').get())fail('INTEGRITY_FAILED');
   const tables=db.prepare("select name from pragma_table_list where schema='main' and type in ('table','virtual') and name not glob 'sqlite_*' order by name").all().map(({name})=>({name,rows:db.prepare('select count(*) as n from "'+name.replaceAll('"','""')+'"').get().n}));
   return {...record(id),status:'verified',compatible:true,version:v,sha256:m.sha256,members:[filename,manifestName],tables,after:limit(db)};
  }finally{db.close()}}
 function live(p){guard(p.scope);if(pending!==p||Date.now()>=p.expires||limit(store.db)!==p.before)fail('STALE_PREVIEW')}
 async function processRequest(req){const {op,id,token}=req??{};const keys=['create','list'].includes(op)?['op']:op==='preview'?['op','id']:['apply','cancel'].includes(op)?['op','token']:null;
  if(!keys||!exact(req,keys))fail('INVALID_REQUEST');const s=identity();
  if(op==='list')return {backups:root(false)?fs.readdirSync(directory,{withFileTypes:true}).filter(e=>e.isDirectory()&&idPattern.test(e.name)).map(e=>record(e.name)).sort((a,b)=>b.id.localeCompare(a.id)):[]};
  if(op==='cancel'){if(!pending||pending.token!==token||pending.scope!==s)fail('STALE_PREVIEW');pending=null;return {status:'cancelled'}}
  if(busy)fail('RECOVERY_BUSY');busy=true;
  try{
   if(op==='create'){if(await confirm(Object.freeze({op:'create',scope:'database-only'}))!==true)return {status:'cancelled'};guard(s);return create()}
   if(op==='preview'){pending=null;const copy=inspect(id),before=limit(store.db),changed=before!==copy.after;
    pending={scope:s,token:randomUUID(),id,sha256:copy.sha256,before,after:copy.after,expires:Date.now()+120000};
    return {...copy,before,key,changed,affectedRows:changed?1:0,token:pending.token}}
   const p=pending;if(!p||p.token!==token||p.scope!==s)fail('STALE_PREVIEW');
   try{live(p);if(p.before===p.after)return {status:'unchanged'};
    if(await confirm(Object.freeze({op:'apply',id:p.id,sha256:p.sha256,key,before:p.before,after:p.after,affectedRows:1,undo:'database-only'}))!==true)return {status:'cancelled'};
    live(p);if(inspect(p.id).after!==p.after)fail('STALE_PREVIEW');
    // Undo must be a readable, independently verified preimage BEFORE the mutation.
    const undo=create();if(inspect(undo.id).after!==p.before)fail('UNDO_MISMATCH');
    store.transaction(()=>{live(p);const changes=()=>store.db.prepare('select total_changes() n').get().n,start=changes();
     if(p.after===null)store.db.prepare('delete from preferences where key=?').run(key);else store.setPreference(key,p.after);
     if(changes()-start!==1||limit(store.db)!==p.after)fail('READBACK_FAILED')});
    return {status:'applied',key,before:p.before,after:p.after,affectedRows:1,undoId:undo.id};
   }finally{if(pending===p)pending=null}
  }finally{busy=false}}
 return {invalidate(){generation++;pending=null},async handle(req){try{return await processRequest(req)}catch(e){if(e instanceof RecoveryError)throw e;throw Error('RECOVERY_FAILED')}}};
}
