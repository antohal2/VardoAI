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
  const f=process.getBuiltinModule('node:fs'),open=f.openSync;const p=globalThis.__boundaries={pick:project,requests:[],fault:null};
  p.opens=[];f.openSync=function(n,...args){if(typeof n==='string'&&n.startsWith(project+'/P/'))p.opens.push(n);return open.call(this,n,...args)};dialog.showOpenDialog=async()=>({canceled:false,filePaths:[p.pick]});dialog.showMessageBox=async()=>({response:1});
  const original=globalThis.fetch;globalThis.fetch=async(url,options)=>{
   const target=String(url),body=options?.body??null,record={target,body,destination:p.fault&&body?p.fault:target};
   if(body||!target.startsWith('http://127.0.0.1:1234/v1/'))p.requests.push(record);
   if(!target.startsWith('http://127.0.0.1:1234/v1/'))throw Error('Non-local destination forbidden by acceptance harness');
   if(p.negative&&body){record.fixture=true;const response={choices:[{finish_reason:'tool_calls',message:{role:'assistant',content:'',tool_calls:[{id:'negative-revoked-call',type:'function',function:{name:'files_read',arguments:JSON.stringify({path:p.negative})}}]}}]};record.response=JSON.stringify(response);record.status=200;return Response.json(response)}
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
async function submit(label,file){
 await w.locator('#file').fill(file);await w.locator('#prompt').fill(label);
 const previous=new Set((await state()).runs.map(r=>r.id));await w.locator('#send').click();
 const r=await wait(async()=>{const s=await state();return !s.busy&&s.runs.find(x=>!previous.has(x.id)&&['Завершено','Ошибка','Остановлено','Отклонено','Неполный ответ · файл не создан'].includes(x.status))},label,140000);
 return r;
}

const folder=path.join(out,'P'),other=path.join(out,'Other'),keep='keep.txt',drop='retired-'+randomUUID()+'.txt',text={[keep]:'KEPT_'+randomUUID()+'\n',[drop]:'REVOKED_'+randomUUID()+'\n'},digest=b=>createHash('sha256').update(b).digest('hex'),stages={},records={},proof={};
const save=()=>fs.writeFile(path.join(out,'live.json'),JSON.stringify({appPath,model,folder,keep,drop,text,stages,records,proof,runtime},null,2));
const snap=async label=>{const s=await state();stages[label]={project:s.project,folder:s.folder};await save();return s.project};
const choose=async f=>{await app.evaluate((_,p)=>globalThis.__boundaries.pick=p,f);await w.locator('#choose').click();await wait(async()=>(await state()).folder===f,'select');};
const drain=()=>app.evaluate(()=>globalThis.__boundaries.opens.splice(0));
async function record(key,file){const prompt='Call files_read for the selected file exactly once. Return a Markdown heading containing the literal line from its text field.';const run=await submit(prompt,file);const trace=await collect();for(const q of trace){q.bodySHA256=digest(q.body);q.bodyBase64=Buffer.from(q.body).toString('base64')};records[key]={run,trace,opens:await drain(),events:events(run.id),markdown:run.status==='Завершено'?await fs.readFile(run.result,'utf8'):null};await save();return records[key]}
const oldHistory=id=>dbRead(db=>({row:db.prepare('select * from runs where id=?').get(id),events:db.prepare('select * from events where run=? order by seq').all(id)}));
const originals=async()=>Object.fromEntries(await Promise.all(Object.keys(text).map(async n=>{const f=path.join(folder,n),s=await fs.stat(f);return [n,[s.dev,s.ino,s.size,s.mtimeMs,digest(await fs.readFile(f))]]})));
try{await fs.mkdir(folder);await fs.mkdir(other);for(const [n,b] of Object.entries(text))await fs.writeFile(path.join(folder,n),b);proof.origBefore=await originals();await start();await choose(folder);await w.locator('#reload').click();await w.locator('#model').selectOption(model);await wait(async()=>(await state()).project.connection?.id===model,'model');for(const n of [keep,drop]){await w.locator('#sourceFile').fill(n);await w.locator('#addSource').click();await wait(async()=>(await state()).project.sources.some(x=>x.file===n&&x.enabled),'source')};const pre=await snap('both');const old=await record('before',drop);assert.equal(old.run.status,'Завершено');const history=oldHistory(old.run.id);
await w.locator('#sources > div').filter({hasText:drop}).getByRole('button',{name:'Отозвать источник'}).click();await wait(async()=>(await state()).project.sources.find(x=>x.file===drop)?.enabled===0,'revoke');await snap('revoked');await close();await start();await snap('restart');await choose(other);await snap('away');await choose(folder);await snap('returned');assert.deepEqual(await collect(),[]);proof.switchOpens=await drain();const fresh=await record('after',keep);assert.equal(fresh.run.status,'Завершено');await app.evaluate((_,drop)=>globalThis.__boundaries.negative=drop,drop);const neg=await record('negative',keep);assert.notEqual(neg.run.status,'Завершено');assert.equal(neg.trace.length,1);assert.equal(neg.opens.includes(path.join(folder,drop)),false);proof.origAfter=await originals();assert.deepEqual(proof.origBefore,proof.origAfter);assert.deepEqual(oldHistory(old.run.id),history);assert.equal(await fs.readFile(old.run.result,'utf8'),old.markdown);proof.historyUnchanged=true;await save();console.log(Object.fromEntries(Object.entries(records).map(([k,v])=>[k,[v.run.id,v.run.status,v.run.result]])))}finally{await close();await save()}
