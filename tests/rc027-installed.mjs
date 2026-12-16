// Exercise the exact installed full bundle with disposable profiles only.
import {_electron} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {Store} from '../desktop/store.cjs';
import {verifyAdapter} from '../scripts/rc027.mjs';
const executablePath=process.argv[2],model=process.argv[3];
assert.ok(executablePath.startsWith('/private/tmp/'));
verifyAdapter(path.resolve(executablePath,'../../Resources/vardo-codex'));
const root=fs.mkdtempSync('/private/tmp/vardo-rc027-');
async function launch(name,check){
 const profile=path.join(root,name);fs.mkdirSync(profile);
 if(name==='migration'){
  const log=execFileSync(process.execPath,['tests/plan027-matrix.mjs'],{encoding:'utf8'});
  const source=log.match(/root: '(\/private\/tmp\/vardo-matrix-[a-zA-Z0-9]+)'/)[1];
  fs.copyFileSync(source+'/db',profile+'/vardo.sqlite',fs.constants.COPYFILE_EXCL);
 }
 if(name==='facts'){
  const store=new Store(profile+'/vardo.sqlite'),folder=root+'/Brief';fs.mkdirSync(folder);
  store.createProject(folder);store.setConnection(folder,'fixture');store.select(folder);
  const dialogId=store.dialogState(folder).activeDialogId;
  const run=prompt=>store.beginDialogRun(folder,{dialogId,model:'fixture',prompt,file:''});
  const brief=run('Бюджет 12 300 ₽.');store.update(brief,'Завершено','Принято');
  const answer=run('Напомни');store.update(answer,'Завершено','Бюджет: 12300; Стоимость: 98765');
  store.db.prepare('UPDATE runs SET created=created-1000 WHERE id=?').run(brief);
  store.db.exec('CREATE TABLE IF NOT EXISTS project_limited025(run TEXT PRIMARY KEY REFERENCES runs(id))');
  store.db.prepare('INSERT INTO project_limited025 VALUES(?)').run(answer);store.close();
 }
 const app=await _electron.launch({executablePath,args:['--user-data-dir='+profile],env:{HOME:profile,TMPDIR:profile,PATH:'/usr/bin:/bin'},timeout:20000});
 try{
  assert.deepEqual(await app.evaluate(({app})=>[app.getVersion(),app.getPath('userData'),process.execPath]),['0.2.7-rc.2',profile,executablePath]);
  await app.firstWindow();let w;
  for(let i=0;i<100&&!w;i++){w=app.windows().find(p=>p.url().endsWith('/index.html'));if(!w)await new Promise(r=>setTimeout(r,100))}
  w.setDefaultTimeout(10000);await w.locator('#surface020 aside').waitFor();await check(app,w);
  console.log(name,profile,'PASS');
 }finally{await app.close()}
}
await launch('clean',async(app,w)=>{
 const s=await w.evaluate(()=>window.vardo.state());assert.equal(s.core.version,'0.2.7-rc.2');assert.equal(s.runs.length,0);
 await app.evaluate(({dialog})=>{globalThis.prompts=[];dialog.showMessageBox=async(...args)=>{globalThis.prompts.push(args.at(-1).message);return {response:0}}});
 const opened=app.waitForEvent('window',{timeout:10000});await w.evaluate(()=>window.vardo.open020('models'));
 const prefs=await opened;prefs.setDefaultTimeout(12000);
 await prefs.getByRole('button',{name:'Войти через ChatGPT'}).click();await prefs.getByText('Вход отменён').waitFor();
 assert.ok((await app.evaluate(()=>globalThis.prompts)).includes('Войти через ChatGPT?'));
 if(!model)return;
 const req=q=>prefs.evaluate(q=>window.preferences.request('providers026',q),q);
 await prefs.locator('[data-provider=lm] [data-phase=connected]').waitFor();
 const row=s=>s.providers.find(p=>p.id==='lm').models.find(m=>m.id===model);
 const id='lm';assert.ok(row(await req({op:'state'}))?.loaded);
 await req({id,op:'model',model,enabled:true});assert.ok(row(await req({id,op:'default',model})).isDefault);
 assert.equal(row(await req({id,op:'test',model})).test.ok,1);
 await req({id,op:'toggle',enabled:false});await assert.rejects(req({id,op:'test',model}));
 assert.ok(row(await req({id,op:'toggle',enabled:true})).isDefault);console.log('LM synthetic probe',model);
});
await launch('migration',async(_,w)=>{
 await w.locator('#surface020 aside').getByText('A',{exact:true}).first().click();
 await w.getByRole('button',{name:'Открыть чат проекта',exact:true}).first().click();
 await w.locator('#work026').getByText('Шаг прерван · открыть').click();
 const state=await w.evaluate(()=>window.vardo.state());assert.equal(state.dialogRuns.length,3);
 assert.ok(state.policy.rules.some(r=>r.tool==='text_summarize'&&r.decision==='deny'));
 assert.equal(await w.locator('#prompt').inputValue(),'unsent');
 assert.match(await w.locator('#steps026').textContent(),/VARDO027/);
 const plan=await w.evaluate(s=>window.vardo.steps026({folder:s.folder,id:s.dialogRuns.find(r=>r.plan026).plan026.id,op:'view'}),state);
 assert.equal(plan.state,'interrupted');assert.equal(plan.pos,1);assert.deepEqual(plan.outputs,['VARDO027']);
});

await launch('facts',async(_,w)=>{
 await w.locator('#surface020 aside').getByText('Brief',{exact:true}).first().click();
 await w.getByRole('button',{name:'Открыть чат проекта',exact:true}).first().click();
 const details=w.locator('details.history025');
 const budget=details.filter({hasText:'12300'}),cost=details.filter({hasText:'98765'});
 await cost.locator('summary').waitFor();assert.match(await cost.innerText(),/не подтверждено/);
 assert.equal(await cost.locator('button').count(),0);
 await budget.locator('summary').click();await budget.getByRole('button',{name:'К сообщению'}).click();
 const brief=await w.evaluate(async()=> (await window.vardo.state()).dialogRuns.find(r=>r.prompt.includes('12 300')).id);
 assert.equal(await w.evaluate(()=>document.activeElement.closest('[data-run-id]')?.dataset.runId),brief);
});
