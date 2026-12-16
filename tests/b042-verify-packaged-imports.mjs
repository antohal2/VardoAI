// Offline packaging regression: check relative JS imports of memory and plan execution.
import * as asar from '@electron/asar';
import path from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const archive=path.resolve(process.argv[2],'Contents/Resources/app.asar');
const files=new Set(asar.listPackage(archive).map(x=>x.replace(/^\//,'')));
const seen=new Set(),pending=['core/live-memory-run.mjs','core/memory.mjs','core/memory-modes.mjs','desktop/auto026.cjs','desktop/steps026.cjs','core/plan-sources.cjs','core/plan-context.mjs'];
while(pending.length){const f=pending.pop();if(seen.has(f))continue;assert.ok(files.has(f),'Missing packaged import: '+f);seen.add(f);const src=asar.extractFile(archive,f).toString();for(const m of src.matchAll(/(?:\bfrom\s*|\brequire\(\s*|\bimport\s*)['"](\.\.?\/[^'"]+\.(?:mjs|cjs|js))['"]/g))pending.push(path.posix.normalize(path.posix.join(path.posix.dirname(f),m[1])))}
assert.ok(seen.has('core/plan-execution.cjs'));
assert.ok(seen.has('core/memory-tombstones.mjs'));console.log(JSON.stringify({archiveSHA256:createHash('sha256').update(fs.readFileSync(archive)).digest('hex'),modules:[...seen].sort()}));
