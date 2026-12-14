const source=process.env.BASELINE||path.resolve('.');
const {Store}=await import(source+'/desktop/store.cjs'),{createPersonal}=await import(source+'/desktop/personal.mjs');
const {createDraftSession}=await import(source+'/desktop/draft-session.cjs'),{sidebar}=await import(source+'/desktop/sidebar020.mjs');
import {_electron} from 'playwright-core';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'workspace020-')));
const file=path.join(dir,'vardo.sqlite'),store=new Store(file);
const [a,b]=['Дизайн приложения','Исследования'].map(x=>{const p=path.join(dir,x);fs.mkdirSync(p);store.createProject(p);store.setConnection(p,'Qwen');return p});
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
 fs.mkdirSync(path.join(a,'scope'));fs.writeFileSync(path.join(a,'scope','one.txt'),'needle inside');fs.writeFileSync(path.join(a,'outside.txt'),'needle outside');
 await click(side,'Дизайн приложения');await click(ui,'Файлы');await ui.getByText('Файлы',{exact:true}).last().click();
 win.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,200))});const control=k=>win.locator(`[data-doc-key="${k}"]`);
 await control('folder').fill('scope');await control('query').fill('needle');
 await app.evaluate(()=>{global.qaConsent=true;global.qaFiles=[]});await control('search-text').click();
 await control('file-0').waitFor();assert.match(await control('file-0').innerText(),/scope\/one.txt/);assert.equal(await control('file-1').count(),0);
 const approvals=()=>app.evaluate(()=>global.qaFiles);const asks=await approvals();assert.equal(asks.length,1);assert(asks[0].detail.includes(path.join(a,'scope')));await shot(win,'search-once');
 app.on('window',async w=>{
  if(w.url().endsWith('review-details.html')){await w.waitForFunction(()=>!!document.querySelector('button')?.onclick);await w.locator('button').click()}
 });
 await control('list').click();await win.getByText('one.txt',{exact:true}).first().waitFor();await control('new-file').click();await control('new-path').fill('scope/new.txt');await control('new-text').fill('written');await control('create').click();
 await control('refresh-stale').waitFor();assert.equal(fs.readFileSync(path.join(a,'scope/new.txt'),'utf8'),'written');assert.equal((await approvals()).length,3);await shot(win,'tree-stale');
 await control('refresh-stale').click();await control('file-1').waitFor();assert.equal((await approvals()).length,4);await shot(win,'tree-refreshed');await check();
 for(let i=0;i<60;i++)fs.writeFileSync(path.join(a,'scope',i+'.txt'),'needle');
 await control('search-text').click();await win.locator('[data-doc-key^=stop-search-]').click();
 await win.waitForFunction(async()=> (await window.vardo.state()).runs.some(r=>r.prompt==='Files · search_text'&&r.status==='Остановлено'),null,{timeout:4000});
 assert.equal(await control('file-0').count(),0);console.log('Stop targeted search OK');console.log('Scoped search: 1 consent; separate list, write and refresh verified');
}finally{await app.close()}
