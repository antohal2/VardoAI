import fs from 'node:fs';
import path from 'node:path';
import {userInfo} from 'node:os';
// No HOME, TMPDIR, renderer settings or user-selected paths participate.
export function newCodexRuntime(){
 const {homedir:home,uid}=userInfo();const pins=new Map();
 function pin(dir,privateDir){const s=fs.lstatSync(dir,{bigint:true});if(fs.realpathSync.native(dir)!==dir||!s.isDirectory()||s.uid!==BigInt(uid)||(privateDir?(s.mode&0o777n)!==0o700n:!!(s.mode&0o022n)))throw Error('Unsafe Codex directory');const id=`${s.dev}:${s.ino}`;if(pins.has(dir)&&pins.get(dir).id!==id)throw Error('Changed Codex directory');pins.set(dir,{id,privateDir})}
 function fresh(){for(const [dir,v] of pins)pin(dir,v.privateDir)}
 let dir=home;pin(dir,false);for(const n of ['Library','Caches','VardoAI','sandbox-temp']){dir=path.join(dir,n);const own=n==='VardoAI'||n==='sandbox-temp';if(own){try{fs.mkdirSync(dir,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}}pin(dir,own)}
 fresh();const root=fs.mkdtempSync(path.join(dir,'codex-prod-run-'));pin(root,true);const cwd=path.join(root,'runtime');for(const d of [cwd,...['home','tmp','state','.git'].map(n=>path.join(cwd,n))]){fs.mkdirSync(d,{mode:0o700});pin(d,true)}return Object.freeze({home,root,cwd,fresh,remove(){fresh();fs.rmSync(root,{recursive:true})}});
}
