import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import syncFS from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

// Real temporary filesystem + HTTP transport; synthetic model, never live evidence.
const tmpRoot = path.join(os.homedir(), '.hermes/cache/scratch');
async function fixture(t, responder) {
  const root = await fs.mkdtemp(path.join(tmpRoot, 'vardo-core-test-'));
  const folder = path.join(root, 'project');
  await fs.mkdir(folder);
  await fs.writeFile(path.join(folder, 'source.txt'), 'SYNTHETIC_742: cobalt lantern.');
  const requests = [];
  const server = http.createServer(async (req, res) => {
    try {
      let body = ''; for await (const chunk of req) body += chunk;
      const data = body ? JSON.parse(body) : {};
      requests.push(data);
      const response = await responder(data, requests.length);
      if (res.destroyed) return;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(response));
    } catch (e) { res.statusCode = 500; res.end(JSON.stringify({error: e.message})); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const model = {id: 'synthetic-only', baseURL: `http://127.0.0.1:${server.address().port}/v1`};
  t.after(async () => { server.closeAllConnections(); await new Promise(r => server.close(r)); await fs.rm(root, {recursive:true, force:true}); });
  return {root, folder, model, requests};
}
function reply(content, calls) {
  return {choices:[{finish_reason: calls ? 'tool_calls' : 'stop', message:{role:'assistant', content, ...(calls ? {tool_calls:calls} : {})}}]};
}
function call(args = {path:'source.txt'}, name = 'files_read', id = 'read-1') {
  return {id, type:'function', function:{name, arguments:JSON.stringify(args)}};
}
async function normal(data) {
  const result = data.messages.find(m => m.role === 'tool');
  if (!result) return reply(null, [call()]);
  const parsed = JSON.parse(result.content);
  return reply(`# Summary\n\n${parsed.text}`);
}
const load = () => import('./run.mjs');

test('real tool round-trip, exact approved bytes, source attribution and exclusive create', async t => {
  const f = await fixture(t, normal); const {run} = await load();
  let preview; const events = [];
  const result = await run({...f, file:'source.txt', prompt:'Summarize', approve:async p => {preview = p; return true;}, onEvent:e => events.push(e)});
  assert.equal(await fs.readFile(result.path, 'utf8'), preview.markdown);
  assert.equal(result.markdown, preview.markdown);
  assert.match(result.markdown, /SYNTHETIC_742/);
  assert.match(result.markdown, /## Sources/);
  assert.match(result.markdown, /sha256:/);
  assert.equal(path.dirname(result.path), f.folder);
  assert.match(result.path, /\.md$/);
  assert.equal(f.requests.length, 2);
  assert.equal(f.requests[0].messages.some(m => m.content?.includes('SYNTHETIC_742')), false);
  assert.equal(events.at(-1).type, 'completed');
  assert.ok(events.some(e => e.type === 'tool_succeeded'));
  assert.ok(events.every((e, i) => e.seq === i+1 && e.runId === events[0].runId));
});

test('denial and non-boolean approval never save', async t => {
  const f = await fixture(t, normal); const {run} = await load();
  for (const approval of [false, undefined, {approved:true}]) {
    await assert.rejects(run({...f, file:'source.txt', prompt:'x', approve:async () => approval}), {code:'APPROVAL_DENIED'});
  }
  assert.deepEqual(await fs.readdir(f.folder), ['source.txt']);
});

test('complete argument validation and unknown tools cannot execute', async t => {
  const f = await fixture(t, async () => reply(null, [call({path:'source.txt', approved:true}, 'files_read')]));
  const {run} = await load();
  await assert.rejects(run({...f, file:'source.txt', prompt:'x', approve:async () => true}), {code:'INVALID_TOOL_CALL'});
  const g = await fixture(t, async () => reply(null, [call({command:'touch OWNED'}, 'terminal')]));
  await assert.rejects(run({...g, file:'source.txt', prompt:'x', approve:async () => true}), {code:'INVALID_TOOL_CALL'});
  assert.deepEqual(await fs.readdir(g.folder), ['source.txt']);
});

test('model read is bound to the exact selected file, not whole folder', async t => {
  const f = await fixture(t, async () => reply(null, [call({path:'other.txt'})]));
  await fs.writeFile(path.join(f.folder, 'other.txt'), 'secret');
  const {run} = await load();
  await assert.rejects(run({...f, file:'source.txt', prompt:'x', approve:async () => true}), {code:'SCOPE_DENIED'});
});

test('traversal, source symlinks and symlinked ancestors are denied', async t => {
  const f = await fixture(t, normal); const {run} = await load();
  await fs.writeFile(path.join(f.root, 'outside.txt'), 'outside');
  await fs.symlink(path.join(f.root, 'outside.txt'), path.join(f.folder, 'link.txt'));
  await fs.symlink(f.folder, path.join(f.root, 'alias'));
  for (const file of ['../outside.txt', '/etc/hosts', 'link.txt']) {
    await assert.rejects(run({...f, file, prompt:'x', approve:async () => true}), {code:'SCOPE_DENIED'});
  }
  await assert.rejects(run({...f, folder:path.join(f.root,'alias'), file:'source.txt', prompt:'x', approve:async () => true}), {code:'SCOPE_DENIED'});
});

test('cancelled approval cannot dispatch a write', async t => {
  const f = await fixture(t, normal); const {run} = await load(); const c = new AbortController();
  await assert.rejects(run({...f, file:'source.txt', prompt:'x', signal:c.signal, approve:async () => {c.abort(); return true;}}), {code:'CANCELLED'});
  assert.deepEqual(await fs.readdir(f.folder), ['source.txt']);
});

test('existing destination is never overwritten, including planted symlink', async t => {
  const f = await fixture(t, normal); const {run} = await load();
  let target;
  await assert.rejects(run({...f, file:'source.txt', prompt:'x', approve:async ({name}) => {
    target = path.join(f.folder, name); await fs.writeFile(target, 'preserve'); return true;
  }}), {code:'DESTINATION_EXISTS'});
  assert.equal(await fs.readFile(target,'utf8'), 'preserve');
  await assert.rejects(run({...f, file:'source.txt', prompt:'x', approve:async ({name}) => {
    await fs.symlink(path.join(f.folder,'source.txt'), path.join(f.folder,name)); return true;
  }}), {code:'DESTINATION_EXISTS'});
  assert.equal(await fs.readFile(path.join(f.folder,'source.txt'),'utf8'), 'SYNTHETIC_742: cobalt lantern.');
});

test('folder replacement or source modification while approving invalidates grant', async t => {
  const f = await fixture(t, normal); const {run} = await load();
  await assert.rejects(run({...f, file:'source.txt', prompt:'x', approve:async () => {
    await fs.rename(f.folder, `${f.folder}-old`); await fs.mkdir(f.folder); return true;
  }}), {code:'SCOPE_DENIED'});
  assert.deepEqual(await fs.readdir(f.folder), []);
  const g = await fixture(t, normal);
  await assert.rejects(run({...g, file:'source.txt', prompt:'x', approve:async () => {
    await fs.writeFile(path.join(g.folder,'source.txt'),'changed'); return true;
  }}), {code:'STALE_SOURCE'});
});

test('missing actual read or truncated model completion never reaches approval', async t => {
  const {run} = await load();
  for (const response of [reply('invented'), {...reply('partial'), choices:[{...reply('partial').choices[0], finish_reason:'length'}]}]) {
    const f = await fixture(t, async () => response);
    await assert.rejects(run({...f, file:'source.txt', prompt:'x', approve:async () => assert.fail('must not approve')}));
  }
});

test('two concurrent run contexts are independent', async t => {
  const {run} = await load(); const f = await fixture(t, normal); const g = await fixture(t, normal);
  await fs.writeFile(path.join(g.folder, 'source.txt'),'SYNTHETIC_B_ONLY');
  const [a,b] = await Promise.all([f,g].map(x => run({...x, file:'source.txt', prompt:'x', approve:async () => true})));
  assert.ok(!a.markdown.includes('SYNTHETIC_B_ONLY')); assert.ok(!b.markdown.includes('SYNTHETIC_742'));
});

test('abort during provider request settles promptly without write', async t => {
  const f = await fixture(t, async () => {await new Promise(r => setTimeout(r,150)); return reply('late');});
  const {run} = await load(); const c = new AbortController();
  const pending = run({...f, file:'source.txt', prompt:'x', signal:c.signal, approve:async () => true});
  setTimeout(() => c.abort(), 30);
  await assert.rejects(pending, {code:'CANCELLED'});
  assert.deepEqual(await fs.readdir(f.folder), ['source.txt']);
});

test('a never-resolving approval is interruptible and cannot later write', async t => {
  const f = await fixture(t, normal); const {run} = await load(); const c = new AbortController();
  let finish;
  const pending = run({...f, file:'source.txt', prompt:'x', signal:c.signal, approve:() => {
    setTimeout(() => c.abort(), 5); return new Promise(resolve => {finish=resolve;});
  }});
  await assert.rejects(pending, {code:'CANCELLED'});
  finish(true); await new Promise(r => setImmediate(r));
  assert.deepEqual(await fs.readdir(f.folder), ['source.txt']);
});

test('oversize, binary sources and hardlinks never reach provider', async t => {
  const f = await fixture(t, normal); const {run} = await load();
  await fs.writeFile(path.join(f.folder,'source.txt'), Buffer.alloc(1024*1024+1, 65));
  await assert.rejects(run({...f, file:'source.txt', prompt:'x', approve:async () => true}), {code:'FILE_TOO_LARGE'});
  await fs.writeFile(path.join(f.folder,'source.txt'), Buffer.from([255,0,254]));
  await assert.rejects(run({...f, file:'source.txt', prompt:'x', approve:async () => true}), {code:'UNSUPPORTED_FILE'});
  await fs.link(path.join(f.folder,'source.txt'),path.join(f.root,'hardlink'));
  await assert.rejects(run({...f, file:'source.txt', prompt:'x', approve:async () => true}), {code:'SCOPE_DENIED'});
  assert.equal(f.requests.length,0);
});

test('external endpoints cannot receive a prompt or file', async t => {
  const f = await fixture(t, normal); const {run} = await load();
  await assert.rejects(run({...f, model:{id:'x',baseURL:'https://example.com/v1'},file:'source.txt',prompt:'private',approve:async () => true}), {code:'LOCAL_ENDPOINT_REQUIRED'});
  assert.equal(f.requests.length,0);
});

test('provider transport error is not completion', async t => {
  const f = await fixture(t, async () => {throw new Error('fixture connection error');});
  const {run} = await load(); const events=[];
  await assert.rejects(run({...f,file:'source.txt',prompt:'x',approve:async () => true,onEvent:e => events.push(e)}), {code:'PROVIDER_HTTP_ERROR'});
  assert.equal(events.at(-1).type,'failed'); assert.deepEqual(await fs.readdir(f.folder), ['source.txt']);
});

test('post-dispatch persistence failure is UNKNOWN, preserves evidence and never reports completed', async t => {
  const f = await fixture(t, normal); const {run} = await load(); const events=[];
  const original = syncFS.fsyncSync; let destination;
  try {
    await assert.rejects(run({...f,file:'source.txt',prompt:'x',onEvent:e => events.push(e),approve:async ({name}) => {
      destination = path.join(f.folder,name);
      syncFS.fsyncSync = () => {throw new Error('synthetic persistence fault');}; return true;
    }}), e => e.code === 'WRITE_UNKNOWN' && e.path === destination);
  } finally {syncFS.fsyncSync = original;}
  assert.equal(events.at(-1).type,'needs_reconciliation');
  assert.equal(events.some(e => e.type === 'completed'),false);
  assert.ok((await fs.readFile(destination,'utf8')).includes('## Sources'));
});

test('destination swap during write is unknown and read-back does not follow symlink', async t => {
  const f = await fixture(t, normal); const {run} = await load();
  const original = syncFS.fsyncSync; let destination;
  try {
    await assert.rejects(run({...f,file:'source.txt',prompt:'x',approve:async ({name}) => {
      destination = path.join(f.folder,name);
      syncFS.fsyncSync = fd => {
        original(fd); syncFS.renameSync(destination,`${destination}.moved`);
        syncFS.symlinkSync(path.join(f.folder,'source.txt'),destination);
      }; return true;
    }}), {code:'WRITE_UNKNOWN'});
  } finally {syncFS.fsyncSync = original;}
  assert.equal(await fs.readFile(path.join(f.folder,'source.txt'),'utf8'),'SYNTHETIC_742: cobalt lantern.');
});

test('event observers cannot mutate preview or retroactively turn committed success into failure', async t => {
  const f = await fixture(t, normal); const {run} = await load();
  const result = await run({...f, file:'source.txt', prompt:'x', approve:async p => {
    assert.throws(() => {p.markdown = 'tampered';}); return true;
  }, onEvent:() => {throw new Error('observer failed');}});
  assert.equal(await fs.readFile(result.path,'utf8'), result.markdown);
});
for(const key of ['contextEpoch','capabilityEpoch'])test(`B006 ${key} changed while approving: no file, unsuccessful receipt`,async t=>{const f=await fixture(t,normal),{run}=await load();let epochs={contextEpoch:1,capabilityEpoch:1},wire=[];await assert.rejects(run({...f,file:'source.txt',prompt:'summarize',currentEpochs:()=>epochs,onContract:m=>wire.push(m),approve:()=>{epochs[key]++;return true}}),{code:'STALE_EPOCH'});assert.deepEqual(await fs.readdir(f.folder),['source.txt']);assert.ok(wire.some(m=>m.kind==='Receipt'&&m.outcome==='cancelled_before_dispatch'));assert.ok(!wire.some(m=>m.tool==='files_create_markdown'&&wire.some(r=>r.invocationId===m.invocationId&&r.outcome==='dispatched')))});
test('active skill revision is untrusted context, never a new tool; changes block next request',async t=>{
 const f=await fixture(t,normal),{run}=await load();let context=[{id:'local',revision:'fixed',instruction:'HARMLESS_SKILL_DATA',authority:'data-only'}];
 await run({...f,file:'source.txt',prompt:'Summarize',skillContext:()=>context,approve:async()=>true});
 assert.ok(f.requests[0].messages.some(m=>m.role==='user'&&m.content?.includes('HARMLESS_SKILL_DATA')));
 assert.deepEqual(f.requests[0].tools.map(t=>t.function.name),['files_read']);
 const g=await fixture(t,async(data,n)=>{context=[];return normal(data)});context=[{id:'local',revision:'fixed',instruction:'HARMLESS_SKILL_DATA',authority:'data-only'}];
 await assert.rejects(run({...g,file:'source.txt',prompt:'Summarize',skillContext:()=>context,approve:async()=>true}),{code:'STALE_SKILL'});assert.equal(g.requests.length,1);
});
test('skill recheck survives an async context boundary before first provider send',async t=>{
 const f=await fixture(t,normal),{run}=await load();let context=[{id:'local',revision:'fixed',instruction:'data-only'}];
 await assert.rejects(run({...f,file:'source.txt',prompt:'Summarize',skillContext:()=>context,approve:async()=>true,onEvent:e=>{if(e.type==='running')queueMicrotask(()=>context=[])} }),{code:'STALE_SKILL'});assert.equal(f.requests.length,0);
});
test('skill changed by final write journal cannot slip into a filesystem effect',async t=>{
 const f=await fixture(t,normal),{run}=await load();let context=[{id:'local',revision:'fixed',instruction:'data-only'}],write;
 await assert.rejects(run({...f,file:'source.txt',prompt:'Summarize',skillContext:()=>context,approve:async()=>true,onContract:m=>{if(m.kind==='ToolInvocation'&&m.tool==='files_create_markdown')write=m.invocationId;if(m.kind==='Receipt'&&m.invocationId===write&&m.outcome==='dispatched')context=[]}}),{code:'STALE_SKILL'});assert.deepEqual(await fs.readdir(f.folder),['source.txt']);
});