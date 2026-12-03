// Independent B031 snapshot/staging/dist; never overwrites the shared live app.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/b031-build-'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const shared=path.resolve('dist/VardoAI-darwin-arm64/VardoAI.app/Contents/Resources/app.asar');
let before=null;try{before=sha(await fs.readFile(shared))}catch(e){if(e.code!=='ENOENT')throw e}
for(const dir of ['desktop','core','sdk','modules','native','scripts'])await fs.cp(dir,path.join(root,dir),{recursive:true});
await fs.copyFile('package.json',path.join(root,'package.json'));await fs.symlink(path.resolve('node_modules'),path.join(root,'node_modules'),'dir');
execFileSync(process.execPath,['scripts/package.mjs'],{cwd:root,env:{...process.env,TMPDIR:path.join(os.homedir(),'.hermes/cache/scratch')},stdio:'inherit'});
let after=null;try{after=sha(await fs.readFile(shared))}catch(e){if(e.code!=='ENOENT')throw e}
if(before!==after)throw Error('Shared app changed concurrently; evidence requires review');
const executablePath=path.join(root,'dist/VardoAI-darwin-arm64/VardoAI.app/Contents/MacOS/VardoAI');
const manifest={root,executablePath,sharedArchive:shared,sharedArchiveBefore:before,sharedArchiveAfter:after};await fs.writeFile(path.join(root,'B031-build.json'),JSON.stringify(manifest,null,2));
console.log(JSON.stringify(manifest));
