// Immutable compressed artifacts; one freshly verified executable lease at a time.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import zlib from 'node:zlib';import assert from 'node:assert/strict';
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
export function loadBuild(receiptPath){
 const value=JSON.parse(fs.readFileSync(receiptPath));let executable=value.executable,release=()=>{};
 if(value.compressed_executable){
  const compressed=fs.readFileSync(value.compressed_executable);assert.equal(sha(compressed),value.compressed_sha256);assert.ok(value.executable_bytes>0&&value.executable_bytes<=512*1024*1024);
  const bytes=zlib.gunzipSync(compressed,{maxOutputLength:512*1024*1024});assert.equal(bytes.length,value.executable_bytes);assert.equal(sha(bytes),value.executable_sha256);
  const root=fs.mkdtempSync('/Users/apetrenko/.hermes/cache/scratch/codex-prod-material-');executable=path.join(root,'vardo-codex-'+value.compiled_kind);fs.writeFileSync(executable,bytes,{flag:'wx',mode:0o700});
  let done=false;release=()=>{if(done)return;assert.equal(sha(fs.readFileSync(executable)),value.executable_sha256);fs.unlinkSync(executable);fs.rmdirSync(root);done=true;};process.once('exit',release);
 }
 assert.equal(sha(fs.readFileSync(executable)),value.executable_sha256);return {...value,executable,release};
}
