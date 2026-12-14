const source=process.env.BASELINE||path.resolve('.');
const {Store}=await import(source+'/desktop/store.cjs'),{createPersonal}=await import(source+'/desktop/personal.mjs');
const {createDraftSession}=await import(source+'/desktop/draft-session.cjs'),{sidebar}=await import(source+'/desktop/sidebar020.mjs');
import {_electron} from 'playwright-core';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'workspace020-')));
fs.mkdirSync(path.join(dir,'Documents'));const file=path.join(dir,'vardo.sqlite'),store=new Store(file);
const clean=!!process.env.CLEAN;let second;
if(!clean){
const [a,b]=['Дизайн приложения','Исследования'].map(x=>{const p=path.join(dir,x);fs.mkdirSync(p);store.createProject(p);store.setConnection(p,'Qwen');return p});
const id=store.dialogState(a).activeDialogId;
const personal=createPersonal({db:store.db,userData:dir},{lm:{models:async()=>['Qwen','Fixture'],complete:async()=> 'Проверить сборку, обновить документацию и подготовить скриншоты.'}});
const connectionId=await personal.request({action:'connect',provider:'lm',model:'Qwen'});
second=await personal.request({action:'connect',provider:'lm',model:'Fixture'});
const chat=await personal.request({action:'send',connectionId,dialogId:null,text:'Что осталось до выпуска?',mode:'chat'});
sidebar(store,personal).pin('personal',chat,true);
store.setPreference('historyLimit',37);
store.setPolicy(b,{scope:'project',project:b,resource:'',tool:'memory_read',decision:'deny'});
}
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

 const dialog=win.locator('dialog.wizard023');win.setDefaultTimeout(4000);
 const start=async()=>{await win.getByText('＋ Создать проект',{exact:true}).click();await dialog.waitFor();assert(await dialog.locator('input').first().evaluate(x=>document.activeElement===x));await dialog.locator('input').first().fill('Маяк')};
 if(clean){
  await side.getByText('Обзор',{exact:true}).click();await ui.getByText('История запусков',{exact:true}).click();await ui.getByText('Запусков пока нет').waitFor();await shot(win,'empty-history');await ui.getByText('К чату',{exact:true}).click();
  await win.keyboard.press('Meta+Comma');await win.waitForTimeout(500);
  const settings=app.windows().find(p=>p.url().endsWith('settings020.html'));settings.setDefaultTimeout(4000);
  const updates=settings.locator('#updates023');await updates.getByText(/Автоустановка недоступна.*Developer ID/).waitFor();
  assert.equal(await updates.getByText(/Автозагрузка/).count(),0);await updates.getByText('Открыть GitHub Releases ↗').waitFor();await shot(settings,'updates-blocked');
  await assert.rejects(settings.evaluate(()=>window.preferences.request('updates',{action:'releases',url:'https://example.org'})),/INVALID_SETTINGS_REQUEST/);
  console.log('Developer ID restriction before check; no download control; arbitrary URL rejected');await settings.getByText('Проверить обновления…').click();await settings.getByText(/Обновление не выполнено|Некорректная версия/).waitFor();await shot(settings,'updates-error');
  const downloads=path.join(dir,'Downloads');fs.mkdirSync(downloads,{recursive:true});
  await app.evaluate(({app},target)=>{app.setPath('downloads',target);global.qaManual=true;global.qaDownloads=0;global.qaConsent=false},downloads);
  await updates.getByText('Проверить обновления…').click();const manual=updates.getByText('Скачать DMG и показать в Finder');await manual.waitFor();await shot(settings,'manual-offer');
  await manual.click();await manual.waitFor();assert.equal(await app.evaluate(()=>global.qaDownloads),0);
  await app.evaluate(()=>{global.qaConsent=true});await manual.click();await updates.getByText(/DMG сохранён/).waitFor();await shot(settings,'manual-saved');
  const target=path.join(downloads,'VardoAI-99.0.0-arm64.dmg');assert.deepEqual(await app.evaluate(()=>[global.qaDownloads,global.qaRevealed]),[1,target]);assert.equal(fs.readFileSync(target,'utf8'),'abc');
  assert.match((await import('node:child_process')).execFileSync('/usr/bin/xattr',['-p','com.apple.quarantine',target],{encoding:'utf8'}),/^0083;/);
  await app.evaluate(()=>{global.qaConsent=false;global.qaManual=false});console.log('manual ASAR fixture: decline 0, approve 1, bytes, quarantine, Finder target OK');
  await settings.getByRole('button',{name:'Расширения',exact:true}).click();await settings.getByText('Личный —',{exact:true}).click();await settings.getByText('Личный ✓',{exact:true}).waitFor();await shot(settings,'catalog');
  await app.evaluate(()=>{global.qaConsent=true});await side.getByText('Новый чат',{exact:true}).click();await ui.locator('.entry textarea').fill('Маяк');await ui.locator('.entry button').first().click();await ui.locator('dialog').getByText('Инструменты',{exact:true}).click();await ui.getByText('Статистика текста',{exact:true}).click();await ui.getByText(/Символов: 4/).waitFor();await shot(win,'catalog-result');await win.keyboard.press('Escape');
  assert.equal((await win.evaluate(()=>window.vardo.state())).projects.length,0);console.log('zero-project SDK OK');
  const skill=path.join(dir,'SKILL.md');fs.writeFileSync(skill,'---\nname: Стиль\ndescription: Тест\n---\nОтветь кратко');
  await app.evaluate((_,file)=>{global.qaPick=file;global.qaConsent=false},skill);
  const pick=settings.getByText('Импортировать SKILL.md…',{exact:true});await pick.click();
  await settings.waitForTimeout(200);assert.equal(await settings.getByText('Стиль',{exact:true}).count(),0);
  await app.evaluate(()=>{global.qaConsent=true});await pick.click();
  const row=settings.locator('.line').filter({hasText:'Стиль'});await row.getByText('Личный —').click();await row.getByText('Личный ✓').waitFor();await shot(settings,'skill-settings');
  await settings.getByText('Добавить · MCP',{exact:true}).click();
  await settings.getByLabel('Адрес локального MCP').scrollIntoViewIfNeeded();
  assert.match(await settings.locator('details[open]').filter({hasText:'Добавить · MCP'}).innerText(),/Без авторизации/);await shot(settings,'catalog-limits');
  const server=await (await import('./local024.mjs')).fixture();
  try{
   const address=settings.getByLabel('Адрес локального MCP'),find=settings.getByText('Найти инструменты',{exact:true});
   await address.fill(server.url);await app.evaluate(()=>{global.qaConsent=false});await find.click();await settings.getByText('Поиск отменён').waitFor();assert.deepEqual(server.methods,[]);
   await app.evaluate(()=>{global.qaConsent=true});await find.click();const choice=settings.getByLabel('Инструмент MCP');await choice.waitFor();
   assert.deepEqual(await choice.locator('option').allTextContents(),['Выберите инструмент','echo','count']);await choice.selectOption('count');await shot(settings,'mcp-found');
   await address.fill(server.url+'/extra');assert.equal(await choice.count(),0);await address.fill(server.url);await find.click();await choice.selectOption('echo');
   await settings.getByText('Добавить в каталог',{exact:true}).click();const entry=settings.locator('.line').filter({hasText:'echo'});await entry.getByText('Личный —').click();await entry.getByText('Личный ✓').waitFor();assert.equal(server.calls(),0);
   await ui.locator('.entry button').first().click();await ui.locator('dialog').getByText('Инструменты',{exact:true}).click();await ui.getByText(/^echo · MCP :/).click();await ui.getByText('echo: Маяк',{exact:true}).waitFor();await shot(win,'mcp-call');await win.keyboard.press('Escape');
   await entry.getByText('Каталог ✓').click();await entry.getByText('Каталог —').waitFor();
   const item=await settings.evaluate(async()=> (await window.preferences.request('catalog')).find(x=>x.name.startsWith('echo · MCP :')));
   await assert.rejects(win.evaluate(id=>window.vardo.catalog023({scope:'',id,text:'повтор'}),item.id),/Недоступно/);
   assert.equal(server.calls(),1);assert(!server.auth);console.log('MCP no project: cancel 0 requests, two pages, filtered selection, edit invalidation, grant 0 calls, explicit 1 call, revoke blocked; no auth');
  }finally{server.close()}
  await ui.locator('.entry button').first().click();await ui.locator('dialog').getByText('Инструменты',{exact:true}).click();await ui.getByText('Стиль',{exact:true}).click();await shot(win,'skill-preview');
  await ui.getByText('Добавить в черновик',{exact:true}).click();assert.equal(await ui.locator('.entry textarea').inputValue(),'Маяк\nОтветь кратко');
  assert.equal((await win.evaluate(()=>window.vardo.state())).projects.length,0);await app.evaluate(()=>{global.qaPick=null});console.log('SKILL picker cancel, import, grant and insert without project OK');
 }
 const dest=path.join(dir,'Documents','VardoAI Project','Маяк');await start();assert((await dialog.innerText()).includes(dest));await shot(win,'wizard');await win.keyboard.press('Escape');assert(!fs.existsSync(dest));
 await start();await app.evaluate(()=>{global.qaConsent=true});await dialog.getByText('Создать',{exact:true}).click();await dialog.waitFor({state:'detached'});assert(fs.statSync(dest).isDirectory());
 const created=await win.evaluate(()=>window.vardo.state());assert.equal(created.folder,dest);assert.equal(Boolean(created.dialogState?.activeDialogId),!clean);
 await side.getByText('Маяк',{exact:true}).click({button:'right'});await ui.locator('dialog').getByText('Настройки проекта').click();
 if(clean){
  await dialog.getByText('Общий каталог · доступ проекта').click();
  await dialog.getByText('Стиль · отключено',{exact:true}).click();await dialog.getByText('Стиль · включено',{exact:true}).waitFor();await shot(win,'skill-project');
  const skill=await win.evaluate(async scope=>{const item=(await window.vardo.catalog023({scope})).find(x=>x.name==='Стиль');return window.vardo.catalog023({scope,id:item.id,text:''})},dest);
  assert.equal(skill,'Ответь кратко');console.log('project opted in to same imported SKILL OK');
 }
 await dialog.locator('summary').filter({hasText:'Инструкции'}).click();await dialog.locator('textarea').fill('Отвечай кратко');if(!clean){
  assert.match(await dialog.locator('select').first().locator('option:checked').innerText(),/LM Studio · Qwen · из общих/);
  await dialog.locator('select').first().selectOption(second);await shot(win,'project-model');
 }
 await dialog.getByText('Сохранить',{exact:true}).click();await dialog.waitFor({state:'detached'});
 const ds=(await win.evaluate(()=>window.vardo.state())).dialogState;assert.equal(ds.activeDialogId,created.dialogState.activeDialogId);
 if(!clean)assert.equal(ds.connections.find(x=>x.connectionId===ds.defaultConnectionId).model,'Fixture');else assert(!ds.defaultConnectionId);
 if(!clean){
  const first=await win.evaluate(async folder=>{
   const d=await window.vardo.dialogCreate(folder);
   await window.vardo.send({folder,dialogId:d.id,model:'Fixture',file:'',prompt:'Маршрут 024'});return d.id;
  },dest);
  assert.equal(await app.evaluate(()=>global.qaModel),'Fixture');
  assert.deepEqual(await app.evaluate(()=>global.qaMessages.map(m=>m.content)),['Отвечай кратко','Маршрут 024']);
  await win.evaluate(async({folder,id})=>{await window.vardo.dialogSelect(folder,id);await window.vardo.send({folder,dialogId:id,model:'Qwen',file:'',prompt:'Старый чат'})},{folder:dest,id:ds.activeDialogId});
  assert.equal(await app.evaluate(()=>global.qaModel),'Qwen');
  assert.notEqual(first,ds.activeDialogId);console.log('wire new Fixture, old Qwen, no transferred context OK');
 }
 if(!clean){
  await start();await dialog.locator('input').first().fill('Позже');await dialog.locator('select').first().selectOption({label:'Выбрать позже'});
  await dialog.getByText('Создать',{exact:true}).click();await dialog.waitFor({state:'detached'});
  assert.equal((await win.evaluate(()=>window.vardo.state())).dialogState.dialogs.length,0);
  await ui.getByText('Настройки проекта',{exact:true}).click();const open=dialog.getByText('Новый чат с выбранной моделью');assert(await open.isDisabled());
  await dialog.locator('select').first().selectOption(second);
  await app.evaluate(()=>{global.qaOffline=true});await open.click();await dialog.getByText(/Модель недоступна/).waitFor();await shot(win,'offline');
  assert.equal((await win.evaluate(()=>window.vardo.state())).dialogState.dialogs.length,0);
  await app.evaluate(()=>{global.qaOffline=false});await open.click();await win.locator('#project021').waitFor();
  const first=(await win.evaluate(()=>window.vardo.state())).dialogState;assert.equal(first.dialogs.length,1);assert.equal(first.activeDialogId,first.dialogs[0].id);
  assert.equal(await ui.getAttribute('data-project-dialog'),first.activeDialogId);await shot(win,'single-first-chat');console.log('choose later → one active visible chat OK');
  await win.locator('#project021 button').first().click();
 }
 console.log('edit and default OK, clean:',clean);await start();await dialog.getByText('Создать',{exact:true}).click();await dialog.getByText(/уже существует/).waitFor();console.log('wizard cancel, creation, model, duplicate OK');
}finally{await app.close()}
