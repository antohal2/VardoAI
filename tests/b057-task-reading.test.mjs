import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {state,task,attempt,checkpoint,ids} from './stage3-task-ui-fixture.mjs';

// Real renderer source in headless Chrome; synthetic Core, not native .app proof.
test('B057 S05 preserves keyboard reading of the exact attempt across metadata redraws',{skip:process.env.VARDO_MATRIX_CHROME},async t=>{
  const profile=await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/b057-task-reading-'));
  const browser=await chromium.launchPersistentContext(profile,{channel:'chrome',headless:true,chromiumSandbox:true,viewport:{width:480,height:304}});
  t.after(async()=>{await browser.close();await fs.rm(profile,{recursive:true,force:true});});const page=await browser.newPage();
  await page.setContent('<style>body{margin:0}#mount{width:100%;height:100vh}</style><div id="mount"></div>');
  for(const name of ['ui.css','stage3-task-ui.css'])await page.addStyleTag({path:new URL('../desktop/'+name,import.meta.url).pathname});
  await page.addScriptTag({path:process.env.B057_TASK_UI_SOURCE??new URL('../desktop/stage3-task-ui.js',import.meta.url).pathname});
  const pending=checkpoint();pending.preview.resource='/synthetic/'+('long-important-path/'.repeat(40))+'EXPECTED_END.txt';
  const a=attempt({status:'Ожидает подтверждения',checkpoint:pending,snapshot:{prompt:'Значимый полный снимок\n'.repeat(100)+'КОНЕЦ СНИМКА'}});
  await page.evaluate(s=>{window.snapshot=s;window.ui=window.stage3Tasks.create({mount:document.querySelector('#mount'),getState:async()=>window.snapshot,refresh:async()=>{},navigate:async()=>{}});window.ui.render(s)},state([task({attempts:[a]})]));
  await page.locator('[data-task-key="select-'+ids.task+'"]').click();
  const pre=page.locator('.stage3-tasks-checkpoint pre'),details=page.locator('.stage3-tasks-inspector details[data-task-disclosure^="snapshot-"]'),summary=details.locator('summary');
  await t.test('checkpoint reading position and focus survive two real renderer draws',async()=>{
    await pre.scrollIntoViewIfNeeded();await pre.focus();await page.keyboard.press('PageDown');await page.waitForFunction(()=>document.querySelector('.stage3-tasks-checkpoint pre').scrollTop>0);await page.waitForTimeout(200);
    const before=await pre.evaluate(e=>({top:e.scrollTop,text:e.textContent,focus:e===document.activeElement}));assert.ok(before.top>0,'keyboard must scroll actual pre');assert.ok(before.focus);
    for(let n=0;n<2;n++)await page.evaluate(()=>window.ui.render(window.snapshot));
    const after=await pre.evaluate(e=>({top:e.scrollTop,text:e.textContent,focus:e===document.activeElement}));assert.deepEqual(after,before);
  });
  await t.test('exact attempt disclosure and its independent scroll survive redraw',async()=>{
    await summary.focus();await page.keyboard.press('Enter');assert.ok(await details.evaluate(e=>e.open));
    const text=details.locator('pre');await text.scrollIntoViewIfNeeded();await text.focus();await page.keyboard.press('PageDown');await page.waitForFunction(()=>document.querySelector('.stage3-tasks-inspector details pre').scrollTop>0);await page.waitForTimeout(200);const before=await text.evaluate(e=>({top:e.scrollTop,text:e.textContent,focus:e===document.activeElement}));assert.ok(before.top>0);
    await page.evaluate(()=>window.ui.render(window.snapshot));assert.ok(await details.evaluate(e=>e.open));assert.deepEqual(await text.evaluate(e=>({top:e.scrollTop,text:e.textContent,focus:e===document.activeElement})),before);
  });
  await t.test('old attempt reading state does not attach to a different attempt',async()=>{
    await page.evaluate(({next})=>{const s=window.snapshot,a=s.tasks[0].attempts[0];s.tasks[0].attempts.push({...a,runId:next,checkpoint:{...a.checkpoint,id:next,runId:next}});window.ui.render(s)},{next:ids.next});
    await page.locator('[data-task-key="attempt-'+ids.next+'"]').click();assert.equal(await pre.evaluate(e=>e.scrollTop),0);assert.equal(await details.evaluate(e=>e.open),false);
  });
  for(const kind of ['project','task','attempt','request-id','request-digest','revoked'])await t.test('reading identity boundary: '+kind,async()=>{
    await page.evaluate(s=>{window.snapshot=s;window.ui.render(s);window.ui.select(s.tasks[0].id)},state([task({attempts:[a]})]));
    await pre.evaluate(e=>{e.focus();e.scrollTop=100});assert.ok(await pre.evaluate(e=>e.scrollTop)>0);
    await page.evaluate(({kind,next})=>{
      const saved=window.ui.capture(),s=window.snapshot,t=s.tasks[0],a=t.attempts[0],c=a.checkpoint;
      if(kind==='project'){s.folder='/synthetic/new-project';t.projectId=s.folder;a.projectId=s.folder;c.projectId=s.folder;}
      if(kind==='task'){t.id=next;a.taskId=next;c.taskId=next;}
      if(kind==='attempt'){a.runId=next;c.runId=next;}
      if(kind==='request-id')c.id=next;
      if(kind==='request-digest')c.digest='b'.repeat(64);
      if(kind==='revoked'){a.checkpoint=null;s.project.sources=[];}else c.preview.resource='/synthetic/REPLACEMENT_REQUEST.txt';
      window.ui.render(s);if(['project','task'].includes(kind))window.ui.select(t.id);window.ui.restore(saved);
    },{kind,next:ids.next});
    if(kind==='revoked'){assert.equal(await pre.count(),0);assert.doesNotMatch(await page.locator('.stage3-tasks-inspector').innerText(),/EXPECTED_END/);}
    else{assert.equal(await pre.evaluate(e=>e.scrollTop),0);assert.match(await pre.textContent(),/REPLACEMENT_REQUEST/);assert.doesNotMatch(await pre.textContent(),/EXPECTED_END/);}
  });
});
