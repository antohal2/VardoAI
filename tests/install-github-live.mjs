// Public GitHub read-only transport proof, NOT a valid third-party module install.
// This fixed public commit contains README only; rejection must be missing manifest.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {ModuleInstaller} from '../sdk/install.mjs';
const root=await fs.mkdtemp(path.join(process.env.HOME,'.hermes/cache/scratch/b015-github-'));
const request={owner:'octocat',repo:'Hello-World',commit:'7fd1a60b01f91b314f59955a4e4d4e80d8edf11d'},requests=[];
const fetcher=async(url,options)=>{const r=await fetch(url,options);const body=await r.clone().json();requests.push({url,status:r.status,sha:body.sha,tree:Array.isArray(body.tree)?body.tree:undefined,blob:body.content?{size:body.size,sha256:createHash('sha256').update(Buffer.from(body.content,'base64')).digest('hex')}:undefined});return r;};
let outcome;
try{const i=await ModuleInstaller.open(path.join(root,'managed'),{fetcher});try{await i.stageGitHub(request);throw Error('Unexpected successful module validation');}catch(e){if(e.code!=='ENOENT')throw e;outcome={code:e.code,reason:'Public immutable snapshot downloaded and blob-verified; no vardo.module.json. Not installed or executed.'};}
 assert.equal(requests.length,3);assert.ok(requests.every(r=>r.status===200));assert.deepEqual(await i.list(),[]);assert.deepEqual(await fs.readdir(path.join(root,'managed/staging')),[]);
 const evidence={observedAt:new Date().toISOString(),kind:'LIVE_PUBLIC_GITHUB_READ_ONLY_NEGATIVE_NOT_MODULE_INSTALL',request,requests,outcome};await fs.writeFile('docs/reports/B015_GITHUB_EVIDENCE.json',JSON.stringify(evidence,null,2));console.log(JSON.stringify({status:'PASS_READ_ONLY_NEGATIVE',request,requests:requests.length,outcome}));
}finally{await fs.rm(root,{recursive:true,force:true})}
