import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export async function checkPackage(build){
 const output=await mkdtemp(join(tmpdir(),'vardoai-check-'));
 try{
  await build(output);
 }finally{
  await rm(output,{recursive:true,force:true,maxRetries:3});
 }
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
 if(process.argv.length!==2)throw Error('Usage: npm run package:check');
 await checkPackage(output=>execFileSync(process.execPath,[
  fileURLToPath(new URL('./package.mjs',import.meta.url)),'--out',output
 ],{stdio:'inherit'}));
 console.log('Проверка завершена. Временная сборка удалена.');
}
