// Separate synthetic QA candidate; NEVER edits installed/final/production app.
// Injection scope: isolated name/profile, test-only issuer/CA/browser dependencies.
// No policy, trust, sender, native review, Core or credential checks are changed.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const out=path.resolve(process.argv[2]??'');if(!process.argv[2]||!path.isAbsolute(process.argv[2]))throw Error('Absolute NEW output directory required');await fs.mkdir(out,{recursive:false});
const source=process.cwd(),root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/b040-oauth-build-')),namespace='VardoAI Protected Diagnostic Synthetic '+randomUUID();
for(const dir of ['desktop','core','sdk','modules','native','scripts'])await fs.cp(path.join(source,dir),path.join(root,dir),{recursive:true});
await fs.mkdir(path.join(root,'tests'));await fs.copyFile(path.join(source,'tests/b042-verify-packaged-imports.mjs'),path.join(root,'tests/b042-verify-packaged-imports.mjs'));
for(const f of ['package.json','package-lock.json'])await fs.copyFile(path.join(source,f),path.join(root,f));await fs.symlink(path.join(source,'node_modules'),path.join(root,'node_modules'),'dir');
await fs.copyFile(path.join(source,'tests/b040-oauth-fixture.mjs'),path.join(root,'desktop/qa-oauth-fixture.mjs'));
let host=await fs.readFile(path.join(root,'desktop/main.cjs'),'utf8');
const replacements=[
 ["app.whenReady().then(async()=>{","app.whenReady().then(async()=>{await globalThis.__oauthQA.ready;"],
 ["mcpOAuth=new MCPOAuth({secrets,openAuthorization:url=>require('electron').shell.openExternal(url)})","mcpOAuth=new MCPOAuth({secrets,ca:globalThis.__oauthQA.fixture.ca,openAuthorization:globalThis.__oauthQA.fixture.browser,now:()=>Date.now()+globalThis.__oauthQA.clockOffset})"],
 ['mcp=new MCPService({','mcp=new MCPService({tlsOptions:()=>({ca:globalThis.__oauthQA.fixture.ca}),']
];
for(const [a,b] of replacements){if(host.split(a).length!==2)throw Error('QA injection target changed');host=host.replace(a,b)}
await fs.writeFile(path.join(root,'desktop/qa-oauth-host.cjs'),host);
await fs.writeFile(path.join(root,'desktop/main.cjs'),`const {app}=require('electron');app.setName(${JSON.stringify(namespace)});globalThis.__secretIsolation={beforeReady:!app.isReady(),namespace:app.getName()};globalThis.fetch=async()=>{throw Error('QA provider network disabled')};globalThis.__oauthQA={clockOffset:0};globalThis.__oauthQA.ready=import('./qa-oauth-fixture.mjs').then(async({oauthFixture})=>{globalThis.__oauthQA.fixture=await oauthFixture()}).catch(e=>{console.error(e.stack??e.code??'QA_BOOTSTRAP_FAILED');app.exit(1)});require('./qa-oauth-host.cjs');\n`);
execFileSync(process.execPath,['scripts/package.mjs','--out',out],{cwd:root,env:{...process.env,TMPDIR:path.join(os.homedir(),'.hermes/cache/scratch')},stdio:'inherit'});
const app=path.join(out,'VardoAI-darwin-arm64/VardoAI.app'),archive=path.join(app,'Contents/Resources/app.asar');
const manifest={root,app,namespace,archiveSHA256:createHash('sha256').update(await fs.readFile(archive)).digest('hex'),scope:'Test-only dependency injection; candidate, not unchanged cbea; no inference'};
await fs.writeFile(path.join(out,'qa-build.json'),JSON.stringify(manifest,null,2),{flag:'wx'});console.log(JSON.stringify(manifest));
