// Hidden source Electron, synthetic profile and closed fetch fixture only.
import {Store} from '../desktop/store.cjs';
import {createPersonal} from '../desktop/personal.mjs';
import {_electron} from 'playwright-core';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'workspace020-')));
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
const personal=createPersonal({db:store.db,userData:dir},{lm:{models:async()=>['Qwen'],complete:async()=> 'я'.repeat(67000)}});
const connectionId=await personal.request({action:'connect',provider:'lm',model:'Qwen'});
await personal.request({action:'send',connectionId,dialogId:null,text:'Личный 025',mode:'chat'});
store.close();
const shot=async(p,name)=>{if(process.env.SHOTS)await p.screenshot({path:path.join(process.env.SHOTS,name+'.png')})};
const base=process.env.SHOTS,qa=base+'/Quiet.app/Contents';
assert.equal((await import('node:child_process')).execFileSync('/usr/bin/plutil',['-extract','LSBackgroundOnly','raw',qa+'/Info.plist']).toString().trim(),'true');
const app=await _electron.launch({executablePath:qa+'/MacOS/Electron',args:[path.resolve('tests/quiet021.cjs'),'--user-data-dir='+dir],env:{HOME:dir,PATH:'/usr/bin:/bin',TMPDIR:dir,QA_DIR:dir,QA_ROOT:process.env.ASAR||process.cwd()},timeout:12000});
try{
 await app.firstWindow();await new Promise(r=>setTimeout(r,700));
 const win=app.windows().find(p=>p.url().endsWith('index.html'));
 win.setDefaultTimeout(5000);
 const side=win.locator('#surface020 aside');
 await side.getByLabel('Чаты · Дизайн приложения').click();
 await side.getByText(/^Q0/).first().click();
 await app.evaluate(()=>{const send=global.fetch;global.posts=0;global.fetch=(url,options)=>{if(options?.body)global.posts++;return send(url,options)}});
 const box=win.locator('#prompt'),dialog=win.locator('dialog.point025'),text=dialog.locator('textarea');
 const send=async(input,s)=>{await input.fill(s);await input.press('Enter')};
 await send(box,'Решили: 42');await win.locator('#runs .pointOpen025').first().waitFor();
 await send(box,'FUTURE');await win.locator('#runs .pointOpen025').nth(1).waitFor();
 await box.fill('DRAFT');await win.locator('#runs .pointOpen025').first().click();await text.waitFor();
 assert.match(await text.inputValue(),/42/);assert.doesNotMatch(await text.inputValue(),/foreign|FUTURE|DRAFT/);await shot(win,'checkpoint');
 await text.fill('APPROVED');await dialog.getByText('Применить в этом чате').click();await dialog.waitFor({state:'hidden'});
 assert.equal(await box.inputValue(),'DRAFT');assert.equal(await app.evaluate(()=>global.posts),2);
 await send(box,'after');await win.locator('#runs .pointOpen025').nth(2).waitFor();
 const wire=await app.evaluate(()=>JSON.stringify(global.qaMessages));assert.match(wire,/APPROVED/);assert.doesNotMatch(wire,/FUTURE|foreign|DRAFT|Решили/);
 const roles=()=>app.evaluate(()=>global.qaMessages.filter(m=>m.role!=='system').map(m=>m.role));
 assert.deepEqual(await roles(),['user']);await send(box,'second');await win.locator('#runs .pointOpen025').nth(3).waitFor();
 assert.deepEqual(await roles(),['user','assistant','user']);
 await win.locator('#project021').getByText('Выжимка',{exact:true}).click();await text.waitFor();assert.equal(await text.inputValue(),'APPROVED');await shot(win,'active');
 await dialog.getByText('Отключить выжимку').click();await dialog.waitFor({state:'hidden'});
 await win.locator('#project021 button').first().click();await side.getByText('Личный 025',{exact:true}).first().click();
 await win.locator('#surface020 .pointOpen025').first().click();await text.waitFor();assert.match(await text.inputValue(),/Личный 025/);assert.equal(await app.evaluate(()=>global.posts),4);
 await dialog.getByText('Закрыть').click();console.log('PASS checkpoint and local preview, draft and prefix, no extra posts');
}finally{await app.close()}
