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
const mcp=process.argv[3]==='--mcp',auto=process.argv[3]==='--auto';
const crash=process.argv[3]==='--crash';
let peer,tool=null,args={};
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
 if(crash&&posts.length===3)return; // simulate a lost response
 const content=crash?(posts.length===1?'1. First | one\n2. Second | two':'first accepted'):posts.length===1?JSON.stringify({schema:1,goal:'Compare',steps:[{id:'a',dependsOn:[],action:'Compare',expected:'Citations',tool,arguments:args,sources:[]}]}):posts.length===3?JSON.stringify({pass:true,reason:'checked',suggestion:''}):'Conflict [S1] «Alpha 027: 10» [S2] «Beta 027: 20»\nInvented [S9] «Absent»';
 send({model,choices:[{finish_reason:'stop',message:{role:'assistant',content}}]});
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let app,w;
try{
 const store=new Store(file);store.createProject(folder);
 store.addLocalConnection(folder,{model,origin:'http://127.0.0.1:'+server.address().port});store.createDialog(folder);
 for(const [name,text] of [['one.md','Alpha 027: 10'],['two.txt','Beta 027: 20']]){
  fs.writeFileSync(path.join(folder,name),text);store.addSource(folder,folder,name);
 }
 store.select(folder);
 if(mcp||auto){
  const {catalog}=await import('../desktop/catalog023.mjs');
  const c=catalog({store,personal:{connections:()=>[]}});
  if(mcp){
   peer=await (await import('./local024.mjs')).fixture();
   peer.pages[0].push({name:'lookup',inputSchema:{type:'object',properties:{text:{type:'string'},count:{type:'integer'}},required:['text','count'],additionalProperties:false}});
   const scan=await c.discover(peer.url,async()=>true,()=>true);
   tool=c.chooseMcp(scan.token,'lookup');args={text:'item027',count:3};
  }else{
   tool='text';args={text:'statistics027'};
   store.setPolicy(folder,{scope:'project',project:folder,resource:'',tool:'text_summarize',decision:'allow'});
  }
  c.set(folder,tool,true);
 }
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
   const q=args.at(-1);
   if(q.buttons[1]==='Все параметры…')return {response:1};
   globalThis.prompts.push(q.message);
   return {response:q.buttons.indexOf('Разрешить один раз')===1?1:0};
  };
 });
 await app.firstWindow();
 for(let i=0;i<100&&!w;i++){w=app.windows().find(p=>p.url().endsWith('/index.html'));if(!w)await new Promise(r=>setTimeout(r,100))}
 w.setDefaultTimeout(7500);w.on('pageerror',e=>console.log(e.message));
 const click=async name=>w.getByRole('button',{name,exact:true}).first().click();
 await w.locator('#surface020 aside').getByText('Project027',{exact:true}).first().click();
 await click('Открыть чат проекта');
 const jumped=await w.evaluate(()=>{
  const base={folder:'A',dialogId:'d',file:'',userPrompt026:true,status:'Завершено'};
  const source={...base,id:'brief',created:1,prompt:'Бюджет 12 300 ₽.'};
  const answer={...base,id:'now',created:2,prompt:'Напомни',result:'Бюджет: 12300; Стоимость: 98765',historyLimited:true};
  const wrap=document.createElement('section'),first=document.createElement('article'),title=document.createElement('h3'),current=document.createElement('article');
  first.dataset.runId=source.id;first.append(title);wrap.append(first,current);document.body.append(wrap);
  window.vardoFacts026.append(current,answer,[answer,source]);
  const [budget,cost]=current.querySelectorAll('details');budget.open=true;budget.querySelector('button').click();
  const result=[document.activeElement===title,cost.querySelectorAll('button').length,cost.querySelector('summary').textContent];wrap.remove();return result;
 });
 assert.deepEqual(jumped.slice(0,2),[true,0]);assert.match(jumped[2],/не подтверждено/);
 await w.locator('#plan026').selectOption('plan');await w.locator('#prompt').fill('Compare two synthetic files');await w.locator('#prompt').press('Enter');
 await click('Проверить и утвердить план');const box=w.locator('#steps026');
 if(crash){
  await click('Сохранить план');await click('Утвердить план');await click('Выполнить шаг 1');
  await click('Проверить результат');await click('Принять результат');await click('Выполнить шаг 2');
  for(let i=0;i<100&&posts.length<3;i++)await new Promise(r=>setTimeout(r,50));
  assert.equal(posts.length,3);
  const closed=app.waitForEvent('close');app.process().kill('SIGKILL');await closed;app=null;
  app=await _electron.launch({executablePath,args:['--user-data-dir='+profile],env:{HOME:root,TMPDIR:root,PATH:'/usr/bin:/bin'},timeout:15000});
  await app.firstWindow();w=null;
  for(let i=0;i<100&&!w;i++){w=app.windows().find(p=>p.url().endsWith('/index.html'));if(!w)await new Promise(r=>setTimeout(r,100))}
  w.setDefaultTimeout(7500);
  await w.locator('#surface020 aside').getByText('Project027',{exact:true}).first().click();await click('Открыть чат проекта');
  await click('Шаг прерван · открыть');
  const resumed=w.locator('#steps026');await resumed.getByText('Принято шагов · 1 из 2').waitFor();
  assert.match(await resumed.textContent(),/first accepted/);
  await click('Выполнить шаг 2');await resumed.getByText(/Повтор плана заблокирован/).waitFor();assert.equal(posts.length,3);
  console.log({root,crash:'interrupted',posts:posts.length});
 }else if(tool){
  const request=posts[0].messages.at(-1).content;
  assert.ok(request.includes(JSON.stringify(tool)));assert.ok(!peer||!request.includes(peer.url));
  assert.equal(await box.getByLabel('Тип шага').inputValue(),'tool:'+tool);
  await click('Сохранить план');await click('Утвердить план');
  if(mcp){
   await click('Выполнить шаг 1');await click('Проверить результат');await click('Принять результат');
   assert.deepEqual(peer.invocations,[{name:'lookup',arguments:args}]);
   assert.ok(posts[1].messages.at(-1).content.includes('lookup: item027'));
  }else{
   const details=app.waitForEvent('window',{timeout:6000});
   await click('Автовыполнение со статистикой…');
   const modal=await details;await modal.waitForURL(/review-details\.html$/);
   await modal.waitForFunction(()=>typeof document.querySelector('button')?.onclick==='function');
   assert.ok((await modal.locator('pre').innerText()).includes(args.text));
   await modal.getByRole('button',{name:'Вернуться к решению'}).click();
   await click('План выполнен');
   assert.ok(posts[1].messages.at(-1).content.includes('Символов:'));
  }
  await box.getByText('Все результаты приняты.').waitFor();
  const prompts=await app.evaluate(()=>globalThis.prompts);
  assert.equal(posts.length,auto?3:2);assert.equal(prompts.length,auto?1:2);
  await app.close();app=null;
  const db=new DatabaseSync(file,{readOnly:true});
  assert.deepEqual(db.prepare('SELECT item,outcome FROM calls023').all().map(row=>({...row})),[{item:tool,outcome:'completed'}]);
  db.close();console.log(JSON.stringify({paths,prompts,invocations:peer?.invocations}));
 }else{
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
 await click('Проверить результат');await click('Принять результат');
 await box.getByText('Все результаты приняты.').waitFor();
 assert.equal(await box.getByRole('button',{name:'Изменить план'}).count(),0);await click('Предпросмотр итога');
 const preview=await box.locator('pre.report026').textContent();
 assert.match(preview,/Conflict.*Alpha 027: 10.*Beta 027: 20/);assert.doesNotMatch(preview,/Invented|S9/);
 fs.writeFileSync(path.join(folder,'existing.md'),'untouched');
 await box.getByLabel('Имя нового файла').fill('existing.md');await click('Сохранить в проект');
 await box.getByText(/уже существует/).waitFor();assert.equal(fs.readFileSync(path.join(folder,'existing.md'),'utf8'),'untouched');
 await box.getByLabel('Имя нового файла').fill('result.md');await click('Сохранить в проект');
 await box.getByText(/Сохранено в проекте/).waitFor();
 assert.equal(posts.length,2);assert.ok(posts.every(p=>p.model===model&&p.max_tokens===4096&&!p.tools.length));
 for(const marker of ['Alpha 027','Beta 027'])assert.ok(posts[1].messages.at(-1).content.includes(marker));
 const prompts=await app.evaluate(()=>globalThis.prompts);
 assert.equal(prompts.filter(s=>s==='Прочитать файл для исследования?').length,2);
 assert.ok(prompts.some(s=>s.includes('Создать итоговый документ')));
 await click('Открыть запуск шага 1');
 const audit=await w.evaluate(async folder=>{
  const v=window.vardo,state=await v.state(),id=state.dialogRuns.find(r=>r.plan026).plan026.id;
  const view=()=>v.steps026({folder,id,op:'view'});
  const p=await view(),run=p.evidence[0].run;
  await v.revokeSource(folder,p.body.steps[0].sources[0].sourceId);
  const after=await v.state();
  return {goal:p.goalState,read:p.evidence[0].readOutcome,data:p.evidence[0].dataCheck,hidden:(await view()).hidden,rows:[after.runs,after.dialogRuns].map(list=>list.find(r=>r.id===run)?.result)};
 },folder);
 assert.deepEqual(audit,{goal:'accepted',read:'completed',data:'unchecked',hidden:true,rows:['','']});assert.equal(posts.length,2);
 await app.close();app=null;
 const db=new DatabaseSync(file,{readOnly:true}),out=fs.readFileSync(path.join(folder,'result.md'));
 assert.equal(out.toString(),preview);const hash=createHash('sha256').update(out).digest('hex');
 const saved=db.prepare("SELECT run,digest FROM plan_exports026 WHERE state='saved'").get();assert.equal(saved.digest,hash);
 const receipts=db.prepare("SELECT detail FROM events WHERE run=? AND type='v1:Receipt'").all(saved.run).map(r=>JSON.parse(r.detail));
 assert.ok(receipts.some(r=>r.outcome==='succeeded'&&r.detail.sha256===hash&&r.detail.path===path.join(folder,'result.md')));
 db.close();console.log(JSON.stringify({root,paths,prompts,hash,run:saved.run}));
 }
 }
}catch(e){
 console.error(paths,await app?.evaluate(()=>globalThis.prompts).catch(()=>[]));
 if(w)console.error((await w.locator('body').innerText()).slice(-1400));throw e;
}finally{await app?.close();server.close();peer?.close()}
