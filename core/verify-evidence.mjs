// Independent new-process verification of retained live evidence and receipts.
import * as fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const reportPath = process.argv[2];
assert.ok(reportPath,'Usage: node core/verify-evidence.mjs core/evidence/live-.../report.json');
const report = JSON.parse(await fs.readFile(reportPath,'utf8'));
assert.equal(report.kind,'LIVE_LM_STUDIO_SYNTHETIC_FILES');
assert.equal(report.status,'PASS');
const labels = new Set(report.cases.map(c => c.label));
assert.equal(labels.size, report.cases.length);
assert.ok(labels.has('approved'));
const sha = data => createHash('sha256').update(data).digest('hex');
const outputs = [];
for (const item of report.cases) {
  const folder = path.join(path.dirname(path.resolve(reportPath)),item.label);
  assert.ok(item.status.startsWith('PASS'),`${item.label}: ${item.status}`);
  const events=item.events;
  assert.ok(events.every((e,i) => e.seq === i+1 && e.runId === events[0].runId));
  if (item.output) {
    const output = path.join(folder,path.basename(item.output));
    const markdown = await fs.readFile(output,'utf8');
    const preview = events.find(e => e.type === 'waiting_approval');
    assert.equal(preview.name,path.basename(output));
    assert.equal(markdown, preview.markdown);
    assert.equal(sha(markdown),item.sha256);
    assert.ok(markdown.includes(item.token));
    const source = await fs.readFile(path.join(folder,'source.txt'));
    assert.ok(markdown.includes(`sha256:${sha(source)}`));
    assert.equal(events.at(-1).type,'completed');
    assert.ok(events.some(e => e.type === 'tool_succeeded'));
    outputs.push({label:item.label,markdown,token:item.token});
  } else {
    assert.deepEqual(await fs.readdir(folder),['source.txt']);
    assert.ok(!events.some(e => e.type === 'write_succeeded' || e.type === 'completed'));
  }
}
for (const a of outputs) for (const b of outputs) {
  if (a !== b) assert.ok(!a.markdown.includes(b.token),'Context token leaked');
}
console.log(JSON.stringify({status:'PASS',report:reportPath,cases:report.cases.length,verifiedOutputs:outputs.length,labels:[...labels],independentReadBack:true},null,2));
