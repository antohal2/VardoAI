import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {createRecoveryHost} from '../desktop/stage4-recovery-host.mjs';
import storeModule from '../desktop/store.cjs';

test('isolated headless S18: real host and SQLite, no production IPC, native answers synthetic',{skip:process.env.VARDO_MATRIX_CHROME},async t=>{
 const scratch=path.join(os.homedir(),'.hermes/cache/scratch'),root=fs.mkdtempSync(path.join(scratch,'s18-ui-')),directory=path.join(root,'backups');
 const store=new storeModule.Store(path.join(root,'vardo.sqlite'));let ctx; t.after(async()=>{try{await ctx?.close()}finally{store.db.close();fs.rmSync(root,{recursive:true,force:true})}});
 const calls=[],reviews=[];let answer=true,gate;
 const host=createRecoveryHost({store,directory,scope:()=>'window-1/settings/epoch-1',confirm:r=>{reviews.push(r);return gate??answer}});
 ctx=await chromium.launchPersistentContext(path.join(root,'chromium'),{executablePath:process.env.VARDO_HEADLESS_CHROME??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,chromiumSandbox:true,env:{...process.env,TMPDIR:scratch}});await ctx.route(/^https?:/,route=>route.abort());const page=await ctx.newPage();page.setDefaultTimeout(5000);
 await page.exposeFunction('trustedRecovery',req=>{calls.push(req.op);return host.handle(req)});await page.setContent('<main id="view"></main>');await page.addScriptTag({path:new URL('../desktop/stage4-recovery.js',import.meta.url).pathname});
 const mount=()=>page.evaluate(()=>{window.Stage4Recovery.mount(document.querySelector('main'),{},{recovery:window.trustedRecovery})});const button=name=>page.getByRole('button',{name,exact:true}),status=text=>page.getByRole('status').filter({hasText:text}).waitFor();
 const preview=()=>button('Проверить и посмотреть состав').click(),apply=()=>button('Перейти к подтверждению изменения').click();
 await mount();await status('Готово');assert.deepEqual(calls,['list']);assert.ok(!fs.existsSync(directory));
 await button('Создать локальную копию').click();await status('Копия создана');assert.equal(await page.getByRole('heading',{name:'Проверенная копия'}).count(),0);store.setPreference('historyLimit',161);
 await preview();await status('Целостность');await page.getByText('Состав внутренней базы: строки по таблицам').click();assert.ok(await page.getByText('projects: 0',{exact:true}).isVisible());assert.match(await page.locator('main').innerText(),/161 → по умолчанию \(50\).*Затрагиваемых строк: 1/);
 await button('Отменить предпросмотр').focus();await page.keyboard.press('Enter');await status('Данные не изменены');assert.equal(store.preference('historyLimit'),161);
 await preview();answer=false;await apply();await status('Изменение отменено');assert.equal(store.preference('historyLimit'),161);
 await preview();answer=true;await apply();await status('Изменена одна строка');assert.equal(store.preference('historyLimit'),50);await button('Предпросмотр обратной копии').click();await status('Целостность');await apply();await status('Изменена одна строка');assert.equal(store.preference('historyLimit'),161);
 // The selected inverse now matches. Open the original and dispose while a review is held.
 const original=reviews.find(r=>r.op==='apply').id;await page.getByRole('combobox').selectOption(original);await preview();await status('Целостность');let release;gate=new Promise(r=>release=r);const count=reviews.length;await apply();await page.waitForFunction(()=>document.querySelector('[role=status]').textContent.includes('выполняется'));assert.equal(reviews.length,count+1);
 await page.evaluate(()=>window.Stage4Recovery.dispose(document.querySelector('main')));host.invalidate();release(true);gate=null;await mount();await status('Готово');assert.equal(store.preference('historyLimit'),161);
 fs.appendFileSync(path.join(directory,original,'store.sqlite'),'corrupt');await page.getByRole('combobox').selectOption(original);await preview();await status('Контрольная сумма базы не совпала');assert.ok(await button('Обновить список').isEnabled());assert.equal(await button('Перейти к подтверждению изменения').count(),0);
});
