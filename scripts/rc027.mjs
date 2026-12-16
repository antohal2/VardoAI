// Offline RC input: only the four sealed resources from the exact stable distribution.
import fs from 'node:fs';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
const pins={
 'codex-cli.gz':'d6ea50c2e809862628a06ed6c44a4aed34758f8035b98ead8800d5b328c60e42',
 'peer-check':'07fb34619dffe831f8fa4ad2053a3ce76e3240d417ac01593f3609b6447133d1',
 'vardo-codex':'66ecb4ce0d10de6f5b784f52bd83bc5d6a488558c6bc40bf1a2fa6a33d3b94ea',
 'vardo-codex-subscription':'540a34c9414ad8f2b0c3b20f49eaa6f4dccff5b6f44ff2d525b2902b05459135'
};
function digest(bytes,expected){
 if(createHash('sha256').update(bytes).digest('hex')!==expected)throw Error('RC digest mismatch');
}
function signature(path){execFileSync('/usr/bin/codesign',['--verify','--strict','--deep',path])}
export function verifyAdapter(dir){
 if(!fs.lstatSync(dir).isDirectory()||fs.readdirSync(dir).sort().join()!==Object.keys(pins).sort().join())throw Error('RC inventory mismatch');
 for(const name of Object.keys(pins)){
  const file=join(dir,name);
  if(!fs.lstatSync(file).isFile())throw Error('RC requires regular files');
  const bytes=fs.readFileSync(file);digest(bytes,pins[name]);
  if(name==='codex-cli.gz')digest(gunzipSync(bytes,{maxOutputLength:512*1024*1024}),'c1b28ffe0db1902e6b4e0c8c7df8c028cd0f4509e248ed13e0008bd3923df6f2');
  else{fs.accessSync(file,fs.constants.X_OK);signature(file)}
 }
}
export function stableAdapter(stage,input){
 const zip=resolve(input),expected='2f640b8bfb85a4093a11e5489d43b3fa2024b7b16de7b4ec715b8013b526fb0e';
 if(!fs.readFileSync(join(zip,'..','SHA256SUMS.txt'),'utf8').split(/\r?\n/).includes(expected+'  VardoAI-0.2.6-arm64.zip'))throw Error('Stable manifest mismatch');
 const tmp=fs.mkdtempSync(join(stage,'stable-'));
 try{
  const copy=join(tmp,'stable.zip');fs.copyFileSync(zip,copy,fs.constants.COPYFILE_EXCL);digest(fs.readFileSync(copy),expected);
  execFileSync('/usr/bin/ditto',['-x','-k',copy,tmp]);
  const app=join(tmp,'VardoAI.app');signature(app);
  const src=join(app,'Contents/Resources/vardo-codex'),dst=join(stage,'vardo-codex');verifyAdapter(src);
  fs.mkdirSync(dst);for(const name of Object.keys(pins))fs.copyFileSync(join(src,name),join(dst,name),fs.constants.COPYFILE_EXCL);
  verifyAdapter(dst);return dst;
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const app=resolve(process.argv[2]);signature(app);verifyAdapter(join(app,'Contents/Resources/vardo-codex'));
 console.log('Verified subscription host, peer check, login and CLI');
}
