// Existing ordinary UI. No intercepted responses, credentials or completion requests.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {_electron} from 'playwright-core';import {Store} from '../desktop/store.cjs';import {shellWindow} from './desktop-smoke-window.mjs';
const [appPath,out,model]=process.argv.slice(2);assert.ok(path.isAbsolute(out)&&model);fs.mkdirSync(out);
const project=path.join(out,'Synthetic'),profile=path.join(out,'profile');fs.mkdirSync(project);fs.mkdirSync(profile);
const db=path.join(profile,'vardo.sqlite'),store=new Store(db);store.createProject(project);store.close();let app;const report={appPath,model,project};
try{
 app=await _electron.launch({...(appPath==='checkout'?{}:{executablePath:path.join(appPath,'Contents/MacOS/VardoAI')}),args:[...(appPath==='checkout'?['.']:[]),'--user-data-dir='+profile]});const page=await shellWindow(app,false);
 await app.evaluate(()=>{const original=globalThis.fetch;globalThis.__selectionWire=[];globalThis.fetch=(url,options)=>{globalThis.__selectionWire.push({url:String(url),method:options?.method??'GET'});return original(url,options)}});
 await page.locator('[data-shell-route="provider"]').first().click();await page.locator('[data-connection-key="setup-lmstudio"]').click({timeout:6000});
 await page.locator('#reload').click({timeout:5000});await page.waitForFunction(m=>[...document.querySelector('#model').options].some(o=>o.value===m),model);
 await page.locator('#model').selectOption(model);await page.waitForFunction(async m=>(await window.vardo.state()).project.connection?.id===m,model);
 report.wire=await app.evaluate(()=>globalThis.__selectionWire);assert.deepEqual(report.wire,Array.from({length:2},()=>({method:'GET',url:'http://127.0.0.1:1234/v1/models'})));
 await page.screenshot({path:path.join(out,'selected-model.png')});report.status='PASS_UI_CATALOGUE_ONLY';
}catch(e){report.error=e.message;throw e}finally{
 await app?.close();const d=new DatabaseSync(db,{readOnly:true});report.selected=d.prepare('select * from project_connections').all();report.runs=d.prepare('select count(*) n from runs').get().n;d.close();
 fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));if(!report.error){assert.equal(report.selected[0].model,model);assert.equal(report.runs,0);console.log(JSON.stringify(report))}
}
