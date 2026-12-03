// Read-only evidence verifier; never loads credentials or contacts a server.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {extractFile} from '@electron/asar';
const e=JSON.parse(await fs.readFile('docs/reports/B049_PROTECTED_MCP_EVIDENCE.json','utf8')),sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(e.status,'PASS');assert.equal(e.secretStatus.readiness,'READY');assert.equal(e.keychainCleanup,'PASS');assert.equal(e.build.sharedArchiveUnchanged,true);
assert.equal(new Set(e.cases).size,e.cases.length);assert.equal(e.cases.length,12);assert.ok(Object.values(e.secretScans).every(v=>v===true));
assert.ok(e.requests.length>0&&e.requests.every(r=>r.authenticated===true&&r.url==='/mcp'&&Object.keys(r).every(k=>['method','rpc','authenticated','url'].includes(k))));
assert.equal(e.requests.filter(r=>r.rpc==='initialize').length,1);assert.equal(e.requests.filter(r=>r.rpc==='tools/call').length,2);
const app=path.dirname(path.dirname(path.dirname(e.build.executablePath))),archive=path.join(app,'Contents/Resources/app.asar');
execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',app],{stdio:'pipe'});
for(const [file,hash]of Object.entries(e.build.hashes)){
 assert.equal(sha(extractFile(archive,file)),hash,file);
 if(file==='desktop/main.cjs'){const wrapper=extractFile(archive,file).toString();assert.ok(wrapper.includes('globalThis.fetch=async()=>{throw Error(')&&wrapper.includes(e.build.namespace));continue}
 assert.equal(sha(await fs.readFile(file==='desktop/b049-host.cjs'?'desktop/main.cjs':file)),hash,file);
}
assert.equal(await fs.stat(path.join(e.root,'credential')).then(()=>true,()=>false),false);
let absent=false;try{execFileSync('/usr/bin/security',['find-generic-password','-s',e.build.namespace+' Safe Storage','-a',e.build.namespace+' Key'],{stdio:'ignore'})}catch(error){absent=error.status===44}assert.equal(absent,true);
const result={status:'PASS',cases:e.cases.length,sourceAndArchiveHashes:Object.keys(e.build.hashes).length,signature:'ad-hoc-verified',secretScans:e.secretScans,keychainSyntheticItemAbsent:true};
await fs.writeFile('docs/reports/B049_PROTECTED_MCP_VERIFICATION.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
