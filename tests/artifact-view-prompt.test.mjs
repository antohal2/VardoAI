import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const main=fs.readFileSync(new URL('../desktop/main.cjs',import.meta.url),'utf8');
// Load just the real pure label function, not Electron startup or its side effects.
function labels(){const start=main.indexOf('function artifactViewApprovalLabel(');assert.ok(start>=0,'Native artifact viewer needs purpose-specific labels');const end=main.indexOf('\n}',start)+2;return vm.runInNewContext('('+main.slice(start,end)+')')}
const preview={tool:'files_read_text',resource:'/synthetic/out.md',purpose:'read_text',actionDigest:'exact-digest',text:'unchanged-preview'};
test('native viewer explains initial integrity read and separate final freshness read without hiding exact scope',()=>{
 const label=labels(),first=label({operation:'open'},preview,1),final=label({operation:'open'},preview,2);
 assert.match(first.title,/проверка файла/);assert.match(final.title,/перед показом/);assert.notEqual(first.title,final.title);
 assert.match(first.detail,/сохранённого/);assert.match(final.detail,/повторное чтение/);assert.match(final.detail,/источников/);
 for(const row of [first,final]){assert.ok(row.message.includes(preview.resource));assert.ok(row.message.includes(preview.tool));assert.ok(row.detail.includes('Action digest: exact-digest'));assert.ok(row.detail.endsWith('unchanged-preview'))}
 assert.equal(preview.purpose,'read_text');
});
test('source-validation asks and exports remain separate exact actions, never labelled as target reads',()=>{
 const label=labels(),source=label({operation:'open'},{...preview,tool:'files_read',purpose:'Source revision validation for derived artifact'},1),exported=label({operation:'export'},preview,1);
 assert.match(source.title,/источника/);assert.match(source.detail,/Source revision validation/);
 assert.equal(exported.title,'Разрешение артефакта');assert.equal(exported.message,'files_read_text · /synthetic/out.md');
});
