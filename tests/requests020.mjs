import {seedPanelFixture} from './b038-panel-fixture.mjs';import {DatabaseSync} from 'node:sqlite';
import {_electron} from 'playwright-core';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'requests020-')));
const executablePath=process.env.VARDO_APP_PATH;
const f=await seedPanelFixture(path.resolve(executablePath,'../../..'),dir,'http://127.0.0.1:1234');
const db=new DatabaseSync(path.join(f.profile,'vardo.sqlite'),{readOnly:true}),count=()=>db.prepare('SELECT count(*) n FROM runs').get().n;
const app=await _electron.launch({executablePath,args:['--user-data-dir='+f.profile]});
try{
 await app.firstWindow();await new Promise(r=>setTimeout(r,700));const win=app.windows().find(p=>p.url().endsWith('index.html'));win.setDefaultTimeout(5000);
 const ui=win.locator('#surface020');await ui.locator('textarea').fill('Вернуться сюда');const n=count();await ui.locator('.activity').click();
 assert.equal(n,count());const request=ui.locator('.stream button').filter({hasText:'Обзор другого проекта'}).first();await request.waitFor();
 assert.doesNotMatch(await ui.innerText(),/Invalid Date|1970/);
 if(process.env.SHOTS)await win.screenshot({path:path.join(process.env.SHOTS,'requests.png')});
 await request.click();await win.locator('#requestDecision').waitFor();assert.equal((await win.evaluate(()=>window.vardo.state())).folder,f.Q);
 await app.evaluate(({dialog})=>{dialog.showMessageBox=async()=>({response:0})});await win.locator('#requestDecision').click();
 await win.waitForFunction(async()=>!(await window.vardo.personal({action:'state'})).overview.requests.some(r=>r.title==='Обзор другого проекта'),null,{timeout:5000});
 assert.equal(db.prepare('select state from background_approvals where id=?').get(f.D.id).state,'denied');assert.equal(n,count());
 await win.locator('#return020').click();assert.equal(await ui.locator('textarea').inputValue(),'Вернуться сюда');console.log('cross-project deny OK; native refusal injected');
}finally{db.close();await app.close()}
