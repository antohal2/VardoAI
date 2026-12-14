const source=process.env.BASELINE||path.resolve('.');
const {Store}=await import(source+'/desktop/store.cjs'),{createPersonal}=await import(source+'/desktop/personal.mjs');
const {createDraftSession}=await import(source+'/desktop/draft-session.cjs'),{sidebar}=await import(source+'/desktop/sidebar020.mjs');
import {_electron} from 'playwright-core';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'workspace020-')));
const file=path.join(dir,'vardo.sqlite'),store=new Store(file);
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
const app=await _electron.launch({executablePath:qa+'/MacOS/Electron',args:[path.resolve('tests/quiet021.cjs'),'--user-data-dir='+dir],env:{HOME:dir,PATH:'/usr/bin:/bin',TMPDIR:dir,QA_DIR:dir,QA_ROOT:process.env.ASAR||process.cwd()},timeout:12000});
app.process().stderr.on('data',x=>console.error(String(x).slice(0,350)));
try{
 await app.firstWindow({timeout:8000});await new Promise(r=>setTimeout(r,700));
 const win=app.windows().find(p=>p.url().endsWith('index.html')),panel=app.windows().find(p=>p.url().endsWith('#panel'));
 const check=async()=>assert(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(w=>!w.isVisible()&&!w.isFocused())));await check();
 win.setDefaultTimeout(3500);win.on('pageerror',console.error);
 const ui=win.locator('#surface020'),side=ui.locator('aside');
 await side.getByLabel('Чаты · Дизайн приложения').click();await side.getByText(/^Qwen ·/).first().click();await win.locator('#project021').waitFor();
 const box=win.locator('#prompt'),send=win.locator('#send');
 await box.fill('IME');await box.dispatchEvent('keydown',{key:'Enter',isComposing:true});await win.waitForTimeout(140);assert.equal(await win.locator('#runs article').count(),0);
 await box.fill('Первое');await box.press('Shift+Enter');assert.equal(await box.inputValue(),'Первое\n');
 await box.fill('Первое');await win.waitForTimeout(300);
 console.log(await win.evaluate(()=>({disabled:send.disabled,source:file.value,route:!!dialogRoute(),bound:draftSourceAvailable(),conflict:!!draftConflict})));
 await shot(win,process.env.BEFORE?'project-before':'project-ready');
 await box.press('Enter');await win.waitForTimeout(450);
 console.log('after Enter',await box.inputValue(),await win.locator('#runs article').count());
 assert.equal(await win.locator('#runs article').count(),1);
 for(const method of ['Meta+Enter','click']){
  await box.fill(method);if(method==='click')await send.click();else await box.press(method);await win.waitForTimeout(400);
 }
 assert.equal(await win.locator('#runs article').count(),3);await win.locator('#runs').getByText('Ответ: click',{exact:true}).first().waitFor();await shot(win,'project-after');console.log('project three turns OK');
 await box.fill('Ошибка');await box.press('Enter');await win.locator('#msg').getByText(/Нет ответа/).waitFor();assert.equal(await box.inputValue(),'Ошибка');
 await send.click();await win.locator('#runs .result-summary').getByText('Ответ: Ошибка',{exact:true}).waitFor();assert.equal(await box.inputValue(),'');console.log('retry OK');
}finally{await app.close()}
