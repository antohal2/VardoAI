// Installed-copy GUI acceptance. Never builds, seeds a Store, or substitutes live replies.
import {_electron} from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
import {shellWindow} from './desktop-smoke-window.mjs';
const repo=path.resolve(import.meta.dirname,'..');
const baseline=path.resolve(process.argv[2]??path.join(repo,'dist/b038-focus-return/build-final/VardoAI-darwin-arm64/VardoAI.app'));
const mode=process.argv[3]??'live';assert.ok(['live','fixture'].includes(mode));
const expected='394dbc228f9c39654574f24a9950d328cebd3227481c00de4160c5dde2feab5e';
const root=await fs.mkdtemp(path.join(process.env.HOME,'VardoAI-B034-'));
const bundle=path.join(root,'Applications/VardoAI.app'),profile=path.join(root,'profile'),project=path.join(root,'Synthetic Project'),pkg=path.join(root,'Post-build local module'),cwd=path.join(root,'Unrelated working directory'),evidence=path.join(root,'PRIMARY');
await fs.mkdir(path.dirname(bundle),{recursive:true});await fs.mkdir(evidence);await fs.mkdir(project);await fs.mkdir(cwd);
await fs.writeFile(path.join(project,'source.txt'),'SYNTHETIC_B034_SOURCE: installation continuity only.\n');
const sha=b=>createHash('sha256').update(b).digest('hex'),hash=async p=>sha(await fs.readFile(p));
const archive=path.join(bundle,'Contents/Resources/app.asar'),executable=path.join(bundle,'Contents/MacOS/VardoAI');
assert.equal(await hash(path.join(baseline,'Contents/Resources/app.asar')),expected);
execFileSync('/usr/bin/ditto',[baseline,bundle]);
// Copy already accepted compatible bytes, not a freshly invented module.
const sourcePackage=path.join(repo,'dist/b050-rvz5sb/fixture');await fs.mkdir(pkg);
for(const f of ['vardo.module.json','worker.mjs'])await fs.copyFile(path.join(sourcePackage,f),path.join(pkg,f));
const manifest=JSON.parse(await fs.readFile(path.join(pkg,'vardo.module.json'),'utf8'));
const r={schema:1,mode,root,bundle,profile,project,cwd,evidence,baseline,expected,executable,sourcePackage,manifest,synthetic:['fresh empty profile and authored source','native directory picker answers','native exact-preview consent answers (response 1)','passive forwarding fetch/SDK observations'],steps:[],launches:[],runs:[],errors:[],wire:[],workers:[],dialogs:[],screenshots:[]};
if(mode==='fixture')r.synthetic.push('separate deterministic loopback model server; NOT live LM Studio');
const save=async(name,value)=>fs.writeFile(path.join(evidence,name),JSON.stringify(value,null,2));
const persist=()=>save('report.json',r);
const step=async(name,fn)=>{const x={name,at:new Date().toISOString()};r.steps.push(x);try{x.facts=await fn();x.status='PASS'}catch(e){x.status='FAIL';x.error=e.stack;throw e}finally{await persist()}};
async function wait(fn,label,ms=30000){const end=Date.now()+ms;while(Date.now()<end){const v=await fn();if(v)return v;await new Promise(r=>setTimeout(r,80))}throw Error('TIMEOUT '+label)}
let app,w,server,origin='http://127.0.0.1:1234',model,launchIndex=0,installation;
const state=()=>w.evaluate(()=>window.vardo.state());
async function shot(name){const file=path.join(evidence,name+'.png');await w.screenshot({path:file});await fs.writeFile(path.join(evidence,name+'.aria.yml'),await w.locator('body').ariaSnapshot());r.screenshots.push(file)}
async function reveal(id){const l=w.locator('#'+id);for(const d of (await l.locator('xpath=ancestor::details').all()).reverse())if(await d.getAttribute('open')===null)await d.locator(':scope > summary').click();return l}
async function collect(){if(!app)return;const p=await app.evaluate(()=>{const p=globalThis.__b034,q={wire:p.wire,workers:p.workers,dialogs:p.dialogs};p.wire=[];p.workers=[];p.dialogs=[];return q});for(const key of ['wire','workers','dialogs'])r[key].push(...p[key]);await persist()}
async function launch(){
 launchIndex++;const logfile=path.join(evidence,'launch-'+launchIndex+'.log');
 const env={HOME:process.env.HOME,USER:process.env.USER,LOGNAME:process.env.LOGNAME,PATH:'/usr/bin:/bin:/usr/sbin:/sbin',TMPDIR:path.join(process.env.HOME,'.hermes/cache/scratch'),LANG:'en_US.UTF-8'};
 app=await _electron.launch({executablePath:executable,cwd,env,args:['--user-data-dir='+profile],timeout:40000});
 for(const stream of [app.process().stdout,app.process().stderr])stream?.on('data',b=>fs.appendFile(logfile,b));
 await app.context().tracing.start({screenshots:true,snapshots:true,sources:true});w=await shellWindow(app,false);
 w.on('pageerror',e=>r.errors.push({launch:launchIndex,error:e.stack}));
 await app.evaluate(({app,dialog},p)=>{
  const probe=globalThis.__b034={...p,pick:p.project,wire:[],workers:[],dialogs:[]};
  dialog.showOpenDialog=async(_w,o)=>{probe.dialogs.push({kind:'picker',options:o,path:probe.pick});return {canceled:false,filePaths:[probe.pick]}};
  dialog.showMessageBox=async(_w,o)=>{probe.dialogs.push({kind:'consent',title:o.title,message:o.message,detail:o.detail,buttons:o.buttons,response:1});return {response:1}};
  const original=globalThis.fetch;globalThis.fetch=async(url,options)=>{if(!String(url).startsWith(probe.origin+'/v1/'))throw Error('B034 nonselected endpoint refused');const q={launch:p.launch,url:String(url),body:options?.body??null,at:new Date().toISOString()};probe.wire.push(q);try{const response=await original(url,options);q.status=response.status;q.response=await response.clone().text();return response}catch(e){q.error=e.message;throw e}};
  const req=process.getBuiltinModule('node:module').createRequire(app.getAppPath()+'/package.json'),{ModuleWorker}=req('./sdk/host.mjs'),invoke=ModuleWorker.prototype.invoke;
  ModuleWorker.prototype.invoke=async function(tool,args,context,options){const e={tool,args:structuredClone(args),context:structuredClone(context),revision:this.revision,pid:this.pid};probe.workers.push(e);try{e.process=process.getBuiltinModule('node:child_process').execFileSync('/bin/ps',['-p',String(this.pid),'-o','pid=,ppid=,command='],{encoding:'utf8'});e.cwd=process.getBuiltinModule('node:child_process').execFileSync('/usr/sbin/lsof',['-a','-p',String(this.pid),'-d','cwd','-Fn'],{encoding:'utf8'});const x=await invoke.call(this,tool,args,context,options);e.result=structuredClone(x);return x}catch(error){e.error=error.code??error.message;throw error}};
 },{project,origin,launch:launchIndex});
 const info=await app.evaluate(({app})=>({pid:process.pid,execPath:process.execPath,argv:process.argv,cwd:process.cwd(),resourcesPath:process.resourcesPath,appPath:app.getAppPath(),userData:app.getPath('userData'),versions:process.versions,arch:process.arch,packaged:app.isPackaged}));
 info.openDatabase=execFileSync('/usr/sbin/lsof',['-a','-p',String(info.pid),'-Fn'],{encoding:'utf8'}).split('\n').filter(x=>x.includes('vardo.sqlite'));
 info.process=execFileSync('/bin/ps',['-p',String(info.pid),'-o','pid=,ppid=,command='],{encoding:'utf8'});info.env=env;r.launches.push(info);
 assert.equal(info.execPath,executable);assert.equal(info.cwd,cwd);assert.equal(info.userData,profile);assert.ok(info.openDatabase.some(x=>x==='n'+path.join(profile,'vardo.sqlite')));await persist();
}
async function close(){if(!app)return;await collect();await app.context().tracing.stop({path:path.join(evidence,'launch-'+launchIndex+'-trace.zip')});await app.close();app=null}
async function activate(){await w.locator('#openSettings').click();await reveal('installLocal');await w.locator('#installedModules button').filter({hasText:'Активировать для модели'}).click();await wait(async()=>(await state()).moduleModel.length===1,'module ready');await shot('module-active-launch-'+launchIndex);await w.locator('#closeSettings').click()}
async function run(label,text){
 await reveal('modelFamily');await w.locator('#modelFamily').selectOption('installed');
 // The module selector lives in the settings drawer; choose it through visible UI.
 await w.locator('#openSettings').click();await reveal('moduleModelChoice');await w.locator('#moduleModelChoice').selectOption(manifest.id);await w.locator('#closeSettings').click();
 await w.locator('#prompt').fill('Call the selected installed module exactly once with {"text":"'+text+'"}. Report its actual uppercase text in short Markdown. Do not call another tool.');await w.locator('#file').fill('source.txt');
 const before=(await state()).runs.map(x=>x.id);await collect();const wireStart=r.wire.length;
 await w.locator('#send').click();const id=await wait(async()=>{const s=await state();return s.runs.find(x=>!before.includes(x.id))?.id},'new run');
 await wait(async()=>{const s=await state(),x=s.runs.find(x=>x.id===id);return !s.busy&&x&&!['Выполняется','Ожидает подтверждения'].includes(x.status)},'terminal run',180000);
 await collect();const final=(await state()).runs.find(x=>x.id===id);const record={label,id,run:final,wireStart,wireEnd:r.wire.length};r.runs.push(record);await shot(label+'-result');
 if(final.artifacts.length){record.markdown=await fs.readFile(final.result,'utf8');record.artifactHash=await hash(final.result);await fs.copyFile(final.result,path.join(evidence,label+'-result.md'))}
 await persist();return record;
}
try{
 await step('candidate identity signature and post-build copied fixture',async()=>{execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',bundle]);r.identity={asar:await hash(archive),executable:await hash(executable),signature:spawnSync('/usr/bin/codesign',['-dv','--verbose=4',bundle],{encoding:'utf8'}).stderr,sourceCommit:execFileSync('/usr/bin/git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim(),packageFiles:{}};for(const f of ['vardo.module.json','worker.mjs'])r.identity.packageFiles[f]=await hash(path.join(pkg,f));assert.equal(r.identity.asar,expected);assert.ok((await fs.stat(path.join(pkg,'worker.mjs'))).mtimeMs>(await fs.stat(archive)).mtimeMs);return r.identity});
 if(mode==='fixture'){model='b034-continuity-fixture';let n=0;server=http.createServer(async(req,res)=>{let raw='';for await(const b of req)raw+=b;res.setHeader('content-type','application/json');if(req.method==='GET')return res.end(JSON.stringify({data:[{id:model}]}));const b=JSON.parse(raw),done=b.messages.some(m=>m.role==='tool'),text=b.messages.map(m=>m.content??'').join('\n').includes('module second')?'module second':'module first';const reply={model,choices:[{finish_reason:done?'stop':'tool_calls',message:done?{role:'assistant',content:'# Synthetic fixture result\n\n'+text.toUpperCase()}:{role:'assistant',content:null,tool_calls:[{id:'b034-fixture-'+(++n),type:'function',function:{name:b.tools[0].function.name,arguments:JSON.stringify({text})}}]}}]};res.end(JSON.stringify(reply))});await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port}
 else {const models=await (await fetch(origin+'/v1/models')).json();r.liveCatalogue=models;model=models.data.find(x=>!x.id.includes('embedding')).id;r.lmStudioVersion=execFileSync('/usr/libexec/PlistBuddy',['-c','Print CFBundleShortVersionString','/Applications/LM Studio.app/Contents/Info.plist'],{encoding:'utf8'}).trim()}
 r.origin=origin;r.model=model;
 await step('first genuine empty profile and visible setup project action',async()=>{assert.equal(await fs.stat(profile).then(()=>true,()=>false),false);await launch();const s=await state();r.emptyState=s;assert.equal(s.folder,null);assert.equal(s.runs.length,0);assert.equal(s.modules.length,0);assert.equal(await w.locator('#setupNext').textContent(),'Выбрать проект');assert.equal(await w.locator('#send').isDisabled(),true);await shot('01-true-empty-first-launch');await w.locator('#setupNext').click();await wait(async()=>(await state()).folder===project,'project');return {empty:true,nextAction:'Выбрать проект'}});
 await step('GUI local connection dialog and source onboarding',async()=>{await w.locator('#setupNext').click();await w.locator('#localModel').fill(model);await w.locator('#localOrigin').fill(origin);await w.locator('#localConnection').click();await wait(async()=>(await state()).dialogState.defaultConnectionId,'connection');await w.locator('#closeSettings').click();await wait(async()=>await w.locator('#setupNext').textContent()==='Новый диалог','new dialog');await w.locator('#setupNext').click();await wait(async()=>(await state()).dialogState.activeDialogId,'dialog');await w.locator('#setupNext').click();await w.locator('#sourceFile').fill('source.txt');await w.locator('#addSource').click();await wait(async()=>(await state()).project.sources.length===1,'source');await w.locator('#closeSettings').click();r.onboarded=await state();await shot('02-onboarding-complete');return r.onboarded.dialogState});
 await step('GUI local review install disabled then separate activation',async()=>{await app.evaluate((_,p)=>globalThis.__b034.pick=p,pkg);await w.locator('#openSettings').click();await reveal('installLocal');await w.locator('#installLocal').click();await wait(async()=>(await state()).modules.length===1,'installed');installation=(await state()).modules[0];r.installation=installation;assert.equal(installation.state,'installed_disabled');assert.equal((await state()).moduleModel.length,0);await shot('03-installed-disabled');await w.locator('#closeSettings').click();await activate();return installation});
 await step('first explicit model Core module task',async()=>{const x=await run('first','module first');r.beforeRestart=await state();return {id:x.id,status:x.run.status,artifact:x.run.result}});
 await step('installed-copy restart project dialog route module and no replay',async()=>{await close();r.preRestartSnapshot=path.join(evidence,'pre-restart.sqlite');execFileSync('/usr/bin/sqlite3',[path.join(profile,'vardo.sqlite'),"VACUUM INTO '"+r.preRestartSnapshot.replaceAll("'","''")+"'"]);await launch();await new Promise(r=>setTimeout(r,1500));await collect();r.idleRestartSnapshot=path.join(evidence,'idle-restart.sqlite');execFileSync('/usr/bin/sqlite3',[path.join(profile,'vardo.sqlite'),"VACUUM INTO '"+r.idleRestartSnapshot.replaceAll("'","''")+"'"]);const s=await state();r.afterRestart=s;assert.equal(s.folder,project);assert.equal(s.dialogState.activeDialogId,r.beforeRestart.dialogState.activeDialogId);assert.deepEqual(s.dialogState,r.beforeRestart.dialogState);assert.equal(s.runs.length,r.beforeRestart.runs.length);assert.equal(s.modules[0].installationId,installation.installationId);assert.equal(s.modules[0].revision,installation.revision);r.restartActivation={before:r.beforeRestart.moduleModel,after:s.moduleModel,note:'Activation is explicitly session-scoped; reset is observed, not called retained activation.'};assert.equal(s.moduleModel.length,0);assert.equal(r.wire.filter(q=>q.launch===2&&q.body).length,0);await shot('04-restarted-history');return {runIds:s.runs.map(x=>x.id),noReplayPosts:0,moduleState:s.modules[0].state,activationCount:s.moduleModel.length}});
 await step('open historical first result through GUI',async()=>{const x=r.runs[0];if(!x.run.artifacts.length)return {status:'BLOCKED',reason:'First live Run did not create an artifact'};await w.locator('[data-artifact-id="'+x.run.artifacts[0].id+'"]').click();await wait(async()=>await w.locator('#artifactText').textContent()===x.markdown,'historical artifact');await shot('05-first-result-open-after-restart');const resultShot=path.join(evidence,'05-first-result-full-text.png');await w.locator('#artifactText').screenshot({path:resultShot});r.screenshots.push(resultShot);await w.locator('#artifactBack').click();return {id:x.id,sha256:x.artifactHash}});
 await step('separate explicit reactivation and second new task',async()=>{await activate();const x=await run('second','module second');assert.notEqual(x.id,r.runs[0].id);r.finalState=await state();assert.equal(r.finalState.runs.filter(y=>y.prompt===r.runs[0].run.prompt).length,1);return {id:x.id,status:x.run.status}});
 r.status=r.runs.every(x=>x.run.status==='Завершено'&&x.run.artifacts.length)?'PASS':'LIVE_GENERATION_FAILED';
}catch(e){r.status='FAIL';r.fatal=e.stack;if(w)await shot('failure').catch(()=>{});}
finally{
 await close().catch(e=>r.closeError=e.stack);if(server){server.closeAllConnections();await new Promise(r=>server.close(r))}
 r.finalIdentity={asar:await hash(archive),baseline:await hash(path.join(baseline,'Contents/Resources/app.asar'))};assert.equal(r.finalIdentity.asar,expected);assert.equal(r.finalIdentity.baseline,expected);
 // Durable independent readback is produced without constructing the product Store.
 const db=path.join(profile,'vardo.sqlite');try{execFileSync('/usr/bin/sqlite3',[db,"VACUUM INTO '"+path.join(evidence,'profile.sqlite').replaceAll("'","''")+"'"],{encoding:'utf8'});r.database=db;r.snapshot=path.join(evidence,'profile.sqlite')}catch(e){r.databaseError=e.message}
 await persist();const out=path.join(repo,'dist/b034-local-install');await fs.mkdir(out,{recursive:true});await fs.copyFile(path.join(evidence,'report.json'),path.join(out,mode+'-'+path.basename(root)+'.json'));console.log(JSON.stringify({status:r.status,root,evidence,report:path.join(evidence,'report.json'),runs:r.runs.map(x=>({id:x.id,status:x.run.status})),fatal:r.fatal},null,2));if(r.status!=='PASS')process.exitCode=1;
}
