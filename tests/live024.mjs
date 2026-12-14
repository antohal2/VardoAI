// Read-only mounted arm64 package. Only synthetic text; confirmations remain native.
import {_electron} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const {SHOTS,VARDO_APP_PATH:executablePath,LIVE_MODEL:lm,BASELINE}=process.env;
assert(executablePath.endsWith('/mount/VardoAI.app/Contents/MacOS/VardoAI'));
assert(execFileSync('/sbin/mount',{encoding:'utf8'}).split('\n').some(x=>x.includes(' on '+path.resolve(executablePath,'../../../..')+' (')&&x.includes('read-only')));
assert.equal(lm,'qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive');
const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'live024-'))),folder=path.join(dir,'Маяк'),db=path.join(dir,'vardo.sqlite');
const {Store}=await import(BASELINE+'/desktop/store.cjs');const store=new Store(db);fs.mkdirSync(folder);store.createProject(folder);store.setConnection(folder,lm);
const old=store.dialogState(folder).activeDialogId;store.db.close();let remote;
for(let cycle=0;cycle<2;cycle++){
 const app=await _electron.launch({executablePath,args:['--user-data-dir='+dir],env:{HOME:dir,TMPDIR:dir,PATH:'/usr/bin:/bin'},timeout:20000});
 try{
  assert.deepEqual(await app.evaluate(({app})=>[app.getPath('userData'),app.getVersion(),app.isPackaged]),[dir,'0.2.4',true]);
  console.log('PID',app.process().pid,'cycle',cycle);
  await app.firstWindow();const win=app.windows().find(w=>w.url().endsWith('index.html'))||await app.waitForEvent('window',{predicate:w=>w.url().endsWith('index.html'),timeout:6000});
  win.setDefaultTimeout(15000);const ui=win.locator('#surface020'),side=ui.locator('aside'),shot=name=>win.screenshot({path:path.join(SHOTS,name+'.png')});
  const state=()=>win.evaluate(()=>window.vardo.state()),personal=q=>win.evaluate(q=>window.vardo.personal(q),q);
  const click=(root,s)=>root.getByText(s,{exact:true}).first().click();
  const wizard=ui.locator('.wizard023'),field=win.locator('#prompt');
  async function settings(){await click(side,'Маяк');await click(ui,'Настройки проекта');await wizard.waitFor()}
  async function turn(text,answer,model){
   await field.fill(text);await field.press('Enter');
   await win.locator('#runs article:is([data-outcome=complete],[data-outcome=error],[data-outcome=incomplete])').first().waitFor({timeout:210000});
   const s=await state(),r=s.dialogRuns[0];console.log('first reply',r.status,r.model,r.result?.slice(0,100));assert.equal(r.status,'Завершено');assert.equal(r.model,model);assert.match(r.result,answer);assert.equal(s.dialogRuns.length,1);
  }
  await side.getByLabel('Чаты · Маяк').waitFor();
  if(!cycle){
   const local=await personal({action:'connect',provider:'lm',model:lm});
   await side.getByLabel('Чаты · Маяк').click();await side.locator('.nested button:not(.pin)').first().click();await field.waitFor();
   await turn('Ответь только словом Волна',/волна/i,lm);await field.fill('Черновик только Qwen');await shot('live-qwen');
   const [model]=await personal({action:'models',provider:'codex'});assert.equal(model,'gpt-6.2-sol');const id=await personal({action:'connect',provider:'codex',model});assert.equal((await personal({action:'state'})).defaultId,local);
   await settings();const picker=wizard.locator('select').first();assert.match(await picker.locator('option:checked').innerText(),/LM Studio/);await picker.selectOption(id);await shot('live-switch');
   console.log('native project confirmation pending');await click(wizard,'Новый чат с выбранной моделью');await wizard.waitFor({state:'detached',timeout:150000});await field.waitFor();
   remote=(await state()).dialogState.activeDialogId;assert.notEqual(remote,old);assert.equal(await field.inputValue(),'');
   await turn('Ответь только словом Маяк',/маяк/i,model);assert((await state()).codexStatus.authenticated);await shot('live-codex');
  }else{
   await settings();assert.match(await wizard.locator('select').first().locator('option:checked').innerText(),/Codex · gpt-6.2-sol/);await shot('live-reopen');await win.keyboard.press('Escape');
   await side.getByLabel('Чаты · Маяк').click();await click(side,'Ответь только словом Маяк');await field.waitFor();assert.equal((await state()).dialogState.activeDialogId,remote);assert.match((await state()).dialogRuns[0].result,/маяк/i);
   await click(side,'Ответь только словом Волна');await win.waitForFunction(()=>document.querySelector('#prompt').value==='Черновик только Qwen');assert.equal((await state()).dialogState.activeDialogId,old);await shot('live-old');
   const check=new Store(db);try{const ds=check.dialogState(folder);assert.equal(ds.dialogs.length,2);
    for(const [id,origin] of [[old,'http://127.0.0.1:1234'],[remote,'codex:subscription']]){const rows=check.dialogRuns(folder,id);assert.equal(rows.length,1);const route=check.runRoute(rows[0].id);assert.equal(route.origin,origin);assert.equal(route.dialogId,id);console.log('verified receipt',route.model,origin,rows[0].status)}
   }finally{check.db.close()}
  }
 }finally{await app.close()}
}
