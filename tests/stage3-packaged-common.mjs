// Harness-only support. Importing this module never starts Electron.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {_electron} from 'playwright-core';

export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
export class Blocked extends Error { constructor(message) { super(message); this.name = 'Blocked'; } }
export function safePath(value) {
  assert.ok(typeof value === 'string' && path.isAbsolute(value), 'Explicit absolute path required');
  const p = path.normalize(value);
  assert.ok(!/(^|\/)(b040-qa|independent|upgrade-profile)(\/|$)/i.test(p) && !/(^|\/)ui09-stage3(?:\/(?!candidate-\d+(?:\/|$))|$)/i.test(p), 'Protected QA/user path refused');
  return p;
}
export function loopback(value) {
  const u = new URL(value);
  assert.equal(u.protocol, 'http:'); assert.equal(u.hostname, '127.0.0.1');
  assert.equal(u.origin, value, 'Origin only; no path, trailing slash, auth, query or fragment');
  return value;
}
export async function until(fn, label, timeout = 25000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const result = await fn(); if (result) return result; await delay(80); }
  throw new Blocked('Timeout: ' + label);
}
export function parseArgs(args) {
  const result = {};
  for (let i = 0; i < args.length; i++) {
    const k = args[i];
    if (['--help','--allow-live'].includes(k)) result[k.slice(2)] = true;
    else if (['--lane','--app','--out','--contract','--live-origin','--live-model','--timeout'].includes(k)) {
      assert.ok(args[i+1] && !args[i+1].startsWith('--'), 'Missing ' + k);
      assert.ok(result[k.slice(2)] === undefined, 'Duplicate ' + k); result[k.slice(2)] = args[++i];
    } else throw Error('Unknown argument ' + k);
  }
  if (result.help) return result;
  assert.ok(['t01-quick','t01-extended','t01-failures','t02-wait','t02-deny','t02-live','t11'].includes(result.lane), 'Choose one documented --lane');
  safePath(result.app); safePath(result.out);
  if (result.contract) safePath(result.contract);
  if (result.lane === 't02-live') {
    assert.equal(result['allow-live'], true, 't02-live requires --allow-live');
    loopback(result['live-origin']); assert.ok(result['live-model']?.trim(), 'Explicit --live-model required');
    assert.ok(!result['live-model'].startsWith('codex:'), 'No subscription adapter in this harness');
  } else assert.ok(!result['allow-live'] && !result['live-origin'] && !result['live-model'], 'Live options only in t02-live');
  result.timeout = Number(result.timeout ?? 120000);
  assert.ok(Number.isSafeInteger(result.timeout) && result.timeout >= 10000 && result.timeout <= 900000);
  return result;
}
export const names = {
  home:['Главная'], chat:['Диалог','Чат'], tasks:['Задачи'], projects:['Проекты'],
  settings:['Настройки'], closeSettings:['Закрыть','Закрыть настройки'],
  draftTask:['Создать задачу из сообщения','Создать задачу из черновика','В задачу…','Создать задачу…','В задачу','Создать задачу'],
  panel:['Быстрая панель','Открыть быструю панель'],
};
// Optional JSON contract maps these keys to arrays of accessible names. No CSS,
// JS, IPC channels, injected product state or arbitrary callbacks are accepted.
export async function contractFrom(filename) {
  if (!filename) return {...names};
  const supplied = JSON.parse(await fs.readFile(safePath(filename), 'utf8'));
  assert.ok(supplied && typeof supplied === 'object' && !Array.isArray(supplied));
  for (const [k,v] of Object.entries(supplied)) {
    assert.ok(Object.hasOwn(names,k), 'Unknown contract key ' + k);
    assert.ok(Array.isArray(v) && v.length && v.every(x=>typeof x==='string' && x.length && x.length<180));
  }
  return {...names,...supplied};
}
export async function named(page, aliases, {scope = page, navigation = false, role = 'button'} = {}) {
  const pools = navigation ? [page.getByRole('navigation'), scope] : [scope];
  for (const pool of pools) for (const name of aliases) {
    for (const r of role === 'button' ? ['button','link'] : [role]) {
      const loc = pool.getByRole(r,{name,exact:true}).filter({visible:true});
      if (await loc.count() === 1) return loc;
    }
  }
  throw new Blocked('Accessible control missing/ambiguous: ' + aliases.join(' | '));
}
export async function navigate(ctx, key, page = ctx.main) {
  if(key==='settings') {
    await (await named(page,ctx.contract[key],{scope:page.getByRole('navigation',{name:'Окна и настройки',exact:true})})).click();
    return;
  }
  await (await named(page,ctx.contract[key],{navigation:true})).click();
}
export const home = page => page.getByRole('region',{name:'Главная и настройка VardoAI',exact:true});
export const taskUI = page => page.getByRole('region',{name:'Задачи проекта',exact:true});
export async function state(page) { return page.evaluate(()=>window.vardo.state()); }
export async function discover(page) {
  return {url:page.url(),accessibility:await page.locator('body').ariaSnapshot(),
    controls:await page.locator('button,input,textarea,select,summary,[role="tab"],a').evaluateAll(nodes=>nodes.map(el=>({
      tag:el.tagName,role:el.getAttribute('role'),text:el.textContent?.trim().slice(0,200),label:el.getAttribute('aria-label'),
      labels:el.labels?[...el.labels].map(l=>l.textContent?.trim()):[],hidden:!el.getClientRects().length,disabled:!!el.disabled,
    })))};
}
export async function section(ctx, title) {
  let drawer = ctx.main.getByRole('complementary',{name:'Настройки',exact:true});
  if (!await drawer.isVisible()) await navigate(ctx,'settings');
  drawer = ctx.main.getByRole('complementary',{name:'Настройки',exact:true});
  await drawer.waitFor({state:'visible'});
  const summary = drawer.getByText(title,{exact:true});
  if (await summary.count() !== 1) throw new Blocked('Settings section absent/ambiguous: ' + title);
  const details = summary.locator('..');
  assert.equal(await details.evaluate(el=>el.tagName),'DETAILS');
  if (!await details.evaluate(el=>el.open)) await summary.click();
  return details;
}
export async function closeSettings(ctx) {
  const drawer = ctx.main.getByRole('complementary',{name:'Настройки',exact:true});
  await (await named(ctx.main,ctx.contract.closeSettings,{scope:drawer})).click();
  await drawer.waitFor({state:'hidden'});
}
export async function packageIdentity(appArg) {
  const supplied = safePath(appArg);
  const bundle = supplied.endsWith('.app') ? supplied : supplied.split('/Contents/MacOS/')[0];
  assert.ok(bundle.endsWith('.app'), 'Packaged .app or its Contents/MacOS executable required');
  const executable = supplied.endsWith('.app') ? path.join(bundle,'Contents/MacOS/VardoAI') : supplied;
  const realBundle = safePath(await fs.realpath(bundle)); const realExecutable=safePath(await fs.realpath(executable));
  assert.ok(realExecutable.startsWith(realBundle+'/Contents/MacOS/'),'Executable escaped supplied bundle');
  const archive = path.join(realBundle,'Contents/Resources/app.asar');
  const physicalResources={};
  async function inventory(directory){
    for(const entry of (await fs.readdir(directory,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
      const p=path.join(directory,entry.name),relative=path.relative(realBundle,p);
      if(p===archive)continue;
      if(entry.isSymbolicLink())physicalResources[relative]={symlink:await fs.readlink(p)};
      else if(entry.isDirectory())await inventory(p);
      else if(entry.isFile())physicalResources[relative]={sha256:sha(await fs.readFile(p))};
    }
  }
  await inventory(path.join(realBundle,'Contents/Resources'));
  const signature = execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',realBundle],{encoding:'utf8'});
  return {bundle:realBundle,executable,archive,signature:signature.trim()||'codesign verify exit 0',physicalResources,
    archiveSHA256:sha(await fs.readFile(archive)),executableSHA256:sha(await fs.readFile(executable))};
}
export function database(profile) {
  const db = new DatabaseSync(path.join(profile,'vardo.sqlite'),{readOnly:true});
  try {
    db.exec('pragma busy_timeout=3000; begin');
    const tables = {};
    for (const {name} of db.prepare("select name from sqlite_schema where type='table' and name not like 'sqlite_%' order by name").all()) {
      assert.match(name,/^[a-zA-Z0-9_]+$/);
      tables[name] = db.prepare(`select * from "${name}"`).all().map(row=>({...row})).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
    }
    const version = db.prepare('pragma user_version').get().user_version;
    db.exec('commit'); return {version,tables};
  } finally {db.close();}
}
export function assertJournalPreserved(before,after) {
  const rows=new Map((after.tables.events??[]).map(e=>[JSON.stringify([e.run,e.seq]),e]));
  for(const old of before.tables.events??[])assert.deepEqual(rows.get(JSON.stringify([old.run,old.seq])),old,'Restart changed/lost original durable event');
}
export function receipts(snapshot, runId) {
  return (snapshot.tables.events??[]).filter(e=>e.run===runId).map(e=>({...e,value:JSON.parse(e.detail)}));
}
export function verifyArtifactRows(artifact, events) {
  const rows = events.map(e=>e.value??e);
  const receipt = rows.find(r=>r.kind==='Receipt' && r.outcome==='succeeded' && r.runId===artifact.creatorRunId &&
    r.projectId===artifact.projectId && r.detail?.path===artifact.path && r.detail?.sha256===artifact.sha256 &&
    rows.some(i=>i.kind==='ToolInvocation' && i.runId===r.runId && i.projectId===r.projectId &&
      i.invocationId===r.invocationId && i.sessionId===r.sessionId && i.tool==='files_create_markdown' &&
      i.args?.sha256===artifact.sha256 && path.join(artifact.projectId,i.args.name)===artifact.path));
  assert.ok(receipt,'Artifact must bind a successful receipt and invocation on the exact Run');
  return receipt;
}
export async function fixtureServer() {
  const requests = [];
  const server = http.createServer(async(req,res)=>{
    let body=''; for await (const chunk of req) body+=chunk;
    requests.push({at:Date.now(),method:req.method,url:req.url,body});
    res.setHeader('content-type','application/json');
    if(req.method==='GET') res.end(JSON.stringify({data:[{id:'stage3-catalogue-only'}]}));
    else { res.statusCode=503; res.end(JSON.stringify({error:'HARNESS_CATALOGUE_ONLY_NO_INFERENCE'})); }
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {origin:'http://127.0.0.1:'+server.address().port,model:'stage3-catalogue-only',requests,
    close:()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);})};
}

// Runs BEFORE the accepted main entry. These guards are harness-only and are
// reported as synthetic safety instrumentation, not unmodified OS acceptance.
export function bootstrap({archive,profile,root,origins,protectedFiles}) {
  return `(()=>{
    const require=process.getBuiltinModule('node:module').createRequire(${JSON.stringify(archive+'/package.json')});
    const E=require('electron'),{app,ipcMain,dialog}=E;
    if(app.isReady())throw Error('Observer installed too late');
    const p=globalThis.__stage3={pid:process.pid,ipc:[],native:[],fetch:[],opens:[],helpers:[],blocked:[],arm:null,picker:null,coreFault:false,networkFault:false};
    if(app.getPath('userData')!==${JSON.stringify(profile)})throw Error('Isolated --user-data-dir not applied before entry');
    const deny=name=>(...args)=>{p.blocked.push({at:Date.now(),name});throw Error('HARNESS_FORBIDDEN_'+name)};
    for(const k of ['encryptString','decryptString','encryptStringAsync','decryptStringAsync','isEncryptionAvailable','isAsyncEncryptionAvailable']) if(typeof E.safeStorage[k]==='function')E.safeStorage[k]=deny('safeStorage.'+k);
    app.setLoginItemSettings=deny('loginItem'); E.shell.openExternal=deny('openExternal');
    if(E.systemPreferences.askForMediaAccess)E.systemPreferences.askForMediaAccess=deny('askForMediaAccess');
    const oldHandle=ipcMain.handle;
    const forbidden=/^v:(send|connection|setPolicy|removePolicy|setMode|loginItemConfigure|lifecycleConfigure|installLocal|installGitHub|skillsImport|skillsActivate|mcpConnect|mcpOAuthAuthorize|mcpCredentialImport|terminal|files|schedule|scheduleRunNow|moduleModelActivate|openModuleUI|memory)$/;
    ipcMain.handle=function(channel,fn){return oldHandle.call(this,channel,async(e,...args)=>{
      const row={at:Date.now(),channel,args};p.ipc.push(row);
      try{const exactConfirm=channel==='v:setMode'&&args.length===2&&args[0]===${JSON.stringify(root+'/SyntheticProject')}&&args[1]==='confirm'&&p.arm?.kind==='policy';
        if(forbidden.test(channel)&&!exactConfirm)return deny(channel)();
        if(channel==='v:localConnection'&&args[1]==='codex:subscription')return deny('subscription')();
        if(channel==='v:state'&&p.coreFault)throw Object.assign(Error('Synthetic Core IPC unavailable'),{code:'IPC_UNAVAILABLE'});
        const result=await fn(e,...args);row.result=result;return result;
      }catch(error){row.error=String(error);throw error}
    })};
    dialog.showOpenDialog=async(...args)=>{const o=args.at(-1),file=p.picker;p.picker=null;
      p.native.push({at:Date.now(),kind:'picker',options:o,file,synthetic:true});
      if(!file||!file.startsWith(${JSON.stringify(root+'/')}))return {canceled:true,filePaths:[]};
      return {canceled:false,filePaths:[file]};
    };
    dialog.showMessageBox=async(...args)=>{
      const o=args.at(-1),arm=p.arm;const row={at:Date.now(),kind:'message',options:o,synthetic:true};p.native.push(row);
      const buttons=o.buttons??[],disclose=buttons[1]==='Все параметры…';
      if(disclose){if(arm)arm.reviewed=false;row.response=1;return {response:1}}
      const raw=(o.message??'')+'\\n'+(o.detail??'');
      const inline=arm?.need?.every(x=>raw.includes(x));
      let answer=0;
      if(arm&&(arm.reviewed||inline)){
        if(arm.kind==='connection')answer=buttons.indexOf('Сохранить для новых диалогов');
        if(arm.kind==='policy')answer=buttons.indexOf('Сохранить правило');
        if(arm.kind==='task'&&arm.allow)answer=buttons.indexOf('Разрешить один раз');
      }
      if(answer<0)answer=0;row.response=answer;row.arm=arm?{kind:arm.kind,reviewed:arm.reviewed??false,allow:!!arm.allow}:null;
      p.arm=null;return {response:answer};
    };
    for(const k of ['showMessageBoxSync','showSaveDialog','showSaveDialogSync','showOpenDialogSync'])dialog[k]=deny('dialog.'+k);
    const fs=process.getBuiltinModule('node:fs');
    const protectedFiles=${JSON.stringify(protectedFiles)};
    for(const k of ['openSync','open','readFileSync','readFile']){const original=fs[k];if(typeof original==='function')fs[k]=function(file,...args){if(protectedFiles.includes(String(file)))p.opens.push({at:Date.now(),api:'fs.'+k,file:String(file),flags:args[0]});return original.call(this,file,...args)}}
    for(const k of ['open','readFile']){const original=fs.promises?.[k];if(typeof original==='function')fs.promises[k]=function(file,...args){if(protectedFiles.includes(String(file)))p.opens.push({at:Date.now(),api:'fs.promises.'+k,file:String(file),flags:args[0]});return original.call(this,file,...args)}}
    const cp=process.getBuiltinModule('node:child_process');
    cp.exec=deny('process:exec');
    for(const k of ['spawn','spawnSync','execFile','execFileSync']){const original=cp[k];cp[k]=function(file,...args){
      if(/codex|(^|\\/)security$|osascript$|defaults$|pmset$/i.test(String(file)))return deny('process:'+String(file))();
      if(String(file).endsWith('/files-helper'))p.helpers.push({at:Date.now(),file:String(file),args:args[0]});return original.call(this,file,...args);
    }}
    process.getBuiltinModule('node:module').syncBuiltinESMExports?.();
    const originalFetch=globalThis.fetch;
    globalThis.fetch=async(input,init={})=>{
      const url=typeof input==='string'?input:input.url??String(input),method=init.method??input.method??'GET';
      const row={at:Date.now(),url,method,body:typeof init.body==='string'?init.body:null};p.fetch.push(row);
      if(!${JSON.stringify(origins)}.includes(new URL(url).origin)){row.blocked=true;throw Error('HARNESS_NETWORK_NOT_OPTED_IN')}
      if(p.networkFault){row.fault='synthetic connection failure';throw Object.assign(Error('Synthetic ECONNREFUSED'),{code:'ECONNREFUSED'})}
      try{const response=await originalFetch(input,init);row.status=response.status;row.response=await response.clone().text();return response}
      catch(error){row.error=String(error);throw error}
    };
    return {pid:p.pid,ready:app.isReady(),installed:true};
  })()`;
}
async function debuggerConnection(port) {
  const targets=await until(async()=>{try{const r=await fetch('http://127.0.0.1:'+port+'/json/list');const v=await r.json();return v.length&&v}catch{return null}},'owned Electron inspector',35000);
  const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
  let id=0;const pending=new Map(),events=[];
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);if(p){clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}}else events.push(m)});
  const send=(method,params={})=>new Promise((resolve,reject)=>{const n=++id,timer=setTimeout(()=>{pending.delete(n);reject(new Blocked('Inspector timeout '+method))},15000);pending.set(n,{resolve,reject,timer});ws.send(JSON.stringify({id:n,method,params}))});
  return {send,events,close:()=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('Inspector closed'))}ws.close()}};
}
export async function ownedWindows(app) {
  const get=compact=>until(()=>app.windows().find(p=>{
    try{const u=new URL(p.url());return u.protocol==='file:'&&u.pathname.endsWith('/desktop/index.html')&&u.hash===(compact?'#panel':'')}catch{return false}
  }),'URL-bound '+(compact?'panel':'main'));
  const [main,panel]=await Promise.all([get(false),get(true)]);
  await Promise.all([main,panel].map(async p=>{await p.waitForLoadState('domcontentloaded');await p.emulateMedia({colorScheme:null});await p.waitForFunction(()=>typeof window.vardo?.state==='function');p.setDefaultTimeout(12000)}));
  return {main,panel};
}
export async function launch(ctx, suffix='profile') {
  const profile=path.join(ctx.root,suffix),cwd=path.join(ctx.root,'cwd'),homeDir=path.join(ctx.root,'home'),tmp=path.join(ctx.root,'tmp');
  await Promise.all([cwd,homeDir,tmp].map(p=>fs.mkdir(p,{recursive:true})));
  const listener=net.createServer();await new Promise(r=>listener.listen(0,'127.0.0.1',r));const port=listener.address().port;await new Promise(r=>listener.close(r));
  let app,debug,pid;const launching=_electron.launch({executablePath:ctx.identity.executable,args:['--inspect-brk=127.0.0.1:'+port,'--user-data-dir='+profile],cwd,
    env:{HOME:homeDir,CODEX_HOME:path.join(homeDir,'.codex'),PATH:'/usr/bin:/bin:/usr/sbin:/sbin',TMPDIR:tmp,LANG:'en_US.UTF-8'},timeout:45000});
  launching.catch(()=>{});
  try {
    debug=await debuggerConnection(port);await debug.send('Debugger.enable');await debug.send('Runtime.runIfWaitingForDebugger');
    let paused=await until(()=>debug.events.find(e=>e.method==='Debugger.paused')?.params,'entry pause');
    const script=debug.events.find(e=>e.method==='Debugger.scriptParsed'&&e.params.scriptId===paused.callFrames[0].location.scriptId)?.params.url;
    if(!script?.endsWith('/desktop/main.cjs')){
      await debug.send('Debugger.setBreakpointByUrl',{urlRegex:'desktop/main\\.cjs$',lineNumber:0});
      const n=debug.events.length;await debug.send('Debugger.resume');
      paused=await until(()=>debug.events.slice(n).find(e=>e.method==='Debugger.paused')?.params,'main entry breakpoint');
    }
    const ownPid=await debug.send('Debugger.evaluateOnCallFrame',{callFrameId:paused.callFrames[0].callFrameId,expression:'process.pid',returnByValue:true});
    pid=ownPid.result?.value;assert.ok(Number.isSafeInteger(pid)&&pid>1,'Owned main PID unavailable');
    ctx.launchedPid=pid;
    const installed=await debug.send('Debugger.evaluateOnCallFrame',{callFrameId:paused.callFrames[0].callFrameId,expression:bootstrap({archive:ctx.identity.archive,profile,root:ctx.root,origins:ctx.origins,protectedFiles:ctx.protectedFiles}),returnByValue:true});
    assert.ok(!installed.exceptionDetails,JSON.stringify(installed.exceptionDetails));assert.equal(installed.result?.value?.installed,true);assert.equal(installed.result.value.pid,pid);
    await debug.send('Debugger.resume');debug.close();debug=null;app=await launching;ctx.app=app;ctx.profile=profile;
    Object.assign(ctx,await ownedWindows(app));ctx.sessions.push({profile,pid,startedAt:new Date().toISOString(),syntheticGuards:true});
    return app;
  } catch(error) {
    debug?.close();
    if(app)await app.close().catch(()=>{});else if(Number.isSafeInteger(pid)&&pid>1)try{process.kill(pid,'SIGKILL')}catch{}
    throw error;
  }
}
export async function observer(ctx) {return ctx.app.evaluate(()=>JSON.parse(JSON.stringify(globalThis.__stage3)));}
export async function arm(ctx, request) {await ctx.app.evaluate((_,request)=>{globalThis.__stage3.arm=request},request);}
export function verifyDisclosedTask(text,expected) {
  const start=text.indexOf('{'),end=text.lastIndexOf('\n}');
  assert.ok(start>=0&&end>start,'Structured task review required');
  const review=JSON.parse(text.slice(start,end+2));
  for(const [key,value] of Object.entries(expected))assert.deepEqual(review[key],value,'Exact disclosed task field: '+key);
  return review;
}
export async function pumpDetails(ctx) {
  for(const page of ctx.app.windows()) {
    if(!page.url().endsWith('/review-details.html')||page.isClosed())continue;
    const back=page.getByRole('button',{name:'Вернуться к решению',exact:true});
    if(!await back.isVisible())continue;
    const text=await page.locator('pre').textContent();if(!text)continue;
    const pending=await ctx.app.evaluate(()=>globalThis.__stage3.arm);
    if(!pending?.need?.every(v=>text.includes(v)))throw Error('Native details do not match exact armed request');
    const review=pending.expected?verifyDisclosedTask(text,pending.expected):null;
    const file=path.join(ctx.root,'native-details-'+ctx.details.length+'.json');
    await fs.writeFile(file,JSON.stringify({syntheticNativeAnswer:true,request:pending,text,review},null,2));ctx.details.push(file);
    await page.screenshot({path:file.replace('.json','.png')});
    const pre=page.locator('pre');await pre.hover();await page.mouse.wheel(0,20000);
    await until(async()=>pre.evaluate(el=>el.scrollTop+el.clientHeight>=el.scrollHeight-2),'Disclosure scroll end');
    await page.screenshot({path:file.replace('.json','-end.png')});
    await ctx.app.evaluate(()=>{globalThis.__stage3.arm.reviewed=true});
    await back.click();
  }
}
export async function settled(ctx, fn, label, timeout=25000) {
  return until(async()=>{await pumpDetails(ctx);return fn()},label,timeout);
}
export async function save(ctx,label) {
  const result={label,at:new Date().toISOString(),state:await state(ctx.main),database:database(ctx.profile),observer:await observer(ctx),windows:await ctx.app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().map(w=>({id:w.id,url:w.webContents.getURL(),visible:w.isVisible(),bounds:w.getBounds()})))};
  await fs.writeFile(path.join(ctx.root,label+'.json'),JSON.stringify(result,null,2));return result;
}
export async function stop(ctx) {
  if(!ctx.app)return;
  const app=ctx.app;ctx.app=null;
  const pid=app.process().pid;assert.ok(Number.isSafeInteger(pid)&&pid>1,'Refuse unsafe cleanup PID');
  let failure;
  try{const observation=await app.evaluate(()=>JSON.parse(JSON.stringify(globalThis.__stage3)));ctx.observations.push(observation);}
  catch(error){failure=new Error('Observer lost before cleanup: '+String(error));}
  let timeout;
  try{await Promise.race([app.close(),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('Owned app close timeout')),15000)})]);}
  catch(error){failure??=error;try{process.kill(pid,'SIGKILL')}catch{}}
  finally{clearTimeout(timeout)}
  await until(()=>{try{process.kill(pid,0);return false}catch(e){return e.code==='ESRCH'}},'owned app reaped',10000);
  if(failure)throw failure;
}
export async function restart(ctx, label) {
  await save(ctx,label+'-before');const suffix=path.basename(ctx.profile);await stop(ctx);await launch(ctx,suffix);
  const start=Date.now();let samples=0;
  await until(async()=>{await state(ctx.main);samples++;return Date.now()-start>=1250},'bounded restart idle observation',5000);
  ctx.sessions.at(-1).startupIdle={startedAt:start,endedAt:Date.now(),samples,scope:'Observed interval only; not an indefinite no-replay claim'};
  await save(ctx,label+'-after');
}
export function noEffects(obs) {
  assert.equal(obs.opens.length,0,'Protected source open');assert.equal(obs.helpers.length,0,'Native file helper dispatch');
  assert.equal(obs.fetch.filter(r=>r.method.toUpperCase()==='POST'&&!r.blocked).length,0,'Provider POST');
}
export async function check(ctx,id,fn) {
  const row={id,status:'NOT_RUN',startedAt:new Date().toISOString()};ctx.results.push(row);
  try{row.detail=await fn();row.status=row.detail?.verificationStatus??'PASS';assert.ok(['PASS','UNKNOWN','BLOCKED','NOT_RUN'].includes(row.status));return row.detail}
  catch(e){row.status=e instanceof Blocked?'BLOCKED':'FAIL';row.error=e.stack;throw e}
  finally{row.finishedAt=new Date().toISOString();await fs.writeFile(path.join(ctx.root,'checks.json'),JSON.stringify(ctx.results,null,2));}
}
