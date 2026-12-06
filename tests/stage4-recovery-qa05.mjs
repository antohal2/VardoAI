// Offline rehearsal only. Never open a product Store on the historical profile.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import storeModule from '../desktop/store.cjs';
import {readDB,sha,verifyDirectory} from './qa05-update-verify.mjs';
const archive=process.argv[2];if(!archive)throw Error('Pass the B034 QA05 PRIMARY-portable synthetic evidence directory');
const manifest=fs.readFileSync(path.join(archive,'portable-manifest.json'));assert.equal(sha(manifest),'1761dbf5830309ea4d7560155127298a7deda9686db0715ab26ffe0e9df0e5dc');
const root=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/s18-b034-'));
try{
 const copy=path.join(root,'evidence');fs.mkdirSync(copy,{mode:0o700});fs.writeFileSync(path.join(copy,'portable-manifest.json'),manifest,{flag:'wx',mode:0o600});
 for(const row of JSON.parse(manifest).files){const bytes=fs.readFileSync(path.join(archive,row.path));assert.equal(sha(bytes),row.sha256);const name=path.join(copy,row.path);fs.mkdirSync(path.dirname(name),{recursive:true,mode:0o700});fs.writeFileSync(name,bytes,{flag:'wx',mode:0o600})}
 const historical=verifyDirectory(copy,{live:false});assert.equal(historical.status,'PASS');
 const destdir=path.join(root,'new-closed-profile'),src=path.join(copy,'old-supported-snapshot/store.sqlite'),dest=path.join(destdir,'vardo.sqlite'),current=path.join(copy,'target-closed.sqlite');const unchanged=sha(fs.readFileSync(current));
 fs.mkdirSync(destdir,{mode:0o700});storeModule.Store.restore(src,dest);assert.throws(()=>storeModule.Store.restore(src,dest),/EEXIST/);
 const restored=readDB(dest);assert.deepEqual(restored,JSON.parse(fs.readFileSync(path.join(copy,'old-profile-before-update.json'))));assert.deepEqual(fs.readFileSync(src),fs.readFileSync(dest));assert.equal(sha(fs.readFileSync(current)),unchanged);assert.equal(restored.quickCheck,'ok');assert.deepEqual(restored.foreignKeys,[]);
 console.log(JSON.stringify({status:'PASS',source:'B034/QA05 synthetic portable copy',historicalVerification:historical.status,newRestoreSHA256:sha(fs.readFileSync(dest)),unchangedClosedTargetSHA256:unchanged,schema:restored.version,runs:restored.tables.runs.length,events:restored.tables.events.length,restoredProfileLaunched:false,openedExternalTargets:false}));
}finally{fs.rmSync(root,{recursive:true,force:true})}
