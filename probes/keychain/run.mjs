import { packager } from '@electron/packager';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawn, execFileSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const manifest = JSON.parse(await fs.readFile(path.join(repo, 'package.json'), 'utf8'));
const scratch = path.join(os.homedir(), '.hermes', 'cache', 'scratch');
await fs.mkdir(scratch, { recursive: true });
const root = await fs.mkdtemp(path.join(scratch, 'vardo-b005-keychain-'));
// Packager itself uses the standard temp environment; keep it in scratch too.
process.env.TMPDIR = scratch;
const evidence = path.join(here, 'evidence');
await fs.mkdir(evidence, { recursive: true });
// app name, not just userData, selects the macOS safeStorage Keychain item.
// A unique namespace avoids requesting any existing application's encryption key.
const config = { serviceAppName: `VardoAI B005 ${crypto.randomUUID()}`, appBundleId: 'local.vardoai.desktop' };
await fs.writeFile(path.join(root, 'config.json'), JSON.stringify(config, null, 2), { mode: 0o600 });
const command = (file, args) => {
  try { return { command: [file, ...args], exitCode: 0, output: execFileSync(file, args, { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'] }) }; }
  catch (error) { return { command: [file, ...args], exitCode: error.status, signal: error.signal, stdout: error.stdout?.toString(), stderr: error.stderr?.toString(), error: error.message }; }
};
// codesign displays successful diagnostics on stderr; preserve both streams.
const inspectCommand = (file, args) => new Promise(resolve => {
  const child = spawn(file, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = '';
  child.stdout.on('data', data => stdout += data);
  child.stderr.on('data', data => stderr += data);
  const timer = setTimeout(() => child.kill('SIGKILL'), 15000);
  child.on('error', error => { clearTimeout(timer); resolve({ command: [file, ...args], error: error.message }); });
  child.on('close', (code, signal) => { clearTimeout(timer); resolve({ command: [file, ...args], exitCode: code, signal, stdout, stderr }); });
});
const results = { startedAt: new Date().toISOString(), root, config, operationDeadlineMs: 20000, killGraceMs: 2000,
  scope: 'Minimal packaged safeStorage probe; VardoAI bundle id; unique synthetic-only app-name/Keychain namespace; no existing VardoAI key accessed',
  git: command('git', ['-C', repo, 'rev-parse', 'HEAD']), system: command('sw_vers', []), arch: command('uname', ['-m']),
  signingIdentities: command('security', ['find-identity', '-v', '-p', 'codesigning']), builds: [], runs: [] };
async function save() { await fs.writeFile(path.join(evidence, 'result.json'), JSON.stringify(results, null, 2) + '\n'); }
await save();
const sha = data => crypto.createHash('sha256').update(data).digest('hex');
async function blobState() {
  try { const data = await fs.readFile(path.join(root, 'profile', 'synthetic.ciphertext')); return { exists: true, bytes: data.length, sha256: sha(data) }; }
  catch (error) { if (error.code === 'ENOENT') return { exists: false }; throw error; }
}
async function run(app, label, mode) {
  const args = [`--probe-root=${root}`, `--probe-label=${label}`, `--probe-mode=${mode}`, `--user-data-dir=${path.join(root, 'profile')}`];
  const executable = path.join(app, 'Contents', 'MacOS', 'VardoAI');
  const record = { label, mode, executable, args, beforeCiphertext: await blobState(), startedAt: new Date().toISOString() };
  results.runs.push(record); await save();
  await new Promise(resolve => {
    const child = spawn(executable, args, { detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: Object.fromEntries(['HOME', 'PATH', 'TMPDIR', 'LANG', '__CF_USER_TEXT_ENCODING'].filter(k => process.env[k]).map(k => [k, process.env[k]])) });
    record.pid = child.pid; record.stdout = ''; record.stderr = '';
    child.stdout.on('data', data => record.stdout += data);
    child.stderr.on('data', data => record.stderr += data);
    const killGroup = signal => { try { process.kill(-child.pid, signal); } catch (error) { if (error.code !== 'ESRCH') record.killError = error.message; } };
    let hardKill;
    const timer = setTimeout(() => { record.timedOut = true; record.deadlineAt = new Date().toISOString(); killGroup('SIGTERM'); hardKill = setTimeout(() => killGroup('SIGKILL'), 2000); }, 20000);
    child.on('error', error => { record.spawnError = error.message; });
    child.on('close', (code, signal) => { clearTimeout(timer); clearTimeout(hardKill); record.exitCode = code; record.signal = signal; record.endedAt = new Date().toISOString(); resolve(); });
  });
  let text = '';
  try { text = await fs.readFile(path.join(root, `${label}.jsonl`), 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  await fs.writeFile(path.join(evidence, `${label}.jsonl`), text);
  record.events = text.trim() ? text.trim().split('\n').map(line => JSON.parse(line)) : [];
  record.lastEvent = record.events.at(-1) || null;
  record.afterCiphertext = await blobState();
  // Metadata only: no -w or -g, never print the Keychain encryption key.
  record.syntheticItemMetadata = await inspectCommand('security', ['find-generic-password', '-s', `${config.serviceAppName} Safe Storage`]);
  record.outcome = record.timedOut ? 'TIMEOUT_UNKNOWN' : record.exitCode === 0 && record.lastEvent?.operation === 'probe.complete' && record.lastEvent?.matches === true ? 'PASS' : 'FAIL';
  await save();
  console.log(JSON.stringify({ label, outcome: record.outcome, lastEvent: record.lastEvent, ciphertext: record.afterCiphertext }));
}
try {
  for (const [label, version] of [['A', '0.1.0'], ['B', '0.1.1']]) {
    const stage = path.join(root, `stage-${label}`); await fs.mkdir(stage);
    await fs.copyFile(path.join(here, 'main.cjs'), path.join(stage, 'main.cjs'));
    await fs.writeFile(path.join(stage, 'package.json'), JSON.stringify({ name: 'vardoai-b005-keychain', productName: config.serviceAppName, version, main: 'main.cjs' }));
    const [out] = await packager({ dir: stage, out: path.join(root, `package-${label}`), overwrite: false, platform: 'darwin', arch: 'arm64', name: 'VardoAI', appBundleId: config.appBundleId, electronVersion: manifest.devDependencies.electron, prune: false });
    const app = path.join(out, 'VardoAI.app');
    const signing = await inspectCommand('codesign', ['--force', '--deep', '--sign', '-', app]);
    const verification = await inspectCommand('codesign', ['--verify', '--deep', '--strict', app]);
    const identity = await inspectCommand('codesign', ['--display', '--verbose=4', '--requirements', '-', app]);
    const plist = await inspectCommand('plutil', ['-convert', 'json', '-o', '-', path.join(app, 'Contents', 'Info.plist')]);
    const info = plist.exitCode === 0 ? JSON.parse(plist.stdout) : null;
    results.builds.push({ label, version, app, signing, verification, identity, bundleIdentifier: info?.CFBundleIdentifier, bundleName: info?.CFBundleName, executable: info?.CFBundleExecutable, electronVersion: manifest.devDependencies.electron });
    await save();
    if (signing.exitCode !== 0 || verification.exitCode !== 0) throw new Error(`Build ${label} signature failed`);
    if (label === 'A') {
      await run(app, 'A-create', 'encrypt');
      if ((await blobState()).exists) await run(app, 'A-restart', 'decrypt');
    } else if ((await blobState()).exists) await run(app, 'B-rebuild', 'decrypt');
    else results.runs.push({ label: 'B-rebuild', outcome: 'NOT_RUN', reason: 'Build A did not persist ciphertext' });
  }
  if ((await blobState()).exists) {
    await fs.copyFile(path.join(root, 'profile', 'synthetic.ciphertext'), path.join(evidence, 'synthetic.ciphertext'));
  }
  results.finalCiphertext = await blobState();
  results.completedAt = new Date().toISOString();
  results.status = results.runs.length === 3 && results.runs.every(run => run.outcome === 'PASS') ? 'PASS_SYNTHETIC_PROBE_ONLY' : 'PARTIAL';
} catch (error) { results.fatal = { message: error.message, stack: error.stack }; results.status = 'BLOCKED'; }
await save();
console.log(JSON.stringify({ status: results.status, evidence: path.join(evidence, 'result.json'), root }));
if (results.status !== 'PASS_SYNTHETIC_PROBE_ONLY') process.exitCode = 2;
