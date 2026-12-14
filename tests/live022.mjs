// Only use a mounted test package. No login, mock providers or shared userData.
import {_electron} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const {VARDO_APP_PATH:executablePath,SHOTS,LIVE_PROVIDER:provider,LIVE_MODEL:model}=process.env;
assert(executablePath.endsWith('/mount/VardoAI.app/Contents/MacOS/VardoAI'));
assert(['lm','codex','keys'].includes(provider));
const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'live022-')));
for(let cycle=0;cycle<(provider==='keys'?1:2);cycle++){
 const app=await _electron.launch({executablePath,args:['--user-data-dir='+dir],env:{HOME:dir,TMPDIR:dir,PATH:'/usr/bin:/bin'},timeout:20000});
 try{
  assert.deepEqual(await app.evaluate(({app})=>[app.getPath('userData'),app.getVersion(),app.isPackaged]),[dir,'0.2.2',true]);
  await app.firstWindow();await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('index.html'))?.focus());
  const win=app.windows().find(w=>w.url().endsWith('index.html'))||await app.waitForEvent('window',{predicate:w=>w.url().endsWith('index.html'),timeout:6000});
  win.setDefaultTimeout(7500);const ui=win.locator('#surface020'),box=ui.locator('textarea');await box.waitFor();
  const state=()=>win.evaluate(()=>window.vardo.personal({action:'state'}));const s=await state();assert.equal(s.projects.length,0);
  if(cycle){assert.equal(s.dialogs.length,1);assert.equal(s.dialogs[0].messages.length,2);assert.equal(s.dialogs[0].messages[1].role,'assistant');assert.match(s.dialogs[0].messages[1].content,/маяк/i);console.log('restart OK',provider);continue}
  assert.equal(s.dialogs.length,0);assert.equal(s.connections.length,0);console.log('fresh 0.2.2, zero projects',provider);
  await win.screenshot({path:path.join(SHOTS,'empty022.png')});await box.fill('Мой черновик');
  const opened=app.waitForEvent('window',{timeout:6000});await win.keyboard.press('Meta+Comma');const prefs=await opened;
  await prefs.getByText('Модели',{exact:true}).waitFor();assert(prefs.url().endsWith('settings020.html'));
  if(provider==='keys'){
   assert(await prefs.evaluate(()=>document.hasFocus()));const closing=prefs.waitForEvent('close',{timeout:3000});await prefs.keyboard.press('Escape').catch(e=>{if(!prefs.isClosed())throw e});await closing;
   await win.waitForFunction(()=>document.hasFocus()&&document.activeElement===document.querySelector('#surface020 textarea'));
   assert.equal(await box.inputValue(),'Мой черновик');console.log('visible Cmd+, Escape focus draft OK');
   for(const [key,selector] of [['k','input[type=search]'],['o','.summary021'],['n','.entry textarea']]){await win.keyboard.press('Meta+'+key);await ui.locator(selector).waitFor()}
   await win.getByText('Новый чат',{exact:true}).first().waitFor();assert.equal(await box.inputValue(),'Мой черновик');console.log('Cmd+K/O/N OK');
   const trial=await win.evaluate(()=>window.vardo.quickAccessSet(3));assert.equal(trial.verification?.candidateId,3);
   assert(await app.evaluate(({globalShortcut})=>globalShortcut.isRegistered('Control+Alt+Shift+Space')));console.log('alternative global key owned by QA process');
   await win.evaluate(t=>window.vardo.quickAccessCancel(t),trial.verification.token);continue;
  }
  await prefs.getByText('Модели',{exact:true}).click();await prefs.getByText('Проверить',{exact:true}).nth(provider==='lm'?0:1).click();
  await prefs.locator('select[aria-label="Модель '+provider+'"], .issue:not(:empty)').first().waitFor({timeout:30000});
  assert.equal(await prefs.locator('.issue').innerText(),'');await prefs.getByLabel('Модель '+provider).selectOption(model);
  await prefs.getByText('Подключить',{exact:true}).click();await prefs.getByLabel('По умолчанию').waitFor({timeout:30000});await prefs.close();
  await ui.getByLabel('Модель',{exact:true}).waitFor();assert.equal(await box.inputValue(),'Мой черновик');
  await box.fill('Ответь только словом Маяк');await box.press('Enter');
  await ui.locator('.answer,.retry021,.issue:not(:empty)').first().waitFor({timeout:180000});
  await win.screenshot({path:path.join(SHOTS,provider+'-live.png')});const data=await state();assert.equal(data.projects.length,0);assert.equal(data.dialogs[0].messages.length,2);assert.match(await ui.locator('.answer').innerText(),/маяк/i);console.log('live assistant Маяк',provider,model);
 }finally{await app.close()}
}
