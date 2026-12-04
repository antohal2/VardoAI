// GUI-free read-only preflight; does not launch VardoAI or a native dialog.
import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';
const evidence=await fs.realpath(process.argv[2]),m=JSON.parse(await fs.readFile(path.join(evidence,'prepared.json'),'utf8'));
assert.equal(m.status,'PREPARED_NOT_ARMED_NO_APP_NO_SEND');assert.equal(m.deadlineStarted,false);
for(const name of ['READY.json','arm.lock']){try{await fs.access(path.join(evidence,name));assert.fail(name+' already exists')}catch(e){if(e.code!=='ENOENT')throw e}}
const db=new DatabaseSync(path.join(m.profile,'vardo.sqlite'),{readOnly:true});let rows;
try{rows=Object.fromEntries(['runs','project_sources','tool_policies','dialogs','dialog_selection','local_connections'].map(t=>[t,db.prepare('select * from '+t).all()]))}finally{db.close()}
assert.equal(rows.runs.length,0);assert.equal(rows.project_sources.length,1);assert.equal(rows.project_sources[0].file,'source.txt');assert.equal(rows.project_sources[0].enabled,1);assert.equal(rows.tool_policies.length,1);assert.equal(rows.tool_policies[0].tool,'files_read');assert.equal(rows.tool_policies[0].decision,'ask');assert.equal(rows.tool_policies[0].resource,m.protectedPath);assert.equal(rows.dialogs.length,1);assert.equal(rows.dialogs[0].id,m.dialog.id);assert.equal(rows.dialog_selection[0].dialog,m.dialog.id);assert.equal(rows.local_connections[0].origin,m.origin);
execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',m.package.bundle]);
for(const [file,expected]of [[path.join(m.package.bundle,'Contents/Resources/app.asar'),m.package.archiveSHA256],[path.join(m.package.bundle,'Contents/MacOS/VardoAI'),m.package.executableSHA256]])assert.equal(createHash('sha256').update(await fs.readFile(file)).digest('hex'),expected);
const processes=execFileSync('/bin/ps',['-axo','pid=,command='],{encoding:'utf8'}).split('\n').filter(x=>x.includes('/Contents/MacOS/VardoAI')&&x.includes('--user-data-dir='+m.profile));assert.equal(processes.length,0,'Owned profile must not be running');
const passiveSelfProbe=JSON.parse(execFileSync(m.passiveObserver,[],{encoding:'utf8',timeout:3000}));assert.equal(passiveSelfProbe.activatesApplication,false);assert.equal(passiveSelfProbe.observerPID,passiveSelfProbe.targetPID);
const result={status:'PREPARED_VERIFIED_NOT_ARMED_LIVE_NOT_RUN',at:new Date().toISOString(),evidence,rows,package:m.package,ownedAppProcesses:processes,passiveSelfProbe};
await fs.writeFile(path.join(evidence,'preparation-verification.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({status:result.status,evidence,runs:rows.runs.length,sources:rows.project_sources.length,askRules:rows.tool_policies.length,ownedAppProcesses:processes.length,AXTrusted:passiveSelfProbe.accessibilityTrusted},null,2));
