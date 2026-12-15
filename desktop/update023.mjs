import {components} from './components026.mjs';
import {publisherKey,verifyPublisher} from './release-proof026.mjs';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {link,open,mkdtemp,mkdir,rm,rmdir,statfs,realpath,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'node:http';
const exec=promisify(execFile),repo='antohal2/VardoAI';
const feed=`https://api.github.com/repos/${repo}/releases?per_page=100`;
const hosts=['api.github.com','github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'];
function parse(v){
 const match=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*))?(?:\+[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*)?$/.exec(v);
 if(!match||v.length>100)return null;
 const pre=match[4]?.split('.');if(pre?.some(x=>/^0\d+$/.test(x)))return null;
 return [...match.slice(1,4).map(BigInt),...(pre?pre.map(x=>/^\d+$/.test(x)?BigInt(x):x):[null])];
}
function compare(a,b){
 for(let i=0;i<Math.max(a.length,b.length);i++){
  const x=a[i],y=b[i];if(x===y)continue;
  if(x===undefined||y===null)return -1;if(y===undefined||x===null)return 1;
  if(typeof x!==typeof y)return typeof x==='bigint'?-1:1;return x>y?1:-1;
 }return 0;
}
export function choose(releases,current,preview){
 let best=parse(current),result=null;if(!best||!Array.isArray(releases))throw Error('Некорректная версия');
 for(const row of releases){
  const version=row.tag_name?.replace(/^v/,''),v=parse(version);
  if(row.draft!==false||row.tag_name!=='v'+version||!v||!preview&&(row.prerelease!==false||v[3]!==null)||compare(v,best)<=0)continue;
  const name=`VardoAI-${version}-arm64.dmg`,asset=row.assets?.find(x=>x.name===name);
  if(!asset||!Number.isSafeInteger(asset.size)||asset.size<=0||asset.size>1500000000||!/^sha256:[a-f0-9]{64}$/.test(asset.digest))continue;
  best=v;result={version,notes:String(row.body||'').slice(0,2000),digest:asset.digest,size:asset.size,url:`https://github.com/${repo}/releases/download/v${version}/${name}`};
 }return result;
}
export async function anonymous(url,signal,request=fetch){
 for(let n=0;n<5;n++){
  const u=new URL(url);if(!hosts.includes(u.hostname)||u.protocol!=='https:'||u.port||u.username||u.password)throw Error('Непроверенный адрес');
  const res=await request(url,{signal,credentials:'omit',redirect:'manual',headers:{'User-Agent':'VardoAI-Update'}});
  if([301,302,303,307,308].includes(res.status)){await res.body?.cancel();url=new URL(res.headers.get('location'),url).href;continue}
  if(res.status===429||res.status===403)throw Error('Лимит GitHub или нет доступа. Повторите позже.');
  if(res.status!==200)throw Error('GitHub недоступен');return res;
 }throw Error('Слишком много перенаправлений');
}
export async function download(asset,dir,signal,request){
 signal?.throwIfAborted();const disk=await statfs(dir);if(disk.bavail*disk.bsize<asset.size*6)throw Error('Недостаточно места');
 const path=join(dir,'update.dmg'),hash=createHash('sha256');let bytes=0;
 const file=await open(path,'wx',0o600);
 try{
  try{for await(const chunk of (await anonymous(asset.url,signal,request)).body){
   signal?.throwIfAborted();bytes+=chunk.length;if(bytes>asset.size)throw Error('Неверный размер');hash.update(chunk);await file.writeFile(chunk);
  }}finally{await file.close()}
  if(bytes!==asset.size||'sha256:'+hash.digest('hex')!==asset.digest)throw Error('Файл повреждён');return path;
 }catch(e){await rm(path,{force:true});throw e}
}
// Download on explicit request or opt-in signed prefetch. Keep the image quarantined, never mount it.
async function saveManualImage(asset,downloads,signal,request){
 const root=await realpath(downloads);
 const dir=await mkdtemp(join(root,'.vardo-download-'));
 const partial=join(dir,'update.dmg');
 try{
  await download(asset,dir,signal,request);
  signal.throwIfAborted();
  const flag='0083;'+Math.floor(Date.now()/1000).toString(16)+';VardoAI;';
  await exec('/usr/bin/xattr',['-w','com.apple.quarantine',flag,partial],{signal});
  const read=await exec('/usr/bin/xattr',['-p','com.apple.quarantine',partial],{signal});
  if(read.stdout.trim()!==flag)throw Error('Не удалось сохранить атрибут карантина macOS');
  // Hard link publishes verified bytes atomically without replacing existing files.
  for(let n=0;n<100;n++){
   signal.throwIfAborted();
   const path=join(root,'VardoAI-'+asset.version+'-arm64'+(n?' ('+n+')':'')+'.dmg');
   try{await link(partial,path);return path}
   catch(e){if(e.code!=='EEXIST')throw e}
  }
  throw Error('В Загрузках уже есть копии этого образа');
 }finally{
  await rm(partial,{force:true});
  await rmdir(dir);
 }
}
export async function verifyApp(app,version,team){
 try{
  if(await realpath(app)!==app)throw Error();
  const {stderr}=await exec('/usr/bin/codesign',['-dv','--verbose=4',app]);
  const id=/^TeamIdentifier=([A-Z0-9]{10})$/m.exec(stderr)?.[1];
  if(!id||team&&team!==id||!/^Identifier=local\.vardoai\.desktop$/m.test(stderr)||!/^Authority=Developer ID Application:/m.test(stderr))throw Error();
  await exec('/usr/bin/codesign',['--verify','--deep','--strict','-R',`anchor apple generic and identifier "local.vardoai.desktop" and certificate leaf[subject.OU] = "${id}" and certificate leaf[field.1.2.840.113635.100.6.1.13] exists`,app]);
  await exec('/usr/sbin/spctl',['--assess','--type','execute',app]);
  const read=async key=>(await exec('/usr/bin/plutil',['-extract',key,'raw',app+'/Contents/Info.plist'])).stdout.trim();
  if(await read('CFBundleShortVersionString')!==version||await read('CFBundleExecutable')!=='VardoAI')throw Error();
  await exec('/usr/bin/lipo',['-verify_arch','arm64',app+'/Contents/MacOS/VardoAI']);return id;
 }catch{throw Error('Не подтверждены подпись Developer ID, версия или допуск Gatekeeper')}
}
async function prepare(asset,dir,signal,current,version){
 const team=await verifyApp(current,version);signal.throwIfAborted();
 const dmg=await download(asset,dir,signal);signal.throwIfAborted();
 const mount=join(dir,'volume'),zip=join(dir,'VardoAI.zip');
 await mkdir(mount);signal.throwIfAborted();
 await exec('/usr/bin/hdiutil',['attach','-readonly','-nobrowse','-noautoopen','-mountpoint',mount,dmg]);
 try{
  const app=join(mount,'VardoAI.app');await verifyApp(app,asset.version,team);signal.throwIfAborted();
  await exec('/usr/bin/ditto',['-c','-k','--keepParent',app,zip],{signal});return zip;
 }finally{await exec('/usr/bin/hdiutil',['detach',mount]);await rm(dmg,{force:true})}
}
// Squirrel.Mac consumes the already verified app via a loopback-only feed.
export async function stage(updater,zip,version){
 const size=(await stat(zip)).size;
 const server=createServer((req,res)=>{
  if(req.url==='/feed'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({url:`http://127.0.0.1:${server.address().port}/app.zip`,name:version}));return}
  if(req.url!=='/app.zip'){res.writeHead(404);res.end();return}
  res.writeHead(200,{'Content-Length':size,'Content-Type':'application/zip'});createReadStream(zip).on('error',()=>res.destroy()).pipe(res);
 });
 await new Promise((ok,no)=>server.once('error',no).listen(0,'127.0.0.1',ok));
 try{await new Promise((ok,no)=>{
  const finish=err=>{clearTimeout(timer);updater.off('error',finish);updater.off('update-downloaded',done);err?no(err):ok()};
  const done=()=>finish(),timer=setTimeout(()=>finish(Error('Время ожидания истекло')),120000);
  updater.once('error',finish);updater.once('update-downloaded',done);
  try{updater.setFeedURL({url:`http://127.0.0.1:${server.address().port}/feed`});updater.checkForUpdates()}catch(e){finish(e)}
 })}finally{server.close()}
}
export function updates({app,updater,db,idle,openExternal,reveal,transport=fetch,preflight=verifyApp,prepareAsset=prepare,changed,releaseKey=publisherKey}){
 const version=app.getVersion(),current=join(process.execPath,'../../..');
 const packs=components({db,key:releaseKey,version,changed});
 const get=(k,d)=>db.prepare('SELECT value FROM preferences WHERE key=?').get('update.'+k)?.value??d;
 const put=(k,v)=>db.prepare('INSERT OR REPLACE INTO preferences VALUES(?,?)').run('update.'+k,v);
 let asset,ready=false,busy=false,message='',controller,dir,zip,restriction='',probe;
 const manualId=()=>asset&&[asset.version,asset.size,asset.digest].join(':');
 const state=()=>({version,components:packs.snapshot(),signed:!!releaseKey,imageAuto:!!releaseKey&&!!get("imageAuto",0),manualId:manualId(),restriction,last:get('last',0),auto:!!get('auto',1),download:!restriction&&!!get('download',0),preview:!!get('preview',0),available:asset?.version,notes:asset?.notes,ready,busy,message});
 async function discard(){
  ready=false;zip=null;if(!dir)return;
  // Never recurse into a mount point, including when detach failed.
  for(const name of ['VardoAI.zip','update.dmg'])await rm(join(dir,name),{force:true});
  await rmdir(join(dir,'volume')).catch(e=>{if(e.code!=='ENOENT')throw e});
  await rmdir(dir);dir=null;
 }
 async function request(action,expectedId){
  if(action==='releases'){
   try{await openExternal('https://github.com/antohal2/VardoAI/releases')}catch{message='Не удалось открыть GitHub Releases'}return state();
  }
  if(busy){
   if(action==='preview'){put('preview',+!state().preview);asset=null}
   if(action==='cancel'||action==='preview')controller.abort();
   return state();
  }
  probe??=preflight(current,version).catch(()=>{restriction='Автоустановка недоступна: эта сборка не прошла проверку Developer ID и Gatekeeper. Доступную версию можно скачать для ручной установки.'});
  if(action==='state'){await probe;return state()}
  busy=true;controller=new AbortController();const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(action==='manual'?30*60*1000:300000)]);
  try{
   await probe;signal.throwIfAborted();
   if(['check','fetch','cancel','preview'].includes(action))await discard();
   signal.throwIfAborted();
   if(action==='cancel')message='Остановлено';
   if(action==='auto'||action==='preview'||action==='download'&&!restriction)put(action,+!state()[action]);
   if(action==='preview'){asset=null;message='Канал изменён. Проверьте обновления.'}
   if(action==='later')message='Установка отложена';
   if(action==='imageAuto'&&restriction&&releaseKey)put('imageAuto',+!state().imageAuto);
   if(['componentAuto','componentClear','componentRollback'].includes(action))packs.manage(action,expectedId);
   if(action==='check'||action==='componentCheck'){
    const only=action==='componentCheck';
    if(!only){message='Проверяю…';asset=null;put('last',Date.now())}
    const response=await anonymous(feed,AbortSignal.any([signal,AbortSignal.timeout(20000)]),transport);
    const rows=await response.json();signal.throwIfAborted();
    if(!Array.isArray(rows))throw Error('Некорректная версия');
    const deadlineComponents=AbortSignal.any([signal,AbortSignal.timeout(20000)]);
    await packs.check(rows,url=>anonymous(url,deadlineComponents,transport),signal,only);
    signal.throwIfAborted();
    if(only)return {...state(),busy:false};
    const candidate=choose(rows,version,state().preview);
    if(candidate&&releaseKey!==null){
     const deadline=AbortSignal.any([signal,AbortSignal.timeout(20000)]);
     await verifyPublisher(candidate,releaseKey,async url=>(await anonymous(url,deadline,transport)).body);
     deadline.throwIfAborted();
    }
    asset=candidate;message=asset?'Доступна новая версия':'Нет совместимых обновлений';
    if(asset&&state().download)action='fetch';
    if(asset&&restriction&&state().imageAuto&&get('lastImage','')!==manualId()){
     await saveManualImage(asset,app.getPath('downloads'),signal,transport);
     put('lastImage',manualId());
     message='Подписанный образ сохранён в Загрузках. Установка вручную.';
    }
   }
   if(action==='manual'&&restriction&&asset&&manualId()===expectedId){
    message='Загрузка DMG и проверка SHA-256…';
    const saved=await saveManualImage(asset,app.getPath('downloads'),signal,transport);
    message=releaseKey!==null?'DMG сохранён в Загрузках. Подпись выпуска и SHA-256 проверены. Установка вручную.':'DMG сохранён в Загрузках. SHA-256 совпадает с GitHub. Подпись издателя не подтверждена. Установка вручную.';
    try{reveal(saved)}catch{message+=' Не удалось показать файл в Finder.'}
   }
   if(action==='fetch'&&asset&&!restriction){
    message='Загрузка и проверка…';dir=await mkdtemp(join(await realpath(app.getPath('temp')),'vardo-update-'));signal.throwIfAborted();
    zip=await prepareAsset(asset,dir,signal,current,version);signal.throwIfAborted();ready=true;message='Подпись и версия проверены';
   }
   if(action==='install'&&ready&&!restriction){
    if(!current.startsWith('/Applications/')||!await idle())throw Error('Завершите поручения и сохраните черновики в установленном приложении');
    signal.throwIfAborted();await stage(updater,zip,asset.version);signal.throwIfAborted();
    if(!await idle())throw Error('Работа продолжается — перезапуск отложен');
    await discard();signal.throwIfAborted();updater.quitAndInstall();
   }
  }catch(e){
   message=signal.aborted?'Остановлено':/^[А-ЯЁ]/.test(e.message)?e.message:'Обновление не выполнено. Повторите позже.';
   try{await discard()}catch{message+=' Не удалось очистить временные файлы.'}
  }finally{busy=false;controller=null}
  return state();
 }
 const tick=()=>{if(state().auto&&Date.now()-state().last>=86400000&&!busy&&!ready)void request('check')};
 if(app.isPackaged){setTimeout(tick,12000).unref();setInterval(tick,3600000).unref()}
 return {request,content:packs.content};
}
