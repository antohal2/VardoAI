// Hidden source Electron, synthetic profile and closed fetch fixture only.
import {createHash} from 'node:crypto';
import {Store} from '../desktop/store.cjs';
import {createPersonal} from '../desktop/personal.mjs';
import {_electron} from 'playwright-core';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'workspace020-')));
let app;
try{
const file=path.join(dir,'vardo.sqlite'),store=new Store(file);
const [a,b]=['Дизайн приложения','Исследования'].map(x=>{const p=path.join(dir,x);fs.mkdirSync(p);store.createProject(p);store.setConnection(p,'Qwen');return p});
const id=store.dialogState(a).activeDialogId;
let selected026;
if(process.env.PLAN026){
 const text='NOT_FOR_SEARCH_108\nRESEARCH_026_SELECTED',name='monthly.md';
 fs.writeFileSync(path.join(a,name),text);
 store.addSource(a,a,name);
 store.setMode(a,'confirm');
 selected026={version:1,projectId:a,rootId:a,path:name,sourceId:store.project(a).sources.find(s=>s.file===name).id,
  identity:null,revision:createHash('sha256').update(text).digest('hex')};
}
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
let skill114;
if(process.env.PLAN026){
 const {catalog}=await import('../desktop/catalog023.mjs');
 const c=catalog({store,personal});
 skill114=c.install('skill','Тестовый навык','SKILL114');
 c.set(null,skill114,true);c.set(a,skill114,true);
}
store.close();
const shot=async(p,name)=>{if(process.env.SHOTS)await p.screenshot({path:path.join(process.env.SHOTS,name+'.png')})};
const base=process.env.SHOTS,qa=base+'/Quiet.app/Contents';
assert.equal((await import('node:child_process')).execFileSync('/usr/bin/plutil',['-extract','LSBackgroundOnly','raw',qa+'/Info.plist']).toString().trim(),'true');
app=await _electron.launch({executablePath:qa+'/MacOS/Electron',args:[path.resolve('tests/quiet021.cjs'),'--user-data-dir='+dir],env:{HOME:dir,PATH:'/usr/bin:/bin',TMPDIR:dir,QA_DIR:dir,QA_ROOT:process.env.ASAR||process.cwd()},timeout:12000});
 await app.firstWindow();await new Promise(r=>setTimeout(r,700));
 const win=app.windows().find(p=>p.url().endsWith('index.html'));
 win.setDefaultTimeout(5000);
 const side=win.locator('#surface020 aside');
 await side.getByLabel('Чаты · Дизайн приложения').click();
 await side.getByText(/^Q0/).first().click();
 await app.evaluate(()=>{
  const send=global.fetch;global.posts=0;global.requests025=0;
  global.fetch=(url,options)=>{global.requests025++;if(options.body)global.posts++;return send(url,options)};
 });
 const box=win.locator('#prompt');await box.fill('Текущий');await box.press('Enter');
 await win.locator('#runs .result-summary').getByText('Ответ: Текущий',{exact:true}).waitFor();
 assert(await app.evaluate(()=>global.posts===1&&global.qaMessages.length===17&&global.qaMessages[0].content==='Q2'&&!JSON.stringify(global.qaMessages).includes('foreign')));
 await win.locator('#runs .history025').waitFor();await shot(win,'project');
 await assert.rejects(win.evaluate(({folder,dialogId})=>window.vardo.send({folder,dialogId,model:'Qwen',file:'',prompt:'\u0001'.repeat(16000),attachmentText:'\u0001'.repeat(12000)}),{folder:a,dialogId:id}),/слишком большой/);
 assert.equal(await app.evaluate(()=>global.posts),1);
 await win.locator('#project021 button').first().click();await side.getByText('Личный 025',{exact:true}).first().click();
 const input=win.locator('#surface020 .entry textarea');await input.fill('Продолжение');await input.press('Enter');
 await win.locator('#surface020 .answer').getByText('Ответ: Продолжение',{exact:true}).waitFor();
 await win.locator('#surface020 .history025').waitFor();await shot(win,'personal');
 assert(await app.evaluate(()=>global.posts===2&&global.qaMessages.length===2&&global.qaMessages[0].role==='system'));
 const before=await app.evaluate(()=>global.requests025);
 await input.fill('界'.repeat(45000));await input.press('Enter');
 await win.locator('#surface020 .retry021').filter({hasText:'слишком большой'}).waitFor();
 assert.equal(await app.evaluate(()=>global.posts),2);assert.equal(await app.evaluate(()=>global.requests025),before);
 assert(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(w=>!w.isVisible())));
 await input.fill('**Сумма** и `код`');await input.press('Enter');
 await win.locator('#surface020 .answer .formatted025 strong').filter({hasText:'Сумма'}).waitFor();
 await shot(win,'formatted-personal');
 await side.getByText(/^Q0/).first().click();
 await box.waitFor();
 await app.evaluate(()=>{
  const send=global.fetch;
  global.fetch=async (url,options)=>{
   if(options?.body&&!global.release025)await new Promise(resolve=>{global.release025=resolve});
   return send(url,options);
  };
 });
 await box.fill('**Итог** и `код` <img src=x>');await box.press('Enter');
 await assert.doesNotReject(async()=>{
  for(let n=0;n<100;n++){
   if(await app.evaluate(()=>!!global.release025))return;
   await new Promise(resolve=>setTimeout(resolve,30));
  }
  throw Error('missing test request');
 });
 await win.locator('#conversation').evaluate(t=>{t.scrollTop=0});
 await app.evaluate(()=>global.release025());
 await win.locator('#runs .formatted025 strong').filter({hasText:'Итог'}).waitFor();
 assert.equal(await win.locator('#runs .formatted025 img').count(),0);
 const jump=win.getByRole('button',{name:'Новый ответ ↓',exact:true});await jump.waitFor();
 assert.equal(await win.locator('#conversation').evaluate(t=>t.scrollTop),0);
 await shot(win,'new-answer');await jump.click();
 await win.locator('.jump025').waitFor({state:'hidden'});
 await win.waitForFunction(()=>{const t=document.querySelector('#conversation');return t.scrollHeight-t.scrollTop-t.clientHeight<24});
 await shot(win,'formatted-project');
 // The response is already complete and the previous notification was consumed.
 await win.locator('#conversation').evaluate(t=>{t.scrollTop=0});
 await jump.waitFor({state:'visible'});
 await shot(win,'jump-after-scroll');await jump.click();
 await jump.waitFor({state:'hidden'});
 assert.equal(await app.evaluate(()=>global.posts),4);
 if(process.env.PLAN026){
  const plan=win.locator('#plan026');
  await plan.selectOption('plan');
  await box.fill('Проект за три дня');await box.press('Enter');
  await win.waitForFunction(()=>document.querySelector('#runs').textContent.includes('Составь только план'));
  assert(await app.evaluate(()=>global.posts===5&&global.qaMessages.at(-1).content.endsWith('Проект за три дня')));
  await shot(win,'planning');
  await assert.rejects(win.evaluate(({folder,dialogId})=>window.vardo.send({folder,dialogId,model:'Qwen',file:'danger.txt',prompt:'test',profile026:'plan',modelFamily:'builtin',mode:'result'}),{folder:a,dialogId:id}),/планирования/);
  assert.equal(await app.evaluate(()=>global.posts),5);
  const modal=win.locator('#steps026');
  const press=label=>modal.getByRole('button',{name:label,exact:true}).click();
  const openPlan=label=>win.locator('#runs').getByRole('button',{name:label,exact:true}).last().click();
  await win.locator('#work026').getByText('Проверить и утвердить план').click();
  await modal.getByLabel('Действие').first().fill('Определить цель проекта');
  await modal.getByLabel('Ожидаемый результат').first().fill('Одна измеримая цель');
  await press('Добавить шаг');
  await modal.getByLabel('Действие').last().fill('Составить график');
  await modal.getByLabel('Ожидаемый результат').last().fill('Таблица по дням');
  await press('Сохранить план');
  await press('Утвердить план');
  await modal.getByText('Выполнить шаг 1',{exact:true}).waitFor();
  await shot(win,'approved107');
  assert.equal(await app.evaluate(()=>global.posts),5);
  for(const n of [1,2]){
   await press('Выполнить шаг '+n);
   await win.locator('#work026').getByRole('button',{name:'Проверить результат',exact:true}).click();
   assert.equal(await app.evaluate(()=>global.posts),5+n);
   if(n===2)assert(await app.evaluate(()=>global.qaMessages.at(-1).content.includes('Одна измеримая цель')));
   await press('Принять результат');
  }
  await modal.getByText('Все результаты приняты.').waitFor();
  await shot(win,'done107');
  await press('Закрыть');
  console.log('PASS two explicit steps with review and no automatic send');
  await plan.selectOption('research');
  await assert.rejects(win.evaluate(({folder,dialogId})=>window.vardo.send({folder,dialogId,model:'Qwen',file:'',prompt:'test',profile026:'research',modelFamily:'builtin',mode:'result'}),{folder:a,dialogId:id}),/Прикрепите/);
  await win.locator('#composer').evaluate(host=>{
   const dataTransfer=new DataTransfer();
   dataTransfer.items.add(new File(['budget=12300'],'input.csv'));
   host.dispatchEvent(new DragEvent('drop',{dataTransfer}));
  });
  await win.locator('#composer .files023 button').waitFor();
  await box.fill('Какой бюджет?');await box.press('Enter');
  await win.waitForFunction(()=>document.querySelector('#runs').textContent.includes('Исследуй только'));
  assert(await app.evaluate(()=>global.posts===8&&global.qaMessages.at(-1).content.includes('budget=12300')));
  await shot(win,'research');
  const request={folder:a,dialogId:id,model:'Qwen',file:selected026.path,source:selected026,prompt:'Проверить отчёт',profile026:'research',modelFamily:'builtin',mode:'result'};
  await assert.rejects(win.evaluate(req=>window.vardo.send(req),request),/Выберите источник/);
  assert(await win.evaluate(async req=>{
   const api=window.vardo,s=await api.state();
   return (await api.draftUpdate(req.folder,req.dialogId,{revision:s.draft.revision,patch:{file:req.file,source:req.source,prompt:req.prompt}})).ok;
  },request));
  await app.evaluate(()=>{global.qaConsent=false});
  await assert.rejects(win.evaluate(req=>window.vardo.send(req),request),/отклонено/);
  assert.equal(await app.evaluate(()=>global.posts),8);
  assert.equal(await win.evaluate(async()=> (await window.vardo.state()).draft.prompt),request.prompt);
  await app.evaluate(()=>{global.qaConsent=true});
  await win.locator('#draftSourceBinding summary').waitFor();
  assert.equal(await plan.inputValue(),'research');
  await win.locator('#send').click();

  await win.waitForFunction(()=>document.querySelector('#runs').textContent.includes('RESEARCH_026_SELECTED'));
  assert(await app.evaluate(()=>global.posts===9&&global.qaMessages.at(-1).content.includes('RESEARCH_026_SELECTED')));
  assert.deepEqual(fs.readdirSync(a),['monthly.md']);
  assert(await win.locator('#composer .model023').evaluate(s=>s.clientWidth>110));
  await shot(win,'research-project');
  console.log('PASS project source, denied then allowed, no output file');
  await openPlan('План выполнен');
  await press('Изменить план');
  await app.evaluate(()=>{
   const fetch=global.fetch;
   const samples=['Подготовить **кликабельный прототип** и проверить три основных сценария.', '1. Согласовать сценарии.\n2. Собрать прототип.\n3. Провести проверку и исправить замечания.'];
   global.fetch=async(url,options)=>{
    const response=await fetch(url,options);
    if(!url.endsWith('/chat/completions')||!samples.length)return response;
    const value=await response.json();
    value.choices[0].message.content=samples.shift();
    return Response.json(value);
   };
  });
  const kinds=modal.getByLabel('Тип шага',{exact:true});
  await kinds.first().selectOption('search');
  await modal.getByLabel('Строка поиска').first().fill('RESEARCH_026');
  await kinds.last().selectOption('read');
  await press('Сохранить план');
  await press('Утвердить план');
  await modal.getByText('Выполнить шаг 1',{exact:true}).waitFor();
  await shot(win,'approved108');
  assert.equal(await app.evaluate(()=>global.posts),9);
  await app.evaluate(()=>{global.qaConsent=false});
  await press('Выполнить шаг 1');
  await modal.getByRole('alert').filter({hasText:'отклонено'}).waitFor();
  assert.equal(await app.evaluate(()=>global.posts),9);
  await app.evaluate(()=>{global.qaConsent=true});
  await press('Выполнить шаг 1');
  await win.locator('#work026').getByRole('button',{name:'Проверить результат',exact:true}).click();
  assert(await app.evaluate(()=>global.posts===10&&global.qaMessages.at(-1).content.includes('RESEARCH_026_SELECTED')&&!JSON.stringify(global.qaMessages).includes('NOT_FOR_SEARCH_108')));
  await press('Принять результат');
  await press('Выполнить шаг 2');
  await win.locator('#work026').getByRole('button',{name:'Проверить результат',exact:true}).click();
  assert(await app.evaluate(()=>global.posts===11&&global.qaMessages.at(-1).content.includes('NOT_FOR_SEARCH_108')));
  await press('Принять результат');
  await modal.getByText('Все результаты приняты.').waitFor();
  await press('Закрыть');
  assert.deepEqual(fs.readdirSync(a),['monthly.md']);
  console.log('PASS denied file step, filtered search, full read, manual review');
  await openPlan('План выполнен');
  await press('Предпросмотр итога');
  const outputName=modal.getByLabel('Имя нового файла');
  await modal.locator('.formatted025 strong').waitFor();
  await press('Показать Markdown');
  const expected=await modal.locator('pre.report026').textContent();
  assert(expected.includes('**кликабельный прототип**')&&!expected.includes('RESEARCH_026_SELECTED'));
  await press('Показать документ');
  const output=path.join(a,'Итог.md');
  await outputName.fill('Итог.md');
  await shot(win,'report109');
  await app.evaluate(()=>{global.qaConsent=false});
  await press('Сохранить в проект');
  await modal.getByRole('alert').filter({hasText:'отклонено'}).waitFor();
  assert(!fs.existsSync(output));
  await app.evaluate(()=>{global.qaConsent=true});
  await outputName.fill('monthly.md');
  await press('Сохранить в проект');
  await modal.getByRole('alert').filter({hasText:'уже существует'}).waitFor();
  assert.equal(fs.readFileSync(path.join(a,'monthly.md'),'utf8'),'NOT_FOR_SEARCH_108\nRESEARCH_026_SELECTED');
  await outputName.fill('Итог.md');
  await press('Сохранить в проект');
  await modal.getByText('Сохранено в проекте · Итог.md').waitFor();
  assert.equal(fs.readFileSync(output,'utf8'),expected);
  assert.equal(await app.evaluate(()=>global.posts),11);
  await press('Закрыть');
  console.log('PASS report preview, deny, no overwrite, exact content without model call');
  await openPlan('План выполнен');
  await press('Изменить план');
  await modal.getByLabel('Тип шага').first().selectOption('text');
  await modal.getByLabel('Тип шага').last().selectOption('tool:'+skill114);
  await press('Сохранить план');
  await press('Утвердить план');
  await app.evaluate(()=>{
   const fetch=global.fetch;
   global.fetch=async(url,opt)=>{
    const response=await fetch(url,opt);
    if(!opt?.body||!JSON.parse(opt.body).messages?.at(-1)?.content.startsWith('Проверь, выполняет'))return response;
    const data=await response.json();
    data.choices[0].message.content=JSON.stringify({pass:true,reason:'Проверено',suggestion:''});
    return Response.json(data);
   };
  });
  await press('Автовыполнение…');
  await press('Запустить автоматически');
  const work=win.locator('#work026');
  await work.getByText('Работа · 2 из 2').waitFor();
  assert.equal(await app.evaluate(()=>global.posts),13);
  await shot(win,'work114');
  await work.getByText('Перейти к шагу').click();
  await press('Выполнить шаг 2');
  await win.locator('#work026').getByRole('button',{name:'Проверить результат',exact:true}).click();
  assert(await app.evaluate(()=>global.posts===14&&global.qaMessages.at(-1).content.includes('SKILL114')));
  await press('Принять результат');
  await press('Закрыть');
  await work.waitFor({state:'hidden'});
  console.log('PASS work strip, automatic review, manual skill boundary');
  // Simulate late layout of a multi-screen reply, without touching saved messages.
  await win.locator('#runs article .result-summary').last().evaluate(body=>{
   body.style.minHeight='250vh';
   body.scrollIntoView({block:'start'});
   document.querySelector('#conversation').scrollTop+=120;
  });
  await jump.waitFor({state:'visible'});
  assert(await jump.evaluate(b=>{
   const r=b.getBoundingClientRect();
   return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===b;
  }));
  await jump.click();
  await win.waitForFunction(()=>{const t=document.querySelector('#conversation');return t.scrollHeight-t.scrollTop-t.clientHeight<24});
  await jump.waitFor({state:'hidden'});
  console.log('PASS long reply jump with clipped start and end');
  await win.locator('#source021').click();
  await win.getByText('Из файлов проекта…',{exact:true}).click();
  await win.waitForFunction(()=>document.querySelector('#mainCard').dataset.shellView!=='chat');
  console.log('PASS research project picker');
  console.log('PASS research drop and missing attachment');
  console.log('PASS project plan and rejected file');
 }
 else console.log('PASS both chats, pair cap, isolation, oversized blocked, Markdown, retained scroll and jump; four explicit POSTs');
}finally{
 await app?.close();
 fs.rmSync(dir,{recursive:true,force:true});
}
