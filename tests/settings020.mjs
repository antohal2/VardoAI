import {_electron} from 'playwright-core';import assert from 'node:assert/strict';
import path from 'node:path';import os from 'node:os';import fs from 'node:fs/promises';
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'settings020-'));
for(const start of ['new','overview','last']){
 const app=await _electron.launch({executablePath:process.env.VARDO_APP_PATH||path.resolve('node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'),args:[...process.env.VARDO_APP_PATH?[]:['.'],'--user-data-dir='+dir]});
 try{
 await app.firstWindow();await new Promise(r=>setTimeout(r,450));const win=app.windows().find(p=>p.url().endsWith('index.html'));win.setDefaultTimeout(4000);
 const ui=win.locator('#surface020');await ui.locator(start==='overview'?'.overview':'textarea').waitFor();
 await ui.getByLabel('Настройки',{exact:true}).click();
 const settings=await app.waitForEvent('window',{predicate:p=>p.url().includes('settings020'),timeout:3000}).catch(()=>app.windows().find(p=>p.url().includes('settings020')));
 assert(settings);settings.setDefaultTimeout(5000);
 await win.evaluate(()=>window.vardo.open020());assert.equal(app.windows().filter(w=>w.url().includes('settings020')).length,1);
 assert.equal(await settings.evaluate(()=>typeof window.vardo),'undefined');
 await settings.getByLabel('При запуске').selectOption({value:start==='new'?'overview':start==='overview'?'last':'new'});
 for(const theme of ['system','dark','light']){
  await settings.getByLabel('Оформление').selectOption(theme);
  for(const p of app.windows())await p.waitForFunction(t=>document.documentElement.dataset.theme===t,theme,{timeout:3500});
  if(process.env.SHOTS&&theme!=='system'){
   await settings.screenshot({path:path.join(process.env.SHOTS,'settings-'+theme+'.png')});
   await win.screenshot({path:path.join(process.env.SHOTS,start+'-'+theme+'.png')});
  }
 }
 if(start==='new'){
  await win.evaluate(()=>window.vardo.personal({action:'state'})).then(x=>assert.equal(x.dialogs.length,0));
  await settings.getByText('Модели',{exact:true}).click();await settings.getByText('Codex · подписка').waitFor();
  await settings.getByText('Приватность',{exact:true}).click();await settings.getByText(/Безопасность/).waitFor();
 }
 await settings.close();
 if(start==='new'){
  await win.waitForFunction(()=>document.activeElement?.matches('#surface020 textarea'),null,{timeout:3500});await win.keyboard.press('Meta+,');await win.waitForTimeout(500);
  assert(app.windows().some(p=>p.url().includes('settings020')),'⌘,');
 }
 console.log(start,'themes and singleton OK');
 }finally{await app.close()}
}
