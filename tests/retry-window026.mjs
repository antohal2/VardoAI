// Hidden source Electron, synthetic profile and closed fetch fixture only.
import {Store} from '../desktop/store.cjs';
import {_electron} from 'playwright-core';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'workspace020-')));
let app;
try{
const file=path.join(dir,'vardo.sqlite'),store=new Store(file);
const [a,b]=['Дизайн приложения','Исследования'].map(x=>{const p=path.join(dir,x);fs.mkdirSync(p);store.createProject(p);store.setConnection(p,'Qwen');return p});
const id=store.dialogState(a).activeDialogId;
for(let i=0;i<10;i++){
 const run=store.beginDialogRun(a,{dialogId:id,model:'Qwen',file:'',prompt:'Q'+i});
 store.update(run,'Завершено','A'+i);
 store.db.prepare('UPDATE runs SET created=? WHERE id=?').run(i,run);
}
const other=store.createDialog(a).id;
store.update(store.beginDialogRun(a,{dialogId:other,model:'Qwen',file:'',prompt:'foreign'}),'Завершено','foreign');
store.selectDialog(a,id);store.select(a);
store.close();
const base=process.env.SHOTS,qa=base+'/Quiet.app/Contents';
assert.equal((await import('node:child_process')).execFileSync('/usr/bin/plutil',['-extract','LSBackgroundOnly','raw',qa+'/Info.plist']).toString().trim(),'true');
app=await _electron.launch({executablePath:qa+'/MacOS/Electron',args:[path.resolve('tests/quiet021.cjs'),'--user-data-dir='+dir],env:{HOME:dir,PATH:'/usr/bin:/bin',TMPDIR:dir,QA_DIR:dir,QA_ROOT:process.env.ASAR||process.cwd()},timeout:12000});
 await app.firstWindow();await new Promise(r=>setTimeout(r,700));
 const win=app.windows().find(p=>p.url().endsWith('index.html'));
 win.setDefaultTimeout(5000);
 const side=win.locator('#surface020 aside');
 await side.getByText('Дизайн приложения',{exact:true}).first().click();
 await win.getByRole('button',{name:'Настройки проекта',exact:true}).click();
 const wizard=win.locator('.wizard023'),budget=wizard.getByLabel('Лимит генерации LM Studio');
 assert.equal(await budget.inputValue(),'4096');
 await budget.selectOption('8192');
 if(process.env.RETRY_SHOTS)await win.screenshot({path:path.join(process.env.RETRY_SHOTS,'budget.png')});
 await app.evaluate(()=>{global.qaConsent=true});
 await wizard.getByRole('button',{name:'Сохранить',exact:true}).click();
 await wizard.waitFor({state:'detached'});
 if(!await side.getByText(/^Q0/).first().isVisible())await side.getByLabel('Чаты · Дизайн приложения').click();
 await side.getByText(/^Q0/).first().click();
 const box=win.locator('#prompt');
 await app.evaluate(()=>{
  const send=global.fetch;global.retryPosts=[];
  global.fetch=async(url,o)=>{
   if(!o.body)return send(url,o);
   const {model,messages,max_tokens}=JSON.parse(o.body);
   global.retryPosts.push([model,messages.at(-1).content,max_tokens]);
   return global.retryPosts.length===1?Response.json({model,usage:{completion_tokens:max_tokens},choices:[{finish_reason:'length',message:{role:'assistant',content:'PARTIAL_SECRET'}}]}):send(url,o);
  };
 });
 await box.fill('Тест повтора');await box.press('Enter');
 const retry=win.locator('#runs').getByRole('button',{name:'Повторить',exact:true});
 await retry.waitFor();
 assert.equal(await box.inputValue(),'Тест повтора');
 assert.match(await win.locator('#runs').innerText(),/Достигнут лимит генерации LM Studio .8192/);
 assert(!(await win.locator('#runs').innerText()).includes('PARTIAL_SECRET'));
 if(process.env.RETRY_SHOTS)await win.screenshot({path:path.join(process.env.RETRY_SHOTS,'limit.png')});
 await box.fill('Изменено');await retry.click();
 assert.equal(await app.evaluate(()=>global.retryPosts.length),1);
 await box.fill('Тест повтора');
 await retry.evaluate(b=>{b.click();b.click()});
 await win.locator('#runs .result-summary').getByText('Ответ: Тест повтора',{exact:true}).waitFor();
 assert.deepEqual(await app.evaluate(()=>global.retryPosts),Array(2).fill(['Qwen','Тест повтора',8192]));
 console.log('PASS retry once, edited draft blocked, budget in payload and card');
 const opening=app.waitForEvent('window',{timeout:8000});await win.keyboard.press('Meta+Comma');
 const prefs=await opening;prefs.setDefaultTimeout(6000);
 await app.evaluate(()=>{
  const send=global.fetch;
  global.fetch=async (url,o)=>{
   if(url.endsWith('/v1/models')&&!global.releaseLM)await new Promise(r=>global.releaseLM=r);
   return send(url,o);
  };
 });
 await prefs.locator('.bar').getByText('Модели',{exact:true}).click();
 await prefs.locator('[data-provider=lm] [data-phase=checking]').waitFor();
 assert(await prefs.locator('[data-provider=codex]').getByRole('button',{name:'Обновить список'}).isEnabled());
 await app.evaluate(()=>global.releaseLM());
 await prefs.locator('[data-provider=lm] [data-phase=connected]').waitFor();
 console.log('PASS independent provider controls');
}finally{
 await app?.close();
 fs.rmSync(dir,{recursive:true,force:true});
}
