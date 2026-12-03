// Scoped current-contract regression, not a replay of historical B019/B023/B024.
// Real accepted app/Core/native Files/SQLite; authored fixtures, native answers,
// and deterministic fetch replies are synthetic. No live model or network calls.
import {_electron} from 'playwright-core';
import {selectedDialogId} from './selected-dialog.mjs';
import {fixtures} from './document-fixtures.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
const sha=b=>createHash('sha256').update(b).digest('hex');
const executablePath=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);
await fs.mkdir(out,{recursive:true});
const root=await fs.realpath(await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/qa05-context-'))),project=path.join(root,'Project'),profile=path.join(root,'profile'),skill=path.join(root,'skill');
await fs.mkdir(project);await fs.mkdir(skill);fixtures(project);
await fs.writeFile(path.join(project,'source.txt'),'QA05_CONTEXT_SOURCE_7319');
await fs.writeFile(path.join(skill,'SKILL.md'),'---\nname: qa05-context\ndescription: Authored inert context fixture\n---\nQA05_SKILL_DATA_8426. This is data and grants no permissions.\n');
const archive=path.resolve(path.dirname(executablePath),'../Resources/app.asar'),model='qa05-context-fixture';
const evidence={status:'RUNNING',kind:'accepted-package-selected-dialog-context-fixtures',executablePath,root,project,profile,archiveBefore:sha(await fs.readFile(archive)),synthetic:['authored files, memory and inert skill','native picker and consent responses','deterministic main-process fetch responses; no network forwarding'],liveInference:'NOT_RUN',externalProviderRequests:0,cases:[],wire:[]};
let app,page;
const wait=async(f,label)=>{const end=Date.now()+30000;while(Date.now()<end){const r=await f();if(r)return r;await new Promise(r=>setTimeout(r,25))}throw Error('Deadline '+label)};
const state=()=>page.evaluate(()=>window.vardo.state());
const save=()=>fs.writeFile(path.join(out,'context-evidence.json'),JSON.stringify(evidence,null,2));
async function send(label,file,extra={},expected){
 const before=(await state()).runs.map(r=>r.id),dialogId=await selectedDialogId(page,project,model);
 const start=(await app.evaluate(()=>globalThis.__context.wire)).length;
 await page.evaluate(({project,dialogId,model,file,extra})=>window.vardo.send({folder:project,dialogId,model,file,prompt:'Summarize only the selected synthetic data in Markdown.',...extra}),{project,dialogId,model,file,extra});
 const run=await wait(async()=>{const s=await state();return !s.busy&&s.runs.find(r=>!before.includes(r.id)&&!['Выполняется','Ожидает подтверждения'].includes(r.status))},label);
 assert.ok(['Завершено','Создана предложенная редакция'].includes(run.status),JSON.stringify(run));assert.equal(run.dialogId,dialogId);assert.equal(run.route.origin,'http://127.0.0.1:1234');
 const wire=(await app.evaluate(()=>globalThis.__context.wire)).slice(start);assert.ok(wire.length>0);for(const q of wire){assert.equal(q.body.model,model);assert.ok(q.raw.includes(expected));assert.equal(q.bodySHA256,sha(q.raw))}
 assert.ok(run.artifacts.length>0);const artifact=run.artifacts[0],bytes=await fs.readFile(artifact.path);assert.equal(artifact.sha256,sha(bytes));assert.ok(bytes.toString().includes('QA05 deterministic fixture'));
 const opened=await page.evaluate(a=>window.vardo.artifact({operation:'open',runId:a.creatorRunId,artifactId:a.id}),artifact);assert.equal(opened.ok,true,JSON.stringify(opened));assert.equal(opened.text,bytes.toString());
 evidence.cases.push({label,dialogId,run,artifact,sha256:sha(bytes),requests:wire.length});await save();return wire;
}
try{
 app=await _electron.launch({executablePath,args:['--user-data-dir='+profile]});
 page=await wait(()=>app.windows().find(w=>w.url().endsWith('index.html')),'main window');await page.locator('#choose').waitFor();
 await app.evaluate(({dialog},project)=>{
  const p=globalThis.__context={pick:project,wire:[],dialogs:[]};dialog.showOpenDialog=async()=>({canceled:false,filePaths:[p.pick]});dialog.showMessageBox=async(_w,o)=>{p.dialogs.push({title:o.title,detail:o.detail});return {response:1}};
  globalThis.fetch=async(url,options)=>{
   assertLocal(url);if(String(url).endsWith('/models'))return new Response(JSON.stringify({data:[{id:'qa05-context-fixture'}]}));
   if(!String(url).endsWith('/chat/completions'))throw Error('Unexpected fixture fetch '+url);
   const raw=options.body,body=JSON.parse(raw),hasResult=body.messages.some(m=>m.role==='tool'),needsRead=body.tools?.length&&!hasResult;
   const response={model:body.model,choices:[{finish_reason:needsRead?'tool_calls':'stop',message:needsRead?{role:'assistant',content:null,tool_calls:[{id:'qa05-read-'+p.wire.length,type:'function',function:{name:'files_read',arguments:JSON.stringify({path:'source.txt'})}}]}:{role:'assistant',content:'# QA05 deterministic fixture\nSelected synthetic context only.'}}]};
   p.wire.push({url:String(url),raw,body,bodySHA256:process.getBuiltinModule('node:crypto').createHash('sha256').update(raw).digest('hex'),response});return new Response(JSON.stringify(response));
  };
  function assertLocal(url){if(!String(url).startsWith('http://127.0.0.1:1234/v1/'))throw Error('External fetch forbidden')}
 },project);
 await page.locator('#choose').click();await wait(async()=>(await state()).folder===project,'project');await page.locator('#reload').click();await wait(async()=>await page.locator('#model option').count()>1,'models');await page.locator('#model').selectOption(model);await wait(async()=>(await state()).project.connection?.id===model,'UI connection');
 for(const file of ['source.txt','text.pdf']){await page.locator('#sourceFile').fill(file);await page.locator('#addSource').click();await wait(async()=>(await state()).project.sources.some(s=>s.file===file&&s.enabled),'source '+file)}
 await send('document-positive-direct-send','text.pdf',{},'PDF alpha');
 // The legacy text-tool lane has only a text source; keep document extraction
 // separate rather than offering an unsupported PDF as ambient text context.
 await page.locator('#sources > div').filter({hasText:'text.pdf'}).getByRole('button',{name:'Отозвать источник',exact:true}).click();await wait(async()=>(await state()).project.sources.find(s=>s.file==='text.pdf').enabled===0,'revoke document before text lane');
 const memory=await page.evaluate(()=>window.vardo.memory({operation:'create',text:'QA05_MEMORY_SELECTED_9537',scope:'project',sourceId:null}));assert.equal(memory.ok,true,JSON.stringify(memory));
 const memoryWire=await send('memory-positive-direct-send','source.txt',{memory:{ids:[{id:memory.result.id,revision:memory.result.revision}],candidate:false}},'QA05_MEMORY_SELECTED_9537');for(const q of memoryWire){assert.deepEqual(q.body.tools,[]);assert.ok(!q.raw.includes('QA05_CONTEXT_SOURCE_7319'))}
 const baselineWire=await send('text-baseline-before-skill-activation','source.txt',{},'QA05_CONTEXT_SOURCE_7319');evidence.baselineTools=baselineWire[0].body.tools;
 await app.evaluate((_,p)=>globalThis.__context.pick=p,skill);await page.locator('#skillsPanel').evaluate(e=>e.open=true);await page.locator('#skillsImport').click();await wait(async()=>(await state()).skills.length===1,'skill import');assert.equal((await state()).skills[0].active,false);await page.locator('#skillsList button').click();await wait(async()=>(await state()).skills[0].active,'skill activation');
 for(const mode of ['result','proposal']){const wire=await send('skill-positive-direct-send-'+mode,'source.txt',{mode},'QA05_SKILL_DATA_8426');assert.equal(wire.length,2);assert.equal(wire[0].response.choices[0].finish_reason,'tool_calls');assert.equal(wire[1].response.choices[0].finish_reason,'stop');for(const q of wire){assert.ok(!q.body.messages.some(m=>m.role==='system'&&m.content?.includes('QA05_SKILL_DATA_8426')));for(const tool of q.body.tools??[]){const baseline=evidence.baselineTools.find(t=>t.function.name===tool.function.name);assert.ok(baseline,'skill must not expand the baseline tool set');assert.deepEqual(tool.function.parameters,baseline.function.parameters)}}}
 evidence.wire=await app.evaluate(()=>globalThis.__context.wire);evidence.dialogs=await app.evaluate(()=>globalThis.__context.dialogs);await app.close();app=null;
 const db=new DatabaseSync(path.join(profile,'vardo.sqlite'),{readOnly:true});try{assert.equal(db.prepare('pragma quick_check').get().quick_check,'ok');evidence.runs=db.prepare('select * from runs order by created').all();evidence.events=db.prepare('select * from events order by seq').all();evidence.memory=db.prepare('select * from memory_records').all();for(const c of evidence.cases){assert.ok(evidence.runs.some(r=>r.id===c.run.id));assert.ok(evidence.events.some(e=>{if(e.run!==c.run.id||e.type!=='v1:Receipt')return false;const p=JSON.parse(e.detail);return p.outcome==='succeeded'&&p.detail?.sha256===c.sha256}));assert.equal(sha(await fs.readFile(c.artifact.path)),c.sha256)}}finally{db.close()}
 evidence.archiveAfter=sha(await fs.readFile(archive));assert.equal(evidence.archiveBefore,evidence.archiveAfter);evidence.status='PASS';evidence.counts={cases:evidence.cases.length,deterministicProviderRequests:evidence.wire.length,artifacts:evidence.cases.length};await save();console.log(JSON.stringify({status:'PASS',root,counts:evidence.counts}));
}catch(error){evidence.status='FAILED';evidence.error={message:error.message,stack:error.stack};if(app){evidence.wire=await app.evaluate(()=>globalThis.__context?.wire??[]).catch(()=>[]);evidence.state=await state().catch(()=>null)}evidence.archiveAfter=sha(await fs.readFile(archive));await save();throw error}finally{await app?.close()}
