import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {run} from '../core/run.mjs';
import {Store} from '../desktop/store.cjs';
test('source revocation during first actual provider request prevents second provider request and any write',async()=>{
 const dir=fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR,'b008-race-'))),folder=path.join(dir,'A');fs.mkdirSync(folder);fs.writeFileSync(path.join(folder,'brief.txt'),'SYNTHETIC');
 const s=new Store(path.join(dir,'db'));s.createProject(folder);s.setConnection(folder,'fixture');const source=s.addSource(folder,folder,'brief.txt');let requests=0,approvals=0;
 const server=http.createServer(async(req,res)=>{for await(const chunk of req){}requests++;s.revokeSource(folder,source.id);res.setHeader('content-type','application/json');res.end(JSON.stringify({choices:[{finish_reason:'tool_calls',message:{role:'assistant',content:null,tool_calls:[{id:'one',type:'function',function:{name:'files_read',arguments:'{"path":"brief.txt"}'}}]}}]}))});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{await assert.rejects(run({folder,file:'brief.txt',prompt:'Summarize',model:{id:'fixture',baseURL:`http://127.0.0.1:${server.address().port}/v1`},currentEpochs:()=>s.epochs(folder),projectContext:()=>s.project(folder),approve:()=>{approvals++;return true}}),{code:'STALE_EPOCH'});assert.equal(requests,1);assert.equal(approvals,0);assert.deepEqual(fs.readdirSync(folder),['brief.txt'])}finally{await new Promise(r=>server.close(r));s.close()}
});
