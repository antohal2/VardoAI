import {_electron} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'vardo020-'));
const executablePath=process.env.VARDO_APP_PATH||path.resolve('node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
async function launch(){
 const app=await _electron.launch({executablePath,args:[...process.env.VARDO_APP_PATH?[]:['.'],'--user-data-dir='+dir]});
 try{
 const page=await app.firstWindow();await page.waitForTimeout(600);
 const win=app.windows().find(w=>w.url().endsWith('index.html'));assert(win);
 win.setDefaultTimeout(4500);win.on('pageerror',e=>console.error(e.message));
 await win.locator('#surface020 textarea').waitFor();return {app,win};
 }catch(e){await app.close();throw e}
}
const {app,win}=await launch();
try{
 assert.equal((await win.evaluate(()=>window.vardo.state())).projects.length,0);
 const ui=win.locator('#surface020');await ui.locator('textarea').fill('Без проекта');
 await ui.getByText('Подключить модель',{exact:true}).click();
 await ui.getByText('К чату',{exact:true}).click();
 assert.equal(await ui.locator('textarea').inputValue(),'Без проекта');
 if(process.env.LIVE_MODEL){
  await ui.getByText('Подключить модель',{exact:true}).click();
  const provider=process.env.LIVE_PROVIDER||'lm';
  await ui.getByText('Проверить',{exact:true}).nth(provider==='lm'?0:1).click();
  await ui.getByLabel('Модель '+provider).selectOption(process.env.LIVE_MODEL,{timeout:15000});
  await ui.getByText('Подключить',{exact:true}).click();
  await ui.getByText(/По умолчанию/).waitFor();await ui.getByText('К чату',{exact:true}).click();
  await ui.locator('textarea').fill('Ответь только словом Маяк');await ui.locator('textarea').press('Enter');
  await ui.locator('.answer, .issue:not(:empty)').first().waitFor({timeout:180000});
  assert.equal(await ui.locator('.issue').textContent(),'');assert.match(await ui.locator('.answer').innerText(),/маяк/i);
  assert.equal((await win.evaluate(()=>window.vardo.state())).projects.length,0);
  console.log('live completion',provider);
 }

}finally{await app.close()}
if(process.env.LIVE_MODEL){
 const {app,win}=await launch();try{
 const s=await win.evaluate(()=>window.vardo.personal({action:'state'}));assert.equal(s.dialogs.length,1);
 assert.match(s.dialogs[0].messages.at(-1).content,/маяк/i);console.log('restart OK');
 }finally{await app.close()}
}
