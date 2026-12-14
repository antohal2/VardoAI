const source=process.env.BASELINE||path.resolve('.');
const {Store}=await import(source+'/desktop/store.cjs'),{createPersonal}=await import(source+'/desktop/personal.mjs');
const {createDraftSession}=await import(source+'/desktop/draft-session.cjs'),{sidebar}=await import(source+'/desktop/sidebar020.mjs');
import {_electron} from 'playwright-core';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'workspace020-')));
fs.mkdirSync(path.join(dir,'Documents'));const file=path.join(dir,'vardo.sqlite'),store=new Store(file);
const [a,b]=['Дизайн приложения','Исследования'].map(x=>{const p=path.join(dir,x);fs.mkdirSync(p);store.createProject(p);store.setConnection(p,'Qwen');return p});
const id=store.dialogState(a).activeDialogId;
const personal=createPersonal({db:store.db,userData:dir},{lm:{models:async()=>['Qwen','Fixture'],complete:async()=> 'Проверить сборку, обновить документацию и подготовить скриншоты.'}});
const connectionId=await personal.request({action:'connect',provider:'lm',model:'Qwen'});
const second=await personal.request({action:'connect',provider:'lm',model:'Fixture'});
const chat=await personal.request({action:'send',connectionId,dialogId:null,text:'Что осталось до выпуска?',mode:'chat'});
sidebar(store,personal).pin('personal',chat,true);
store.setPreference('historyLimit',37);
store.setPolicy(b,{scope:'project',project:b,resource:'',tool:'memory_read',decision:'deny'});
store.db.close();
const shot=async(p,name)=>{if(process.env.SHOTS)await p.screenshot({path:path.join(process.env.SHOTS,name+'.png')})};
const base=process.env.SHOTS,qa=base+'/Quiet.app/Contents';
assert.equal((await import('node:child_process')).execFileSync('/usr/bin/plutil',['-extract','LSBackgroundOnly','raw',qa+'/Info.plist']).toString().trim(),'true');
const app=await _electron.launch({executablePath:qa+'/MacOS/Electron',args:['--force-device-scale-factor=2',path.resolve('tests/quiet021.cjs'),'--user-data-dir='+dir],env:{HOME:dir,PATH:'/usr/bin:/bin',TMPDIR:dir,QA_DIR:dir,QA_ROOT:process.env.ASAR||process.cwd()},timeout:12000});
app.process().stderr.on('data',x=>console.error(String(x).slice(0,350)));
try{
 await app.firstWindow({timeout:8000});await new Promise(r=>setTimeout(r,700));
 const win=app.windows().find(p=>p.url().endsWith('index.html')),panel=app.windows().find(p=>p.url().endsWith('#panel'));
 const check=async()=>assert(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(w=>!w.isVisible()&&!w.isFocused())));await check();
 win.setDefaultTimeout(3500);win.on('pageerror',console.error);
 const ui=win.locator('#surface020'),side=ui.locator('aside');
 const mark=side.locator('.avatar');let failed=false;
 for(const theme of ['light','dark'])for(const width of [1000,540]){
  await win.evaluate(t=>window.vardo.stage3Theme(t),theme);await win.waitForFunction(t=>document.documentElement.dataset.effectiveTheme===t,theme);
  await win.setViewportSize({width,height:590});if(theme==='dark'){const session=await win.context().newCDPSession(win);await session.send('Emulation.setDeviceMetricsOverride',{width,height:590,deviceScaleFactor:2,mobile:false});await win.evaluate(()=>document.documentElement.style.zoom='110%')}await win.waitForTimeout(120);
  for(const node of [side.locator('.foot strong'),side.locator('.create')])assert(await node.evaluate(x=>x.scrollWidth<=x.clientWidth),await node.innerText());
  await shot(win,'labels-'+(process.env.BEFORE?'before-':'after-')+theme+width);
  const rect=await mark.boundingBox();console.log(theme,width,rect,await win.evaluate(()=>devicePixelRatio));if(!rect||rect.width!==rect.height||!await mark.locator('svg').count())failed=true;
 }
 assert(!failed);console.log('square mark OK');
}finally{await app.close()}
