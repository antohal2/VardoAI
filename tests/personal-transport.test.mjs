import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import path from 'node:path';
import {createPersonal} from '../desktop/personal.mjs';

function fixture(t){const dir=mkdtempSync(path.join(process.env.TMPDIR,'personal-http-'));const db=new DatabaseSync(path.join(dir,'state.sqlite'));t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})});return createPersonal({db,userData:dir})}

test('production LM adapter verifies exact model, sends no tools and stops on malformed output',async t=>{
 let responseMode='ok';const bodies=[];
 const server=http.createServer(async(req,res)=>{
  res.setHeader('content-type','application/json');
  if(req.url==='/v1/models'){res.end(JSON.stringify({data:[{id:'synthetic-model'}]}));return}
  let body='';for await(const chunk of req)body+=chunk;const input=JSON.parse(body);bodies.push(input);
  res.end(JSON.stringify({model:responseMode==='wrong-model'?'other-model':'synthetic-model',choices:[{message:{role:'assistant',content:'Synthetic answer',...(responseMode==='tools'?{tool_calls:[{id:'forbidden',type:'function',function:{name:'files_read',arguments:'{}'}}]}:{})},finish_reason:'stop'}]}));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>{server.closeAllConnections();server.close()});
 const nativeFetch=globalThis.fetch;
 t.mock.method(globalThis,'fetch',(url,options)=>{const u=new URL(url);assert.equal(u.origin,'http://127.0.0.1:1234');return nativeFetch(`http://127.0.0.1:${server.address().port}${u.pathname}`,options)});
 const p=fixture(t),c=await p.request({action:'connect',provider:'lm',model:'synthetic-model'});
 const id=await p.request({action:'send',connectionId:c,dialogId:null,text:'First',mode:'plan'});
 assert.equal(p.state().dialogs[0].messages[1].content,'Synthetic answer');
 assert.deepEqual(bodies[0].tools,[]);assert.equal(bodies[0].tool_choice,'none');assert.match(bodies[0].messages[0].content,/planning mode/);
 responseMode='wrong-model';await assert.rejects(p.request({action:'send',connectionId:c,dialogId:id,text:'Second',mode:'chat'}),{code:'LOCAL_LM_MODEL_MISMATCH'});
 assert.equal(p.state().dialogs[0].messages.length,3);
 responseMode='tools';await assert.rejects(p.request({action:'send',connectionId:c,dialogId:id,text:'Third',mode:'chat'}),{code:'PROTOCOL_ERROR'});
 assert.equal(p.state().dialogs[0].messages.length,4);
 assert.deepEqual(bodies[1].messages.slice(1),[{role:'user',content:'First'},{role:'assistant',content:'Synthetic answer'},{role:'user',content:'Second'}]);
});

test('live LM Studio personal chat completes without a project and retains history',{skip:process.env.VARDO_PERSONAL_LIVE!=='1'&&'LIVE_FORBIDDEN',timeout:180000},async t=>{
 const p=fixture(t);const models=await p.request({action:'models',provider:'lm'});
 const model=process.env.VARDO_PERSONAL_MODEL??models.find(m=>!m.includes('embedding'));assert.ok(model,'Live chat model required');assert.ok(models.includes(model));
 const c=await p.request({action:'connect',provider:'lm',model});
 const id=await p.request({action:'send',connectionId:c,dialogId:null,text:'Synthetic integration check. Reply with exactly PERSONAL_LM_OK and nothing else.',mode:'chat'});
 const d=p.state().dialogs.find(d=>d.id===id);assert.equal(d.messages.length,2);assert.match(d.messages[1].content,/PERSONAL_LM_OK/);
 console.log(JSON.stringify({live:'LM_STUDIO_PERSONAL_COMPLETED',model,assistant:d.messages[1].content}));
});
