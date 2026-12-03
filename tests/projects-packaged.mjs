// Real packaged app + real LM Studio. Only native picker/approval are synthetic.
// Trusted main-process observer records the EXACT string passed to original fetch.
import {_electron} from 'playwright-core';
import {selectedDialogId} from './selected-dialog.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
const root=await fs.realpath(await fs.mkdtemp(path.join(process.env.TMPDIR,'b008-packaged-')));
const executablePath=path.resolve('dist/VardoAI-darwin-arm64/VardoAI.app/Contents/MacOS/VardoAI');
const folders=['A','B'].map(n=>path.join(root,n));
const controls=['ALPHA_CONTROL_731975','BETA_CONTROL_842086'];
for(let i=0;i<2;i++){await fs.mkdir(folders[i]);await fs.writeFile(path.join(folders[i],'brief.txt'),'This is a synthetic test. Summarize the project information.');await fs.writeFile(path.join(folders[i],'context.txt'),'The only project control is '+controls[i]+'.')}
const extraRoot=path.join(root,'A-extra');await fs.mkdir(extraRoot);await fs.writeFile(path.join(extraRoot,'shared.txt'),'ROOT_CONTROL_953197');
let app,w;const records=[],runs=[];
async function launch(){app=await _electron.launch({executablePath,args:['--user-data-dir='+path.join(root,'profile')],timeout:30000});w=await app.firstWindow();await w.locator('#choose').waitFor();await app.evaluate(()=>{globalThis.__b008wire=[];const original=globalThis.fetch;globalThis.fetch=async(url,options)=>{const entry={url:String(url),body:options?.body??null,at:new Date().toISOString()};if(String(url).endsWith('/chat/completions'))globalThis.__b008wire.push(entry);const response=await original(url,options);entry.status=response.status;if(entry.body)entry.response=await response.clone().text();return response}});await app.evaluate(({dialog})=>{dialog.showMessageBox=async(_w,opt)=>({response:opt.buttons?.[1]==='Разрешить один раз'&&opt.detail?.includes('Project context lineage')?1:0})})}
async function collect(){records.push(...await app.evaluate(()=>globalThis.__b008wire));await app.evaluate(()=>{globalThis.__b008wire=[]})}
async function picker(folder,button='#choose'){await app.evaluate(({dialog},f)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[f]})},folder);await w.locator(button).click()}
async function addSource(file){await w.locator('#sourceFile').fill(file);await w.locator('#addSource').click();await w.waitForFunction(async f=>(await window.vardo.state()).project.sources.some(s=>s.file===f&&s.enabled),file)}
async function invoke(label,own,other){const previous=(await w.evaluate(()=>window.vardo.state())).runs.length;await w.locator('#file').fill('brief.txt');await w.locator('#prompt').fill('Read brief.txt using files_read. Return one sentence describing the project data; use the explicit context if present.');await w.locator('#send').click();await w.waitForFunction(n=>{const rows=document.querySelectorAll('#runs article');return rows.length>n&&['Завершено','Ошибка','Остановлено','Отклонено','Нужна проверка результата'].some(t=>rows[0]?.textContent.includes(t))},previous,{timeout:240000});const state=await w.evaluate(()=>window.vardo.state());const r=state.runs[0];assert.equal(r.status,'Завершено',JSON.stringify(r));const outgoing=await app.evaluate(()=>globalThis.__b008wire);assert.equal(outgoing.length,2);for(const request of outgoing){assert.equal(request.status,200);assert.ok(!request.body.includes(other));assert.equal(request.body.includes('ROOT_CONTROL_953197'),['project-A','project-A-after-restart'].includes(label));if(own)assert.ok(request.body.includes(own));else assert.ok(!request.body.includes(controls[0]));const response=JSON.parse(request.response);assert.ok(['tool_calls','stop'].includes(response.choices[0].finish_reason))}const text=await fs.readFile(r.result,'utf8');assert.match(text,/Project context lineage/);runs.push({label,run:r,output:text});await collect()}
try{
 await launch();
 for(let i=0;i<2;i++){
  await picker(folders[i]);await w.waitForFunction(async f=>(await window.vardo.state()).folder===f,folders[i]);
  await w.waitForFunction(()=>document.querySelector('#model').options.length>1);await w.locator('#model').selectOption({index:1});await w.waitForFunction(async()=>!!(await window.vardo.state()).project.connection);
  await addSource('brief.txt');await addSource('context.txt');
  if(i===0){await picker(extraRoot,'#addRoot');await w.waitForFunction(()=>document.querySelector('#sourceRoot').options.length===2);await w.locator('#sourceRoot').selectOption(extraRoot);await addSource('shared.txt')}
  await assert.rejects(w.evaluate(()=>window.vardo.addSource(document.querySelector('#projects').value,{root:'/etc',file:'hosts'})),/Root not granted/);
  await assert.rejects(w.evaluate(()=>window.vardo.select('/renderer-arbitrary')),/Unknown project/);
  await invoke(i===0?'project-A':'project-B',controls[i],controls[1-i]);
 }
 await app.close();await launch();
 let state=await w.evaluate(()=>window.vardo.state());assert.equal(state.folder,folders[1]);assert.equal(state.project.sources.length,2);assert.ok(state.project.connection.id);assert.equal(state.runs[0].id,runs[1].run.id);
 await w.locator('#projects').selectOption(folders[0]);await w.waitForFunction(async f=>(await window.vardo.state()).folder===f,folders[0]);
 await invoke('project-A-after-restart',controls[0],controls[1]);
 await w.locator('#roots > div').filter({hasText:extraRoot}).getByRole('button',{name:'Отозвать папку'}).click();await w.waitForFunction(()=>document.querySelector('#sources').textContent.includes('отозван'));
 await invoke('project-A-after-root-revocation',controls[0],controls[1]);
 // Revoke through the visible UI, not direct storage mutation.
 await w.locator('#sources > div').filter({hasText:'context.txt'}).getByRole('button',{name:'Отозвать источник'}).click();await w.waitForFunction(async()=>(await window.vardo.state()).project.sources.find(s=>s.file==='context.txt').enabled===0);
 await invoke('project-A-after-revocation',null,controls[1]);
 await app.close();await launch();state=await w.evaluate(()=>window.vardo.state());assert.equal(state.project.sources.find(s=>s.file==='context.txt').enabled,0);
 await picker(folders[0]);state=await w.evaluate(()=>window.vardo.state());assert.equal(state.project.sources.find(s=>s.file==='context.txt').enabled,0);
 await w.locator('#sources > div').filter({hasText:'brief.txt'}).getByRole('button',{name:'Отозвать источник'}).click();await w.waitForFunction(async()=>(await window.vardo.state()).project.sources.every(s=>!s.enabled));
 await w.locator('#file').fill('brief.txt');const deniedState=await w.evaluate(()=>window.vardo.state()),dialogId=await selectedDialogId(w,deniedState.folder,deniedState.project.connection.id);await assert.rejects(w.evaluate(async dialogId=>{const s=await window.vardo.state();return window.vardo.send({folder:s.folder,dialogId,file:'brief.txt',model:s.project.connection.id,prompt:'Must be denied'})},dialogId),/Явно подключите/);
 assert.equal((await app.evaluate(()=>globalThis.__b008wire)).length,0);
 await w.screenshot({path:path.join(root,'final.png'),fullPage:true});
 const dbPath=path.join(root,'profile','vardo.sqlite');const db=new DatabaseSync(dbPath,{readOnly:true});try{for(let i=0;i<runs.length;i++){const event=db.prepare("select detail from events where run=? and type='context_assembled'").get(runs[i].run.id);const lineage=JSON.parse(event.detail).lineage;const body=JSON.parse(records[i*2].body);const context=JSON.parse(body.messages.find(m=>m.content?.startsWith('Explicit project source data')).content.split('\n').slice(1).join('\n'));assert.deepEqual(lineage,context.map(({text,...item})=>item));for(const item of lineage){assert.ok(runs[i].output.includes(item.sourceId));assert.ok(runs[i].output.includes(item.sha256))}runs[i].lineage=lineage}}finally{db.close()}const evidence={observedAt:new Date().toISOString(),kind:'packaged-macOS-real-LM-Studio-capture-at-fetch',root,executablePath,packageCoreSHA256:await app.evaluate(({app})=>process.getBuiltinModule('node:crypto').createHash('sha256').update(process.getBuiltinModule('node:fs').readFileSync(app.getAppPath()+'/core/run.mjs')).digest('hex')),profile:dbPath,controls,runs,wire:records.map(r=>({...r,bodyBase64:Buffer.from(r.body).toString('base64'),bodySHA256:createHash('sha256').update(r.body).digest('hex')})),assertions:['2 projects isolated in every actual request','5 completed real tool loops','multiple folder binding and root revocation verified in actual payloads','selected project, connection, sources and lineage survive restart','revocation excluded from next actual request and persists second restart','reselect does not restore source','renderer arbitrary root/project denied','revoked selected source denied before transport']};
 await fs.writeFile('docs/reports/B008_WIRE.json',JSON.stringify(evidence,null,2));console.log(JSON.stringify({status:'PASS',root,completedRuns:runs.length,actualRequests:records.length,model:state.project.connection.id,evidence:'docs/reports/B008_WIRE.json'}));
}finally{await app?.close()}
