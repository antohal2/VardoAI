// Temporary desktop copy with an ephemeral pin. Hidden windows and no network fallback.
import {Store} from '../desktop/store.cjs';
import {generateKeyPairSync,sign} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {_electron} from 'playwright-core';
import {pinPublisher} from '../scripts/pin-publisher026.mjs';
import {bundled,encode} from '../desktop/components026.mjs';
const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'workspace020-')));
let app;
try{
 const root=path.join(dir,'build'),base=process.env.SHOTS,qa=base+'/Quiet.app/Contents';
 assert.equal(execFileSync('/usr/bin/plutil',['-extract','LSBackgroundOnly','raw',qa+'/Info.plist']).toString().trim(),'true');
 fs.cpSync('desktop',path.join(root,'desktop'),{recursive:true});
 for(const name of ['core','sdk','spikes','modules','node_modules','package.json','native'])fs.symlinkSync(path.resolve(name),path.join(root,name));
 const {publicKey,privateKey}=generateKeyPairSync('ed25519');
 const pub=path.join(dir,'public.pem');fs.writeFileSync(pub,publicKey.export({type:'spki',format:'pem'}));await pinPublisher(root,pub);
 const store=new Store(path.join(dir,'vardo.sqlite')),folder=path.join(dir,'Проверка');
 fs.mkdirSync(folder);store.createProject(folder);store.setConnection(folder,'Qwen');store.select(folder);
 store.update(store.beginDialogRun(folder,{dialogId:store.dialogState(folder).activeDialogId,model:'Qwen',file:'',prompt:'Проверка шаблонов'}),'Завершено','OK');
 const {createPersonal}=await import('../desktop/personal.mjs');
 const personal=createPersonal({db:store.db,userData:dir},{lm:{models:async()=>['Qwen']}});
 await personal.request({action:'connect',provider:'lm',model:'Qwen'});
 store.close();
 app=await _electron.launch({executablePath:qa+'/MacOS/Electron',args:[path.resolve('tests/quiet021.cjs'),'--user-data-dir='+dir],
  env:{HOME:dir,PATH:'/usr/bin:/bin',TMPDIR:dir,QA_COMPONENTS:'1',QA_DIR:dir,QA_ROOT:root},timeout:12000});
 await app.firstWindow({timeout:8000});await new Promise(r=>setTimeout(r,700));
 const win=app.windows().find(p=>p.url().endsWith('index.html'));win.setDefaultTimeout(6000);
 win.on('pageerror',e=>console.log(e.message));
 const line=(await app.evaluate(({app})=>app.getVersion())).split('.').slice(0,2).join('.');
 const bytes=encode(7,line,{...bundled,templates:[{title:'Проверить бюджет',text:'Сверь итог и исходные данные.'}]});
 await app.evaluate((_,{line,raw,sig})=>{
  global.qaConsent=true;global.posts=0;
  global.qaComponents=async(url,opt)=>{
   if(opt?.body)global.posts++;
   const name='components-'+line+'.json';
   if(url.includes('/releases?'))return Response.json([{tag_name:'components-7',prerelease:true,draft:false,assets:[{name}]}]);
   if(url.endsWith('/'+name+'.sig'))return new Response(Buffer.from(sig,'base64'));
   if(url.endsWith('/'+name))return new Response(Buffer.from(raw,'base64'));
   if(url.endsWith('/models'))return Response.json({data:[{id:'Qwen'}]});
   throw Error('unexpected network request');
  };
 },{line,raw:bytes.toString('base64'),sig:sign(null,bytes,privateKey).toString('base64')});
 const side=win.locator('#surface020 aside');
 await side.getByLabel('Чаты · Проверка').click();
 await side.getByText(/^Проверка шаблонов/).first().click();
 await win.locator('#prompt').waitFor();
 const opening=app.waitForEvent('window',{timeout:6000});await win.keyboard.press('Meta+Comma');
 const prefs=await opening;prefs.setDefaultTimeout(6000);
 const box=prefs.locator('#updates023');
 await box.locator('summary').click();await box.getByText('Проверить компоненты',{exact:true}).click();
 await box.getByText('Компоненты · 7',{exact:true}).waitFor();
 await box.getByText(/Подпись и SHA-256 проверены/).waitFor();
 await box.getByText('Восстановить · встроенные').scrollIntoViewIfNeeded();
 await prefs.screenshot({path:path.join(base,'settings116.png')});
 console.log('PASS signed update in preferences');
 await win.locator('#source021').click();
 await win.getByText('Шаблоны',{exact:true}).click();
 await win.getByText('Проверить бюджет',{exact:true}).click();
 await win.getByText('Добавить в черновик',{exact:true}).click();
 assert.equal(await win.locator('#prompt').inputValue(),'Сверь итог и исходные данные.');
 assert.equal(await app.evaluate(()=>global.posts),0);
 console.log('PASS template arrived without restart or send');
 await box.getByText('Восстановить · встроенные').click();
 await box.getByText(/приостановлено/).waitFor();
 await win.locator('#source021').click();await win.getByText('Шаблоны',{exact:true}).click();
 await win.getByText('План проекта',{exact:true}).waitFor();
 assert.equal(await win.locator('#prompt').inputValue(),'Сверь итог и исходные данные.');
 assert(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(w=>!w.isVisible())));
 console.log('PASS rollback with intact draft');
 }catch(e){
 for(const w of app?.windows()||[])if(!w.isClosed())console.log(w.url().split('/').pop(),(await w.locator('body').innerText()).slice(-450));
 throw e;
}finally{await app?.close();fs.rmSync(dir,{recursive:true,force:true})}
