import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';

const repo=fileURLToPath(new URL('../',import.meta.url));
// A test process owns its build directory, never core/*-helper. A copied Core
// module graph preserves production-relative helper resolution for runProposal
// without adding environment overrides or test-only switches to product code.
export function nativeHarness({runtime=false}={}){
 const directory=fs.realpathSync(fs.mkdtempSync(path.join(process.env.HOME,'.hermes/cache/scratch/native-test-build-')));
 const core=path.join(directory,'core');fs.mkdirSync(core);
 const cleanup=()=>fs.rmSync(directory,{recursive:true,force:true});
 process.once('exit',cleanup);
 try{
  if(runtime)for(const part of ['core','sdk']){
   const src=path.join(repo,part),dst=path.join(directory,part);fs.mkdirSync(dst,{recursive:true});
   for(const name of fs.readdirSync(src))if(/\.(mjs|cjs)$/.test(name))fs.copyFileSync(path.join(src,name),path.join(dst,name));
  }
  if(runtime){
   const contract='modules/terminal/contract.mjs',dst=path.join(directory,contract);
   fs.mkdirSync(path.dirname(dst),{recursive:true});
   fs.copyFileSync(path.join(repo,contract),dst);
  }
  const files=path.join(core,'files-helper'),documents=path.join(core,'documents-helper');
  execFileSync(process.execPath,['scripts/build-files.mjs',files],{cwd:repo});
  return {directory,files,documents,runURL:pathToFileURL(path.join(core,'run.mjs')).href,cleanup:()=>{process.removeListener('exit',cleanup);cleanup()}};
 }catch(error){process.removeListener('exit',cleanup);cleanup();throw error}
}
