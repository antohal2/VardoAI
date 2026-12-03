import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import * as lm from './lmstudio.mjs';
import {createBackgroundLMExecutor} from './background-lm.mjs';
import {run} from './run.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Real, isolated sockets only: never probe a developer's default LM Studio.
async function fixture(t, model) {
  const requests = [];
  const state = {models:[model], responseModel:model};
  const server = http.createServer(async (req,res) => {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : undefined;
    requests.push({method:req.method,url:req.url,body});
    if (state.beforeResponse) await state.beforeResponse(req);
    if (state.redirect && req.url === state.redirect.path) {
      res.writeHead(307,{location:state.redirect.to});res.end();return;
    }
    res.setHeader('content-type','application/json');
    if (req.url === '/v1/models') {
      res.end(JSON.stringify({data:state.models.map(id=>({id}))}));return;
    }
    if (req.url === '/v1/chat/completions') {
      res.end(JSON.stringify({model:state.responseModel,choices:[{finish_reason:'stop',message:{role:'assistant',content:model}}]}));return;
    }
    res.writeHead(404);res.end('{}');
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const close = async () => {if(server.listening){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}};
  t.after(close);
  return {origin,requests,state,close,route:{connectionId:`connection-${model}`,model,origin}};
}
const messages = [{role:'user',content:'synthetic QA05 only'}];
const send = async (model, options) => lm.complete(lm.connection(model),messages,[],undefined,undefined,options);
function available() {assert.equal(typeof lm.withLocalLMRoute,'function','Core must export the run-local route boundary');}

test('QA05 routes A/B to the pinned origin, ignores supplied transport, preserves generation settings',async t=>{
  available();
  const a=await fixture(t,'model-a'),b=await fixture(t,'model-b');
  for(const [target,other] of [[a,b],[b,a]]) {
    const result=await lm.withLocalLMRoute({...target.route,transport:()=>{throw Error('not authority')}},()=>send({id:target.route.model,baseURL:other.origin+'/v1',fetch:()=>{throw Error('not authority')}}));
    assert.equal(result.content,target.route.model);
    assert.deepEqual(target.requests.map(r=>r.url),['/v1/models','/v1/chat/completions']);
    assert.deepEqual(target.requests[1].body,{model:target.route.model,messages,stream:false,temperature:0,max_tokens:2048,tools:[],tool_choice:'none'});
  }
  await lm.withLocalLMRoute(a.route,()=>send('model-a',{maxTokens:8192}));
  assert.equal(a.requests.at(-1).body.max_tokens,8192);
});

test('QA05 rejects nonliteral, noncanonical or non-origin endpoints before any request',async t=>{
  available();const a=await fixture(t,'model-a');
  const port=new URL(a.origin).port;
  const invalid=[undefined,null,123,`http://localhost:${port}`,`http://127.1:${port}`,`http://2130706433:${port}`,`http://0x7f000001:${port}`,`http://127.000.000.001:${port}`,`http://[::1]:${port}`,`https://127.0.0.1:${port}`,a.origin+'/',a.origin+'/v1',a.origin+'?x=1',a.origin+'#x',`http://user@127.0.0.1:${port}`,`http://127.0.0.1:0${port}`,'http://127.0.0.1:0','http://127.0.0.1:65536','http://127.0.0.1','http://127.0.0.1:80',' '+a.origin,a.origin+'\n',a.origin+'/../',a.origin+'\\anything'];
  for(const origin of invalid) {
    assert.throws(()=>lm.withLocalLMRoute({...a.route,origin},()=>send('model-a')),{code:'LOCAL_ENDPOINT_REQUIRED'},String(origin));
  }
  for(const connectionId of ['',null,7,' '.repeat(2)])assert.throws(()=>lm.withLocalLMRoute({...a.route,connectionId},()=>{}),{code:'INVALID_LOCAL_LM_ROUTE'});
  for(const model of ['',null,7,' '.repeat(2)])assert.throws(()=>lm.withLocalLMRoute({...a.route,model},()=>{}),{code:'MODEL_REQUIRED'});
  assert.deepEqual(a.requests,[]);
});

test('QA05 unavailable destination fails closed without contacting the other provider',async t=>{
  available();const a=await fixture(t,'model-a'),b=await fixture(t,'model-a');await a.close();
  await assert.rejects(lm.withLocalLMRoute(a.route,()=>send({id:'model-a',baseURL:b.origin+'/v1'})),{code:'PROVIDER_UNREACHABLE'});
  assert.deepEqual(b.requests,[]);
});

test('QA05 verifies exact model identity before every send, not a cached catalogue',async t=>{
  available();const a=await fixture(t,'model-a');
  await lm.withLocalLMRoute(a.route,async()=>{
    await assert.rejects(send('other-model'),{code:'LOCAL_LM_MODEL_MISMATCH'});
    assert.deepEqual(a.requests,[]);
    await send('model-a');
    a.state.models=['model-a-suffix'];
    await assert.rejects(send('model-a'),{code:'LOCAL_LM_MODEL_MISMATCH'});
  });
  assert.deepEqual(a.requests.map(r=>r.url),['/v1/models','/v1/chat/completions','/v1/models']);
});

for(const endpoint of ['/v1/models','/v1/chat/completions'])test('QA05 refuses redirects on '+endpoint,async t=>{
  available();const a=await fixture(t,'model-a'),b=await fixture(t,'model-a');
  a.state.redirect={path:endpoint,to:b.origin+endpoint};
  await assert.rejects(lm.withLocalLMRoute(a.route,()=>send('model-a')),{code:'PROVIDER_UNREACHABLE'});
  assert.deepEqual(b.requests,[],'no redirected or fallback traffic');
  assert.deepEqual(a.requests.map(r=>r.url),endpoint==='/v1/models'?['/v1/models']:['/v1/models','/v1/chat/completions']);
});

test('QA05 rejects a completion claiming a different model',async t=>{
  available();const a=await fixture(t,'model-a');a.state.responseModel='other-model';
  await assert.rejects(lm.withLocalLMRoute(a.route,()=>send('model-a')),{code:'LOCAL_LM_MODEL_MISMATCH'});
});

test('QA05 overlapping and nested runs isolate immutable route snapshots and restore the caller',async t=>{
  available();const a=await fixture(t,'model-a'),b=await fixture(t,'model-b');
  let release,entered;const gate=new Promise(r=>release=r),ready=new Promise(r=>entered=r);
  a.state.beforeResponse=async req=>{if(req.url==='/v1/models'){entered();await gate;}};
  const input={...a.route};
  const pending=lm.withLocalLMRoute(input,async()=>{
    const result=await send('model-a');
    assert.equal(result.content,'model-a');
    await assert.rejects(lm.withLocalLMRoute(b.route,()=>send('wrong-model')),{code:'LOCAL_LM_MODEL_MISMATCH'});
    await lm.withLocalLMRoute(b.route,()=>send('model-b'));
    return send('model-a');
  });
  input.origin=b.origin;input.model='model-b';input.connectionId='mutated';
  await ready;
  assert.equal((await lm.withLocalLMRoute(b.route,()=>send('model-b'))).content,'model-b');
  release();assert.equal((await pending).content,'model-a');
  assert.deepEqual(a.requests.map(r=>r.url),['/v1/models','/v1/chat/completions','/v1/models','/v1/chat/completions']);
  assert.deepEqual(b.requests.map(r=>r.url),['/v1/models','/v1/chat/completions','/v1/models','/v1/chat/completions']);
  // Legacy trusted API stays unchanged outside the interactive route context.
  assert.equal(lm.connection('legacy').baseURL,lm.DEFAULT_BASE_URL);
  await send({id:'model-b',baseURL:b.origin+'/v1'});
  assert.equal(b.requests.at(-1).url,'/v1/chat/completions');
  assert.equal(b.requests.filter(r=>r.url==='/v1/models').length,2);
});

test('QA05 legacy scheduler execution cannot inherit an interactive route',async t=>{
  available();const a=await fixture(t,'model-a');
  const stopped=Error('stop before source IO');let observed;
  const executor=createBackgroundLMExecutor({store:{},background:{},sourceFor:()=>{
    observed=lm.connection('legacy-scheduled-model');throw stopped;
  }});
  await lm.withLocalLMRoute(a.route,async()=>{
    await assert.rejects(executor({schedule:{},occurrence:{projectId:'synthetic'}}),error=>error===stopped);
    assert.equal(lm.connection('model-a').baseURL,a.origin+'/v1','interactive parent context restored');
  });
  assert.deepEqual(observed,{id:'legacy-scheduled-model',baseURL:lm.DEFAULT_BASE_URL});
  assert.deepEqual(a.requests,[]);
});

test('QA05 source revocation during destination verification blocks the actual POST',async t=>{
  available();const a=await fixture(t,'model-a');
  const folder=fs.mkdtempSync(path.join(os.homedir(),'.hermes/cache/scratch/qa05-source-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  fs.writeFileSync(path.join(folder,'source.txt'),'SYNTHETIC QA05 SOURCE');
  const epochs={contextEpoch:1,capabilityEpoch:1};
  a.state.beforeResponse=async req=>{if(req.url==='/v1/models')epochs.capabilityEpoch++;};
  await assert.rejects(lm.withLocalLMRoute(a.route,()=>run({folder,file:'source.txt',prompt:'synthetic only',model:'model-a',approve:()=>true,currentEpochs:()=>epochs})),{code:'STALE_EPOCH'});
  assert.deepEqual(a.requests.map(r=>r.url),['/v1/models'],'source text never left Core after revocation');
});
