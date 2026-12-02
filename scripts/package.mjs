import {packager} from '@electron/packager';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const stage=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch','vardo-package-'));
try {
 const manifest=JSON.parse(await fs.readFile('package.json'));
 await fs.writeFile(path.join(stage,'package.json'),JSON.stringify({name:manifest.name,version:manifest.version,main:manifest.main,productName:manifest.productName}));
 await fs.cp('desktop',path.join(stage,'desktop'),{recursive:true});
 await fs.mkdir(path.join(stage,'sdk'));await fs.mkdir(path.join(stage,'modules/text'),{recursive:true});await fs.mkdir(path.join(stage,'modules/terminal'),{recursive:true});
 // Build-owned runtime allowlist, not a local/external module discovery mechanism.
 for(const name of ['install.mjs','ui.mjs','protocol.mjs','host.mjs','bootstrap.mjs','broker.mjs','electron-transport.mjs'])await fs.copyFile(path.join('sdk',name),path.join(stage,'sdk',name));
 for(const name of ['index.mjs','worker.mjs'])await fs.copyFile(path.join('modules/text',name),path.join(stage,'modules/text',name));
 for(const name of ['index.mjs','worker.mjs','contract.mjs'])await fs.copyFile(path.join('modules/terminal',name),path.join(stage,'modules/terminal',name));
 await fs.mkdir(path.join(stage,'core'));
 for(const name of ['mcp.mjs','mcp-client.mjs','terminal.mjs','module-ui-broker.mjs','module-broker.mjs','broker.mjs','policy.cjs','action-grant.mjs','contracts.mjs','run.mjs','proposal.mjs','files.mjs','lmstudio.mjs','context.mjs','bindings.cjs'])await fs.copyFile(path.join('core',name),path.join(stage,'core',name));
 const helper=path.join(stage,'core','files-helper');
 execFileSync(process.execPath,['scripts/build-files.mjs',helper],{stdio:'inherit'});
 execFileSync('codesign',['--force','--sign','-',helper],{stdio:'inherit'});
 // Workers get physical paths, not ASAR virtual paths or a system Node binary.
 // SDK also remains inside ASAR for the Core adapter's shared schema/broker imports.
 const [out]=await packager({dir:stage,out:path.resolve('dist'),overwrite:true,extraResource:[path.join(stage,'sdk'),path.join(stage,'modules')],asar:{unpack:'**/files-helper'},platform:'darwin',arch:'arm64',name:'VardoAI',appBundleId:'local.vardoai.desktop',electronVersion:manifest.devDependencies.electron,prune:false});
 const app=path.join(out,'VardoAI.app');
 execFileSync('codesign',['--force','--deep','--sign','-',app],{stdio:'inherit'});
 execFileSync('codesign',['--verify','--deep','--strict',app],{stdio:'inherit'});
 console.log(app);
}finally{await fs.rm(stage,{recursive:true,force:true})}
