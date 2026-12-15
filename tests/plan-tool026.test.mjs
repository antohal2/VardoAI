import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../desktop/plan-tool026.cjs';
for(const kind of ['module','skill','sdk','mcp'])test('approved '+kind+' exact argument and separate disclosure',async()=>{
 const tool={kind,id:'t',name:'test',digest:'abc'},args={tool,argument:'selected text'};
 const input=tools.selectedTool(args,[tool]);
 assert.throws(()=>tools.selectedTool(args,[]));
 assert.throws(()=>tools.selectedTool(args,[{...tool,digest:'changed'}]));
 let n=0,calls=0,gates=0;
 const options={folder:'/A',input,model:'fixture',check(){},gate:(p,k,a,fn)=>{gates++;assert.equal(k,'catalogTool');return fn()},
  catalog:{call:async(p,id,text,approve,current)=>{
   assert.equal(text,kind==='skill'?'':'selected text');assert(current());
   await approve('preview');calls++;return 'RESULT';
  }},confirm:async()=>{n++;return true}};
 assert.match(await tools.runTool(options),/RESULT/);
 assert.equal(n,2);assert.equal(calls,1);assert.equal(gates,['mcp','sdk'].includes(kind)?1:0);
 await assert.rejects(tools.runTool({...options,confirm:async()=>false}),{code:'STEP_DECLINED'});
 assert.equal(calls,1);
 await assert.rejects(tools.runTool({...options,confirm:async()=>++n===3}),{code:'STEP_DECLINED'});
 assert.equal(calls,2);
});
