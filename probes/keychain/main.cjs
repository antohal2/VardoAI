// Synthetic-only packaged Keychain continuity probe. Never accepts plaintext input.
const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');
const arg = (name) => process.argv.find(v => v.startsWith(`--${name}=`))?.slice(name.length + 3);
const root = arg('probe-root');
const mode = arg('probe-mode');
if (!root || !path.isAbsolute(root) || !['encrypt', 'decrypt'].includes(mode)) process.exit(64);
const config = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
app.setName(config.serviceAppName);
app.setPath('userData', path.join(root, 'profile'));
const file = path.join(root, `${arg('probe-label')}.jsonl`);
function event(operation, edge, details = {}) {
  const fd = fs.openSync(file, 'a', 0o600);
  try { fs.writeSync(fd, JSON.stringify({ at: new Date().toISOString(), pid: process.pid, operation, edge, ...details }) + '\n'); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
}
function call(operation, action, summarize = result => ({ result })) {
  event(operation, 'before');
  try { const result = action(); event(operation, 'after', summarize(result)); return result; }
  catch (error) { event(operation, 'error', { name: error.name, message: error.message }); throw error; }
}
event('app.whenReady', 'before', { mode, executable: process.execPath, appName: app.getName(), profile: app.getPath('userData'), electron: process.versions.electron });
app.whenReady().then(() => {
  event('app.whenReady', 'after', { appName: app.getName() });
  const safeStorage = call('electron.safeStorage getter', () => require('electron').safeStorage, () => ({ obtained: true }));
  const available = call('safeStorage.isEncryptionAvailable()', () => safeStorage.isEncryptionAvailable());
  if (!available) throw new Error('Encryption unavailable; refusing fallback');
  const blob = path.join(root, 'profile', 'synthetic.ciphertext');
  const synthetic = 'vardo-b005-synthetic-only-not-a-user-secret';
  if (mode === 'encrypt') {
    if (fs.existsSync(blob)) throw new Error('Refusing to overwrite ciphertext');
    const ciphertext = call('safeStorage.encryptString(fixed synthetic)', () => safeStorage.encryptString(synthetic), result => ({ bytes: result.length }));
    call('persist ciphertext exclusive+fsync', () => {
      fs.mkdirSync(path.dirname(blob), { recursive: true });
      const fd = fs.openSync(blob, 'wx', 0o600);
      try { fs.writeFileSync(fd, ciphertext); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      return { bytes: fs.statSync(blob).size };
    });
  }
  const ciphertext = call('read persisted synthetic ciphertext', () => fs.readFileSync(blob), result => ({ bytes: result.length }));
  const matches = call('safeStorage.decryptString(persisted ciphertext)', () => safeStorage.decryptString(ciphertext) === synthetic);
  if (!matches) throw new Error('Synthetic plaintext mismatch');
  event('probe.complete', 'after', { matches, mode });
  app.exit(0);
}).catch(error => { event('probe.complete', 'error', { message: error.message }); app.exit(1); });
