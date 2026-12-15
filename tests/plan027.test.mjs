import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {catalog} from '../desktop/catalog023.mjs';
import {choices,selectedTool} from '../desktop/plan-tool026.cjs';

test('plan capabilities separate projects and exclude personal, denied and revoked tools',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 let rules=[];
 const store={db,requireProject:p=>assert.ok(['/A','/B'].includes(p)),policy:()=>({mode:'rules',rules})};
 const open=()=>catalog({store,personal:{connections:()=>[]}});
 let c=open();const list=p=>choices(store,c,p);
 c.set('/A','text',true);c.set('','text',true);
 assert.deepEqual(list(''),[]);assert.deepEqual(list('/B'),[]);
 const [tool]=list('/A');assert.equal(tool.id,'text');
 assert.deepEqual(Object.keys(tool).sort(),['digest','id','kind','name']);
 c.set('/B','text',true);assert.notEqual(list('/B')[0].digest,tool.digest);
 rules=[{project:'/A',scope:'project',resource:'',tool:'text_summarize',decision:'deny'}];
 assert.deepEqual(list('/A'),[]);assert.equal(list('/B').length,1);rules=[];
 for(const scope of ['/A',null]){
  const old=list('/A')[0];c.set(scope,'text',false);assert.deepEqual(list('/A'),[]);
  c.set(scope,'text',true);c=open();
  assert.throws(()=>selectedTool({tool:old,argument:'x'},list('/A')),/отключено/);
 }
});
