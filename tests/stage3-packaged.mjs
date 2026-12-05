#!/usr/bin/env node
/** Parent-owned GUI runner; NEVER import to auto-launch. No build/install/sign.
 * node tests/stage3-packaged.mjs --help
 * Offline validation: node --test tests/stage3-packaged-selftest.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {
  Blocked,sha,safePath,parseArgs,contractFrom,packageIdentity,fixtureServer,launch,stop,restart,
  state,observer,arm,settled,until,home,taskUI,named,navigate,section,closeSettings,
  save,database,receipts,verifyArtifactRows,assertJournalPreserved,noEffects,discover,check,delay,
} from './stage3-packaged-common.mjs';

export const HELP = `Stage3 packaged acceptance — run ONE lane at a time; parent owns GUI.
  node tests/stage3-packaged.mjs --lane LANE --app /absolute/VardoAI.app --out /absolute/NEW-DIRECTORY
Lanes:
  t01-quick       clean 6-step wizard, actual queue setting round-trip, mid-AI restart,
                  theme in both windows + restart, no repeated native prompts
  t01-extended    same with all 8 steps, explicit deferrals for optional settings
  t01-failures    Core IPC failure/recovery and selected local AI transport failure
  t02-wait        UI project/source/connection/confirm-mode/dialog; S02 draft -> S05 Task -> one
                  Start/checkpoint, double click, exact waiting checkpoint + restart
  t02-deny        t02-wait plus visible exact review, synthetic native denial,
                  durable denial/no success receipt, second restart/no replay
  t02-live        same UI path; REAL opted-in loopback LM, native read/write consent,
                  terminal Run + captured wire + disk/receipt identity + restart
  t11            clean onboarding, UI theme changes/restart, main+panel geometry,
                  light/dark color + command palette, Tab/Shift-Tab, Unicode input, PNGs
Live ONLY:
  --lane t02-live --allow-live --live-origin http://127.0.0.1:1234 --live-model EXACT_MODEL
Optional:
  --timeout 120000  (live terminal wait; max 900000)
  --contract /absolute/names.json  accessible-name aliases for shell integration:
    {"home":["Главная"],"chat":["Диалог"],"tasks":["Задачи"],
     "draftTask":["Создать задачу из сообщения"],"settings":["Настройки"],
     "closeSettings":["Закрыть"],"panel":["Быстрая панель"],"projects":["Проекты"]}
Safety: explicit unchanged signed package, absent fresh evidence directory OUTSIDE
checkout; profile/HOME/cwd/tmp/fixtures all beneath it. Never pass an existing
profile. Protected QA/user roots are refused. No subscription, Keychain, Login
Item, account, permission, OS appearance or package changes. Before main executes,
harness safety guards block these routes and non-opted-in fetch origins. Native
picker/answers/failure injection are SYNTHETIC and logged. Default HTTP receiver
serves catalogue ONLY; it never simulates inference. No provider POST is allowed
by t01/t11 and t02-wait/deny must park before one. t02-live may only contact its
explicit numeric loopback origin. No model auto-load or provider fallback.
Evidence: manifest.json/checks.json, per-stage read-only SQLite exports and actual
Core state, observer/wire JSON, DOM accessible-name discovery, PNGs, file hashes.
Exit 0 = all requested implemented checks passed; 1 = FAIL; 2 = BLOCKED/UNKNOWN.
PASS checks are scoped, not whole T01/T02/T11/MVP acceptance. OS keyboard consent,
real tray/shortcut, visual-reference matching and cross-adapter remain NOT_RUN.
Nothing runs on --help or import. Do not execute alongside another GUI owner.
`;

async function screenshot(ctx,label,page=ctx.main) {
  const png=await page.screenshot({path:path.join(ctx.root,label+'.png'),fullPage:true});
  return {file:label+'.png',sha256:sha(png),pixels:{width:png.readUInt32BE(16),height:png.readUInt32BE(20)}};
}
async function heading(page,text) {
  await home(page).getByRole('heading',{name:text,exact:true}).waitFor({state:'visible'});
}
async function advance(ctx,mode='normal') {
  const scope=home(ctx.main);
  const loc=mode==='later'?scope.getByRole('button',{name:'Позже',exact:true}):scope.getByRole('button',{name:/^(Продолжить|Продолжить без AI|Ограниченный просмотр)$/});
  await loc.click();
}
async function ensureWizard(ctx) {
  if(await home(ctx.main).getByRole('heading',{name:'Приветствие',exact:true}).isVisible())return;
  if(!await home(ctx.main).isVisible())await navigate(ctx,'home');
  if(await home(ctx.main).getByRole('button',{name:'Настроить VardoAI',exact:true}).isVisible())await home(ctx.main).getByRole('button',{name:'Настроить VardoAI',exact:true}).click();
  await heading(ctx.main,'Приветствие');
}
async function finishWizard(ctx,{theme='dark',expanded=false}={}) {
  await ensureWizard(ctx);
  await home(ctx.main).getByRole('button',{name:expanded?'Расширенный · 8 шагов':'Быстрый · 6 шагов',exact:true}).click();
  const steps=expanded?['Приветствие','Core','AI','Безопасность','Память и знания','Расширения','Персонализация','Итог']:['Приветствие','Core','AI','Безопасность','Персонализация','Итог'];
  for(const name of steps){
    await heading(ctx.main,name);
    if(name==='Персонализация')await home(ctx.main).getByRole('combobox',{name:'Тема приложения',exact:true}).selectOption(theme);
    if(name==='Итог')await home(ctx.main).getByRole('button',{name:'Открыть VardoAI',exact:true}).click();
    else await advance(ctx,['AI','Безопасность','Память и знания','Расширения'].includes(name)?'later':'normal');
  }
  await heading(ctx.main,'Главная');
}
async function assertTheme(ctx,theme,label) {
  await until(async()=>{
    const [main,panel]=await Promise.all([state(ctx.main),state(ctx.panel)]);
    return main.appearance?.theme===theme&&panel.appearance?.theme===theme;
  },'Core theme '+theme+' in both windows');
  const native=await ctx.app.evaluate(({nativeTheme,app})=>({theme:nativeTheme.themeSource,dark:nativeTheme.shouldUseDarkColors,profile:app.getPath('userData'),packaged:app.isPackaged}));
  assert.equal(native.theme,theme);assert.equal(native.profile,ctx.profile);assert.equal(native.packaged,true);
  const facts=[];
  for(const [which,page] of [['main',ctx.main],['panel',ctx.panel]]) {
    await page.emulateMedia({colorScheme:null});
    const fact=await page.evaluate(()=>({dark:matchMedia('(prefers-color-scheme: dark)').matches,
      bodyBackground:getComputedStyle(document.body).backgroundColor,bodyText:getComputedStyle(document.body).color,
      rootTheme:document.documentElement.getAttribute('data-theme'),homeTheme:document.querySelector('.stage3-home')?.getAttribute('data-effective-theme')}));
    assert.equal(fact.dark,theme==='system'?native.dark:theme==='dark');
    const s=await state(page);assert.equal(s.appearance.theme,theme);
    if(theme!=='system')assert.equal(s.appearance.effectiveTheme,theme);
    facts.push({which,...fact});
  }
  await fs.writeFile(path.join(ctx.root,label+'.json'),JSON.stringify({native,facts},null,2));return {native,facts};
}
async function t01(ctx,expanded) {
  await check(ctx,'clean-first-launch',async()=>{
    await heading(ctx.main,'Приветствие');const s=await state(ctx.main);
    assert.deepEqual(s.projects,[]);assert.deepEqual(s.runs,[]);assert.equal(s.folder,null);
    assert.equal(database(ctx.profile).tables.project_tasks?.length??0,0);
    noEffects(await observer(ctx));assert.equal((await observer(ctx)).native.length,0);
    await screenshot(ctx,'first-launch');return {profile:ctx.profile,empty:true};
  });
  await home(ctx.main).getByRole('button',{name:expanded?'Расширенный · 8 шагов':'Быстрый · 6 шагов',exact:true}).click();
  await advance(ctx);await heading(ctx.main,'Core');
  await check(ctx,'actual-settings-roundtrip',async()=>{
    await home(ctx.main).getByRole('button',{name:'Диагностика и восстановление…',exact:true}).click();
    const q=await section(ctx,'Очередь поручений');
    await q.getByLabel('Параллельные поручения (1–16)',{exact:true}).fill('3');
    await q.getByRole('button',{name:'Сохранить лимит',exact:true}).click();
    await until(async()=>(await state(ctx.main)).queue?.limit===3,'actual Core queue setting');
    await closeSettings(ctx);await heading(ctx.main,'Core');
    await home(ctx.main).getByRole('button',{name:'Диагностика и восстановление…',exact:true}).click();
    const again=await section(ctx,'Очередь поручений');assert.equal(await again.getByLabel('Параллельные поручения (1–16)',{exact:true}).inputValue(),'3');
    await closeSettings(ctx);await heading(ctx.main,'Core');
    assert.equal((await observer(ctx)).native.length,0);noEffects(await observer(ctx));
    await save(ctx,'settings-roundtrip');return {setting:'parallelLimit',readBack:3,wizardStep:'Core'};
  });
  await advance(ctx);await heading(ctx.main,'AI');
  await check(ctx,'mid-wizard-restart-no-repeat',async()=>{
    const before=await ctx.main.evaluate(()=>JSON.parse(localStorage.getItem('vardo.stage3.home.v1')));
    assert.equal(before.wizard.step,3);assert.equal(before.wizard.completed,false);
    await restart(ctx,'mid-wizard');await heading(ctx.main,'AI');
    const after=await ctx.main.evaluate(()=>JSON.parse(localStorage.getItem('vardo.stage3.home.v1')));
    assert.deepEqual(after.wizard,before.wizard);assert.equal((await state(ctx.main)).queue.limit,3);
    const obs=await observer(ctx);assert.equal(obs.native.length,0);noEffects(obs);
    return {step:3,restarted:true,repeatedNativePrompts:0};
  });
  await check(ctx,'remaining-wizard-and-theme',async()=>{
    for(const name of expanded?['AI','Безопасность','Память и знания','Расширения']:['AI','Безопасность']){
      await heading(ctx.main,name);await screenshot(ctx,'wizard-'+name.replaceAll(' ','-'));await advance(ctx,'later');
    }
    await heading(ctx.main,'Персонализация');await home(ctx.main).getByRole('combobox',{name:'Тема приложения',exact:true}).selectOption('dark');
    await advance(ctx);await heading(ctx.main,'Итог');
    const summary=await home(ctx.main).innerText();assert.match(summary,/Позже/);assert.match(summary,/права|доступы/i);
    await screenshot(ctx,'wizard-summary');await home(ctx.main).getByRole('button',{name:'Открыть VardoAI',exact:true}).click();
    await heading(ctx.main,'Главная');await assertTheme(ctx,'dark','theme-both-windows');
    noEffects(await observer(ctx));assert.equal((await observer(ctx)).native.length,0);
    return {steps:expanded?8:6,theme:'dark',inference:false};
  });
  await check(ctx,'completed-restart-no-prompt',async()=>{
    await restart(ctx,'completed-wizard');await heading(ctx.main,'Главная');
    assert.equal(await home(ctx.main).getByRole('heading',{name:'Приветствие',exact:true}).isVisible(),false);
    await assertTheme(ctx,'dark','theme-after-restart');
    const obs=await observer(ctx);noEffects(obs);assert.equal(obs.native.length,0);
    assert.equal((await state(ctx.main)).queue.limit,3);await screenshot(ctx,'home-after-restart');
    return {wizardRepeated:false,nativePrompts:0,runs:(await state(ctx.main)).runs.length};
  });
}
async function selectProject(ctx) {
  if(await home(ctx.main).getByRole('button',{name:'Закрыть настройку',exact:true}).isVisible())await home(ctx.main).getByRole('button',{name:'Закрыть настройку',exact:true}).click();
  const projectSettings=await section(ctx,'Проекты и контекст');
  await ctx.app.evaluate((_,p)=>{globalThis.__stage3.picker=p},ctx.project);
  await projectSettings.getByRole('button',{name:'Выбрать / создать проект…',exact:true}).click();
  await until(async()=>(await state(ctx.main)).folder===ctx.project,'UI-created project');
  await closeSettings(ctx);
}
async function configureConnection(ctx) {
  const route=ctx.route,settings=await section(ctx,'Модель и подключения');
  await settings.getByLabel('Точная модель',{exact:true}).fill(route.model);
  await settings.getByLabel('Локальный origin',{exact:true}).fill(route.origin);
  await arm(ctx,{kind:'connection',need:[ctx.project,route.origin,route.model]});
  await settings.getByRole('button',{name:'Подтвердить новое соединение…',exact:true}).click();
  const row=await settled(ctx,async()=>{
    const s=await state(ctx.main);return s.dialogState?.connections?.find(c=>c.origin===route.origin&&c.model===route.model);
  },'UI local route confirmation');
  await closeSettings(ctx);return row;
}
async function configureTaskFixture(ctx) {
  await check(ctx,'ui-project-source-connection-dialog',async()=>{
    await selectProject(ctx);
    const sources=await section(ctx,'Папки и источники контекста');
    await sources.getByRole('combobox',{name:'Папка источника',exact:true}).selectOption(ctx.project);
    await sources.getByLabel('Относительный путь',{exact:true}).fill('source.txt');
    await sources.getByRole('button',{name:'Добавить источник',exact:true}).click();
    const source=await until(async()=>(await state(ctx.main)).project?.sources.find(s=>s.file==='source.txt'&&s.enabled),'UI source addition');
    await closeSettings(ctx);ctx.source=source;ctx.connection=await configureConnection(ctx);
    const policy=await section(ctx,'Права и самостоятельность');
    await policy.getByRole('combobox',{name:'Режим',exact:true}).selectOption('confirm');
    await arm(ctx,{kind:'policy',need:['Режим: confirm']});
    await policy.getByRole('button',{name:'Сохранить режим…',exact:true}).click();
    await settled(ctx,async()=>(await state(ctx.main)).policy?.mode==='confirm','visible UI exact confirm-mode readback');
    await closeSettings(ctx);
    await navigate(ctx,'chat');
    await ctx.main.getByRole('button',{name:'Новый диалог',exact:true}).click();
    const s=await until(async()=>{const s=await state(ctx.main);return s.dialogState?.activeDialogId&&s},'UI-created dialog');
    const dialog=s.dialogState.dialogs.find(d=>d.id===s.dialogState.activeDialogId);
    assert.equal(dialog.connectionId,ctx.connection.connectionId);assert.equal(s.runs.length,0);
    assert.equal(s.project.sources.length,1);assert.equal(s.project.roots.filter(r=>r.enabled).length,1);
    noEffects(await observer(ctx));await save(ctx,'configured');
    return {project:ctx.project,sourceId:source.id,connectionId:ctx.connection.connectionId,dialogId:dialog.id,syntheticPickerAndTrust:true};
  });
}
async function taskSelected(ctx) {
  await navigate(ctx,'tasks');await taskUI(ctx.main).waitFor({state:'visible'});
  const title=taskUI(ctx.main).getByRole('button',{name:ctx.taskTitle,exact:true});
  if(await title.count()===1)await title.click();
  await taskUI(ctx.main).getByRole('complementary',{name:'Инспектор задачи',exact:true}).getByRole('heading',{name:ctx.taskTitle,exact:true}).waitFor({state:'visible'});
}
async function t02(ctx,lane) {
  await configureTaskFixture(ctx);
  const draft='Подготовь краткое резюме только выбранного source.txt. Укажи цвет и источник.\nS02 → S05: e\u0301 🧪';
  ctx.taskTitle='Stage3 synthetic task';
  await check(ctx,'s02-draft-to-unsaved-s05',async()=>{
    const before=database(ctx.profile);ctx.policyBefore=before.tables.tool_policies;
    await ctx.main.getByRole('combobox',{name:'Источник нового поручения',exact:true}).fill('source.txt');
    const prompt=ctx.main.getByRole('textbox',{name:'Что сделать?',exact:true}).filter({visible:true});
    await prompt.fill(draft);await until(async()=>(await state(ctx.main)).draft?.prompt===draft,'shared draft sync');
    await navigate(ctx,'draftTask');await taskUI(ctx.main).getByRole('heading',{name:'Новая задача',exact:true}).waitFor();
    assert.equal(await taskUI(ctx.main).getByLabel('Поручение агенту',{exact:true}).inputValue(),draft);
    const after=database(ctx.profile);assert.equal(after.tables.project_tasks.length,0);assert.equal(after.tables.task_attempts.length,0);
    assert.deepEqual(after.tables.runs,before.tables.runs);assert.deepEqual(after.tables.tool_policies,before.tables.tool_policies);
    assert.equal((await state(ctx.main)).draft.prompt,draft);noEffects(await observer(ctx));
    await screenshot(ctx,'draft-unsaved-task');return {unsaved:true,originalDraftPreserved:true,runs:0};
  });
  await check(ctx,'save-task-metadata-only',async()=>{
    const ui=taskUI(ctx.main);await ui.getByLabel('Название',{exact:true}).fill(ctx.taskTitle);
    await ui.getByRole('combobox',{name:'Приоритет',exact:true}).selectOption('high');
    await ui.getByRole('combobox',{name:'Получатель задачи · подключение',exact:true}).selectOption(ctx.connection.connectionId);
    await ui.getByRole('checkbox',{name:'source.txt',exact:true}).check();
    await ui.getByRole('button',{name:'Создать задачу',exact:true}).click();
    ctx.task=await until(async()=>(await state(ctx.main)).tasks?.find(t=>t.title===ctx.taskTitle),'saved Task readback');
    assert.equal(ctx.task.prompt,draft);assert.deepEqual(ctx.task.sourceIds,[ctx.source.id]);assert.equal(ctx.task.connectionId,ctx.connection.connectionId);
    assert.equal(ctx.task.attempts.length,0);assert.equal(ctx.task.priority,'high');
    const db=database(ctx.profile);assert.equal(db.tables.project_tasks.length,1);assert.equal(db.tables.runs.length,0);
    assert.deepEqual(db.tables.tool_policies,ctx.policyBefore);noEffects(await observer(ctx));
    for(const name of ['Канбан','Календарь','Таблица']){await ui.getByRole('button',{name,exact:true}).click();await screenshot(ctx,'tasks-'+name);}
    await save(ctx,'task-created');return {taskId:ctx.task.id,starts:0,metadataOnly:true};
  });
  let checkpoint;
  await check(ctx,'ui-double-start-actual-waiting',async()=>{
    await taskSelected(ctx);
    const start=taskUI(ctx.main).getByRole('button',{name:'Запустить',exact:true});
    await start.dblclick();
    ctx.task=await settled(ctx,async()=>{
      const task=(await state(ctx.main)).tasks.find(t=>t.id===ctx.task.id);
      if(task?.attempts.some(a=>['Ошибка','Нужна проверка результата'].includes(a.status)))throw new Blocked('Task did not reach actual input checkpoint: '+JSON.stringify(task.attempts));
      return task?.attempts[0]?.checkpoint?.state==='waiting_approval'&&task;
    },'actual B040 Task input checkpoint');
    assert.equal(ctx.task.attempts.length,1);const attempt=ctx.task.attempts[0];checkpoint=attempt.checkpoint;ctx.runId=attempt.runId;
    assert.equal(attempt.status,'Ожидает подтверждения');assert.equal(checkpoint.preview.tool,'files_read');
    assert.equal(checkpoint.taskId,ctx.task.id);assert.equal(checkpoint.runId,attempt.runId);assert.equal(checkpoint.projectId,ctx.project);
    assert.equal(attempt.previousRunId,null);assert.equal(attempt.snapshot.route.origin,ctx.route.origin);
    const db=database(ctx.profile);assert.equal(db.tables.task_attempts.length,1);assert.equal(db.tables.runs.length,1);
    assert.equal(db.tables.run_dialog_bindings.length,0,'Task must not become interactive dialog Run');
    assert.equal(db.tables.schedules.length,0,'Manual Task must not create a schedule');
    const receiptEvents=receipts(db,attempt.runId);assert.equal(receiptEvents.filter(e=>e.value.kind==='Receipt'&&e.value.outcome==='succeeded').length,0);
    noEffects(await observer(ctx));await screenshot(ctx,'task-waiting');await save(ctx,'waiting');
    return {runId:attempt.runId,checkpointId:checkpoint.id,digest:checkpoint.digest,uiDuplicateGestureAttempts:1,scope:'UI double-click and durable attempt count; no injected IPC replay'};
  });
  await check(ctx,'waiting-restart-idempotency',async()=>{
    const before=database(ctx.profile),row=before.tables.task_checkpoints.find(c=>c.id===checkpoint.id);
    await restart(ctx,'task-waiting');await taskSelected(ctx);
    const task=(await state(ctx.main)).tasks.find(t=>t.id===ctx.task.id),a=task.attempts[0];
    assert.equal(task.attempts.length,1);assert.equal(a.runId,ctx.runId);assert.equal(a.checkpoint.id,checkpoint.id);assert.equal(a.checkpoint.digest,checkpoint.digest);
    assert.equal(a.checkpoint.state,'waiting_approval');
    const after=database(ctx.profile);assert.deepEqual(after.tables.task_attempts,before.tables.task_attempts);assertJournalPreserved(before,after);
    const restored=after.tables.task_checkpoints.find(c=>c.id===row.id);assert.equal(restored.payload,row.payload);assert.equal(restored.digest,row.digest);
    assert.equal(after.tables.runs.length,before.tables.runs.length);assert.equal((await observer(ctx)).native.length,0);noEffects(await observer(ctx));
    return {sameRun:true,sameCheckpointBytes:true,noReplay:true};
  });
  if(lane==='t02-wait') {
    ctx.limitations.push({id:'explicit-denial',status:'NOT_RUN',reason:'Choose t02-deny'});
    ctx.limitations.push({id:'live-completion-receipts',status:'NOT_RUN',reason:'No inference was requested; choose explicit t02-live opt-in'});return;
  }
  if(lane==='t02-deny') {
    await check(ctx,'visible-review-native-synthetic-denial',async()=>{
      await arm(ctx,{kind:'task',need:[checkpoint.id,checkpoint.digest,ctx.runId],allow:false});
      await taskUI(ctx.main).getByRole('button',{name:'Проверить точное действие…',exact:true}).click();
      const result=await settled(ctx,async()=>{
        const t=(await state(ctx.main)).tasks.find(t=>t.id===ctx.task.id);return t?.attempts[0]?.checkpoint?.state==='denied'&&t;
      },'actual durable Task denial');
      assert.equal(result.attempts[0].status,'Отклонено');
      const db=database(ctx.profile),events=receipts(db,ctx.runId);
      const denied=events.find(e=>e.type==='background:denied');assert.ok(denied);assert.equal(denied.value.id,checkpoint.id);assert.equal(denied.value.digest,checkpoint.digest);
      assert.equal(events.filter(e=>e.value.kind==='Receipt'&&e.value.outcome==='succeeded').length,0,'Denial is not a successful tool receipt');
      assert.deepEqual(db.tables.tool_policies,ctx.policyBefore);noEffects(await observer(ctx));
      assert.equal((await fs.readdir(ctx.project)).filter(f=>f.endsWith('.md')).length,0);
      await screenshot(ctx,'task-denied');await save(ctx,'denied');
      return {outcome:'denied',nativeAnswer:'synthetic',receipt:'no successful execution receipt expected; durable background:denied checked'};
    });
  } else {
    await check(ctx,'real-loopback-model-through-exact-reviews',async()=>{
      let task=(await state(ctx.main)).tasks.find(t=>t.id===ctx.task.id);
      for(let review=0;review<3;review++) {
        const attempt=task.attempts[0];if(attempt.status==='Завершено')break;
        const cp=attempt.checkpoint;assert.equal(cp.state,'waiting_approval');
        assert.ok(['files_read','files_create_markdown'].includes(cp.preview.tool));
        assert.equal(cp.preview.tool==='files_read'?cp.preview.resource:path.dirname(cp.preview.resource),cp.preview.tool==='files_read'?path.join(ctx.project,'source.txt'):ctx.project);
        if(cp.preview.tool==='files_read')assert.deepEqual(cp.preview.sources.map(s=>({sourceId:s.sourceId,rootId:s.rootId,path:s.path})),[{sourceId:ctx.source.id,rootId:ctx.project,path:'source.txt'}]);
        await arm(ctx,{kind:'task',need:[cp.id,cp.digest,ctx.runId,ctx.project,ctx.route.origin,ctx.route.model],allow:true,
          expected:{id:cp.id,digest:cp.digest,runId:ctx.runId,taskId:ctx.task.id,projectId:ctx.project,recipient:{connectionId:ctx.connection.connectionId,...ctx.route},preview:cp.preview}});
        await taskUI(ctx.main).getByRole('button',{name:'Проверить точное действие…',exact:true}).click();
        task=await settled(ctx,async()=>{
          const t=(await state(ctx.main)).tasks.find(t=>t.id===ctx.task.id),a=t.attempts[0];
          if(['Ошибка','Отклонено','Остановлено','Нужна проверка результата'].includes(a.status))throw new Blocked('Live provider/action did not complete: '+JSON.stringify(a));
          return a.status==='Завершено'||a.checkpoint?.digest!==cp.digest&&a.checkpoint?.state==='waiting_approval'?t:false;
        },'real LM completion or next exact write checkpoint',ctx.options.timeout);
      }
      const attempt=task.attempts[0];assert.equal(attempt.status,'Завершено','Terminal completion required, not stream start');
      const disclosures=await Promise.all(ctx.details.map(async file=>({file,...JSON.parse(await fs.readFile(file,'utf8'))})));
      const taskDisclosures=disclosures.filter(d=>d.request.kind==='task');
      assert.deepEqual(taskDisclosures.map(d=>d.review.preview.tool),['files_read','files_create_markdown'],'Two actual action disclosure views required');
      assert.equal(attempt.artifacts.length,1);const artifact=attempt.artifacts[0];
      assert.equal(artifact.creatorRunId,ctx.runId);assert.equal(artifact.projectId,ctx.project);assert.equal(path.dirname(artifact.path),ctx.project);
      const bytes=await fs.readFile(artifact.path),stat=await fs.lstat(artifact.path);assert.equal(sha(bytes),artifact.sha256);assert.equal(`${stat.dev}:${stat.ino}`,artifact.identity);
      const events=receipts(database(ctx.profile),ctx.runId);const receipt=verifyArtifactRows(artifact,events);
      const obs=await observer(ctx),wire=obs.fetch.filter(r=>r.method.toUpperCase()==='POST'&&!r.blocked);
      assert.ok(wire.length>=2,'Complete actual model tool loop required');
      const pairs=wire.map(row=>({row,request:JSON.parse(row.body),response:JSON.parse(row.response)}));
      for(const {row,request,response} of pairs){assert.equal(new URL(row.url).origin,ctx.route.origin);assert.equal(request.model,ctx.route.model);assert.equal(row.status,200);assert.equal(response.model,ctx.route.model);}
      assert.ok(pairs.some(p=>p.response.choices?.some(c=>c.finish_reason==='tool_calls'&&c.message?.tool_calls?.some(t=>t.function?.name==='files_read'))));
      assert.ok(pairs.at(-1).response.choices?.some(c=>c.finish_reason==='stop'&&typeof c.message?.content==='string'&&c.message.content.length));
      const calls=pairs.flatMap(p=>p.response.choices.flatMap(c=>c.message?.tool_calls??[]));
      const bindings=[];
      for(const call of calls){
        assert.equal(call.function.name,'files_read');assert.deepEqual(JSON.parse(call.function.arguments),{path:'source.txt'});
        assert.ok(pairs.some(p=>p.request.messages?.some(m=>m.role==='tool'&&m.tool_call_id===call.id&&m.content?.includes('SYNTHETIC_STAGE3_SOURCE')&&m.content.includes('amber'))),'Missing actual source tool result '+call.id);
        const binding=events.find(e=>e.value.kind==='AdapterEvent'&&e.value.type==='tool_call_requested'&&e.value.runId===ctx.runId&&e.value.payload?.callId===call.id)?.value;
        assert.ok(binding,'Provider call ID must bind durable Core adapter event');
        const invocation=events.find(e=>e.value.kind==='ToolInvocation'&&e.value.runId===ctx.runId&&e.value.invocationId===binding.payload.invocationId&&e.value.tool==='files_read')?.value;
        assert.ok(invocation);assert.deepEqual(invocation.args,{path:'source.txt'});
        const readReceipt=events.find(e=>e.value.kind==='Receipt'&&e.value.runId===ctx.runId&&e.value.invocationId===invocation.invocationId&&e.value.outcome==='succeeded')?.value;
        assert.ok(readReceipt,'Read receipt must succeed before its result is sent');
        bindings.push({callId:call.id,invocationId:invocation.invocationId,receiptId:readReceipt.receiptId});
      }
      assert.ok(obs.opens.length>0,'Actual protected source read must be observed in live lane');
      ctx.artifact=artifact;await fs.writeFile(path.join(ctx.root,'verified-result.md'),bytes);
      await save(ctx,'live-completed');await screenshot(ctx,'task-live-complete');
      await taskUI(ctx.main).getByRole('complementary',{name:'Инспектор задачи',exact:true}).locator('.stage3-tasks-artifact').getByText(artifact.path,{exact:true}).scrollIntoViewIfNeeded();
      await screenshot(ctx,'task-live-inspector-result');
      return {provider:'real opted-in numeric loopback LM; no fixture completions',requests:wire.length,runId:ctx.runId,artifact,receipt,bindings,requestHashes:wire.map(r=>sha(r.body))};
    });
  }
  await check(ctx,'terminal-restart-no-replay',async()=>{
    const before=database(ctx.profile),oldAttempt=before.tables.task_attempts,oldCheckpoints=before.tables.task_checkpoints;
    await restart(ctx,'terminal');await taskSelected(ctx);
    const task=(await state(ctx.main)).tasks.find(t=>t.id===ctx.task.id),a=task.attempts[0];assert.equal(task.attempts.length,1);assert.equal(a.runId,ctx.runId);
    assert.equal(a.status,lane==='t02-deny'?'Отклонено':'Завершено');
    const after=database(ctx.profile);assert.deepEqual(after.tables.task_attempts,oldAttempt);assert.deepEqual(after.tables.task_checkpoints,oldCheckpoints);assert.equal(after.tables.runs.length,before.tables.runs.length);assertJournalPreserved(before,after);
    const obs=await observer(ctx);noEffects(obs);assert.equal(obs.native.length,0);assert.deepEqual(after.tables.tool_policies,ctx.policyBefore);
    if(ctx.artifact){assert.equal(sha(await fs.readFile(ctx.artifact.path)),ctx.artifact.sha256);verifyArtifactRows(ctx.artifact,receipts(after,ctx.runId));}
    await screenshot(ctx,'task-terminal-after-restart');return {sameAttempt:true,replayed:false,terminal:a.status};
  });
}
async function failures(ctx) {
  await check(ctx,'core-ipc-failure-and-explicit-recovery',async()=>{
    await ensureWizard(ctx);await advance(ctx);await heading(ctx.main,'Core');
    await ctx.app.evaluate(()=>{globalThis.__stage3.coreFault=true});
    await home(ctx.main).getByRole('button',{name:'Повторить проверку состояния',exact:true}).click();
    await home(ctx.main).getByText('Core недоступен',{exact:true}).waitFor();
    assert.equal(await home(ctx.main).getByText('Core доступен',{exact:true}).isVisible(),false);
    await screenshot(ctx,'core-failure');
    await ctx.app.evaluate(()=>{globalThis.__stage3.coreFault=false});
    await home(ctx.main).getByRole('button',{name:'Повторить проверку состояния',exact:true}).click();
    await home(ctx.main).getByText('Core доступен',{exact:true}).waitFor();noEffects(await observer(ctx));
    return {fault:'synthetic v:state IPC_UNAVAILABLE; actual renderer failure and recovery'};
  });
  await check(ctx,'selected-ai-transport-failure-no-fallback',async()=>{
    await selectProject(ctx);ctx.connection=await configureConnection(ctx);
    await ctx.app.evaluate(()=>{globalThis.__stage3.networkFault=true});
    await navigate(ctx,'home');
    await home(ctx.main).getByRole('button',{name:'Продолжить настройку',exact:true}).click();
    await heading(ctx.main,'Core');await advance(ctx);await heading(ctx.main,'AI');
    await home(ctx.main).getByRole('button',{name:'Повторить проверку состояния',exact:true}).click();
    const text=await home(ctx.main).innerText();assert.ok(!text.includes('AI готов'),'Failed/unchecked provider must not be ready');
    const s=await state(ctx.main),health=s.aiStatus;
    if(!health||!['unavailable','no_model','not_configured','no_adapter','checking'].includes(health.state))throw new Blocked('Host AI health does not expose a failed/unchecked state');
    if(health.state==='checking')throw new Blocked('AI check did not reach terminal failure');
    const obs=await observer(ctx);assert.ok(obs.fetch.some(r=>new URL(r.url).origin===ctx.route.origin&&r.fault),'No actual selected-endpoint failed attempt observed');
    noEffects(obs);await screenshot(ctx,'ai-transport-failure');await save(ctx,'failed-ai');
    await ctx.app.evaluate(()=>{globalThis.__stage3.networkFault=false});
    return {health,selectedOrigin:ctx.route.origin,fault:'synthetic transport refusal, no response/inference substitution'};
  });
}
// Computed palette only; no CSS overrides. Alpha composites through ancestors.
export async function palette(page) {
  return page.evaluate(()=>{
    const rgba=s=>{if(!/^rgba?\(/.test(s))return null;const n=s.match(/[\d.]+/g)?.map(Number);return n?.length>=3?[n[0],n[1],n[2],n[3]??1]:null};
    const blend=(front,back)=>[0,1,2].map(i=>front[i]*front[3]+back[i]*(1-front[3]));
    const ancestors=el=>{const chain=[];for(let p=el;p;p=p.parentElement)chain.unshift(p);return chain};
    const bg=el=>{let color=[255,255,255],known=true;for(const p of ancestors(el)){const c=rgba(getComputedStyle(p).backgroundColor);if(c)color=blend(c,color);else known=false}return known?color:null};
    const lum=c=>c.map(x=>{x/=255;return x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
    return [...document.querySelectorAll('button,input,textarea,select,h1,h2,p,[role="status"]')].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden'&&!el.disabled&&(el.textContent?.trim()||el.value||el.placeholder)).map(el=>{
      const s=getComputedStyle(el),back=bg(el),c=rgba(s.color),front=c&&back?blend(c,back):null;
      const ratio=front?(Math.max(lum(front),lum(back))+.05)/(Math.min(lum(front),lum(back))+.05):null;
      const large=parseFloat(s.fontSize)>=24||parseFloat(s.fontSize)>=18.66&&Number(s.fontWeight)>=700;
      const unsupportedCompositing=ancestors(el).some(p=>{const style=getComputedStyle(p);return style.backgroundImage!=='none'||style.opacity!=='1'});
      return {tag:el.tagName,label:el.getAttribute('aria-label')||el.textContent.trim().slice(0,160)||el.placeholder,color:s.color,background:back,ratio,required:large?3:4.5,gradient:unsupportedCompositing,opacity:s.opacity};
    });
  });
}
async function activate(ctx,compact) {
  // Harness-owned window activation, NOT native tray/global shortcut evidence.
  await ctx.app.evaluate(({BrowserWindow},compact)=>{
    const w=BrowserWindow.getAllWindows().find(w=>{const u=new URL(w.webContents.getURL());return u.pathname.endsWith('/desktop/index.html')&&u.hash===(compact?'#panel':'')});
    if(!w)throw Error('Missing URL-bound window');w.show();w.focus();
  },compact);
}
async function keyboard(ctx,page,label) {
  const focus=[];
  await page.keyboard.press('Tab');
  for(let i=0;i<8;i++){
    const f=await page.evaluate(()=>{const e=document.activeElement,s=getComputedStyle(e);return {tag:e.tagName,text:e.getAttribute('aria-label')||e.textContent?.trim().slice(0,100),focusVisible:e.matches(':focus-visible'),outline:s.outlineStyle,outlineWidth:s.outlineWidth,shadow:s.boxShadow}});
    focus.push(f);assert.ok(!['BODY','HTML'].includes(f.tag),'Tab must reach a control');assert.equal(f.focusVisible,true);
    if(f.outline==='none'||parseFloat(f.outlineWidth)===0)assert.notEqual(f.shadow,'none','Visible keyboard focus indication required');
    await page.keyboard.press('Tab');
  }
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Escape');
  const obs=await observer(ctx);noEffects(obs);
  await fs.writeFile(path.join(ctx.root,label+'-keyboard.json'),JSON.stringify(focus,null,2));return focus;
}
async function t11(ctx) {
  await finishWizard(ctx,{theme:'light'});
  await check(ctx,'theme-resize-computed-palette-png',async()=>{
    const measurements=[];
    for(const theme of ['light','dark','system']){
      if(theme!=='light')await finishWizard(ctx,{theme});
      await assertTheme(ctx,theme,'t11-'+theme+'-theme');
      for(const [which,page,sizes] of [['main',ctx.main,[[1000,820],[1280,900],[800,650]]],['panel',ctx.panel,[[540,650],[420,600]]]]){
        for(const [width,height] of sizes){
          await activate(ctx,which==='panel');
          const bounds=await ctx.app.evaluate(({BrowserWindow},{which,width,height})=>{
            const w=BrowserWindow.getAllWindows().find(w=>{const u=new URL(w.webContents.getURL());return u.pathname.endsWith('/desktop/index.html')&&u.hash===(which==='panel'?'#panel':'')});
            w.setSize(width,height);return {outer:w.getBounds(),content:w.getContentBounds()};
          },{which,width,height});
          await page.waitForFunction(()=>document.readyState==='complete');
          await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
          await page.waitForFunction(()=>document.getAnimations().every(a=>a.playState!=='running'||a.effect?.getTiming().iterations===Infinity));
          const geometry=await page.evaluate(()=>({viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},document:{width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight},focused:document.hasFocus()}));
          assert.ok(geometry.document.scrollWidth<=geometry.viewport.width+1,'Horizontal viewport overflow');
          const colors=await palette(page);assert.ok(colors.length>0);
          const unknown=colors.filter(c=>c.gradient||c.opacity!=='1'||c.ratio===null);
          if(unknown.length)ctx.limitations.push({id:`palette-compositing-${theme}-${which}-${width}`,status:'UNKNOWN',reason:'Gradient/opacity needs screenshot review',elements:unknown});
          const low=colors.filter(c=>!c.gradient&&c.opacity==='1'&&c.ratio!==null&&c.ratio+0.01<c.required);
          const label=`t11-${theme}-${which}-${width}x${height}`;
          const png=await screenshot(ctx,label,page);measurements.push({theme,which,requested:{width,height},bounds,geometry,png,colors,lowContrast:low});
          await fs.writeFile(path.join(ctx.root,'t11-measurements.json'),JSON.stringify(measurements,null,2));
        }
      }
    }
    const bad=measurements.flatMap(m=>m.lowContrast.map(c=>({theme:m.theme,which:m.which,size:m.requested,label:c.label,ratio:c.ratio,required:c.required})));
    assert.deepEqual(bad,[],'Computed text palette contrast failed; all available PNGs/measurements retained');
    const unknown=measurements.some(m=>m.colors.some(c=>c.gradient||c.opacity!=='1'||c.ratio===null));
    return {measurements:measurements.length,themes:['light','dark','system'],nativeOSAppearanceChanged:false,verificationStatus:unknown?'UNKNOWN':'PASS'};
  });
  await check(ctx,'command-palette-search-keyboard-no-effects',async()=>{
    const before=database(ctx.profile),facts=[];
    await activate(ctx,false);await navigate(ctx,'home');
    for(const theme of ['light','dark']){
      await finishWizard(ctx,{theme});
      const input=home(ctx.main).getByRole('textbox',{name:'Что сделать?',exact:true});
      const draft='Палитра e\u0301 🧪\nИсходный ввод';await input.fill(draft);await input.press('Home');await input.press('ArrowRight');
      const bookmark=await input.evaluate(el=>({value:el.value,start:el.selectionStart,end:el.selectionEnd,direction:el.selectionDirection}));
      await ctx.main.keyboard.press('Meta+k');
      const dialog=ctx.main.getByRole('dialog',{name:'Поиск и команды',exact:true});await dialog.waitFor({state:'visible'});
      const search=dialog.getByRole('combobox',{name:'Поиск по доступным объектам',exact:true});
      assert.equal(await search.evaluate(el=>el===document.activeElement),true);
      await search.fill('STAGE3_NO_SUCH_OBJECT_709');assert.equal(await dialog.getByRole('option').count(),0);
      await screenshot(ctx,'t11-'+theme+'-palette-no-result');
      await ctx.main.keyboard.press('Tab');assert.equal(await dialog.getByRole('button',{name:'Закрыть · Esc',exact:true}).evaluate(el=>el===document.activeElement),true);
      await ctx.main.keyboard.press('Tab');assert.equal(await search.evaluate(el=>el===document.activeElement),true);
      await search.fill('Задачи');const option=dialog.getByRole('option');assert.equal(await option.count(),1);
      await ctx.main.keyboard.press('ArrowDown');await ctx.main.keyboard.press('ArrowUp');
      assert.equal(await option.getAttribute('aria-selected'),'true');
      await screenshot(ctx,'t11-'+theme+'-command-palette');
      await ctx.main.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
      const restored=await input.evaluate(el=>({value:el.value,start:el.selectionStart,end:el.selectionEnd,direction:el.selectionDirection,focused:el===document.activeElement}));
      assert.equal(restored.value,bookmark.value);assert.equal(restored.start,bookmark.start);assert.equal(restored.end,bookmark.end);assert.equal(restored.direction,bookmark.direction);assert.equal(restored.focused,true);
      await ctx.main.keyboard.type('§');
      const expected=bookmark.value.slice(0,bookmark.start)+'§'+bookmark.value.slice(bookmark.end);
      assert.equal(await input.inputValue(),expected,'Escape must preserve caret, not just focus');
      await ctx.main.keyboard.press('Meta+k');await dialog.waitFor({state:'visible'});await search.fill('Задачи');
      await ctx.main.keyboard.press('Enter');await dialog.waitFor({state:'hidden'});await taskUI(ctx.main).waitFor({state:'visible'});
      assert.equal((await state(ctx.main)).tasks.length,0);await screenshot(ctx,'t11-'+theme+'-palette-opened-tasks');
      await navigate(ctx,'home');facts.push({theme,query:'Задачи',exactResultCount:1,bookmark,restored,expectedAfterTyping:expected});
    }
    await finishWizard(ctx,{theme:'system'});await assertTheme(ctx,'system','t11-after-palette-theme');
    const after=database(ctx.profile);assert.deepEqual(after.tables.runs,before.tables.runs);assert.deepEqual(after.tables.tool_policies,before.tables.tool_policies);noEffects(await observer(ctx));
    await fs.writeFile(path.join(ctx.root,'t11-command-palette.json'),JSON.stringify(facts,null,2));
    return {queriesAndCaret:facts,providerRequests:0,scope:'Product command palette via Chromium keyboard, not native OS shortcut'};
  });
  await check(ctx,'keyboard-and-unicode-no-submit',async()=>{
    await activate(ctx,false);await navigate(ctx,'home');
    const mainFocus=await keyboard(ctx,ctx.main,'main');
    await navigate(ctx,'home');
    const quick=home(ctx.main).getByRole('textbox',{name:'Что сделать?',exact:true});
    await quick.fill('Строка e\u0301 🧪\nВторая строка');await quick.press('End');await quick.press('Enter');
    assert.equal(await quick.inputValue(),'Строка e\u0301 🧪\nВторая строка\n');
    await activate(ctx,true);const panelFocus=await keyboard(ctx,ctx.panel,'panel');
    noEffects(await observer(ctx));assert.equal((await state(ctx.main)).runs.length,0);
    await screenshot(ctx,'t11-main-keyboard',ctx.main);await screenshot(ctx,'t11-panel-keyboard',ctx.panel);
    return {mainTabStops:mainFocus.length,panelTabStops:panelFocus.length,unicodeExact:true,keyboard:'Chromium keyboard events, NOT physical native consent'};
  });
  await check(ctx,'t11-theme-restart-both-windows',async()=>{
    await restart(ctx,'t11');await heading(ctx.main,'Главная');await assertTheme(ctx,'system','t11-restart-theme');
    noEffects(await observer(ctx));assert.equal((await observer(ctx)).native.length,0);
    await screenshot(ctx,'t11-restarted');return {theme:'system',bothWindows:true};
  });
}
export function plannedChecks(lane) {
  const common=['packaged-profile-window-identity'];
  if(lane==='t01-quick'||lane==='t01-extended')return [...common,'clean-first-launch','actual-settings-roundtrip','mid-wizard-restart-no-repeat','remaining-wizard-and-theme','completed-restart-no-prompt'];
  if(lane==='t01-failures')return [...common,'core-ipc-failure-and-explicit-recovery','selected-ai-transport-failure-no-fallback'];
  if(lane.startsWith('t02-'))return [...common,'ui-project-source-connection-dialog','s02-draft-to-unsaved-s05','save-task-metadata-only','ui-double-start-actual-waiting','waiting-restart-idempotency',...(lane==='t02-wait'?[]:[lane==='t02-deny'?'visible-review-native-synthetic-denial':'real-loopback-model-through-exact-reviews','terminal-restart-no-replay'])];
  return [...common,'theme-resize-computed-palette-png','command-palette-search-keyboard-no-effects','keyboard-and-unicode-no-submit','t11-theme-restart-both-windows'];
}
export function completeResults(lane,results) {
  return plannedChecks(lane).map(id=>results.find(r=>r.id===id)??{id,status:'NOT_RUN',reason:'Lane stopped before this criterion; never inferred from earlier checks'});
}
export async function run(options) {
  const repo=fileURLToPath(new URL('../',import.meta.url));
  const out=safePath(options.out);assert.ok(!out.startsWith(repo),'Evidence must be outside checkout; do not overwrite historical outputs');
  const parent=safePath(await fs.realpath(path.dirname(out)));assert.equal(parent,path.dirname(out),'Symlinked evidence parents refused');
  await fs.mkdir(out,{mode:0o700}); // exclusive: never reuse an evidence/profile directory
  const ctx={root:out,options,contract:await contractFrom(options.contract),results:[],sessions:[],observations:[],details:[],protectedFiles:[],origins:[],limitations:[
    {id:'native-tray-global-shortcut-physical-keys',status:'NOT_RUN',reason:'Harness window activation and Chromium key events only'},
    {id:'visual-reference-human-review',status:'NOT_RUN',reason:'PNGs and geometry/palette evidence require parent review'},
    {id:'subscriptions-keychain-os-settings',status:'NOT_RUN',reason:'Explicitly excluded; guarded before main executes'},
    {id:'strict-duplicate-ipc-replay',status:'NOT_RUN',reason:'Normal UI gestures only; durable unique attempt/restart readback is checked, no injected command replay'},
  ]};
  let server;
  try {
    ctx.harnessSHA256=Object.fromEntries(await Promise.all(['stage3-packaged.mjs','stage3-packaged-common.mjs','stage3-packaged-selftest.mjs'].map(async name=>[name,sha(await fs.readFile(new URL(name,import.meta.url)))])));
    ctx.identity=await packageIdentity(options.app);ctx.project=path.join(out,'SyntheticProject');await fs.mkdir(ctx.project);
    await fs.writeFile(path.join(ctx.project,'source.txt'),'SYNTHETIC_STAGE3_SOURCE: the launch colour is amber.\nOnly this fixture is in scope.\n',{flag:'wx'});
    ctx.protectedFiles=[path.join(ctx.project,'source.txt')];
    if(options.lane==='t02-live')ctx.route={origin:options['live-origin'],model:options['live-model']};
    else {server=await fixtureServer();ctx.route={origin:server.origin,model:server.model};}
    ctx.origins=[ctx.route.origin];
    await fs.writeFile(path.join(out,'prepared.json'),JSON.stringify({status:'PREPARED_NOT_EXECUTED',identity:ctx.identity,lane:options.lane,route:ctx.route,syntheticNative:true,networkMode:options.lane==='t02-live'?'REAL_EXPLICIT_LOOPBACK':'CATALOGUE_ONLY_NO_INFERENCE'},null,2));
    await launch(ctx);
    await check(ctx,'packaged-profile-window-identity',async()=>{
      const facts=await ctx.app.evaluate(({app,BrowserWindow})=>({packaged:app.isPackaged,userData:app.getPath('userData'),windows:BrowserWindow.getAllWindows().map(w=>({id:w.id,url:w.webContents.getURL(),visible:w.isVisible()}))}));
      assert.equal(facts.packaged,true);assert.equal(facts.userData,ctx.profile);assert.notEqual(ctx.main,ctx.panel);
      await fs.writeFile(path.join(out,'initial-dom.json'),JSON.stringify(await discover(ctx.main),null,2));return facts;
    });
    if(options.lane==='t01-quick'||options.lane==='t01-extended')await t01(ctx,options.lane==='t01-extended');
    else if(options.lane==='t01-failures')await failures(ctx);
    else if(options.lane.startsWith('t02-'))await t02(ctx,options.lane);
    else await t11(ctx);
    await save(ctx,'final');
  } catch(error) {
    ctx.error=error.stack;ctx.status=error instanceof Blocked?'BLOCKED':'FAIL';
    if(ctx.app) {
      for(const [name,page] of [['main',ctx.main],['panel',ctx.panel]])try{
        await fs.writeFile(path.join(out,'failure-'+name+'-dom.json'),JSON.stringify(await discover(page),null,2));await screenshot(ctx,'failure-'+name,page);
      }catch(e){ctx.limitations.push({id:'failure-capture-'+name,status:'UNKNOWN',reason:String(e)})}
      try{await save(ctx,'failure')}catch(e){ctx.limitations.push({id:'failure-readback',status:'UNKNOWN',reason:String(e)})}
    }
  } finally {
    try{await stop(ctx)}catch(e){ctx.status??='UNKNOWN';ctx.cleanupError=String(e)}
    if(ctx.profile)try{
      const closed=database(ctx.profile);
      if(ctx.artifact){verifyArtifactRows(ctx.artifact,receipts(closed,ctx.runId));assert.equal(sha(await fs.readFile(ctx.artifact.path)),ctx.artifact.sha256);}
      await fs.writeFile(path.join(out,'closed-database.json'),JSON.stringify(closed,null,2));
    }catch(e){ctx.status??='UNKNOWN';ctx.limitations.push({id:'closed-database-readback',status:'UNKNOWN',reason:String(e)})}
    if(server){ctx.fixtureRequests=server.requests;await server.close();}
    if(ctx.identity)try {
      ctx.finalIdentity=await packageIdentity(options.app);assert.deepEqual(ctx.finalIdentity,ctx.identity,'Accepted package changed during lane');
    } catch(e){ctx.status='FAIL';ctx.identityError=String(e)}
    const forbidden=ctx.observations.flatMap(o=>o.blocked);
    // Blocked non-opted-in legacy catalogue GETs are separately visible in fetch;
    // forbidden IPC/secret/OS attempts invalidate the lane, never silently PASS.
    if(forbidden.length){ctx.status='FAIL';ctx.forbiddenAttempts=forbidden;}
    ctx.results=completeResults(options.lane,ctx.results);
    if(!ctx.status&&ctx.results.some(r=>r.status!=='PASS'))ctx.status='UNKNOWN';
    if(!ctx.status)ctx.status=ctx.limitations.some(l=>l.status==='UNKNOWN')?'UNKNOWN':'PASS_SCOPED_GUI_CHECKS';
    await fs.writeFile(path.join(out,'checks.json'),JSON.stringify(ctx.results,null,2));
    const manifest={format:'vardo-stage3-packaged-v1',status:ctx.status,lane:options.lane,harnessSHA256:ctx.harnessSHA256,identity:ctx.identity,finalIdentity:ctx.finalIdentity,
      root:out,profile:ctx.profile,route:ctx.route,results:ctx.results,limitations:ctx.limitations,sessions:ctx.sessions,
      observations:ctx.observations,details:ctx.details,fixtureRequests:ctx.fixtureRequests,error:ctx.error,cleanupError:ctx.cleanupError,identityError:ctx.identityError,forbiddenAttempts:ctx.forbiddenAttempts,
      acceptance:'Parent must review all required lanes and PNGs. No GUI result was established by merely preparing this harness.'};
    await fs.writeFile(path.join(out,'manifest.json'),JSON.stringify(manifest,null,2));
    console.log(JSON.stringify({status:manifest.status,lane:options.lane,evidence:path.join(out,'manifest.json'),checks:ctx.results.map(r=>({id:r.id,status:r.status}))},null,2));
    return manifest;
  }
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url) {
  try {
    const options=parseArgs(process.argv.slice(2));
    if(options.help)console.log(HELP);
    else {const manifest=await run(options);process.exitCode=manifest.status==='PASS_SCOPED_GUI_CHECKS'?0:manifest.status==='FAIL'?1:2;}
  }catch(error){console.error(error.stack);process.exitCode=1;}
}
