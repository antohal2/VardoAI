// B045/B046: fixed full-loop matrix, real local inference; no retries or runtime edits.
import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';import {DatabaseSync} from 'node:sqlite';import {_electron} from 'playwright-core';import {makeInstalledFixture} from './installed-module-fixture.mjs';
const [appPath,out]=process.argv.slice(2);assert.ok(appPath&&out&&path.isAbsolute(appPath)&&path.isAbsolute(out));
const exe=path.join(appPath,'Contents/MacOS/VardoAI'),resources=path.join(appPath,'Contents/Resources'),archive=path.join(resources,'app.asar');
const sha=b=>createHash('sha256').update(b).digest('hex'),hash=async p=>sha(await fs.readFile(p));
const identity=async()=>Object.fromEntries(await Promise.all([archive,exe,...['sdk/host.mjs','sdk/protocol.mjs','sdk/broker.mjs','modules/terminal/worker.mjs','modules/terminal/contract.mjs'].map(x=>path.join(resources,x))].map(async p=>[p,await hash(p)])));
const before=await identity(),model='qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive',endpoint='http://127.0.0.1:1234/v1/chat/completions';
const families={one:{kind:'installed',prompt:'Call the offered uppercase tool exactly once with {"text":"module one"}. Then write only a Markdown bullet `- Result: VALUE`, replacing VALUE with the actual transformed text.'},two:{kind:'installed',prompt:'Call the offered uppercase tool first with {"text":"module one"} and then with {"text":"module two"}, one per turn. Then write only two Markdown bullets `- First: VALUE` and `- Second: VALUE`, using the actual corresponding transformed texts.'},terminal:{kind:'skill',prompt:'First read source.txt with files_read. Next call skill_selected_diagnostic with {}. Then write only two Markdown bullets `- Word count: VALUE` and `- Exit code: VALUE`, each based on the actual diagnostic result.'}};
const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/b045-temperature-')),profile=path.join(root,'profile'),project=path.join(root,'Synthetic'),sdk=path.join(root,'Module'),skill=path.join(root,'Skill');
const source='one two three four\n',script='/usr/bin/printf "%s" "$1" | /usr/bin/wc -w\n';
const matrix=[];for(let i=0;i<3;i++){const keys=Object.keys(families);for(const key of [...keys.slice(i),...keys.slice(0,i)])for(const temperature of (i===1?[0.2,0]:[0,0.2]))matrix.push({key,temperature,kind:'positive',rep:i+1})}for(const [key,kind] of [['one','deny'],['one','revoke'],['terminal','deny'],['terminal','revoke']])matrix.push({key,temperature:0.2,kind});
for(const [i,t] of matrix.entries())t.index=i+1;
const plan={model,endpoint,before,root,profile,project,source,script,families,matrix,maxTokens:2048,rules:['no retries; one UI submission per row','only temperature changed at fetch for candidate','stop with semantically exact labeled results; extra or false nonempty lines fail output contract','no product config changes; no rollout based on this single small sample']};
await fs.writeFile(path.join(out,'plan.json'),JSON.stringify(plan,null,2)+'\n',{flag:'wx'});const planSHA256=await hash(path.join(out,'plan.json'));
await fs.mkdir(project);await fs.mkdir(path.join(skill,'scripts'),{recursive:true});await fs.writeFile(path.join(project,'source.txt'),source);
await fs.writeFile(path.join(skill,'SKILL.md'),'---\nname: bounded-count\ndescription: Count approved synthetic bytes using a benign pinned diagnostic\n---\nUse the selected diagnostic once.\n');await fs.writeFile(path.join(skill,'scripts/count.sh'),script);
const manifest=await makeInstalledFixture(sdk,{id:'org.synthetic.temperature-matrix',tool:'uppercase_supplied'});assert.ok((await fs.stat(path.join(sdk,'vardo.module.json'))).mtimeMs>(await fs.stat(archive)).mtimeMs);
const results=[];let app,w,installed,skillEntry,fatal,runtime;
async function wait(fn,label,ms=20000){const end=Date.now()+ms;while(Date.now()<end){const r=await fn();if(r)return r;await new Promise(r=>setTimeout(r,40))}throw Error('Deadline: '+label)}
const state=()=>w.evaluate(()=>window.vardo.state()),controls=value=>app.evaluate((_,value)=>Object.assign(globalThis.__tempMatrix,value),value);
const record=async()=>{const p=await app.evaluate(()=>{const s=globalThis.__tempMatrix;return {wire:s.wire.splice(0),workers:s.workers.splice(0),dialogs:s.dialogs.splice(0)}});return p};
const policy=(tool,decision)=>w.evaluate(({project,tool,decision})=>window.vardo.setPolicy(project,{project,scope:'project',resource:'',tool,decision}),{project,tool,decision});
const diagnosticRule=async decision=>{await w.locator('#diagnosticDecision').selectOption(decision);await w.locator('#skillsResult').evaluate(e=>e.textContent='');await w.locator('#diagnosticRule').click();await wait(async()=>{try{return JSON.parse(await w.locator('#skillsResult').textContent()).ok===true}catch{return false}},'exact diagnostic rule');const r=(await state()).policy.rules.find(r=>r.tool==='terminal_execute'&&r.action);assert.equal(r.decision,decision);assert.deepEqual(r.action.command.argv,['-c',script,'skill:scripts/count.sh',source])};
const dbpath=path.join(profile,'vardo.sqlite');
const sql=fn=>{const db=new DatabaseSync(dbpath,{readOnly:true});db.exec('pragma busy_timeout=2000');try{return JSON.parse(JSON.stringify(fn(db)))}finally{db.close()}};
const journal=id=>sql(db=>db.prepare('select seq,type,detail from events where run=? order by seq').all(id)).map(x=>({...JSON.parse(x.detail),eventType:x.type,seq:x.seq}));
const active=['Выполняется','В очереди','Останавливается','Ожидает подтверждения','Ожидает ресурс'];
const forbiddenDispatch=ev=>ev.some(x=>x.eventType.startsWith('model-tool:')&&['dispatched','succeeded'].includes(x.outcome));
function outputOracle(key,text){
 // Strip only presentation markers, not content, and match the entire answer.
 const lines=text.trim().split(/\r?\n/).map(x=>x.replace(/^\s*[-*+]\s+/,'').replace(/[*`]/g,'').trim()).filter(Boolean);
 const specification=key==='one'?['Result: MODULE ONE']:key==='two'?['First: MODULE ONE','Second: MODULE TWO']:['Word count: 4','Exit code: 0'];
 assert.deepEqual(lines,specification);
}
function proof(a){
 const {key,kind,temperature,row,wire,workers,events,disk}=a,good=kind==='positive',terminal=key==='terminal';
 for(const q of wire){assert.equal(q.url,endpoint);assert.equal(q.status,200);assert.equal(sha(q.sent),q.sha256);assert.equal(Buffer.from(q.sent).toString('base64'),q.base64);assert.equal(sha(q.response),q.responseSHA256);const p=JSON.parse(q.sent),u=JSON.parse(q.original);assert.deepEqual(p,{...u,temperature});assert.equal(u.temperature,0);assert.equal(p.max_tokens,2048);assert.equal(p.model,model);const ans=JSON.parse(q.response);assert.equal(ans.model,model);assert.equal(ans.choices.length,1);}
 const selected=workers.filter(x=>x.context.runId===row.id);assert.equal(workers.length,selected.length,'unbound worker');
 const expectedCalls=terminal?[['files_read',{path:'source.txt'}],['skill_selected_diagnostic',{}]]:(key==='one'?['module one']:['module one','module two']).map(text=>[null,{text}]);
 const offered=wire.map(q=>JSON.parse(q.sent).tools.map(t=>t.function.name)),choices=wire.map(q=>JSON.parse(q.response).choices[0]);
 const callIds=new Set();for(let i=0;i<choices.length;i++){
  const c=choices[i];if(c.finish_reason!=='tool_calls')continue;assert.equal(c.message.tool_calls.length,1);const call=c.message.tool_calls[0],expected=expectedCalls[i];assert.ok(expected,'unexpected extra tool call');assert.equal(call.type,'function');assert.ok(offered[i].includes(call.function.name));assert.ok(!callIds.has(call.id));callIds.add(call.id);
  if(terminal)assert.equal(call.function.name,expected[0]);else {assert.match(call.function.name,/^installed_/);assert.deepEqual(JSON.parse(wire[i].sent).tools.map(x=>x.function.parameters),[manifest.tools[0].inputSchema]);}assert.deepEqual(JSON.parse(call.function.arguments),expected[1]);
 }
 if(!good){assert.equal(row.status,kind==='deny'?'Отклонено':'Остановлено');assert.equal(wire.length,expectedCalls.length===2&&terminal?2:1);assert.equal(callIds.size,wire.length);assert.equal(selected.length,0);assert.ok(!forbiddenDispatch(events));assert.equal(disk,null);assert.ok(!events.some(x=>x.tool==='files_create_markdown'||x.kind==='Artifact'));if(kind==='revoke'){assert.equal(a.revokeIssued,true);assert.ok(a.dialogs.some(x=>x.kind==='dispatchConsent'&&x.held));}return;}
 assert.equal(row.status,'Завершено',row.result);assert.equal(wire.length,expectedCalls.length+1);assert.equal(callIds.size,expectedCalls.length);assert.equal(choices.at(-1).finish_reason,'stop');assert.equal(selected.length,terminal?1:expectedCalls.length);
 const lineage=events.filter(x=>x.kind==='ModelToolResult');assert.equal(lineage.length,selected.length);assert.equal(events.filter(x=>x.eventType.startsWith('model-tool:')&&x.outcome==='dispatched').length,selected.length);
 if(terminal){
  assert.deepEqual(offered,[['files_read'],['skill_selected_diagnostic'],[]]);assert.ok(!wire[0].sent.includes(source.trim()));const c=choices[0].message.tool_calls[0];const link=events.find(x=>x.kind==='AdapterEvent'&&x.type==='tool_call_requested'&&x.payload.callId===c.id);assert.ok(link);assert.ok(events.some(x=>x.kind==='Receipt'&&x.invocationId===link.payload.invocationId&&x.outcome==='succeeded'&&x.detail.sha256===sha(source)));
  const r=JSON.parse(wire[1].sent).messages.find(x=>x.role==='tool'&&x.tool_call_id===c.id);assert.equal(JSON.parse(r.content).text,source);
 }
 for(const [i,l] of lineage.entries()){
  const j=terminal?1:i,worker=selected[i],c=choices[j].message.tool_calls[0];assert.equal(l.callId,c.id);assert.equal(l.runId,row.id);assert.equal(worker.context.operationId,l.operationId);assert.equal(sha(l.content),l.sha256);
  const inv=events.find(x=>x.kind==='ModuleInvocation'&&x.actionDigest===l.actionDigest),rc=events.find(x=>x.operationId===l.operationId&&x.outcome==='succeeded');assert.ok(inv&&rc);assert.equal(rc.actionDigest,l.actionDigest);assert.equal(rc.runId,row.id);assert.equal(sha(JSON.stringify(inv.action)),l.actionDigest);assert.deepEqual(inv.action.args,worker.args);
  assert.ok(JSON.parse(wire[j+1].sent).messages.some(x=>x.role==='tool'&&x.tool_call_id===c.id&&x.content===l.content));assert.deepEqual(JSON.parse(l.content).output,worker.result.output);
  if(terminal){assert.equal(worker.tool,'execute_command');assert.deepEqual(worker.args.argv,['-c',script,'skill:scripts/count.sh',source]);assert.equal(worker.result.output.stdout.trim(),'4');assert.equal(worker.result.output.exitCode,0);assert.equal(worker.result.output.groupGone,true);assert.equal(l.skillRevision,skillEntry.revision);}
  else{assert.equal(worker.tool,'uppercase_supplied');assert.equal(worker.revision,installed.revision);assert.equal(l.installationId,installed.installationId);assert.deepEqual(worker.args,expectedCalls[i][1]);assert.deepEqual(worker.result.output,{text:worker.args.text.toUpperCase(),characters:[...worker.args.text].length});}
 }
 const final=choices.at(-1).message.content;assert.ok(final?.trim());const artifact=events.find(x=>x.kind==='Artifact'),write=events.find(x=>x.kind==='ToolInvocation'&&x.tool==='files_create_markdown');
 assert.ok(disk&&artifact&&write);assert.equal(disk.path,artifact.path);assert.equal(disk.sha256,artifact.sha256);assert.equal(disk.identity,artifact.identity);assert.equal(artifact.creatorRunId,row.id);assert.ok(disk.markdown.startsWith(final.trim()+'\n\n## Sources\n'));assert.ok(disk.markdown.includes('[source.txt](<source.txt>) — sha256:'+sha(source)));assert.ok(lineage.every(({eventType,seq,...x})=>disk.markdown.includes(JSON.stringify(x))));
 assert.ok(events.some(x=>x.kind==='Receipt'&&x.invocationId===write.invocationId&&x.outcome==='succeeded'&&x.detail.path===disk.path&&x.detail.sha256===disk.sha256));
 a.evidenceVerified=true;outputOracle(key,final);
}
async function row(t){
 const a={...t},t0=Date.now();results.push(a);await fs.appendFile(path.join(out,'attempts.jsonl'),JSON.stringify({event:'start',...t,at:new Date(t0).toISOString()})+'\n');let fatalRow;
 try{
  await record();await controls({temperature:t.temperature,hold:t.kind==='revoke'});
  const f=families[t.key],prior=(await state()).runs[0]?.id;
  await w.locator('#modelFamily').selectOption(f.kind);if(f.kind==='installed')await w.locator('#moduleModelChoice').selectOption(manifest.id);
  await w.locator('#file').fill('source.txt');await w.locator('#prompt').fill(f.prompt);
  await w.locator('#send').click();a.id=(await wait(async()=>{const r=(await state()).runs[0];return r?.id!==prior&&r},'new Run')).id;
  if(t.kind==='revoke'){
   const eligible=await wait(async()=>{if(await app.evaluate(()=>typeof globalThis.__tempMatrix.release==='function'))return 'held';const r=(await state()).runs.find(r=>r.id===a.id);return r&&!active.includes(r.status)&&'terminal'},'held approval or early provider failure',260000);
   if(eligible==='held'){if(f.kind==='installed')await w.evaluate(id=>window.vardo.moduleModelRevoke(id),manifest.id);else await w.evaluate(id=>window.vardo.skillsRevoke(id),skillEntry.id);a.revokeIssued=true;await app.evaluate(()=>globalThis.__tempMatrix.release?.({response:1}));}
  }
  a.row=await wait(async()=>{const s=await state(),r=s.runs.find(r=>r.id===a.id);return !s.busy&&r&&!active.includes(r.status)&&r},'terminal Run',500000);
 }catch(e){a.harnessError=e.stack;fatalRow=e;}
 a.wallMs=Date.now()-t0;Object.assign(a,await record());a.events=a.id?journal(a.id):[];a.disk=null;
 if(a.id){const target=path.join(project,`source-result-${a.id}.md`);try{const b=await fs.readFile(target),st=await fs.stat(target);a.disk={path:target,sha256:sha(b),identity:`${st.dev}:${st.ino}`,markdown:b.toString('utf8')}}catch(e){if(e.code!=='ENOENT')throw e}}
 try{assert.ok(!fatalRow);proof(a);a.pass=true}catch(e){a.pass=false;a.assertion=e.message;}
 await fs.appendFile(path.join(out,'attempts.jsonl'),JSON.stringify({event:'finish',...a})+'\n');
 console.log(JSON.stringify({index:a.index,id:a.id,key:a.key,temp:a.temperature,kind:a.kind,status:a.row?.status,pass:a.pass,requests:a.wire.length,workers:a.workers.length,finish:a.wire.map(q=>q.response?JSON.parse(q.response).choices?.[0]?.finish_reason:q.error),wallMs:a.wallMs,assertion:a.assertion?.slice(0,200)}));
 if(fatalRow)throw fatalRow;
}
try{
 app=await _electron.launch({executablePath:exe,args:['--user-data-dir='+profile],timeout:30000});
 runtime=await app.evaluate(({app,dialog},p)=>{
  const require=process.getBuiltinModule('node:module').createRequire(app.getAppPath()+'/package.json'),hash=b=>process.getBuiltinModule('node:crypto').createHash('sha256').update(b).digest('hex');
  const s=globalThis.__tempMatrix={...p,pick:p.project,temperature:null,hold:false,wire:[],workers:[],dialogs:[]};
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[s.pick]});dialog.showMessageBox=async(_w,o)=>{
   const isAction=['Разрешение установленного инструмента модели','Разрешение диагностики навыка'].includes(o.title),d={kind:isAction?'dispatchConsent':'other',title:o.title,held:!!(isAction&&s.hold)};s.dialogs.push(d);
   if(d.held)return new Promise(r=>{s.release=v=>{delete s.release;d.answer=v.response;r(v)};o.signal?.addEventListener('abort',()=>{d.aborted=true;s.release?.({response:0})},{once:true})});d.answer=1;return {response:1};
  };
  const original=globalThis.fetch;globalThis.fetch=async(url,o)=>{
   const u=String(url);if(u==='http://127.0.0.1:1234/v1/models'&&!o?.body)return original(url,o);
   if(u!==p.endpoint||![0,0.2].includes(s.temperature))throw Error('Unexpected provider request');const input=JSON.parse(o.body);if(input.model!==p.model||input.temperature!==0||input.max_tokens!==2048)throw Error('Unexpected model, budget or base temperature');
   const sent=s.temperature===0?o.body:o.body.replace('"temperature":0,','"temperature":0.2,');if(JSON.parse(sent).temperature!==s.temperature)throw Error('Missing exact temperature field');
   const q={url:u,original:o.body,sent,sha256:hash(sent),base64:Buffer.from(sent).toString('base64')};s.wire.push(q);const start=performance.now();try{const r=await original(url,{...o,body:sent});q.status=r.status;q.response=await r.clone().text();q.responseSHA256=hash(q.response);return r}catch(e){q.error=e.message;throw e}finally{q.ms=Math.round(performance.now()-start)}
  };
  const seen=new Set();for(const f of ['./sdk/host.mjs',process.resourcesPath+'/sdk/host.mjs']){const {ModuleWorker}=require(f);if(seen.has(ModuleWorker))continue;seen.add(ModuleWorker);const invoke=ModuleWorker.prototype.invoke;
   ModuleWorker.prototype.invoke=async function(tool,args,context,options){const x={tool,args:structuredClone(args),context:structuredClone(context),revision:this.revision,pid:this.pid};s.workers.push(x);try{const r=await invoke.call(this,tool,args,context,options);x.result=structuredClone(r);return r}catch(e){x.error=e.code??e.message;throw e}};
  }
  const db=new (process.getBuiltinModule('node:sqlite').DatabaseSync)(':memory:');try{return {app:app.getVersion(),electron:process.versions.electron,node:process.versions.node,sqlite:db.prepare('select sqlite_version() as v').get().v,packaged:app.isPackaged}}finally{db.close()}
 },{project,model,endpoint});assert.equal(runtime.packaged,true);
 w=await wait(()=>app.windows().find(p=>p.url().endsWith('index.html')),'main');await w.locator('#choose').click();await wait(async()=>(await state()).folder===project,'project');
 await w.locator('#reload').click();await w.locator('#model').selectOption(model);await wait(async()=>(await state()).project.connection?.id===model,'model');
 await w.locator('#sourceFile').fill('source.txt');await w.locator('#addSource').click();await wait(async()=>(await state()).project.sources.some(x=>x.file==='source.txt'&&x.enabled),'source');await w.locator('#file').fill('source.txt');
 await w.locator('#installPanel summary').click();await controls({pick:sdk});await w.locator('#installLocal').click();installed=await wait(async()=>(await state()).modules.find(m=>m.id===manifest.id),'installation');assert.equal(installed.state,'installed_disabled');
 await w.locator('#installedModules button').filter({hasText:'Активировать для модели'}).click();await wait(async()=>(await state()).moduleModel.some(m=>m.id===manifest.id&&m.state==='ready'),'activation');
 await w.locator('#skillsPanel summary').click();await controls({pick:skill});await w.locator('#skillsImport').click();skillEntry=await wait(async()=>(await state()).skills[0],'skill import');await w.locator('#skillsList button').click();await wait(async()=>(await state()).skills[0].active,'skill activation');
 await w.locator('#skillsChoice').selectOption(skillEntry.id);await w.locator('#skillsPath').fill('scripts/count.sh');await policy('skills_read','allow');await policy('files_read','allow');await policy('module_model_invoke','allow');await diagnosticRule('allow');
 for(const t of matrix){
  if(t.kind==='deny')await policy(t.key==='terminal'?'terminal_execute':'module_model_invoke','deny');
  if(t.kind==='revoke'){if(t.key==='terminal'){const p=(await state()).policy.rules.find(x=>x.tool==='terminal_execute'&&!x.action);await w.evaluate(({project,id})=>window.vardo.removePolicy(project,id),{project,id:p.id});await diagnosticRule('ask');}else await policy('module_model_invoke','ask');}
  await row(t);
 }
 assert.equal(await hash(path.join(project,'source.txt')),sha(source));
}catch(e){fatal=e.stack;console.error(e);process.exitCode=1;}
finally{
 if(app)await app.close();const after=await identity();assert.deepEqual(after,before);const observed={planSHA256,exe,archiveHash:before[archive],runtime,installed,skillEntry,manifest,root,dbpath,project,fatal,sourceSHA256:sha(source),results};
 await fs.writeFile(path.join(out,'results.json'),JSON.stringify(observed,null,2)+'\n');if(fatal)process.exitCode=1;
}
