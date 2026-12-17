// Offline release gate. Run from the clean checkout used for packaging.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {extractFile,listPackage} from '@electron/asar';
import {verifyAdapter} from './rc027.mjs';
const cmd=(bin,...args)=>execFileSync(bin,args,{encoding:'utf8'}).trim();
const digest=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
assert.equal(process.argv.length,3,'Usage: node scripts/rc028.mjs VardoAI.app');
const app=path.resolve(process.argv[2]);
assert.equal(fs.realpathSync(app),app);
const contents=path.join(app,'Contents'),res=path.join(contents,'Resources');
const exe=path.join(contents,'MacOS/VardoAI'),asar=path.join(res,'app.asar');
const manifest=JSON.parse(cmd('git','show','HEAD:package.json'));
assert.match(manifest.version,/^0\.2\.8(?:-rc\.[1-9]\d*)?$/);
assert.equal(cmd('git','status','--porcelain'),'','Dirty checkout');
cmd('/usr/bin/codesign','--verify','--strict','--deep',app);
verifyAdapter(path.join(res,'vardo-codex'));
assert.equal(cmd('/usr/bin/lipo','-archs',exe),'arm64');
const plist=key=>cmd('/usr/bin/plutil','-extract',key,'raw','-o','-',path.join(contents,'Info.plist'));
assert.equal(plist('CFBundleIdentifier'),'local.vardoai.desktop');
assert.equal(plist('CFBundleShortVersionString'),manifest.version);
const packaged=JSON.parse(extractFile(asar,'package.json'));
for(const key of ['version','main','name','productName'])assert.equal(packaged[key],manifest[key]);
const entries=new Set(listPackage(asar).map(n=>n.replace(/^\//,'')));
const files=cmd('git','ls-files','desktop','core','sdk','modules','spikes/codex-prod').split('\n');
const tracked=new Set(files);
for(const item of entries)if(/^(desktop|core|sdk|modules|spikes)\/.*\.(m?js|cjs|html|css)$/.test(item))assert(tracked.has(item),item);
const required=['core/compare028.cjs','core/plan-context.mjs','desktop/steps026.cjs','desktop/report026.cjs','desktop/main.cjs','desktop/steps026.js'];
for(const item of required)assert(entries.has(item),item);
let checked=0;
for(const item of files)if(entries.has(item)){
 assert(extractFile(asar,item).equals(fs.readFileSync(item)),item);checked++;
}
const imports=JSON.parse(cmd(process.execPath,'tests/b042-verify-packaged-imports.mjs',app));
assert.equal(imports.archiveSHA256,digest(asar));
console.log(JSON.stringify({version:manifest.version,head:cmd('git','rev-parse','HEAD'),arch:'arm64',checked,imports:imports.modules.length,asar:imports.archiveSHA256,exe:digest(exe),adapter:'verified',signature:'strict deep'}));
