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
 await shot(win,'project');console.log(await win.evaluate(()=>Array.from(document.querySelectorAll('body *[id]')).filter(e=>e.offsetWidth).map(e=>e.id).join(' ')));
 await win.locator('#source021').click();await win.locator('#file').fill('Документ.md');await win.locator('#prompt').fill('Сохранить текст');
 await win.locator('#project021 button').last().click();await win.evaluate(()=>window.vardo.panel());await panel.locator('#prompt').waitFor({timeout:3000});
 await side.getByText('Поиск',{exact:true}).click();await ui.locator('input').fill('Qwen');await ui.locator('.stream').getByText(/^Qwen/).first().click();await win.locator('#project021').waitFor();
 assert.equal(await win.locator('#prompt').inputValue(),'Сохранить текст');await side.getByText('Дизайн приложения',{exact:true}).click();await ui.locator('.stream').getByText(/^Qwen/).first().click();await win.locator('#project021').waitFor();await check();console.log('project routes OK');
 await win.evaluate(()=>window.vardo.open020());await new Promise(r=>setTimeout(r,450));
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
   if(item.includes('Диагностика'))await shot(settings,'B069');await settings.locator('#returnPrefs').click();await settings.getByRole('heading',{name,exact:true}).waitFor();
  }
 }
 await assert.rejects(settings.evaluate(()=>window.preferences.request('control',{token:'stale',key:'send',args:[{}]})),/INVALID_SETTINGS_REQUEST/);
 await shot(settings,'B070');await check();await settings.close();assert.equal(await win.locator('#prompt').inputValue(),'Сохранить текст');
}finally{await app.close()}
