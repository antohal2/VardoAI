// Provider-free final-app samples. Historical harnesses/reports are never overwritten.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const repo=path.resolve(import.meta.dirname,'..');
const app=await fs.realpath(process.argv[2]??'dist/qa05-dialogs-9LxMja/VardoAI-darwin-arm64/VardoAI.app');
const exe=path.join(app,'Contents/MacOS/VardoAI');
const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/qa05-integrations-'));
const sha=x=>createHash('sha256').update(x).digest('hex');
const archive=path.join(app,'Contents/Resources/app.asar'),before=sha(await fs.readFile(archive));
await fs.symlink(path.join(repo,'node_modules'),path.join(root,'node_modules'));
const families={sdk:'module-packaged.mjs',terminal:'terminal-packaged.mjs',mcp:'mcp-packaged.mjs',background:'background-lifecycle-packaged.mjs',interactive:'interactive-lane-packaged.mjs'};
const inventory=[];
for(const name of (await fs.readdir(path.join(repo,'tests'))).filter(n=>/^(sdk|module|install|installed|terminal|interactive|mcp|protected-mcp|background|schedules|schedule-ui|occurrences)/.test(n))){
 const text=await fs.readFile(path.join(repo,'tests',name),'utf8');
 inventory.push({file:'tests/'+name,sha256:sha(text),directSends:[...text.matchAll(/window\.vardo\.send\(/g)].length,dialogIdMentions:[...text.matchAll(/dialogId/g)].length,hardcodedDist:text.includes('dist/VardoAI-darwin-arm64'),historicalReportWrites:[...text.matchAll(/docs\/reports\/[A-Z0-9_]+\.json/g)].map(m=>m[0]),liveMarkers:/Real LM Studio|real LM Studio|live inference/i.test(text),sampled:Object.values(families).includes(name)});
}
await fs.writeFile(path.join(root,'inventory.json'),JSON.stringify(inventory,null,2));
const results=[];
function replace(s,old,value){assert.ok(s.includes(old),'Missing harness anchor: '+old.slice(0,100));return s.replace(old,value)}
for(const [family,file] of Object.entries(families).filter(([family])=>!process.env.QA05_FAMILIES||process.env.QA05_FAMILIES.split(',').includes(family))){
 let source=await fs.readFile(path.join(repo,'tests',file),'utf8');
 const originalHash=sha(source),output=path.join(root,family+'.json');
 source=source.replace(/from '(\.\.?\/[^']+)'/g,(_m,p)=>`from '${new URL(p,'file://'+path.join(repo,'tests',file)).href}'`);
 source=source.replace("require('../desktop/store.cjs')",`require(${JSON.stringify(path.join(repo,'desktop/store.cjs'))})`);
 if(family!=='interactive'&&family!=='background')source=replace(source,"path.resolve('dist/VardoAI-darwin-arm64/VardoAI.app/Contents/MacOS/VardoAI')",JSON.stringify(exe));
 source=source.replace(/'docs\/reports\/[A-Z0-9_]+\.json'/g,JSON.stringify(output));
 if(family==='mcp')source=replace(source,"await app.evaluate(()=>globalThis.__mcpProbe.hold=true);", "await rule('ask');await app.evaluate(()=>globalThis.__mcpProbe.hold=true);");
 if(family==='background'){
  source=replace(source,"assert.ok(executablePath.includes('/.hermes/cache/scratch/b032-build-'));",'');
  source=replace(source,"store.select(A);",`store.setPolicy(A,{project:A,scope:'project',resource:'',tool:'files_read',decision:'allow'});store.addLocalConnection(A,{model:'fixture',origin:'http://127.0.0.1:65534'});store.createDialog(A);store.select(A);`);
  source=replace(source,"const bytes=await fs.readFile(run.result)","assert.equal(read(db=>db.prepare('select count(*) n from run_dialog_bindings where run=?').get(run.id).n),0);const bytes=await fs.readFile(run.result)");
  source=replace(source,"const build=JSON.parse(await fs.readFile(path.join(executablePath.split('/dist/')[0],'B032-build.json'),'utf8'));assert.equal(sha(await fs.readFile(build.sharedArchive)),build.sharedArchiveBefore);",`const build={acceptedApp:${JSON.stringify(app)},archiveHash,scheduledPath:'legacy schedule-specific LM endpoint, explicit withoutLocalLMRoute; active dialog points at unused 65534',noDialogBinding:true};`);
 }
 if(family==='interactive'){
  // Deterministic provider only; actual Files/SDK/Terminal dispatch remains untouched.
  source=replace(source,"const response=await original(url,options);",`const body=options?.body?JSON.parse(options.body):null;let payload;if(!body)payload={data:[{id:'qa05-fixture'}]};else {const name=body.tools?.[0]?.function?.name;const call=name==='files_read'?{name,arguments:JSON.stringify({path:'source.txt'})}:name==='skill_selected_diagnostic'?{name,arguments:'{}'}:null;payload={model:'qa05-fixture',choices:[{finish_reason:call?'tool_calls':'stop',message:call?{role:'assistant',content:null,tool_calls:[{id:'qa05-'+name,type:'function',function:call}]}:{role:'assistant',content:'# Synthetic deterministic diagnostic completed: 4 words, exit 0'}}]}}const response=new Response(JSON.stringify(payload),{status:200,headers:{'content-type':'application/json'}});`);
  // Initial discovery can precede instrumentation; explicitly refresh it afterward.
  source=replace(source,"await w.waitForFunction(()=>document.querySelector('#model').options.length>1);", "await w.evaluate(()=>window.vardo.models());await w.locator('#reload').click();await w.waitForFunction(()=>document.querySelector('#model').options.length>1);");
  source=source.replaceAll("'live-","'fixture-").replace('Real LM Studio and Core/Terminal/HTTP.','Synthetic provider and real Core/Terminal/HTTP.');
  source=source.replace("kind:'coordinated-interactive-real-model-Core-pinned-skill-Terminal-protected-MCP'","kind:'synthetic-provider-packaged-Core-pinned-skill-Terminal'").replace("'passive forwarding fetch/worker/journal observation; no model/transport response substitution'","'deterministic synthetic provider responses; real Files/SDK/Terminal dispatch; no live inference'");
 }
 const staged=path.join(root,family+'.mjs');await fs.writeFile(staged,source);
 const args=family==='interactive'?[staged,app,output,'--sequential-only']:[staged];
 const log=await fs.open(path.join(root,family+'.log'),'w');
 const start=Date.now();const child=spawn(process.execPath,args,{cwd:repo,env:{...process.env,TMPDIR:path.join(os.homedir(),'.hermes/cache/scratch'),B032_EXECUTABLE:exe},stdio:['ignore',log.fd,log.fd]});
 const exit=await new Promise(resolve=>{const timer=setTimeout(()=>child.kill('SIGTERM'),family==='interactive'?240000:150000);child.on('exit',(code,signal)=>{clearTimeout(timer);resolve({code,signal})})});await log.close();
 const evidence=await fs.readFile(output,'utf8').then(JSON.parse,()=>null);
 results.push({family,originalHarness:'tests/'+file,originalHash,staged,stagedHash:sha(source),output,log:path.join(root,family+'.log'),...exit,elapsedMs:Date.now()-start,status:evidence?.status??(exit.code===0?'PASS':'FAIL'),caseCount:evidence?.cases?.length??0,evidenceRoot:evidence?.root,syntheticProvider:family==='interactive'||family==='background'});
 console.log(JSON.stringify(results.at(-1)));
 await fs.writeFile(path.join(root,'summary.json'),JSON.stringify({app,archive,before,results},null,2));
}
const after=sha(await fs.readFile(archive));assert.equal(after,before);
await fs.writeFile(path.join(root,'summary.json'),JSON.stringify({app,archive,before,after,unchanged:true,inventory:path.join(root,'inventory.json'),results},null,2));
console.log(JSON.stringify({root,results,unchanged:true}));
process.exitCode=results.some(r=>r.code!==0)?1:0;
