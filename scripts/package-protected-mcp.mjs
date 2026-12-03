// B049 private snapshot only. Synthetic Keychain namespace, never shared dist.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/b049-build-')),namespace='VardoAI B049 Synthetic '+randomUUID();
const sha=b=>createHash('sha256').update(b).digest('hex'),shared=path.resolve('dist/VardoAI-darwin-arm64/VardoAI.app/Contents/Resources/app.asar');
let before=null;try{before=sha(await fs.readFile(shared))}catch(e){if(e.code!=='ENOENT')throw e}
for(const dir of ['desktop','core','sdk','modules','native','scripts'])await fs.cp(dir,path.join(root,dir),{recursive:true});
await fs.copyFile('package.json',path.join(root,'package.json'));await fs.symlink(path.resolve('node_modules'),path.join(root,'node_modules'),'dir');
await fs.rename(path.join(root,'desktop/main.cjs'),path.join(root,'desktop/b049-host.cjs'));
await fs.writeFile(path.join(root,'desktop/main.cjs'),`require('electron').app.setName(${JSON.stringify(namespace)});globalThis.fetch=async()=>{throw Error('B049 provider network disabled before host startup')};require('./b049-host.cjs');\n`);
execFileSync(process.execPath,['scripts/package.mjs'],{cwd:root,env:{...process.env,TMPDIR:path.join(os.homedir(),'.hermes/cache/scratch')},stdio:'inherit'});
let after=null;try{after=sha(await fs.readFile(shared))}catch(e){if(e.code!=='ENOENT')throw e}
if(before!==after)throw Error('Shared app changed concurrently');
const executablePath=path.join(root,'dist/VardoAI-darwin-arm64/VardoAI.app/Contents/MacOS/VardoAI');
const files=['desktop/main.cjs','core/mcp.mjs','core/mcp-client.mjs','desktop/b049-host.cjs','desktop/mcp-credentials.cjs','desktop/mcp-auth.mjs','desktop/preload.cjs','desktop/ui.js','desktop/index.html','desktop/secrets.cjs'];
const hashes=Object.fromEntries(await Promise.all(files.map(async f=>[f,sha(await fs.readFile(path.join(root,f)))])));
const manifest={root,executablePath,namespace,hashes,sharedArchiveUnchanged:before===after};await fs.writeFile(path.join(root,'B049-build.json'),JSON.stringify(manifest,null,2));console.log(JSON.stringify(manifest));
