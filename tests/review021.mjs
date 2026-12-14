const source=process.env.BASELINE||path.resolve('.');
const {Store}=await import(source+'/desktop/store.cjs'),{createPersonal}=await import(source+'/desktop/personal.mjs');
const {createDraftSession}=await import(source+'/desktop/draft-session.cjs'),{sidebar}=await import(source+'/desktop/sidebar020.mjs');
import {_electron} from 'playwright-core';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'workspace020-')));
const file=path.join(dir,'vardo.sqlite'),store=new Store(file);
const [a,b]=['Дизайн приложения','Исследования'].map(x=>{const p=path.join(dir,x);fs.mkdirSync(p);store.createProject(p);store.setConnection(p,'Qwen');return p});
const id=store.dialogState(a).activeDialogId;
const personal=createPersonal({db:store.db,userData:dir},{lm:{models:async()=>['Qwen','Fixture'],complete:async()=> 'Проверить сборку, обновить документацию и подготовить скриншоты.'}});
const connectionId=await personal.request({action:'connect',provider:'lm',model:'Qwen'});
const second=await personal.request({action:'connect',provider:'lm',model:'Fixture'});
const chat=await personal.request({action:'send',connectionId,dialogId:null,text:'Что осталось до выпуска?',mode:'chat'});
sidebar(store,personal).pin('personal',chat,true);
store.setPreference('historyLimit',37);
store.setPolicy(b,{scope:'project',project:b,resource:'',tool:'memory_read',decision:'deny'});
for(const p of [a,b]){
 fs.writeFileSync(path.join(p,'marker.txt'),'Synthetic');store.addSource(p,p,'marker.txt');
 if(p===b)store.revokeSource(p,store.project(p).sources[0].id);
}
const rights=db=>['project_roots','project_sources','tool_policies','local_connections','personal_connections'].map(table=>db.prepare(`select * from ${table} order by rowid`).all().map(row=>({...row})));
const grants=rights(store.db);
const prior=store.policy(b),draft=createDraftSession({db:store.db});
assert(draft.update(a,id,{revision:0,patch:{prompt:'До обновления',file:'План.md'}}).ok);
const run=store.beginDialogRun(a,{dialogId:id,model:'Qwen',prompt:'Qwen · План выпуска',file:'План.md'});
store.update(run,'Завершено','Проверить сборку и подготовить документацию.');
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
 await side.getByLabel('Чаты · Дизайн приложения').click();await side.getByLabel(/^Закрепить · Qwen/).filter({visible:true}).click();
 await side.getByLabel(/^Открепить · Qwen/).waitFor();await side.getByText(/^Qwen ·/).first().click();await win.locator('#project021').waitFor();
 await win.waitForFunction(()=>document.querySelector('#prompt').value==='До обновления');assert.equal(await win.locator('#prompt').inputValue(),'До обновления');
 const loaded=await win.evaluate(()=>window.vardo.personal({action:'state'}));assert(loaded.pins.includes('personal:'+chat));assert.equal(loaded.defaultId,connectionId);assert.equal(loaded.dialogs[0].messages.length,2);
 const verify=new (await import('node:sqlite')).DatabaseSync(file,{readOnly:true});
 assert.equal(verify.prepare('PRAGMA integrity_check').get().integrity_check,'ok');assert.equal(verify.prepare('select value from preferences where key=?').get('historyLimit').value,37);
 assert.equal(verify.prepare('select status from runs where id=?').get(run).status,'Завершено');
 assert.equal(verify.prepare('select decision from tool_policies where id=?').get(prior.rules.find(x=>x.tool==='memory_read').id).decision,'deny');assert.deepEqual(rights(verify),grants);assert.equal(verify.prepare('select count(*) n from access023').get().n,0);console.log('A/B exact roots, enabled/revoked sources, policies, connections unchanged; no grants added');verify.close();
 console.log('seed',JSON.parse(fs.readFileSync(source+'/package.json')).version,'->',win.url(),'history, draft, pins, model, run, policy, integrity OK');
 assert.equal(await win.locator('#activeTask:visible').count(),0);assert.equal(await win.locator('#runs article:visible').count(),1);
 await shot(win,'project');console.log(await win.evaluate(()=>Array.from(document.querySelectorAll('body *[id]')).filter(e=>e.offsetWidth).map(e=>e.id).join(' ')));
 await win.locator('#source021').click();await win.locator('dialog[open]').getByText('Источник проекта',{exact:true}).click();await win.locator('#file').fill('Документ.md');await win.locator('#prompt').fill('Сохранить текст');
 await win.locator('#project021 button').last().click();await win.evaluate(()=>window.vardo.panel());await panel.locator('#prompt').waitFor({timeout:3000});
 await side.getByText('Поиск',{exact:true}).click();await ui.locator('input').fill('Qwen');await ui.locator('.stream').getByText(/^Qwen/).first().click();await win.locator('#project021').waitFor();
 assert.equal(await win.locator('#prompt').inputValue(),'Сохранить текст');await side.getByText('Дизайн приложения',{exact:true}).click();await ui.locator('.stream').getByText(/^Qwen/).first().click();await win.locator('#project021').waitFor();await check();console.log('project routes OK');
 await win.keyboard.press('Meta+Comma');await new Promise(r=>setTimeout(r,450));
 const settings=app.windows().find(p=>p.url().endsWith('settings020.html'));settings.setDefaultTimeout(2800);settings.on('pageerror',console.error);
 assert.equal(await settings.evaluate(()=>typeof window.vardo),'undefined');
 for(const name of ['Основные','Расширения','Приватность','Ещё','Модели']){
  await settings.getByRole('button',{name,exact:true}).click();await settings.getByRole('heading',{name,exact:true}).waitFor();
  for(const item of await settings.locator('.stream button.line').allTextContents()){
   await settings.getByText(item,{exact:true}).click();await settings.locator('#returnPrefs').waitFor();await settings.waitForTimeout(100);
   if(item.startsWith('Память')){
    const detail=settings.locator('#detail021');assert.match(await detail.innerText(),/Содержимое не загружено/);
    const load=detail.getByText('Найти / загрузить',{exact:true});await load.click();
    await detail.getByText(/Согласие не получено|Контекст или права изменены|Операция не подтверждена/).waitFor();await shot(settings,'memory-denied');
    await app.evaluate(()=>{global.qaConsent=true});
    app.on('window',async p=>{if(p.url().endsWith('review-details.html')){await p.waitForFunction(()=>!!document.querySelector('button').onclick);await p.locator('button').click()}});
    await load.click();
    await detail.getByText(/Загружен проверенный снимок/).waitFor().catch(async e=>{console.error((await detail.innerText()).slice(0,480));throw e});await settings.waitForTimeout(300);
    assert.match(await detail.innerText(),/Загружен проверенный снимок/);await app.evaluate(()=>{global.qaConsent=false});await shot(settings,'memory');
   }
   const body=await settings.locator('#detail021').innerText();assert(body.trim()&&!/не загружено|Не удалось открыть|Недоверенный источник/i.test(body),item+body);console.log(item,body.slice(0,55));
   if(item.includes('Диагностика')){await shot(settings,'B069');await settings.keyboard.press('Escape')}else await settings.locator('#returnPrefs').click();await settings.getByRole('heading',{name,exact:true}).waitFor();
  }
 }
 await assert.rejects(settings.evaluate(()=>window.preferences.request('control',{token:'stale',key:'send',args:[{}]})),/INVALID_SETTINGS_REQUEST/);
 await shot(settings,'B074');
 await app.evaluate(()=>{global.qaConsent=false});
 for(let retry=0;retry<2;retry++){
  await settings.getByText('Войти через ChatGPT',{exact:true}).click();await settings.getByText('Вход отменён',{exact:true}).waitFor();
 }
 await shot(settings,'B070');await check();await settings.close();assert.equal(await win.locator('#prompt').inputValue(),'Сохранить текст');
 const box=ui.locator('textarea'),choose=ui.locator('.entry select[aria-label="Модель"]'),modal=ui.locator('dialog[open]');
 const openChat=()=>side.getByText('Что осталось до выпуска?',{exact:true}).click();
 await openChat();await box.fill('Мой черновик');
 for(const act of [()=>ui.locator('.entry button').first().click(),()=>ui.locator('.entry select[aria-label="Режим"]').selectOption('agent'),()=>choose.selectOption(second)]){
  await act();await modal.getByText('Отмена').click();assert.equal(await box.inputValue(),'Мой черновик');assert.equal(await choose.inputValue(),connectionId);
 }
 await choose.selectOption(second);await modal.getByText('Новый чат',{exact:true}).click();assert.equal(await choose.inputValue(),second);assert.equal(await box.inputValue(),'');assert.equal(await ui.locator('.bubble').count(),0);
 const submit=async text=>{await box.fill(text);await box.press('Enter')};
 await submit('Ждать ответ');await ui.getByText('Стоп',{exact:true}).waitFor();await win.evaluate(()=>window.vardo.panel());
 panel.setDefaultTimeout(3000);await panel.locator('#surface020 .bubble').waitFor();assert.equal(await panel.locator('#surface020').getByText('Стоп',{exact:true}).count(),0);
 await openChat();assert.equal(await box.inputValue(),'Мой черновик');await box.fill('Другой ввод');assert.equal(await ui.getByText('Стоп',{exact:true}).count(),0);
 await app.evaluate(()=>{if(global.qaMessages.length!==2)throw Error('history leaked');global.qaResolve()});await ui.locator('.pending021').waitFor({state:'hidden'});
 assert.equal(await box.inputValue(),'Другой ввод');assert(await box.evaluate(e=>document.activeElement===e));
 await submit('Ждать отмену');await ui.getByText('Стоп',{exact:true}).click();await ui.getByText('Запрос остановлен').waitFor();
 await submit('Ошибка');await ui.locator('.retry021').getByText(/HTTP/).waitFor();await shot(win,'personal-failure');await box.fill('Другой черновик');await ui.getByText('Повторить',{exact:true}).click();await ui.locator('.issue').filter({hasText:'черновик'}).waitFor();assert.equal(await box.inputValue(),'Другой черновик');await box.fill('');await ui.getByText('Повторить',{exact:true}).click();await ui.getByText('Ответ: Ошибка',{exact:true}).waitFor();
 assert.equal(await ui.locator('.bubble').getByText('Ошибка',{exact:true}).count(),1);
 assert.equal(await app.evaluate(()=>global.qaMessages.filter(m=>m.content==='Ошибка').length),1);
 for(const theme of ['light','dark']){
  await win.evaluate(t=>window.vardo.stage3Theme(t),theme);await win.waitForFunction(t=>document.documentElement.dataset.effectiveTheme===t,theme);
  await win.setViewportSize({width:540,height:490});await box.fill('ОченьДлинныйТекст'.repeat(60));
  assert(await ui.locator('.entry').evaluate(e=>e.scrollWidth<=e.clientWidth));await shot(win,'compact-'+theme);await box.fill('');
  await win.setViewportSize({width:1000,height:680});await shot(win,'wide-'+theme);
  await win.setViewportSize({width:700,height:580});await shot(win,'chat-'+theme);
  await side.getByText('Обзор',{exact:true}).click();await ui.locator('.summary021').waitFor();assert.equal(await side.locator('[aria-current]').count(),1);
  assert(await ui.evaluate(e=>e.scrollWidth<=e.clientWidth));await shot(win,'overview-'+theme);await box.fill('Черновик обзора');await box.press('Enter');assert.equal(await box.inputValue(),'Черновик обзора');await box.fill('');await openChat();
 }
 await check();console.log('model boundary, explicit project, two windows, delayed response, cancellation, retry, themes OK');
}finally{await app.close()}
