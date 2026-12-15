// Offline packaged UI acceptance. Synthetic HTTP peer, project and native answers.
import {_electron} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {Store} from '../desktop/store.cjs';
const executablePath=process.argv[2],noRoom=process.argv[3]==='--no-room';
assert.ok(path.isAbsolute(executablePath));
const root=fs.mkdtempSync('/private/tmp/vardo-plan-ui-'),profile=path.join(root,'profile'),folder=path.join(root,'Project027');
fs.mkdirSync(profile);fs.mkdirSync(folder);
const file=path.join(profile,'vardo.sqlite'),model='synthetic027',posts=[],paths=[];
const server=createServer(async(req,res)=>{
 paths.push(req.url);res.setHeader('content-type','application/json');
 const send=x=>res.end(JSON.stringify(x));
 if(req.url==='/v1/models')return send({data:[{id:model}]});
 if(req.url==='/api/v1/models')return send({models:[{key:model,loaded_instances:[{id:model,config:{context_length:8192}}]}]});
 if(req.url!=='/v1/chat/completions'){res.writeHead(404);res.end();return}
 let raw='';req.setEncoding('utf8');for await(const chunk of req)raw+=chunk;
 posts.push(JSON.parse(raw));
 const content=posts.length===1?JSON.stringify({schema:1,goal:'Compare',steps:[{id:'a',dependsOn:[],action:'Compare',expected:'Citations',tool:null,arguments:{},sources:[]}]}):'First [S1] «Alpha 027»\nSecond [S2] «Beta 027»';
 send({model,choices:[{finish_reason:'stop',message:{role:'assistant',content}}]});
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let app,w;
try{
 const store=new Store(file);store.createProject(folder);
 store.addLocalConnection(folder,{model,origin:'http://127.0.0.1:'+server.address().port});store.createDialog(folder);
 for(const [name,text] of [['one.md','Alpha 027'],['two.txt','Beta 027']]){
  fs.writeFileSync(path.join(folder,name),text);store.addSource(folder,folder,name);
 }
 store.select(folder);
 if(noRoom){
  const {projects}=await import('../desktop/project023.cjs');
  projects({store,documents:root});
  store.db.prepare('INSERT INTO project_budget026 VALUES(?,8192)').run(folder);
 }
 store.close();console.log(root);
 app=await _electron.launch({executablePath,args:['--user-data-dir='+profile],env:{HOME:root,TMPDIR:root,PATH:'/usr/bin:/bin'},timeout:15000});
 assert.equal(await app.evaluate(({app})=>app.getPath('userData')),profile);
 await app.evaluate(({dialog})=>{
  globalThis.prompts=[];
  dialog.showMessageBox=async(...args)=>{
   const q=args.at(-1);globalThis.prompts.push(q.message);
   return {response:q.buttons.indexOf('Разрешить один раз')===1?1:0};
  };
 });
 await app.firstWindow();
 for(let i=0;i<100&&!w;i++){w=app.windows().find(p=>p.url().endsWith('/index.html'));if(!w)await new Promise(r=>setTimeout(r,100))}
 w.setDefaultTimeout(7500);w.on('pageerror',e=>console.log(e.message));
 const click=async name=>w.getByRole('button',{name,exact:true}).first().click();
 await w.locator('#surface020 aside').getByText('Project027',{exact:true}).first().click();
 await click('Открыть чат проекта');
 await w.locator('#plan026').selectOption('plan');await w.locator('#prompt').fill('Compare two synthetic files');await w.locator('#prompt').press('Enter');
 await click('Разобрать план');const box=w.locator('#steps026');
 await box.getByPlaceholder('Часть пути',{exact:false}).fill('.');await click('Найти в разрешённых папках');
 for(const f of ['one.md','two.txt'])await click('Выбрать / убрать · '+folder+'/'+f);
 await box.getByLabel('Тип шага').selectOption('documents');await click('Привязать выбранные файлы');
 await click('Сохранить план');await click('Утвердить план');await click('Выполнить шаг 1');
 if(noRoom){
  await box.getByText(/В окне модели нет места/).waitFor();
  assert.equal(posts.length,1);assert.equal(posts[0].max_tokens,8192);
  assert.equal(paths.at(-1),'/api/v1/models');
  assert.ok(!(await app.evaluate(()=>globalThis.prompts)).includes('Прочитать файл для исследования?'));
  console.log({root,paths,stepPosts:posts.length-1});
 }else{
 await click('Проверить ответ');await click('Принять результат');await click('Предпросмотр итога');
 const preview=await box.locator('pre.report026').textContent();
 assert.match(preview,/Alpha 027/);assert.match(preview,/Beta 027/);
 await box.getByLabel('Имя нового файла').fill('result.md');await click('Сохранить в проект');
 await box.getByText(/Сохранено в проекте/).waitFor();
 assert.equal(posts.length,2);assert.ok(posts.every(p=>p.model===model&&p.max_tokens===4096&&!p.tools.length));
 for(const marker of ['Alpha 027','Beta 027'])assert.ok(posts[1].messages.at(-1).content.includes(marker));
 const prompts=await app.evaluate(()=>globalThis.prompts);
 assert.equal(prompts.filter(s=>s==='Прочитать файл для исследования?').length,2);
 assert.ok(prompts.some(s=>s.includes('Создать итоговый документ')));
 await app.close();app=null;
 const db=new DatabaseSync(file,{readOnly:true}),out=fs.readFileSync(path.join(folder,'result.md'));
 assert.equal(out.toString(),preview);const hash=createHash('sha256').update(out).digest('hex');
 const saved=db.prepare("SELECT run,digest FROM plan_exports026 WHERE state='saved'").get();assert.equal(saved.digest,hash);
 const receipts=db.prepare("SELECT detail FROM events WHERE run=? AND type='v1:Receipt'").all(saved.run).map(r=>JSON.parse(r.detail));
 assert.ok(receipts.some(r=>r.outcome==='succeeded'&&r.detail.sha256===hash&&r.detail.path===path.join(folder,'result.md')));
 db.close();console.log(JSON.stringify({root,paths,prompts,hash,run:saved.run}));
 }
}catch(e){
 console.error(paths,await app?.evaluate(()=>globalThis.prompts).catch(()=>[]));
 if(w)console.error((await w.locator('body').innerText()).slice(-1400));throw e;
}finally{await app?.close();server.close()}
