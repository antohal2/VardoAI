import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';

const chrome=process.env.VARDO_HEADLESS_CHROME??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const css=fs.readFileSync(new URL('../desktop/stage3-home.css',import.meta.url),'utf8');
const script=fs.readFileSync(new URL('../desktop/stage3-home.js',import.meta.url),'utf8');

test('S01 computed styles in an isolated headless browser (not packaged acceptance)',{skip:process.env.VARDO_MATRIX_CHROME||!fs.existsSync(chrome)},async t=>{
  const scratch=path.join(process.env.HOME,'.hermes/cache/scratch');fs.mkdirSync(scratch,{recursive:true});
  const profile=fs.mkdtempSync(path.join(scratch,'vardo-s3-headless-'));
  let browser;
  try {
    browser=await chromium.launchPersistentContext(profile,{executablePath:chrome,headless:true,chromiumSandbox:true,viewport:{width:1440,height:1000},env:{...process.env,TMPDIR:scratch}});
    const page=await browser.newPage();
    await page.setContent('<style>body{margin:0}#mount{width:1040px}</style><main id="mount"></main>');
    await page.addStyleTag({content:css});await page.addScriptTag({content:script});
    await page.evaluate(()=>{
      window.snapshot={folder:null,projects:[],runs:[],core:{available:true}};
      window.home=window.vardoStage3Home.create({mount:document.getElementById('mount'),profileReady:true,getSnapshot:async()=>window.snapshot,navigate:async()=>{},setTheme:async theme=>({theme})});
      window.home.render(window.snapshot);
    });
    const color=()=>page.locator('.stage3-home').evaluate(el=>getComputedStyle(el).backgroundColor);
    await t.test('system preview follows light/dark media when host resolution is absent',async()=>{
      await page.emulateMedia({colorScheme:'dark'});assert.equal(await color(),'rgb(20, 23, 29)');
      await page.emulateMedia({colorScheme:'light'});assert.equal(await color(),'rgb(246, 247, 250)');
    });
    await t.test('host effective system appearance and explicit preference beat preview media',async()=>{
      await page.emulateMedia({colorScheme:'light'});
      await page.evaluate(()=>{window.snapshot.appearance={theme:'system',effectiveTheme:'dark'};window.home.render(window.snapshot);});
      assert.equal(await color(),'rgb(20, 23, 29)');
      await page.emulateMedia({colorScheme:'dark'});
      await page.evaluate(()=>{window.snapshot.appearance={theme:'light',effectiveTheme:'light'};window.home.render(window.snapshot);});
      assert.equal(await color(),'rgb(246, 247, 250)');
    });
    await t.test('wide dashboard gives activity a larger card without changing saved order',async()=>{
      const boxes=await page.locator('.stage3-home-grid').evaluate(grid=>{
        const activity=grid.querySelector('[data-widget="activity"]'),projects=grid.querySelector('[data-widget="projects"]');
        return {activity:activity.getBoundingClientRect().width,projects:projects.getBoundingClientRect().width,order:[...grid.children].map(el=>el.dataset.widget)};
      });
      assert.ok(boxes.activity>boxes.projects*1.5);assert.deepEqual(boxes.order,['activity','projects','connections','requests']);
    });
    await t.test('narrow host column fits without horizontal overflow even in a wide window',async()=>{
      await page.locator('#mount').evaluate(el=>{el.style.width='320px';});
      const layout=await page.locator('#mount').evaluate(mount=>{
        const home=mount.querySelector('.stage3-home'),grid=mount.querySelector('.stage3-home-grid');
        return {mount:mount.clientWidth,home:home.getBoundingClientRect().width,scroll:mount.scrollWidth,columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length};
      });
      assert.ok(layout.home<=layout.mount);assert.ok(layout.scroll<=layout.mount);assert.equal(layout.columns,1);
    });
  } finally {await browser?.close();fs.rmSync(profile,{recursive:true,force:true});}
});
