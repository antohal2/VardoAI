import {packager} from '@electron/packager';
import {stageMCPDependencies} from './package-mcp-dependencies.mjs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const args=process.argv.slice(2);if(args.length&&!(args.length===2&&args[0]==='--out'&&path.isAbsolute(args[1])))throw Error('Usage: package.mjs [--out /absolute/private/output]');
const output=args[1]??path.resolve('dist');
const stage=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'vardo-package-'));
try {
 const manifest=JSON.parse(await fs.readFile('package.json'));
 await stageMCPDependencies(process.cwd(),stage);
 await fs.writeFile(path.join(stage,'package.json'),JSON.stringify({name:manifest.name,version:manifest.version,main:manifest.main,productName:manifest.productName}));
 await fs.cp('desktop',path.join(stage,'desktop'),{recursive:true,filter:file=>!file.endsWith('.md')});
 if(process.env.VARDO_PUBLISHER_PUBLIC_KEY){
  const {pinPublisher}=await import('./pin-publisher026.mjs');
  await pinPublisher(stage,process.env.VARDO_PUBLISHER_PUBLIC_KEY);
 }
 await fs.mkdir(path.join(stage,'sdk'));await fs.mkdir(path.join(stage,'modules/text'),{recursive:true});await fs.mkdir(path.join(stage,'modules/terminal'),{recursive:true});
 // Build-owned runtime allowlist, not a local/external module discovery mechanism.
 for(const name of ['install.mjs','settings.mjs','ui.mjs','protocol.mjs','host.mjs','bootstrap.mjs','broker.mjs','electron-transport.mjs'])await fs.copyFile(path.join('sdk',name),path.join(stage,'sdk',name));
 for(const name of ['index.mjs','worker.mjs'])await fs.copyFile(path.join('modules/text',name),path.join(stage,'modules/text',name));
 for(const name of ['index.mjs','worker.mjs','contract.mjs'])await fs.copyFile(path.join('modules/terminal',name),path.join(stage,'modules/terminal',name));
 await fs.mkdir(path.join(stage,'core'));
 await fs.copyFile('core/compare028.cjs',path.join(stage,'core','compare028.cjs'));
 await fs.copyFile('core/plan-control.cjs',path.join(stage,'core','plan-control.cjs'));
 await fs.copyFile('core/plan-context.mjs',path.join(stage,'core','plan-context.mjs'));
 await fs.copyFile('core/plan-sources.cjs',path.join(stage,'core','plan-sources.cjs'));
 await fs.copyFile('core/plan-schema.cjs',path.join(stage,'core','plan-schema.cjs'));
 await fs.copyFile('core/plan-catalog.cjs',path.join(stage,'core','plan-catalog.cjs'));
 await fs.copyFile('core/plan-execution.cjs',path.join(stage,'core','plan-execution.cjs'));
 await fs.copyFile('core/ai-observation.mjs',path.join(stage,'core','ai-observation.mjs'));
 await fs.copyFile('core/project-briefing.mjs',path.join(stage,'core','project-briefing.mjs'));
 for(const name of ['background-approval.mjs','background-lm.mjs','occurrences.mjs','live-memory.mjs','live-memory-run.mjs','document-run.mjs','recovery.cjs','model-tools.mjs','schedule-rules.cjs','queue.mjs','memory-modes.mjs','memory-tombstones.mjs','memory.mjs','artifacts.mjs','documents.mjs','skills.mjs','mcp.mjs','mcp-schema.mjs','mcp-client.mjs','terminal.mjs','module-ui-broker.mjs','module-broker.mjs','broker.mjs','policy.cjs','action-grant.mjs','contracts.mjs','run.mjs','proposal.mjs','files.mjs','lmstudio.mjs','context.mjs','bindings.cjs'])await fs.copyFile(path.join('core',name),path.join(stage,'core',name));
 const helper=path.join(stage,'core','files-helper');
 await fs.copyFile('core/stage4-file-compare.mjs',path.join(stage,'core','stage4-file-compare.mjs'));
 await fs.copyFile('core/codex-selected-source.mjs',path.join(stage,'core','codex-selected-source.mjs'));
 for(const name of ['selected-source.mjs','source-selection.cjs'])await fs.copyFile(path.join('core',name),path.join(stage,'core',name));
 await fs.copyFile('core/evidence-memory.mjs',path.join(stage,'core','evidence-memory.mjs'));
 await fs.mkdir(path.join(stage,'spikes/codex-prod'),{recursive:true});
 for(const name of ['connect-proxy.mjs','tls-gate.mjs'])await fs.copyFile(path.join('spikes/codex-prod',name),path.join(stage,'spikes/codex-prod',name));
 const stable=process.env.VARDO_STABLE_026_ZIP;
 if(manifest.version==='0.2.8'&&!stable)throw Error('Stable 0.2.8 requires the pinned subscription adapter');
 if(stable&&process.env.VARDO_CODEX_BUILD)throw Error('Choose exactly one Codex source');
 const codexResources=stable?[(await import('./rc027.mjs')).stableAdapter(stage,stable)]:
  process.env.VARDO_CODEX_BUILD?[await (await import('./package-codex.mjs')).stageCodex(stage,process.env.VARDO_CODEX_BUILD)]:[];
 execFileSync(process.execPath,['scripts/build-files.mjs',helper],{stdio:'inherit'});
 execFileSync('codesign',['--force','--sign','-',helper],{stdio:'inherit'});
 execFileSync('codesign',['--force','--sign','-',path.join(stage,'core','documents-helper')],{stdio:'inherit'});
 const sha=data=>createHash('sha256').update(data).digest('hex');
 const build={version:1,sources:{},binaries:{}};
 for(const source of ['native/documents-helper.m','native/files-helper.m','scripts/build-files.mjs'])build.sources[source]=sha(await fs.readFile(source));
 for(const name of ['files-helper','documents-helper'])build.binaries[name]=sha(await fs.readFile(path.join(stage,'core',name)));
 await fs.writeFile(path.join(stage,'core','documents-build.json'),JSON.stringify(build));
 // Workers get physical paths, not ASAR virtual paths or a system Node binary.
 // SDK also remains inside ASAR for the Core adapter's shared schema/broker imports.
 const electronZipDir=process.env.VARDO_ELECTRON_ZIP_DIR;
 if(electronZipDir){const name=`electron-v${manifest.devDependencies.electron}-darwin-arm64.zip`,expected=JSON.parse(await fs.readFile('node_modules/electron/checksums.json'))[name];if(!expected||sha(await fs.readFile(path.join(electronZipDir,name)))!==expected)throw Error('ELECTRON_DISTRIBUTION_SHA_MISMATCH')}
 for(const match of (await fs.readFile(path.join(stage,'desktop/index.html'),'utf8')).matchAll(/(?:src|href)="([\w.-]+\.(?:js|css))"/g))await fs.access(path.join(stage,'desktop',match[1]));
 const [out]=await packager({...(electronZipDir?{electronZipDir}:{}),dir:stage,out:output,overwrite:true,ignore:[/^\/vardo-codex(?:\/|$)/],extraResource:[path.join(stage,'sdk'),path.join(stage,'modules'),...codexResources],asar:{unpack:'{files-helper,documents-helper}'},platform:'darwin',arch:'arm64',name:'VardoAI',appBundleId:'local.vardoai.desktop',electronVersion:manifest.devDependencies.electron,prune:false});
 const app=path.join(out,'VardoAI.app');
 execFileSync('codesign',['--force','--deep','--sign','-',app],{stdio:'inherit'});
 execFileSync('codesign',['--verify','--deep','--strict',app],{stdio:'inherit'});
 execFileSync(process.execPath,['tests/b042-verify-packaged-imports.mjs',app],{stdio:'inherit'});
 if(stable)execFileSync(process.execPath,[manifest.version==='0.2.8'?'scripts/rc028.mjs':'scripts/rc027.mjs',app],{stdio:'inherit'});
 console.log(app);
}finally{await fs.rm(stage,{recursive:true,force:true})}
