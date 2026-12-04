// Explicit unchanged package. Disposable COPY of a saved synthetic database only.
import {_electron} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {Store} from '../desktop/store.cjs';
import {RunQueue} from '../core/queue.mjs';
import {createOccurrenceScheduler} from '../core/occurrences.mjs';
import {createBackgroundApproval} from '../core/background-approval.mjs';
const repo=path.resolve(import.meta.dirname,'..');
const bundle=await fs.realpath(process.argv[2]??path.join(repo,'dist/ux-menubar-5QRETI/VardoAI-darwin-arm64/VardoAI.app'));
const executablePath=path.join(bundle,'Contents/MacOS/VardoAI');
const source=path.resolve(process.argv[3]??path.join(repo,'dist/ux-menubar-5QRETI/review-profile/vardo.sqlite'));
assert.match(source,/\/dist\/.*\/vardo\.sqlite$/,'Only explicit saved synthetic source');
const base=path.join(repo,'dist/b038-manual-key');await fs.mkdir(base,{recursive:true});
const evidence=await fs.mkdtemp(path.join(base,'attempt-'));
const root=await fs.mkdtemp('/Users/apetrenko/.hermes/cache/scratch/b038-route-');
const profile=path.join(root,'profile'),A=path.join(root,'A'),B=path.join(root,'B');
for(const p of [profile,A,B])await fs.mkdir(p);
const hash=b=>createHash('sha256').update(b).digest('hex'),fileHash=async p=>hash(await fs.readFile(p));
const save=(name,data)=>fs.writeFile(path.join(evidence,name),JSON.stringify(data,null,2));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(f,label){const end=Date.now()+20000;while(Date.now()<end){const v=await f();if(v)return v;await delay(60)}throw Error('TIMEOUT '+label)}
const report={requests:[],probes:[]};
let app,main,panel,server;const state=()=>main.evaluate(()=>window.vardo.state());
async function shot(p,name){await p.screenshot({path:path.join(evidence,name+'.png')});await fs.writeFile(path.join(evidence,name+'.aria.yml'),await p.locator('body').ariaSnapshot())}
async function launch(phase){
 const l=net.createServer();await new Promise(r=>l.listen(0,'127.0.0.1',r));const port=l.address().port;await new Promise(r=>l.close(r));
 const launching=_electron.launch({executablePath,args:['--inspect-brk='+port,'--user-data-dir='+profile],timeout:40000});launching.catch(()=>{});
 let targets;await wait(async()=>{try{targets=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();return targets.length}catch{return false}},'inspector');
 const ws=new WebSocket(targets[0].webSocketDebuggerUrl);await new Promise(r=>ws.addEventListener('open',r,{once:true}));let seq=0,pause;const pending=new Map(),events=[];
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}else{events.push(m);if(m.method==='Debugger.paused')pause?.(m.params)}});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});
 await send('Debugger.enable');let paused=new Promise(r=>pause=r);await send('Runtime.runIfWaitingForDebugger');let p=await paused;
 const url=events.find(e=>e.method==='Debugger.scriptParsed'&&e.params.scriptId===p.callFrames[0].location.scriptId)?.params.url;
 if(!url?.endsWith('/desktop/main.cjs')){await send('Debugger.setBreakpointByUrl',{urlRegex:'desktop/main\\.cjs$',lineNumber:0});paused=new Promise(r=>pause=r);await send('Debugger.resume');p=await paused}
 const expression=`(()=>{const require=process.getBuiltinModule('node:module').createRequire(${JSON.stringify(path.join(bundle,'Contents/Resources/app.asar/package.json'))});const {dialog,Notification,app}=require('electron');if(app.isReady())throw Error('late probe');const p=globalThis.__route={phase:${JSON.stringify(phase)},dialogs:[],fetch:[],helpers:[],opens:[],notifications:[],native:[]};globalThis.__routeNotifications=[];const on=Notification.prototype.on;Notification.prototype.on=function(event,fn){if(event==='click'&&!globalThis.__routeNotifications.includes(this))globalThis.__routeNotifications.push(this);return on.call(this,event,fn)};const show=Notification.prototype.show;Notification.prototype.show=function(){p.notifications.push({title:this.title,body:this.body});return show.call(this)};const realBox=dialog.showMessageBox.bind(dialog);dialog.showMessageBox=async(w,o)=>{const entry={at:Date.now(),message:o.message,title:o.title,detail:o.detail,buttons:o.buttons,defaultId:o.defaultId,cancelId:o.cancelId};p.dialogs.push(entry);const answer=await realBox(w,o);entry.atReturn=Date.now();entry.response=answer.response;return answer};const cp=process.getBuiltinModule('node:child_process'),original=cp.spawnSync;cp.spawnSync=function(file,args,o){if(String(file).endsWith('/files-helper'))p.helpers.push(JSON.parse(o.input));return original.call(this,file,args,o)};const filesystem=process.getBuiltinModule('node:fs'),open=filesystem.openSync;filesystem.openSync=function(file,...args){if([${JSON.stringify(path.join(A,'source.txt'))},${JSON.stringify(path.join(B,'source.txt'))}].includes(String(file)))p.opens.push({file:String(file),flags:args[0]});return open.call(this,file,...args)};process.getBuiltinModule('node:module').syncBuiltinESMExports();const originalFetch=globalThis.fetch;globalThis.fetch=(url,o)=>{p.fetch.push({url:String(url),method:o?.method??'GET'});if(!String(url).startsWith(${JSON.stringify(report.origin)}+'/'))return Promise.reject(Error('synthetic harness blocks nonfixture network'));return originalFetch(url,o)};return true})()`;
 const result=await send('Debugger.evaluateOnCallFrame',{callFrameId:p.callFrames[0].callFrameId,expression,returnByValue:true});assert.equal(result.result?.value,true,JSON.stringify(result));await send('Debugger.resume');ws.close();app=await launching;await app.firstWindow();await wait(()=>app.windows().length>=2,'both windows');main=app.windows().find(p=>!p.url().endsWith('#panel'));panel=app.windows().find(p=>p.url().endsWith('#panel'));await main.locator('#projects').waitFor();await wait(async()=>(await state()).folder,'state ready');
 await main.context().tracing.start({screenshots:true,snapshots:true});
 for(const page of [main,panel])await page.evaluate(()=>{window.__routeUI=[];document.addEventListener('keydown',e=>{if(e.target.id==='prompt')window.__routeUI.push({type:'key',key:e.key,meta:e.metaKey,ctrl:e.ctrlKey,trusted:e.isTrusted})},true);document.addEventListener('click',e=>{const b=e.target.closest('button');if(b)window.__routeUI.push({type:'click',id:b.id,runId:b.dataset.focusRun??null,trusted:e.isTrusted})},true)});
 report.runtimeHashes=await app.evaluate(({app})=>{const fs=process.getBuiltinModule('node:fs'),crypto=process.getBuiltinModule('node:crypto');return Object.fromEntries(['desktop/main.cjs','desktop/ui.js','desktop/run-navigation.cjs','desktop/index.html','desktop/ui.css','desktop/store.cjs','desktop/dialogs-store.cjs','core/background-approval.mjs','core/occurrences.mjs','core/queue.mjs'].map(f=>{try{return [f,crypto.createHash('sha256').update(fs.readFileSync(app.getAppPath()+'/'+f)).digest('hex')]}catch{return [f,null]}}))});
}
async function close(phase){if(!app)return;report.uiEvents??=[];for(const [page,kind]of [[main,'main'],[panel,'panel']])report.uiEvents.push({phase,kind,events:await page.evaluate(()=>window.__routeUI)});report.probes.push(await app.evaluate(()=>globalThis.__route));await main.context().tracing.stop({path:path.join(evidence,phase+'-trace.zip')});await app.close();app=null}
async function snapshot(name){const s=await state();report.states[name]=s;await save(name+'.json',s);return s}
function dbRead(){const db=new DatabaseSync(path.join(profile,'vardo.sqlite'),{readOnly:true});db.exec('pragma busy_timeout=3000');try{return Object.fromEntries(['runs','events','run_dialog_bindings','dialog_selection','background_approvals','schedule_occurrences','tool_policies'].map(t=>[t,db.prepare('select * from '+t).all()]))}finally{db.close()}}
try{
 execFileSync('codesign',['--verify','--deep','--strict',bundle]);report.before={archive:await fileHash(path.join(bundle,'Contents/Resources/app.asar')),executable:await fileHash(executablePath),source:await fileHash(source)};
 // A consistent read-only copy; the saved source is never opened by Store.
 const original=new DatabaseSync(source,{readOnly:true});original.exec(`VACUUM INTO '${path.join(profile,'vardo.sqlite').replaceAll("'","''")}'`);original.close();
 server=http.createServer(async(req,res)=>{let raw='';for await(const b of req)raw+=b;report.requests.push({method:req.method,url:req.url,raw});res.setHeader('content-type','application/json');res.end(JSON.stringify(req.method==='POST'?{model:'route-fixture',choices:[{finish_reason:'tool_calls',message:{role:'assistant',content:null,tool_calls:[{id:'route-read-once',type:'function',function:{name:'files_read',arguments:JSON.stringify({path:'source.txt'})}}]}}]}:{data:[{id:'route-fixture'}]}))});await new Promise(r=>server.listen(0,'127.0.0.1',r));report.origin=`http://127.0.0.1:${server.address().port}`;
 for(const p of [A,B])await fs.writeFile(path.join(p,'source.txt'),'SYNTHETIC_ROUTE_'+path.basename(p)+'\n');
 const store=new Store(path.join(profile,'vardo.sqlite'));const routes={};
 for(const project of [A]){store.createProject(project);store.addSource(project,project,'source.txt');store.setPolicy(project,{project,tool:'files_read',scope:'resource',resource:path.join(project,'source.txt'),decision:'ask'});store.setConnection(project,'route-fixture');const connection=store.addLocalConnection(project,{model:'route-fixture',origin:report.origin}),dialog=store.createDialog(project);routes[project]={connection,dialog}}
 store.select(A);store.db.close();await launch('manual');await main.evaluate(()=>window.vardo.main());await main.locator('#file').fill('source.txt');const prompt='B038 manual keyboard denial '+path.basename(evidence);await main.locator('#prompt').fill(prompt);await main.locator('#prompt').focus();if(process.argv.includes('--user-start')){await save('armed.json',{profile,evidence,bundle,prompt,pid:app.process().pid});console.log('ARMED_NO_SEND',evidence);while(!(await app.evaluate(()=>globalThis.__route.dialogs.some(x=>x.message.includes('Прочитать файл')))))await delay(60)}else{await main.keyboard.press('Meta+Enter');await wait(()=>app.evaluate(()=>globalThis.__route.dialogs.some(x=>x.message.includes('Прочитать файл'))),'native dialog')}const row=await wait(()=>dbRead().runs.find(r=>r.prompt===prompt),'matching Run');const before=await app.evaluate(()=>globalThis.__route);await save('waiting.json',{bundle,profile,evidence,row,before,pid:app.process().pid});console.log('PENDING',evidence,row.id);for(let n=0;n<1500;n++){const r=dbRead().runs.find(x=>x.id===row.id);if(['Отклонено','Ошибка','Прервано'].includes(r.status)||r.result?.includes('TIMEOUT')){await delay(400);const dom=await main.evaluate(id=>({active:document.activeElement?.id,focus:document.hasFocus(),card:[...document.querySelectorAll('article')].find(x=>x.dataset.runId===id)?.innerText}),row.id);await save('outcome.json',{profile,evidence,row:r,events:dbRead().events.filter(x=>x.run===row.id),probe:await app.evaluate(()=>globalThis.__route),requests:report.requests,dom});await shot(main,'result');break}await delay(120)}
}finally{await app?.close();server?.close()}
