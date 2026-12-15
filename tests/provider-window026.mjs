// Explicitly opt in to live model probes. No access to the user's VardoAI database.
import {_electron} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const {SHOTS,ASAR,QA_PROVIDER_LIVE}=process.env;
const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'workspace020-')));
let app,p;
try{
 app=await _electron.launch({executablePath:SHOTS+'/Quiet.app/Contents/MacOS/Electron',args:[path.resolve('tests/quiet021.cjs'),'--user-data-dir='+dir],
 env:{HOME:dir,PATH:'/usr/bin:/bin',TMPDIR:dir,QA_DIR:dir,QA_ROOT:ASAR||process.cwd(),QA_PROVIDER_LIVE:QA_PROVIDER_LIVE||'0'},timeout:15000});
 const win=await app.firstWindow();win.setDefaultTimeout(9000);
 await win.locator('#surface020 aside').waitFor();
 const opening=app.waitForEvent('window',{timeout:8000});await win.keyboard.press('Meta+Comma');
 p=await opening;p.setDefaultTimeout(9000);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const tab=name=>p.locator('.bar').getByText(name,{exact:true}).click();
 await p.getByLabel('Оформление').selectOption('light');
 await tab('Модели');
 const lm=p.locator('[data-provider=lm]'),codex=p.locator('[data-provider=codex]');
 await lm.locator('[data-phase=connected]').waitFor();
 assert.equal(await p.locator('.provider026').count(),2);
 const shot=async n=>p.screenshot({path:SHOTS+'/models/'+n+'.png'});
 await shot('light');
 const button=(row,name)=>row.getByRole('button',{name,exact:true});
 async function check(card,row){
  await card.locator('summary').click();
  await row.getByRole('switch').click();
  await button(row,'По умолчанию').click();
  await button(row,'✓ Основная').waitFor();
  console.log('PASS explicit default',await row.locator('strong').innerText());
  if(QA_PROVIDER_LIVE==='1'){
   await button(row,'Проверить').click();
   await row.getByText(/Ответ получен/).waitFor({timeout:110000});
   console.log('PASS real individual probe');
  }
  await card.locator('summary').click();
 }
 await check(lm,QA_PROVIDER_LIVE==='1'?lm.locator('.model026').filter({hasText:'· Загружена'}).first():lm.locator('.model026').first());
 await lm.getByRole('switch',{name:'LM Studio',exact:true}).click();
 await lm.getByText(/Основная модель недоступна/).waitFor();
 await lm.getByRole('switch',{name:'LM Studio',exact:true}).click();
 await lm.locator('[data-phase=connected]').waitFor();
 await tab('Основные');await p.getByLabel('Оформление').selectOption('dark');await tab('Модели');
 await lm.locator('[data-phase=connected]').waitFor();
 await lm.locator('summary').click();await shot('dark');await lm.locator('summary').click();
 console.log('PASS disable/re-enable, light/dark');
 if(QA_PROVIDER_LIVE==='1'){
  await button(codex,'Обновить список').click();
  await codex.locator('[data-phase=connected]').waitFor({timeout:50000});
  console.log('Codex catalogue',await codex.locator('.model026').count());
  await check(codex,codex.locator('.model026').first());
  await codex.locator('summary').click();await shot('codex');
 }
 assert.deepEqual(errors,[]);
} catch(e){if(p)console.log((await p.locator('body').innerText()).slice(0,1250));throw e}
finally{await app?.close();fs.rmSync(dir,{recursive:true,force:true})}
