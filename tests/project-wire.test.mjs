import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {run} from '../core/run.mjs';
import {Store} from '../desktop/store.cjs';
test('B008 actual HTTP bytes are scoped and next request excludes revoked source; no ambient history',async()=>{
 const dir=fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR,'b008-wire-'))),s=new Store(path.join(dir,'db')),bodies=[];
 for(const name of ['A','B']){const folder=path.join(dir,name);fs.mkdirSync(folder);fs.writeFileSync(path.join(folder,'brief.txt'),name+'_CONTROL');fs.writeFileSync(path.join(folder,'extra.txt'),name+'_EXTRA');s.createProject(folder);s.setConnection(folder,'fixture');s.addSource(folder,folder,'brief.txt');s.addSource(folder,folder,'extra.txt')}
 const server=http.createServer(async(req,res)=>{let body='';for await(const chunk of req)body+=chunk;bodies.push(body);const data=JSON.parse(body),first=data.tools.length>0;res.setHeader('content-type','application/json');res.end(JSON.stringify({choices:[{finish_reason:first?'tool_calls':'stop',message:first?{role:'assistant',content:null,tool_calls:[{id:'one',type:'function',function:{name:'files_read',arguments:'{"path":"brief.txt"}'}}]}:{role:'assistant',content:'# Result'}}]}))});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{const A=path.join(dir,'A'),B=path.join(dir,'B');const invoke=folder=>run({folder,file:'brief.txt',prompt:'Summarize',model:{id:'fixture',baseURL:`http://127.0.0.1:${server.address().port}/v1`},approve:()=>true,currentEpochs:()=>s.epochs(folder),projectContext:()=>s.project(folder)});
 await invoke(A);assert.match(JSON.parse(bodies[0]).messages[0].content,/explicit project source data/);assert.ok(bodies[0].includes('A_EXTRA'));assert.ok(!bodies.join('').includes('B_CONTROL'));await invoke(B);assert.ok(bodies[2].includes('B_EXTRA'));assert.ok(!bodies.slice(2).join('').includes('A_CONTROL'));const extra=s.project(A).sources.find(x=>x.file==='extra.txt');s.revokeSource(A,extra.id);await invoke(A);assert.ok(!bodies.slice(4).join('').includes('A_EXTRA'));s.setConnection(A,'another-model');await assert.rejects(invoke(A),{code:'MODEL_REQUIRED'});assert.equal(bodies.length,6);s.setConnection(A,'fixture');s.revokeSource(A,s.project(A).sources.find(x=>x.file==='brief.txt').id);await assert.rejects(invoke(A),{code:'SCOPE_DENIED'});assert.equal(bodies.length,6);
 }finally{await new Promise(r=>server.close(r));s.close()}
});
