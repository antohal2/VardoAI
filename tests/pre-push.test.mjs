'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const hook=fileURLToPath(new URL('../.githooks/pre-push',import.meta.url));
const zero='0'.repeat(40),next='1'.repeat(40),old='2'.repeat(40);
const dev=`refs/heads/development ${next} refs/heads/development ${old}`;
const main=`HEAD ${next} refs/heads/main ${old}`;
for(const [name,input,status] of [
 ['allow development',dev,0],
 ['allow a distinct branch',`HEAD ${next} refs/heads/main-fix ${zero}`,0],
 ['block main from HEAD',main,1],
 ['block creation from a different branch',`refs/heads/development ${next} refs/heads/main ${zero}`,1],
 ['block deletion',`(delete) ${zero} refs/heads/main ${old}`,1],
 ['reject entire multi-ref push',`${dev}\n${main}`,1],
 ['reject malformed input','HEAD only',1]
])test('pre-push: '+name,()=>{
 const result=spawnSync(hook,['synthetic','local-fixture'],{input:input+'\n',encoding:'utf8'});
 assert.ifError(result.error);
 assert.equal(result.status,status,result.stderr);
 if(status&&input.includes('refs/heads/main'))assert.match(result.stderr,/refs\/heads\/main/);
});
