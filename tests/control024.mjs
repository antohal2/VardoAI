// Only use a mounted test package. No login, mock providers or shared userData.
import {_electron} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const {VARDO_APP_PATH:executablePath,SHOTS,LIVE_PROVIDER:provider,LIVE_MODEL:model}=process.env;
assert(executablePath.endsWith('/mount/VardoAI.app/Contents/MacOS/VardoAI'));
assert(['lm','codex'].includes(provider));
const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'control024-')));
for(let cycle=0;cycle<(provider==='lm'?3:2);cycle++){
 const app=await _electron.launch({executablePath,args:['--user-data-dir='+dir],env:{HOME:dir,TMPDIR:dir,PATH:'/usr/bin:/bin'},timeout:20000});
 try{
  assert.deepEqual(await app.evaluate(({app})=>[app.getPath('userData'),app.getVersion(),app.isPackaged]),[dir,'0.2.4',true]);
  await app.firstWindow();await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('index.html'))?.focus());
  const win=app.windows().find(w=>w.url().endsWith('index.html'))||await app.waitForEvent('window',{predicate:w=>w.url().endsWith('index.html'),timeout:6000});
  win.setDefaultTimeout(7500);const ui=win.locator('#surface020'),box=ui.locator('textarea');await box.waitFor();
  const state=()=>win.evaluate(()=>window.vardo.personal({action:'state'}));const s=await state();assert.equal(s.projects.length,cycle&&provider==='lm'?1:0);
  if(cycle){
   assert.equal(s.dialogs.length,1);assert.equal(s.dialogs[0].messages.length,2);assert.equal(s.dialogs[0].messages[1].role,'assistant');assert.match(s.dialogs[0].messages[1].content,/маяк/i);
   if(provider==='codex'){console.log('subscription restart OK, zero projects');continue}
   await ui.getByLabel('Чаты · Тест').click();await ui.locator('.nested button:not(.pin)').first().click();await win.locator('#project021').waitFor();
   if(cycle===1){
    const field=win.locator('#prompt');
    await win.locator('#composer').evaluate(node=>{const dt=new DataTransfer();dt.items.add(new File(['Код маяка: 479162'],'контроль.txt'));node.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}))});
    await win.locator('#composer .files023 button').waitFor();await field.fill('Назови только число из приложенного TXT');await field.press('Enter');
    await win.locator('#runs .result-summary').filter({hasText:/479162/}).first().waitFor({timeout:150000});
    await win.screenshot({path:path.join(SHOTS,'project-live.png')});
   }
   const project=await win.evaluate(()=>window.vardo.state());assert.equal(project.dialogRuns.length,1);assert.equal(project.dialogRuns[0].status,'Завершено');assert.match(project.dialogRuns[0].result,/479162/);console.log('project TXT 479162 + personal persisted',cycle);
   if(cycle===2){
    await ui.locator('aside').getByText('Тест',{exact:true}).click();await ui.getByText('Сводка и AI-брифинг').click();
    // Synthetic UI decision only on this isolated profile and exact metadata-only request.
    await app.evaluate(({dialog,app},dir)=>{
     if(app.getPath('userData')!==dir)throw Error('wrong profile');
     dialog.showMessageBox=async(_,o)=>({response:o.message==='AI-брифинг · передача метаданных'&&['Все параметры…','Разрешить один раз'].includes(o.buttons[1])?1:0});
    },dir);
    await win.locator('[data-home-key=briefing-generate]').click();
    const review=app.windows().find(w=>w.url().endsWith('review-details.html'))||await app.waitForEvent('window',{predicate:w=>w.url().endsWith('review-details.html'),timeout:6000});
    await review.waitForFunction(()=>!!document.querySelector('button').onclick);
    const disclosure=await review.locator('pre').textContent();assert(disclosure.includes('project-briefing-facts/1')&&disclosure.includes(model)&&!disclosure.includes('479162')&&!disclosure.includes('контроль.txt'));
    await review.locator('button').click();await win.locator('[data-briefing-fact]').first().waitFor({timeout:150000});
    const b=(await win.evaluate(()=>window.vardo.state())).briefing.last;assert.equal(b.recipient.model,model);assert(b.receiptId&&b.factIds.length===1);console.log('LM Studio real briefing, synthetic consent, receipt',b.receiptId,b.answerSHA);await win.screenshot({path:path.join(SHOTS,'briefing-real.png')});
   }
   continue;
  }
  assert.equal(s.dialogs.length,0);assert.equal(s.connections.length,0);console.log('fresh 0.2.4, zero projects',provider);
  await win.screenshot({path:path.join(SHOTS,'empty024.png')});await box.fill('Мой черновик');
  const opened=app.waitForEvent('window',{timeout:6000});await win.keyboard.press('Meta+Comma');const prefs=await opened;
  await prefs.getByText('Модели',{exact:true}).waitFor();assert(prefs.url().endsWith('settings020.html'));
  await prefs.locator('#updates023').waitFor();await prefs.getByText('Проверить обновления…').click();
  await prefs.locator('#updates023 p').filter({hasText:/совместимых|Лимит|недоступен|выполнено/}).waitFor({timeout:25000});console.log(await prefs.locator('#updates023').innerText());await prefs.screenshot({path:path.join(SHOTS,'updates-live.png')});
  await prefs.getByText('Модели',{exact:true}).click();await prefs.getByText('Проверить',{exact:true}).nth(provider==='lm'?0:1).click();
  await prefs.locator('select[aria-label="Модель '+provider+'"], .issue:not(:empty)').first().waitFor({timeout:30000});
  assert.equal(await prefs.locator('.issue').innerText(),'');await prefs.getByLabel('Модель '+provider).selectOption(model);
  await prefs.getByText('Подключить',{exact:true}).click();await prefs.getByLabel('По умолчанию').waitFor({timeout:30000});await prefs.close();
  await ui.getByLabel('Модель',{exact:true}).waitFor();assert.equal(await box.inputValue(),'Мой черновик');
  await box.fill('Ответь только словом Маяк');await box.press('Enter');
  await ui.locator('.answer,.retry021,.issue:not(:empty)').first().waitFor({timeout:180000});
  await win.screenshot({path:path.join(SHOTS,provider+'-live.png')});const data=await state();assert.equal(data.projects.length,0);assert.equal(data.dialogs[0].messages.length,2);assert.match(await ui.locator('.answer').innerText(),/маяк/i);console.log('live assistant Маяк',provider,model);
 }finally{await app.close()}
 if(!cycle&&provider==='lm'){
  const {Store}=await import('../desktop/store.cjs'),db=new Store(path.join(dir,'vardo.sqlite'));
  const folder=path.join(dir,'Тест');fs.mkdirSync(folder);db.createProject(folder);db.setConnection(folder,model);db.db.close();
 }
}