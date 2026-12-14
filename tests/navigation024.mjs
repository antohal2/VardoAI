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
for(const p of [a,b]){const run=store.begin(p===a?'Заявка A':'Заявка Б','Qwen','',p);store.update(run,'Завершено','Готово')}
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
 const click=(root,s)=>root.getByText(s,{exact:true}).first().click();
 await win.keyboard.press('Meta+k');const query=ui.locator('input[type=search]');await query.fill('обновить документацию');
 for(const key of ['ArrowDown','ArrowUp','Enter'])await query.press(key);
 await ui.getByText(/^Личный чат · Что осталось/).waitFor();await ui.locator('.answer').filter({hasText:'обновить документацию'}).waitFor();
 await click(side,'Дизайн приложения');await click(ui,'Открыть чат проекта');await win.locator('#project021').waitFor();
 const active=await win.evaluate(()=>window.vardo.state());assert.equal(active.folder,a);assert.equal(await win.locator('#dialogSelect').inputValue(),id);
 await shot(win,'project-open');await win.locator('#project021 button').first().click();await click(side,'Новый чат');
 const entry=ui.locator('.entry textarea');await entry.fill('Сохранить меня');
 await click(side,'Поиск');await ui.locator('input[type=search]').fill('обновить документацию');await ui.locator('.stream').getByText('Что осталось до выпуска?',{exact:true}).waitFor();await shot(win,'personal-text-search');await ui.locator('input[type=search]').fill('9087654321');await ui.getByText('Ничего не найдено').waitFor();await shot(win,'empty-search');
 await click(side,'Обзор');await click(ui,'История запусков');await ui.locator('h1').filter({hasText:'История запусков'}).waitFor();
 await ui.getByText(/Заявка A/).waitFor();await shot(win,'history');await click(ui,'Заявка Б').catch(()=>ui.getByText(/Заявка Б/).click());
 await win.locator('#mainCard[data-shell-view=runs]').waitFor();assert(!await win.locator('#composer').isVisible());assert.equal((await win.evaluate(()=>window.vardo.state())).folder,b);
 await shot(win,'detail');await win.locator('#return020').click();assert.equal(await entry.inputValue(),'Сохранить меня');
 await click(side,'Дизайн приложения');await click(ui,'Настройки проекта');const wizard=ui.locator('.wizard023');await wizard.locator('input').first().fill('Маяк');await app.evaluate(()=>{global.qaConsent=true});await click(wizard,'Сохранить');await wizard.waitFor({state:'detached'});
 await click(ui,'Сводка и AI-брифинг');const generate=win.locator('[data-home-key=briefing-generate]');await generate.waitFor();assert.equal((await win.evaluate(()=>window.vardo.state())).folder,a);await generate.click();
 const review=app.windows().find(w=>w.url().endsWith('review-details.html'))||await app.waitForEvent('window',{predicate:w=>w.url().endsWith('review-details.html'),timeout:4000});
 await review.waitForFunction(()=>document.querySelector('pre').textContent.includes('project-briefing-facts/1')&&!!document.querySelector('button').onclick,null,{timeout:3500});
 await review.locator('button').click();await win.locator('[data-briefing-fact]').first().waitFor();assert.doesNotMatch(await win.locator('[data-widget=briefing]').innerText(),/[a-f0-9]{8}-[a-f0-9]{4}-|T\d\d:\d\d:/);await shot(win,'briefing');
 await click(side,'Маяк');await click(ui,'Задачи');const task=k=>win.locator(`[data-task-key="${k}"]`);
 await win.locator('.stage3-tasks-project').filter({hasText:'Проект · Маяк'}).waitFor();await task('new').click();await task('title').fill('Без срока 024');await task('prompt').fill('Не запускать');await task('save').click();await task('save').waitFor({state:'detached'});
 for(const v of ['board','table','calendar']){await task('view-'+v).click();await win.getByText('Без срока 024',{exact:true}).first().waitFor()}
 const selector=win.locator('#projects');
 assert.equal(await selector.locator('option:checked').textContent(),'Маяк');
 assert.equal(await selector.inputValue(),a);
 assert.equal(await selector.locator('option').evaluateAll((opts,id)=>opts.find(o=>o.value===id).textContent,b),'Исследования');
 assert.equal((await win.evaluate(()=>window.vardo.state())).tasks[0].attempts?.length||0,0);
 for(const theme of ['light','dark']){
  await win.evaluate(t=>window.vardo.stage3Theme(t),theme);await win.waitForFunction(t=>document.documentElement.dataset.effectiveTheme===t,theme);
  for(const width of [540,1000,1480]){
   await win.setViewportSize({width,height:760});const railWidth=async()=>Math.round((await side.boundingBox()).width);const w=await railWidth();
   if(width===540){const warning=win.locator('#quickAccessWarning button').first();await warning.scrollIntoViewIfNeeded();await warning.click({trial:true});await task('new').click({trial:true})}
   await task('edit').click({trial:true});const last=task('edit');await last.focus();await last.scrollIntoViewIfNeeded();assert(await last.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}));
   await shot(win,`calendar-${width}-${theme}`);await win.locator('#return020').click();assert.equal(await railWidth(),w);
   await side.getByLabel('Чаты · Маяк').click();await side.locator('.nested:visible button:not(.pin)').first().click();await win.locator('#project021').waitFor();assert.equal(await railWidth(),w);await shot(win,`chat-${width}-${theme}`);
   await side.getByLabel('Чаты · Маяк').click();await click(side,'Маяк');await click(ui,'Задачи');await task('view-calendar').click();
  }
 }
 await check();console.log('history, draft, briefing, task name, calendar hit test and rail widths OK');
}finally{await app.close()}
