// Offline identity check: immutable archive/physical resources against a recorded Git tree.
import * as asar from '@electron/asar';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const [bundleArg,revision='bfd2641',output]=process.argv.slice(2);
assert.ok(bundleArg&&output,'Usage: node tests/b034-package-identity.mjs /absolute/app.app revision /absolute/output.json');
const bundle=path.resolve(bundleArg),repo=path.resolve(import.meta.dirname,'..'),archive=path.join(bundle,'Contents/Resources/app.asar'),resource=path.join(bundle,'Contents/Resources');
const sha=b=>createHash('sha256').update(b).digest('hex');
const runtimeCommit=execFileSync('git',['rev-parse',revision],{cwd:repo,encoding:'utf8'}).trim();
const files={},physical={};
for(const entry of asar.listPackage(archive).filter(x=>/\.(?:cjs|mjs|js|html|css|png)$/.test(x))){
 const file=entry.slice(1),bytes=asar.extractFile(archive,file),original=execFileSync('git',['show',runtimeCommit+':'+file],{cwd:repo});
 files[file]=sha(bytes);assert.equal(files[file],sha(original),'archive differs from recorded runtime tree: '+file);
 if(file.startsWith('sdk/')||file.startsWith('modules/')){physical[file]=sha(await fs.readFile(path.join(resource,file)));assert.equal(physical[file],files[file])}
}
const build=JSON.parse(asar.extractFile(archive,'core/documents-build.json'));
for(const [file,expected] of Object.entries(build.sources))assert.equal(sha(execFileSync('git',['show',runtimeCommit+':'+file],{cwd:repo})),expected);
for(const [name,expected] of Object.entries(build.binaries)){const binary=path.join(resource,'app.asar.unpacked/core',name);physical['app.asar.unpacked/core/'+name]=sha(await fs.readFile(binary));assert.equal(physical['app.asar.unpacked/core/'+name],expected)}
execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',bundle]);
const r={status:'PASS',bundle,archiveSHA256:sha(await fs.readFile(archive)),runtimeCommit,matchingArchivedRuntimeFiles:Object.keys(files).length,files,physical,build,package:JSON.parse(asar.extractFile(archive,'package.json')),signature:spawnSync('/usr/bin/codesign',['-dv','--verbose=4',bundle],{encoding:'utf8'}).stderr,packaging:'Electron Packager; ASAR plus physical sdk/modules and unpacked signed native helpers',packagerVersion:JSON.parse(await fs.readFile(path.join(repo,'node_modules/@electron/packager/package.json'),'utf8')).version,newProviderRequests:0};
await fs.writeFile(output,JSON.stringify(r,null,2));console.log(JSON.stringify({status:r.status,runtimeCommit,matchingArchivedRuntimeFiles:r.matchingArchivedRuntimeFiles,archiveSHA256:r.archiveSHA256,output}));
