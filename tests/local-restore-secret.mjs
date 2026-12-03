// Separate synthetic profile. Exercise a real credential import concurrently with an online DB snapshot.
import {launchSecretIsolated,cleanupSyntheticSecret} from './secret-isolated-launch.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
const [exe,out]=process.argv.slice(2);assert.ok(exe&&out,'usage: node tests/local-restore-secret.mjs packaged-executable new-output.json');
const root=await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/backup-secret-')),project=path.join(root,'Synthetic'),tokenFile=path.join(root,'private-input'),namespace='VardoAI Secret Diagnostic Synthetic '+randomUUID();
const canary=Buffer.from(randomBytes(32).toString('hex')),hash=b=>createHash('sha256').update(b).digest('hex');let app,report;
try {
 await fs.mkdir(project);await fs.writeFile(tokenFile,canary,{mode:0o600,flag:'wx'});
 app=await launchSecretIsolated({executablePath:path.resolve(exe),root,namespace});const w=await app.firstWindow();await w.locator('#choose').waitFor();
 await app.evaluate(({dialog},dest)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dest]})},project);await w.evaluate(()=>window.vardo.choose());assert.equal(await w.evaluate(async()=>(await window.vardo.state()).folder),project);
 await app.evaluate(({dialog},dest)=>{dialog.showMessageBox=async(_w,o)=>({response:o.title==='MCP · импорт Bearer'?1:0});dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dest]})},tokenFile);
 const provision=await w.evaluate(()=>window.vardo.mcpCredentialImport({transport:'http',url:'http://127.0.0.1:65534/mcp',protocolVersion:'2025-11-25',allowInsecureLoopback:true,auth:{type:'bearer',credentialRef:'pending'}}));assert.equal(provision.ok,true,provision.code);assert.notEqual(provision.configuration.auth.credentialRef,'pending');
 const record=await app.evaluate(({app},dir)=>{const load=process.getBuiltinModule('node:module').createRequire(app.getAppPath()+'/package.json'),db=new (process.getBuiltinModule('node:sqlite').DatabaseSync)(app.getPath('userData')+'/vardo.sqlite',{readOnly:true});try{return load('./desktop/storage-schema.cjs').snapshot(db,dir)}finally{db.close()}},path.join(root,'snapshot'));
 const members=(await fs.readdir(path.dirname(record))).sort();assert.deepEqual(members,['store.sqlite','store.sqlite.json']);for(const file of members){const bytes=await fs.readFile(path.join(path.dirname(record),file));for(const encoding of ['utf8','utf16le','base64']){const needle=encoding==='base64'?Buffer.from(canary.toString('base64')):Buffer.from(canary.toString(),encoding);assert.equal(bytes.includes(needle),false,'credential canary present in snapshot')}}
 const revoked=await w.evaluate(ref=>window.vardo.mcpCredentialRevoke(ref),provision.configuration.auth.credentialRef);assert.equal(revoked.ok,true);
 report={status:'PASS',root,archive:hash(await fs.readFile(path.resolve(path.dirname(exe),'../Resources/app.asar'))),members,scope:JSON.parse(await fs.readFile(record+'.json')).scope,importedBeforeSnapshot:true,revokedAfterSnapshot:true,encodingsScanned:['utf8','utf16le','base64'],plaintextMatches:0,credentialSourceOutsideSnapshot:true};
} finally {canary.fill(0);await fs.rm(tokenFile,{force:true});try{await app?.close()}finally{const clean=cleanupSyntheticSecret(namespace);assert.equal(clean.status,'ABSENT_VERIFIED');if(report){report.isolatedNamespaceRemoved=clean.status;await fs.writeFile(out,JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify(report))}}}
