const el=require('electron'), Module=require('node:module'),path=require('node:path');
const dir=process.env.QA_DIR,root=process.env.QA_ROOT;
if(!dir||dir!==process.env.HOME||!dir.includes('/workspace020-')||!process.execPath.includes('/Quiet.app/'))throw Error('test profile required');
el.app.setActivationPolicy('prohibited');el.app.focus=()=>{};el.app.setPath('userData',dir);el.app.setAppPath(root);if(require('node:fs').existsSync(path.join(dir,'Documents')))el.app.setPath('documents',path.join(dir,'Documents'));
if(process.env.QA_COMPONENTS==='1')el.app.getVersion=()=>require(path.join(root,'package.json')).version;
if(root.endsWith('.asar')){Object.defineProperty(process,'resourcesPath',{value:path.dirname(root)});Object.defineProperty(el.app,'isPackaged',{value:true})}
class Hidden extends el.BrowserWindow {
 constructor(o){super({...o,show:false,focusable:false,alwaysOnTop:false,webPreferences:{...o.webPreferences,backgroundThrottling:false}})}
 show(){} focus(){} showInactive(){}
}
const overrides={BrowserWindow:Hidden,Tray:class{setToolTip(){}on(){}destroy(){}},globalShortcut:{register:()=>false,isRegistered:()=>false,unregister(){},unregisterAll(){}},dialog:{showOpenDialog:async()=>global.qaPick?{canceled:false,filePaths:[global.qaPick]}:{canceled:true},showErrorBox(a,b){console.error(a,b)},showMessageBox:async(_w,o)=>{if(global.qaFiles&&o?.title==='Разрешение Files')o.buttons[1]!=='Все параметры…'&&global.qaFiles.push({message:o.message,detail:o.detail});return {response:global.qaConsent?1:0}}},shell:{showItemInFolder:file=>{global.qaRevealed=file}}};
const facade=new Proxy(el,{get:(t,k)=>overrides[k]??t[k]}),load=Module._load;
Module._load=function(id,...args){return id==='electron'?facade:load.call(this,id,...args)};
// Closed synthetic LM transport. Never fall through to a local service.
const liveFetch=global.fetch;
global.fetch=async(url,options)=>{
 const {body,signal,credentials}=options;
 if(process.env.QA_PROVIDER_LIVE==='1'){
  if(!['/api/v1/models','/v1/models','/v1/chat/completions'].some(p=>url==='http://127.0.0.1:1234'+p))throw Error('Network blocked in provider test');
  if(body&&JSON.parse(body).messages.at(-1)?.content!=='Ответь только OK')throw Error('Unexpected test content');
  return liveFetch(url,{...options,redirect:'error'});
 }
 if(global.qaComponents)return global.qaComponents(url,{body,signal,credentials});
 if(global.qaManual&&credentials==='omit'){
  const name='VardoAI-99.0.0-arm64.dmg';
  if(url==='https://api.github.com/repos/antohal2/VardoAI/releases?per_page=100')return Response.json([{tag_name:'v99.0.0',draft:false,prerelease:false,assets:[{name,size:3,digest:'sha256:'+require('node:crypto').createHash('sha256').update('abc').digest('hex')}]}]);
  if(url==='https://github.com/antohal2/VardoAI/releases/download/v99.0.0/'+name){global.qaDownloads++;return new Response('abc')}
 }
 if(url==='http://127.0.0.1:1234/v1/models')return Response.json({data:global.qaOffline?[{id:'Qwen'}]:[{id:'Qwen'},{id:'Fixture'},{id:'text-embedding-nomic'},{id:'reranker-v2'}]});
 if(url!=='http://127.0.0.1:1234/v1/chat/completions')throw Error('Unexpected network request');
 const {messages,model}=JSON.parse(body),text=messages.at(-1).content;
 global.qaModel=model;global.qaMessages=messages;
 if((text==='Ошибка'||text.startsWith('Ошибка\n\nВложения'))&&!global.qaFailed){global.qaFailed=true;return new Response('',{status:503})}
 if(text.startsWith('Ждать'))await new Promise((resolve,reject)=>{global.qaResolve=resolve;signal.addEventListener('abort',()=>reject(signal.reason),{once:true})});
 return Response.json({model,choices:[{finish_reason:'stop',message:{role:'assistant',content:messages[0].content.startsWith('Выбери до пяти записей')?JSON.stringify({factIds:[JSON.parse(text).facts[0].factId]}):'Ответ: '+text}}]});
};
require(path.join(root,'desktop/main.cjs'));
