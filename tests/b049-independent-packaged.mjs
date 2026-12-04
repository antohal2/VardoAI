// B049 scoped independent stdio evidence. Never accesses Mail tools or real data.
import {_electron} from 'playwright-core';
import {selectedDialogId} from './selected-dialog.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
const sha=b=>createHash('sha256').update(b).digest('hex');
const repo=path.resolve(import.meta.dirname,'..');
const executablePath=path.resolve(process.argv[2]??path.join(repo,'dist/qa05-dialogs-9LxMja/VardoAI-darwin-arm64/VardoAI.app/Contents/MacOS/VardoAI'));
const out=path.resolve(process.argv[3]??path.join(repo,'dist/b049-independent'));
await fs.mkdir(out,{recursive:true});
const root=await fs.realpath(await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/b049-independent-'))),project=path.join(root,'Synthetic'),profile=path.join(root,'profile');
await fs.mkdir(project);await fs.writeFile(path.join(project,'source.txt'),'B049_SYNTHETIC_INDEPENDENT_ONLY\n');
await fs.writeFile(path.join(root,'mail-config.json'),JSON.stringify({write_enabled:false,require_allowlist:true,allowed_accounts:[],allowed_mailboxes:[],audit_directory:path.join(root,'audit')}));
const mailRoot='/Users/apetrenko/dev/mail-mcp',mail=path.join(mailRoot,'dist/index.js'),sdk=path.join(mailRoot,'node_modules/@modelcontextprotocol/sdk'),weather=path.join(sdk,'dist/esm/examples/server/mcpServerOutputSchema.js');
const node=await fs.realpath(process.execPath),observer=path.join(repo,'tests/b049-independent-stdio-observer.mjs');
const archive=path.resolve(path.dirname(executablePath),'../Resources/app.asar');
const e={status:'RUNNING',scope:'Independent official SDK example, not production third-party service; Mail discovery only',root,project,profile,executablePath,archiveBefore:sha(await fs.readFile(archive)),provenance:{mailPackage:JSON.parse(await fs.readFile(path.join(mailRoot,'package.json'),'utf8')).version,sdkPackage:JSON.parse(await fs.readFile(path.join(sdk,'package.json'),'utf8')).version,mailEntry:mail,weatherEntry:weather,files:{}},cases:[],dialogs:[],wire:[],synthetic:['isolated project/profile/home/tmp/config','native picker and exact consent responses injected','passive unchanged stdio byte forwarding and fetch response observation'],mailToolsAllowed:false,noAutomaticRetry:true,modelVertical:'NOT_RUN',liveInference:'NOT_RUN'};
for(const f of [mail,weather,observer,path.join(mailRoot,'src/index.ts'),path.join(mailRoot,'src/tools.ts'),path.join(mailRoot,'src/config.ts'),path.join(mailRoot,'src/compiled-scripts.ts')])e.provenance.files[f]=sha(await fs.readFile(f));
let app,w;
const wait=async(f,label,ms=30000)=>{const end=Date.now()+ms;while(Date.now()<end){const v=await f();if(v)return v;await new Promise(r=>setTimeout(r,40))}throw Error('Deadline '+label)};
const state=()=>w.evaluate(()=>window.vardo.state());
const save=()=>fs.writeFile(path.join(out,'evidence.json'),JSON.stringify(e,null,2));
async function snapshot(name){await w.screenshot({path:path.join(out,name+'.png'),fullPage:true});e[name]=await w.evaluate(()=>document.body.innerText)}
async function rpcLog(mode){try{const rows=(await fs.readFile(path.join(root,mode+'-stdio.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);const messages={};for(const direction of ['host-to-server','server-to-host']){const raw=Buffer.concat(rows.filter(r=>r.direction===direction).map(r=>Buffer.from(r.base64,'base64'))).toString();messages[direction]=raw.trim()?raw.trim().split('\n').map(JSON.parse):[]}return {rows,messages,calls:messages['host-to-server'].filter(r=>r.method==='tools/call')}}catch(err){if(err.code==='ENOENT')return {rows:[],messages:{},calls:[]};throw err}}
async function connect(mode,entry){const c={transport:'stdio',command:node,args:[observer,mode,root,entry],cwd:root,protocolVersion:'2025-11-25'};await w.locator('#mcpConfig').fill(JSON.stringify(c));await w.locator('#mcpConnect').click();await wait(async()=>!(await state()).busy,'connect '+mode);const r=JSON.parse(await w.locator('#mcpResult').textContent());e.cases.push({label:mode+'-discovery',result:r});await save();return r}
try{
 app=await _electron.launch({executablePath,args:['--user-data-dir='+profile]});
 w=await wait(()=>app.windows().find(p=>p.url().endsWith('index.html')),'main window');await w.locator('#choose').waitFor();
 await app.evaluate(({dialog,app},p)=>{const o=globalThis.__b049={dialogs:[],wire:[],decision:'allow'};dialog.showOpenDialog=async()=>({canceled:false,filePaths:[p.project]});dialog.showMessageBox=async(_w,opt)=>{const response=opt.title==='Разрешение MCP'&&o.decision==='deny'?0:1;o.dialogs.push({title:opt.title,message:opt.message,detail:opt.detail,response,time:new Date().toISOString()});return {response}};const original=globalThis.fetch;globalThis.fetch=async(url,options)=>{if(!String(url).startsWith('http://127.0.0.1:1234/v1/'))throw Error('Nonlocal provider forbidden');const q={url:String(url),body:options?.body??null};o.wire.push(q);const r=await original(url,options);q.status=r.status;q.response=await r.clone().text();return r};const fs=process.getBuiltinModule('node:fs');o.packagedModelTools=fs.readFileSync(app.getAppPath()+'/core/model-tools.mjs','utf8');}, {project});
 await w.locator('#choose').click();await wait(async()=>(await state()).folder===project,'project');await w.locator('#mcpPanel').evaluate(el=>el.open=true);
 // The executable does dictionary compilation, never osascript, during startup.
 const mr=await connect('mail',mail);e.mail=await rpcLog('mail');assert.equal(e.mail.calls.length,0);if(mr.ok){assert.equal(mr.result.serverInfo.version,e.provenance.mailPackage);await w.evaluate(id=>window.vardo.mcpRevoke(id),mr.result.id)}await snapshot('mail-discovery');
 const wr=await connect('weather',weather);assert.equal(wr.ok,true,JSON.stringify(wr));const conn=wr.result;e.weatherConnection=conn;assert.deepEqual(conn.serverInfo,{name:'mcp-output-schema-high-level-example',version:'1.0.0'});
 await w.locator('#mcpConnection').selectOption(conn.id);await w.locator('#mcpTool').fill('get_weather');await w.locator('#mcpArgs').fill(JSON.stringify({city:'B049_SYNTHETIC_CITY',country:'ZZ'}));
 await w.evaluate(project=>window.vardo.setPolicy(project,{project,scope:'project',resource:'',tool:'mcp_call',decision:'ask'}),project);
 const before=(await state()).runs.map(r=>r.id);await app.evaluate(()=>globalThis.__b049.decision='deny');await w.locator('#mcpCall').click();await wait(async()=>!(await state()).busy,'denied call');const denied=(await state()).runs.find(r=>!before.includes(r.id));assert.equal(denied.status,'Отклонено');assert.equal((await rpcLog('weather')).calls.length,0);e.cases.push({label:'independent-exact-action-declined',run:denied,wireCalls:0});await snapshot('denied');await save();
 const next=(await state()).runs.map(r=>r.id);await app.evaluate(()=>globalThis.__b049.decision='allow');await w.locator('#mcpCall').click();await wait(async()=>!(await state()).busy,'allowed call');const allowed=(await state()).runs.find(r=>!next.includes(r.id));assert.equal(allowed.status,'Завершено',allowed.result);const weatherLog=await rpcLog('weather');assert.equal(weatherLog.calls.length,1);assert.deepEqual(weatherLog.calls[0].params,{name:'get_weather',arguments:{city:'B049_SYNTHETIC_CITY',country:'ZZ'}});const output=JSON.parse(allowed.result);assert.deepEqual(JSON.parse(output.content[0].text),output.structuredContent);e.cases.push({label:'independent-exact-action-approved',run:allowed,wireCalls:1,result:output});await snapshot('allowed');await save();
 // Read-only package identity and supported adapter check: no rewrite or alias.
 const source=await app.evaluate(()=>globalThis.__b049.packagedModelTools);e.packagedModelToolsSHA256=sha(source);e.echoOnlyAdapter=source.includes("check(tool==='echo','UNSUPPORTED_MODEL_TOOL')");assert.equal(e.echoOnlyAdapter,true);e.modelVertical='BLOCKED_UNSUPPORTED_MODEL_TOOL';e.blocker="Accepted packaged createMCPModelTools requires tool==='echo'; safe independent SDK example only provides get_weather. No package alteration or tool relabeling permitted.";
 // A real selected QA05 dialog, without substituting model replies. Catalogue GET
 // verifies endpoint availability separately from the blocked model/tool vertical.
 await w.locator('#reload').click();const model='qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive';await wait(async()=>await w.locator('#model option').evaluateAll((els,m)=>els.some(e=>e.value===m),model),'actual LM Studio catalogue');
 await w.locator('#localModel').fill(model);await w.locator('#localOrigin').fill('http://127.0.0.1:1234');await w.locator('#localConnection').click();await wait(async()=>(await state()).dialogState.connections.length===1,'local connection');await w.locator('#dialogCreate').click();await wait(async()=>(await state()).dialogState.activeDialogId,'QA05 dialog');e.dialogId=await selectedDialogId(w,project,model);e.model=model;await snapshot('qa05-selected-dialog');
 e.status='PARTIAL_MODEL_ADAPTER_BLOCKED';
}catch(err){e.status='FAILED';e.error={message:err.message,stack:err.stack};process.exitCode=1;}
finally{
 if(app){e.state=await state().catch(()=>null);const capture=await app.evaluate(()=>({dialogs:globalThis.__b049?.dialogs??[],wire:globalThis.__b049?.wire??[]})).catch(()=>({}));Object.assign(e,capture);await w?.screenshot({path:path.join(out,'final-ui.png'),fullPage:true}).catch(()=>{});await app.close();}
 e.mail=await rpcLog('mail');e.weather=await rpcLog('weather');
 try{const db=new DatabaseSync(path.join(profile,'vardo.sqlite'),{readOnly:true});e.durable={runs:db.prepare('select * from runs order by created').all(),events:db.prepare('select * from events order by seq').all(),quickCheck:db.prepare('pragma quick_check').get()};db.close()}catch(err){e.databaseError=err.message}
 e.archiveAfter=sha(await fs.readFile(archive));assert.equal(e.archiveAfter,e.archiveBefore);for(const [f,h]of Object.entries(e.provenance.files))assert.equal(sha(await fs.readFile(f)),h);e.counts={mailToolCalls:e.mail.calls.length,independentToolCalls:e.weather.calls.length,providerCompletionRequests:e.wire.filter(q=>q.url.endsWith('/chat/completions')).length};await save();console.log(JSON.stringify({status:e.status,blocker:e.blocker,error:e.error,out,root,counts:e.counts}));
}
