import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import {DatabaseSync} from 'node:sqlite';
import {_electron} from 'playwright-core';
const [appPath,out]=process.argv.slice(2),executablePath=path.join(appPath,'Contents/MacOS/VardoAI'),profile=path.join(out,'profile'),project=out,wire=[],rows=[],model='qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive';let app,w,runtime;
const dbpath=path.join(profile,'vardo.sqlite');
const dbRead=fn=>{const db=new DatabaseSync(dbpath,{readOnly:true});db.exec('pragma busy_timeout=2000');try{return JSON.parse(JSON.stringify(fn(db)))}finally{db.close()}};
const events=id=>dbRead(db=>db.prepare('select type,detail from events where run=? order by seq').all(id)).map(e=>({...JSON.parse(e.detail),eventType:e.type}));
const start=async()=>{
 app=await _electron.launch({executablePath,args:['--user-data-dir='+profile],timeout:30000});
 w=await wait(()=>app.windows().find(p=>p.url().endsWith('index.html')),'main');
 runtime=await app.evaluate(({app,dialog},project)=>{
  const p=globalThis.__boundaries={pick:project,requests:[],fault:null};
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[p.pick]});dialog.showMessageBox=async()=>({response:1});
  const original=globalThis.fetch;globalThis.fetch=async(url,options)=>{
   const target=String(url),body=options?.body??null,record={target,body,destination:p.fault&&body?p.fault:target};
   if(body||!target.startsWith('http://127.0.0.1:1234/v1/'))p.requests.push(record);
   if(!target.startsWith('http://127.0.0.1:1234/v1/'))throw Error('Non-local destination forbidden by acceptance harness');
   try{const r=await original(record.destination,options);record.status=r.status;if(body)record.response=await r.clone().text();return r}catch(e){record.error=e.cause?.code??e.code??e.message;throw e;}
  };
  const db=new (process.getBuiltinModule('node:sqlite').DatabaseSync)(':memory:');try{return {app:app.getVersion(),electron:process.versions.electron,node:process.versions.node,sqlite:db.prepare('select sqlite_version() as v').get().v}}finally{db.close()}
 },project);
 await wait(async()=>{try{return await state()}catch{return null}},'state');
};
const state=()=>w.evaluate(()=>window.vardo.state());
async function wait(fn,label,ms=20000){const end=Date.now()+ms;while(Date.now()<end){const r=await fn();if(r)return r;await new Promise(r=>setTimeout(r,40))}throw Error('Deadline: '+label)}
const close=async()=>{if(app){await app.close();app=null}};
const collect=async()=>{const r=await app.evaluate(()=>globalThis.__boundaries.requests.splice(0));wire.push(...r);return r;};
const sources=async()=>{await w.locator('#sourceFile').fill('source.txt');await w.locator('#addSource').click();await wait(async()=>(await state()).project.sources.some(x=>x.file==='source.txt'&&x.enabled),'source enabled')};
async function submit(label,expected='Завершено'){
 await w.locator('#file').fill('source.txt');await w.locator('#prompt').fill(label);
 const previous=new Set((await state()).runs.map(r=>r.id));await w.locator('#send').click();
 const r=await wait(async()=>{const s=await state();return !s.busy&&s.runs.find(x=>!previous.has(x.id)&&['Завершено','Ошибка','Остановлено','Отклонено','Неполный ответ · файл не создан'].includes(x.status))},label,140000);
 return r;
}
const folders=['A','B'].map(x=>path.join(out,x)),markers=folders.map(()=>`SYNTHETIC_OWN_${randomUUID().replaceAll('-','')}`),prompts=['Call files_read for source.txt exactly once. Then return only a Markdown heading containing the marker from the actual tool result.','Call files_read for source.txt exactly once. Then return only a Markdown heading containing the literal line from the text field of the actual files_read result. Copy that line verbatim (omit its trailing newline). Do not use the sha256 field in place of text.'];
await fs.writeFile(path.join(out,'plan.json'),JSON.stringify({order:['original A','original B','clarified A','clarified B'],prompts,markers,model},null,2),{flag:'wx'});
try{for(const [i,f] of folders.entries()){await fs.mkdir(f);await fs.writeFile(path.join(f,'source.txt'),markers[i]+'\n')};await start();for(const [variant,prompt] of prompts.entries())for(const [i,folder] of folders.entries()){
 await app.evaluate((_,p)=>globalThis.__boundaries.pick=p,folder);await w.locator('#choose').click();await wait(async()=>(await state()).folder===folder,'select project');await w.locator('#reload').click();await w.locator('#model').selectOption(model);await wait(async()=>(await state()).project.connection?.id===model,'model');if(!variant)await sources();
 const r=await submit(prompt); const trace=await collect();rows.push({variant,i,folder,prompt,run:r,trace,events:events(r.id),visible:(await state()).runs.map(x=>({id:x.id,folder:x.folder})),markdown:r.status==='Завершено'?await fs.readFile(r.result,'utf8'):null});await fs.writeFile(path.join(out,'rows.json'),JSON.stringify(rows));console.log(variant,i,r.id,r.status);
}}finally{await close()}
