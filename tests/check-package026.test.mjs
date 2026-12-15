import {test} from 'node:test';
import assert from 'node:assert/strict';
import {access,mkdtemp,rm,symlink,writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {checkPackage} from '../scripts/check-package026.mjs';

for(const fail of [false,true])test('disposable package cleanup, build failure = '+fail,async t=>{
 const sibling=await mkdtemp(join(tmpdir(),'vardoai-retain-'));
 t.after(()=>rm(sibling,{recursive:true,force:true}));
 const file=join(sibling,'stable.dmg');
 await writeFile(file,'stable');
 let owned;
 const attempt=checkPackage(async output=>{
  owned=output;
  await writeFile(join(output,'temporary'),'build');
  await symlink(sibling,join(output,'external'));
  if(fail)throw Error('build failed');
 });
 if(fail)await assert.rejects(attempt,/build failed/);else await attempt;
 await assert.rejects(access(owned),{code:'ENOENT'});
 assert.equal(await readFile(file,'utf8'),'stable');
});
