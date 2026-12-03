import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';import {Store} from '../desktop/store.cjs';
import {registerDialogHost,routeDialogSend,dialogProjectContext} from '../desktop/dialog-host.mjs';
test('Core project view uses the frozen Run model, not project default, while sources remain live',t=>{
 const dir=mkdtempSync(join(tmpdir(),'dialog-context-')),store=new Store(join(dir,'db'));t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true})});store.select('/A');store.select('/B');store.select('/A');store.addLocalConnection('/A',{model:'dialog-model',origin:'http://127.0.0.1:1235'});const d=store.createDialog('/A'),id=store.beginDialogRun('/A',{dialogId:d.id,model:'dialog-model',prompt:'x',file:'x'});
 assert.equal(store.project('/A').connection,null);assert.equal(dialogProjectContext(store,'/A',id).connection.id,'dialog-model');assert.equal(dialogProjectContext(store,'/A',id).connection.origin,'http://127.0.0.1:1235');assert.deepEqual(dialogProjectContext(store,'/A',id).roots,store.project('/A').roots);store.setConnection('/A','different-default');assert.equal(dialogProjectContext(store,'/A',id).connection.id,'dialog-model');assert.throws(()=>dialogProjectContext(store,'/B',id),/PROJECT/);
});
import {createRunScheduler} from '../desktop/run-queue.mjs';
import {withLocalLMRoute,connection,complete} from '../core/lmstudio.mjs';
import http from 'node:http';import {once} from 'node:events';
test('queued provider dispatch keeps its persisted dialog route when defaults and active dialog change',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'dialog-queue-')),store=new Store(join(dir,'db'));t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true})});store.select('/A');store.setPreference('parallelLimit',1);
 const requests=[];const server=http.createServer(async(req,res)=>{let raw='';for await(const chunk of req)raw+=chunk;requests.push({url:req.url,body:raw?JSON.parse(raw):null});res.setHeader('content-type','application/json');res.end(JSON.stringify(req.url==='/v1/models'?{data:[{id:'same'}]}:{model:'same',choices:[{finish_reason:'stop',message:{role:'assistant',content:'synthetic only'}}]}))});server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();server.close()});
 const route=store.addLocalConnection('/A',{model:'same',origin:`http://127.0.0.1:${server.address().port}`}),d=store.createDialog('/A'),scheduler=createRunScheduler({store,changed(){},isQuitting:()=>false});
 const block=scheduler.queue.create({id:store.begin('block','tool','x'),signal:new AbortController().signal});await block.enter();let id;
 const send=scheduler.scoped(routeDialogSend({store,project:()=>scheduler.project(),withRoute:withLocalLMRoute,send:async(_,req)=>{id=store.beginDialogRun('/A',{...req,prompt:'synthetic',file:'x'});scheduler.activate({id,ac:new AbortController()});try{await scheduler.start();return await complete(connection('same'),[{role:'user',content:'synthetic only'}],[],scheduler.current().ac.signal)}finally{scheduler.finish()}}}));
 const pending=send(null,{folder:'/A',dialogId:d.id,model:'same'});await new Promise(r=>setImmediate(r));assert.deepEqual(store.runRoute(id),{dialogId:d.id,...route});assert.deepEqual(requests,[]);
 store.addLocalConnection('/A',{model:'same',origin:'http://127.0.0.1:1235'});store.createDialog('/A');block.close();assert.equal((await pending).content,'synthetic only');assert.deepEqual(requests.map(r=>r.url),['/v1/models','/v1/chat/completions']);assert.equal(requests[1].body.model,'same');assert.deepEqual(store.runRoute(id),{dialogId:d.id,...route});
});
test('native confirmation pins exact route and project; renderer cannot assert trust or change selection during confirmation',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'dialog-host-')),store=new Store(join(dir,'db'));t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true})});store.select('/A');store.select('/B');store.select('/A');const handlers={};let response=0,detail;
 registerDialogHost({store,bind:(k,f)=>handlers[k]=f,selected:p=>{if(p!==store.state().folder)throw Error('STALE_PROJECT')},refresh(){},confirm:async(_,options)=>{detail=options.detail;return {response:await response}}});
 const request={model:'same',origin:'http://127.0.0.1:1235'};assert.deepEqual(await handlers.localConnection(null,'/A',request),{cancelled:true});assert.equal(store.dialogState('/A').connections.length,0);
 response=1;const route=await handlers.localConnection(null,'/A',request);assert.equal(route.origin,request.origin);assert.match(detail,/127.0.0.1:1235/);assert.throws(()=>handlers.dialogCreate(null,'/B'),/STALE_PROJECT/);
 await assert.rejects(handlers.localConnection(null,'/A',{...request,trust:true}),/INVALID/);
 response={then(resolve){store.select('/B');resolve(1)}};await assert.rejects(handlers.localConnection(null,'/A',request),/STALE_PROJECT/);assert.equal(store.dialogState('/A').connections.length,1);
});
test('send wrapper rejects stale, missing, spoofed dialog routes before callback and scopes authoritative route',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'dialog-send-')),store=new Store(join(dir,'db'));t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true})});store.select('/A');const route=store.addLocalConnection('/A',{model:'same',origin:'http://127.0.0.1:1235'}),d=store.createDialog('/A');let called=0;
 const send=routeDialogSend({store,project:()=>'/A',withRoute:(r,cb)=>{assert.deepEqual(r,route);return cb()},send:async(_,req)=>{called++;return req.dialogId}});
 assert.equal(await send(null,{folder:'/A',dialogId:d.id,model:'same'}),d.id);
 for(const req of [{folder:'/A',model:'same'},{folder:'/B',dialogId:d.id,model:'same'},{folder:'/A',dialogId:d.id,model:'spoof'},{folder:'/A',dialogId:d.id,model:'same',origin:route.origin}])await assert.rejects(send(null,req));
 store.select('/B');store.addLocalConnection('/B',{model:'same',origin:route.origin});const foreign=store.createDialog('/B');store.select('/A');
 await assert.rejects(send(null,{folder:'/A',dialogId:foreign.id,model:'same'}),/STALE_DIALOG/);
 store.createDialog('/A');await assert.rejects(send(null,{folder:'/A',dialogId:d.id,model:'same'}),/STALE_DIALOG/);assert.equal(called,1);
});
