import {Store} from '../desktop/store.cjs';import {createPersonal} from '../desktop/personal.mjs';
import {_electron} from 'playwright-core';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'workspace020-')));
const file=path.join(dir,'vardo.sqlite'),store=new Store(file);
const [a,b]=['Дизайн приложения','Исследования'].map(x=>{const p=path.join(dir,x);fs.mkdirSync(p);store.createProject(p);store.setConnection(p,'Qwen');return p});
const id=store.dialogState(a).activeDialogId;
const personal=createPersonal({db:store.db,userData:dir},{lm:{models:async()=>['Qwen'],complete:async()=> 'Проверить сборку, обновить документацию и подготовить скриншоты.'}});
const connectionId=await personal.request({action:'connect',provider:'lm',model:'Qwen'});
const chat=await personal.request({action:'send',connectionId,dialogId:null,text:'Что осталось до выпуска?',mode:'chat'});store.db.close();
const shot=async(p,name)=>{if(process.env.SHOTS)await p.screenshot({path:path.join(process.env.SHOTS,name+'.png')})};
for(const pass of [1,2,3]){
 const app=await _electron.launch({executablePath:process.env.VARDO_APP_PATH||path.resolve('node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'),args:[...process.env.VARDO_APP_PATH?[]:['.'],'--user-data-dir='+dir]});
 try{
 await app.firstWindow();await new Promise(r=>setTimeout(r,600));const win=app.windows().find(p=>p.url().endsWith('index.html'));win.setDefaultTimeout(4500);
 const ui=win.locator('#surface020'),side=ui.locator('aside');const text=t=>side.getByText(t,{exact:true});
 if(pass===3){
  await ui.locator('.answer').waitFor();assert.equal((await win.evaluate(()=>window.vardo.personal({action:'state'}))).dialogs[0].id,chat);
  assert.equal((await win.evaluate(()=>window.vardo.personal({action:'state'}))).projects.find(p=>p.folder===b).dialogs.filter(x=>x.id===id).length,1);
  await win.emulateMedia({contrast:'more',reducedMotion:'reduce'});await win.setViewportSize({width:700,height:580});

  await win.evaluate(()=>document.documentElement.style.fontSize='18px');
  assert(await ui.locator('textarea').isVisible());assert(await ui.evaluate(e=>e.scrollWidth<=e.clientWidth));await shot(win,'narrow');continue;
 }
 await ui.locator('textarea').fill('Вернуться сюда');
 if(pass===1){
  await side.getByLabel(/^Закрепить · Что/).click();await text('Закреплённые').waitFor();
  await side.getByLabel('Чаты · Дизайн приложения').click();await side.getByLabel(/^Закрепить · Qwen/).filter({visible:true}).click();
  await side.getByLabel(/^Открепить · Qwen/).waitFor();continue;
 }
 await text('Что осталось до выпуска?').click();await ui.locator('.answer').waitFor();await shot(win,'chat');
 for(const theme of ['light','dark']){await win.evaluate(t=>window.vardo.stage3Theme(t),theme);await shot(win,'chat-'+theme)}
 await side.getByText(/^Qwen ·/).first().click();await win.locator('#return020').waitFor();
 assert.equal(await side.locator('.command:visible').count(),3);await shot(win,'project-chat');
 const s=await win.evaluate(()=>window.vardo.state());assert.equal(s.folder,a);assert.equal(s.dialogState.activeDialogId,id);
 await win.locator('#return020').click();await side.getByLabel(/^Открепить · Qwen/).click();await side.getByLabel(/^Открепить · Что/).click();await text('Закреплённые').waitFor({state:'hidden'});
 await ui.getByLabel('Боковая панель').click();await win.keyboard.press('Meta+k');await ui.locator('input').fill('выпуска');await ui.locator('.stream').getByText(/Что осталось/).waitFor();
 await win.keyboard.press('Meta+n');assert.equal(await ui.locator('textarea').inputValue(),'Вернуться сюда');await ui.getByLabel('Боковая панель').click();
 console.log('pin/restart/selection/unpin/keyboard/draft OK');
 await text('Дизайн приложения').click();await shot(win,'project');await ui.locator('.stream').getByText('Чаты',{exact:true}).click();
 const source=ui.locator('.stream').getByText(/^Qwen ·/).first();await source.click({button:'right'});
 await ui.getByText('Переместить…',{exact:true}).click();
 await app.evaluate(({dialog})=>{dialog.showMessageBox=async(_,o)=>{if(o.title!=='Перенос чата'||o.buttons[1]!=='Все параметры…'||o.defaultId!==0)throw Error('preview');return {response:0}}});
 await ui.locator('dialog').getByText('Исследования',{exact:true}).click();
 await ui.locator('.issue:not(:empty)').waitFor();assert.equal(await ui.locator('.issue').innerText(),'Перенос отменён');
 await app.evaluate(({dialog})=>{dialog.showMessageBox=async()=>({response:1})});
 await source.click({modifiers:['Control']});await ui.locator('dialog').getByText('Отмена').click();await ui.locator('dialog').waitFor({state:'detached'});
 await source.focus();await source.press('Shift+F10');await ui.getByText('Переместить…',{exact:true}).click();await ui.locator('dialog').getByText('Исследования',{exact:true}).click();
 const preview=await app.waitForEvent('window',{timeout:3000}).catch(()=>app.windows().find(p=>p.url().includes('review-details')));
 await preview.locator('pre').filter({hasText:'Исследования'}).waitFor({timeout:4000});await preview.locator('button').click();
 await ui.getByText('Чат перемещён').waitFor();
 const after=await win.evaluate(()=>window.vardo.personal({action:'state'}));assert.deepEqual(after.projects.filter(p=>p.dialogs.some(x=>x.id===id)).map(p=>p.folder),[b]);console.log('move and cancel OK (native answer injected)');
 await app.evaluate(({dialog})=>{dialog.showMessageBox=async()=>({response:0})});
 await text('Исследования').click();await ui.locator('.stream').getByText('Чаты',{exact:true}).click();
 await source.dragTo(text('Дизайн приложения'));await ui.getByText('Перенос отменён').waitFor();
 await text('Что осталось до выпуска?').click();await ui.getByLabel('Настройки',{exact:true}).click();await win.waitForTimeout(500);
 const settings=app.windows().find(p=>p.url().includes('settings020'));await settings.getByLabel('При запуске').selectOption('last');await settings.close();
 }finally{await app.close()}
}
