// Repeat only the audited viewer read, never the existing model/tool Run.
import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';
import {sha} from './b038-panel-fixture.mjs';import {until} from './b038-panel-observer.mjs';
const [appPath,capture,harness,out]=process.argv.slice(2);assert.ok([appPath,capture,harness,out].every(path.isAbsolute));await fs.mkdir(out);
const e=JSON.parse(await fs.readFile(capture));const a=e.cases[1].run.artifacts[0];assert.equal(a.creatorRunId,e.cases[1].id);
assert.equal(e.archiveBefore,sha(await fs.readFile(path.join(appPath,'Contents/Resources/app.asar'))));const profile=path.join(out,'profile');
await fs.cp(path.join(path.dirname(capture),'profile'),profile,{recursive:true});const {electron}=await import(pathToFileURL(path.join(harness,'tests/ui09-ui-compat.mjs')));
let app;const result={run:a.creatorRunId,artifact:a.id,asar:e.archiveBefore};
try{
 app=await electron.launch({executablePath:path.join(appPath,'Contents/MacOS/VardoAI'),args:['--user-data-dir='+profile]});const w=await app.firstWindow();
 await app.evaluate(({dialog},{target,source})=>{globalThis.__reviews=[];globalThis.__posts=[];const original=globalThis.fetch;
  globalThis.fetch=(u,o)=>{if(o?.method==='POST'){globalThis.__posts.push(String(u));throw Error('No POST allowed')}return original(u,o)};
  dialog.showMessageBox=async(_,o)=>{const full=o.ui09FullReview??o.detail;
   const allowed=o.title.startsWith('Открыть артефакт · проверка')&&[target,source].some(p=>full.split('\n',1)[0].endsWith(' · '+p));
   globalThis.__reviews.push({message:o.message,title:o.title,full,allowed});return {response:allowed?1:0}};
 },{target:a.path,source:path.join(e.project,'source.txt')});
 await w.locator(`[data-artifact-id="${a.id}"]`).click();await until(()=>w.locator('#artifactViewer').isVisible(),'restored viewer');
 const text=await w.locator('#artifactText').textContent();assert.equal(text,await fs.readFile(a.path,'utf8'));assert.equal(sha(text),a.sha256);
 Object.assign(result,await app.evaluate(()=>({reviews:__reviews,posts:__posts})));assert.equal(result.posts.length,0);await w.screenshot({path:path.join(out,'viewer.png')});result.status='PASS_READ_ONLY';
}catch(error){result.error=String(error);result.observed=await app?.evaluate(()=>globalThis.__reviews).catch(()=>null);process.exitCode=1}
finally{await app?.close();await fs.writeFile(path.join(out,'report.json'),JSON.stringify(result,null,2));console.log(result.status??result.error)}
