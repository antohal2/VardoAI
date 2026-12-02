// Explicit opt-in local integration probe. Uses only synthetic files under core/.
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {run} from './run.mjs';
import {listModels} from './lmstudio.mjs';

const evidence = fileURLToPath(new URL('./evidence/',import.meta.url));
await fs.mkdir(evidence,{recursive:true});
const root = await fs.mkdtemp(path.join(evidence,'live-'));
const report = {at:new Date().toISOString(),kind:'LIVE_LM_STUDIO_SYNTHETIC_FILES',node:process.version,root,models:[],cases:[]};
try {
  report.models = await listModels();
  const candidates = report.models.filter(m => !/embed/i.test(m));
  const model = process.env.VARDO_MODEL || (candidates.length === 1 ? candidates[0] : null);
  assert.ok(model,'Set VARDO_MODEL to an explicit model ID when catalogue is ambiguous');
  report.model = model;
  async function scenario(label, approve, extra={}) {
    const folder = path.join(root,label); await fs.mkdir(folder);
    const token = `FIXTURE_${randomUUID()}`;
    await fs.writeFile(path.join(folder,'source.txt'),`Synthetic evidence only.\nValidation marker: ${token}\nThree copper kites were counted.\n`);
    const events = []; let preview;
    try {
      const output = await run({folder,file:'source.txt',prompt:'Read the selected file using files_read. Return a short Markdown summary containing the exact validation marker from the file and the number of copper kites.',model,
        approve:async p => {preview=p; return approve(p);},onEvent:e => {events.push(e); extra.onEvent?.(e);},signal:extra.signal});
      assert.equal(await fs.readFile(output.path,'utf8'),preview.markdown);
      assert.equal(output.markdown,preview.markdown);
      assert.ok(output.markdown.includes(token),'Final inference must use actual tool result, not initial user prompt');
      assert.ok(events.some(e => e.type === 'tool_succeeded'));
      const item = {label,status:'PASS',token,output:output.path,sha256:createHash('sha256').update(output.markdown).digest('hex'),events};
      report.cases.push(item); return item;
    } catch (e) {
      const item = {label,status:'ERROR',code:e.code || e.name,message:e.message,files:await fs.readdir(folder),events}; report.cases.push(item); return item;
    } finally {await fs.writeFile(path.join(root,'report.json'),JSON.stringify(report,null,2));}
  }
  const success = await scenario('approved',async () => true);
  assert.equal(success.status,'PASS',`Actual LM loop failed: ${success.code} ${success.message}`);
  if (process.argv.includes('--full')) {
    const denied = await scenario('denied',async () => false);
    assert.equal(denied.code,'APPROVAL_DENIED'); assert.deepEqual(denied.files,['source.txt']); denied.status='PASS_EXPECTED_DENIAL';
    const controller = new AbortController();
    const cancelled = await scenario('cancelled-before-write',async () => {controller.abort(); return true;},{signal:controller.signal});
    assert.equal(cancelled.code,'CANCELLED'); assert.deepEqual(cancelled.files,['source.txt']); cancelled.status='PASS_EXPECTED_CANCELLATION';
    const runningAbort = new AbortController(); let abortTimer;
    const interrupted = await scenario('cancelled-in-flight',async () => true,{
      signal:runningAbort.signal,
      onEvent:e => {if (e.type === 'running') abortTimer = setTimeout(() => runningAbort.abort(),150);}
    });
    clearTimeout(abortTimer);
    assert.equal(interrupted.code,'CANCELLED'); assert.deepEqual(interrupted.files,['source.txt']); interrupted.status='PASS_EXPECTED_TRANSPORT_CANCELLATION';
    report.serverSideGenerationStop='UNKNOWN: HTTP cancellation is not proof of server-side generation stop';
    const [a,b] = await Promise.all(['parallel-a','parallel-b'].map(label => scenario(label,async () => true)));
    assert.equal(a.status,'PASS'); assert.equal(b.status,'PASS');
    assert.ok(!(await fs.readFile(a.output,'utf8')).includes(b.token));
    assert.ok(!(await fs.readFile(b.output,'utf8')).includes(a.token));
  }
  report.status='PASS';
} catch (e) {report.status='BLOCKED_OR_FAILED'; report.error=e.message; process.exitCode=1;}
await fs.writeFile(path.join(root,'report.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
