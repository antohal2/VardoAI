// Read-back verification: no encryption/decryption calls, no Keychain data output.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, 'evidence');
const result = JSON.parse(await fs.readFile(path.join(dir, 'result.json'), 'utf8'));
const execute = (command, args) => {
  const r = spawnSync(command, args, { encoding: 'utf8', timeout: 15000 });
  return { command: [command, ...args], exitCode: r.status, signal: r.signal, stdout: r.stdout, stderr: r.stderr, error: r.error?.message };
};
const verification = { at: new Date().toISOString(), checks: [], builds: [], runs: [] };
function check(name, condition) { assert.ok(condition, name); verification.checks.push(name); }
check('two packaged builds', result.builds.length === 2);
check('three separate launches', result.runs.length === 3 && new Set(result.runs.map(r => r.pid)).size === 3);
const hashes = [];
for (const build of result.builds) {
  const signature = execute('codesign', ['--verify', '--deep', '--strict', build.app]);
  const identity = execute('codesign', ['--display', '--verbose=4', '--requirements', '-', build.app]);
  const cdhash = identity.stderr.match(/^CDHash=(.+)$/m)?.[1];
  check(`${build.label}: deep strict signature`, signature.exitCode === 0);
  check(`${build.label}: recorded identity matches read-back`, identity.stdout === build.identity.stdout && identity.stderr === build.identity.stderr);
  check(`${build.label}: ad hoc, VardoAI id, no team`, /Signature=adhoc/.test(identity.stderr) && /Identifier=local\.vardoai\.desktop/.test(identity.stderr) && /TeamIdentifier=not set/.test(identity.stderr));
  hashes.push(cdhash);
  verification.builds.push({ label: build.label, signature, identity, cdhash });
}
check('same app id but changed CDHash and designated requirement', hashes.every(Boolean) && hashes[0] !== hashes[1] && result.builds[0].identity.stdout !== result.builds[1].identity.stdout);
const digest = data => crypto.createHash('sha256').update(data).digest('hex');
const persisted = await fs.readFile(path.join(result.root, 'profile', 'synthetic.ciphertext'));
const evidence = await fs.readFile(path.join(dir, 'synthetic.ciphertext'));
check('persisted ciphertext matches retained evidence', persisted.equals(evidence));
check('persisted ciphertext digest matches recorded state', digest(persisted) === result.finalCiphertext.sha256);
const profiles = new Set();
for (const run of result.runs) {
  check(`${run.label}: completed successfully within deadline`, run.outcome === 'PASS' && !run.timedOut && run.exitCode === 0 && run.lastEvent.matches === true);
  check(`${run.label}: retained JSONL matches result events`, (await fs.readFile(path.join(dir, `${run.label}.jsonl`), 'utf8')).trim() === run.events.map(e => JSON.stringify(e)).join('\n'));
  profiles.add(run.events[0].profile);
  const durations = [];
  for (let i = 0; i < run.events.length - 1; i += 2) {
    const before = run.events[i], after = run.events[i + 1];
    check(`${run.label}: ${before.operation} before/after`, before.edge === 'before' && after.edge === 'after' && before.operation === after.operation);
    durations.push({ operation: before.operation, before: before.at, after: after.at, ms: Date.parse(after.at) - Date.parse(before.at) });
  }
  check(`${run.label}: final complete event`, run.events.at(-1).operation === 'probe.complete');
  check(`${run.label}: ciphertext unchanged after run`, run.afterCiphertext.sha256 === result.finalCiphertext.sha256);
  if (run.mode === 'decrypt') {
    check(`${run.label}: persisted input unchanged`, run.beforeCiphertext.sha256 === result.finalCiphertext.sha256);
    check(`${run.label}: no encryption or overwrite on restart`, !run.events.some(e => e.operation.includes('encryptString(') || e.operation.includes('persist ciphertext')));
  }
  verification.runs.push({ label: run.label, durations, lastEvent: run.lastEvent });
}
check('identical isolated profile on all launches', profiles.size === 1 && [...profiles][0] === path.join(result.root, 'profile'));
// Earlier evidence deliberately retains the failed account-name guess. This
// corrected service-only query discovers actual account metadata without -g/-w.
verification.syntheticItemMetadata = execute('security', ['find-generic-password', '-s', `${result.config.serviceAppName} Safe Storage`]);
check('own synthetic Keychain service exists', verification.syntheticItemMetadata.exitCode === 0 && verification.syntheticItemMetadata.stdout.includes(`${result.config.serviceAppName} Safe Storage`));
check('actual account has Key suffix', verification.syntheticItemMetadata.stdout.includes(`"acct"<blob>="${result.config.serviceAppName} Key"`));
verification.status = 'PASS_SYNTHETIC_PROBE_ONLY';
verification.ciphertext = { bytes: persisted.length, sha256: digest(persisted) };
await fs.writeFile(path.join(dir, 'verification.json'), JSON.stringify(verification, null, 2) + '\n');
console.log(JSON.stringify({ status: verification.status, checks: verification.checks.length, cdhashes: hashes, ciphertext: verification.ciphertext, durations: verification.runs, namespaceMetadata: verification.syntheticItemMetadata }, null, 2));
