import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';

export const MAX_BYTES = 1024 * 1024;
export const fail = (code, message) => Object.assign(new Error(message), {code});
export const checkCancelled = signal => { if (signal?.aborted) throw fail('CANCELLED', 'Run cancelled before dispatch'); };
const hash = data => createHash('sha256').update(data).digest('hex');
const same = (a,b) => a.dev === b.dev && a.ino === b.ino;

// This is an application scope, NOT an OS sandbox. Sync dispatch intentionally
// leaves no JS callback/await between final validation and filesystem open.
export function scopedFiles(folder, file) {
  if (typeof folder !== 'string' || !path.isAbsolute(folder) || folder.includes('\0')) throw fail('SCOPE_DENIED','Absolute selected folder required');
  if (typeof file !== 'string' || !file || path.isAbsolute(file) || file.includes('\\') || file.includes('\0') || file.split('/').some(p => !p || p === '.' || p === '..')) throw fail('SCOPE_DENIED','File must be a plain relative path inside selected folder');
  if (!['.txt','.md','.markdown','.csv','.json','.log','.yaml','.yml'].includes(path.extname(file).toLowerCase())) throw fail('UNSUPPORTED_FILE','Only bounded UTF-8 text files are supported in this slice');
  folder = path.resolve(folder);
  const source = path.join(folder, file);
  const ancestors = [];
  function components(target) {
    let current = path.parse(target).root;
    return target.slice(current.length).split(path.sep).filter(Boolean).map(part => {current = path.join(current,part); return current;});
  }
  function directorySnapshot(target) {
    return components(target).map(p => {
      let stat; try { stat = fs.lstatSync(p); } catch {throw fail('SCOPE_DENIED','Selected directory unavailable');}
      if (stat.isSymbolicLink() || !stat.isDirectory()) throw fail('SCOPE_DENIED','Symlink or non-directory in selected scope');
      return {path:p, stat};
    });
  }
  ancestors.push(...directorySnapshot(path.dirname(source)));
  function validate() {
    for (const saved of ancestors) {
      let now; try {now = fs.lstatSync(saved.path);} catch {throw fail('SCOPE_DENIED','Scope disappeared');}
      if (now.isSymbolicLink() || !now.isDirectory() || !same(saved.stat, now)) throw fail('SCOPE_DENIED','Selected scope changed');
    }
  }
  function read(signal) {
    checkCancelled(signal); validate();
    let info; try {info = fs.lstatSync(source);} catch {throw fail('SOURCE_UNAVAILABLE','Selected source unavailable');}
    if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1) throw fail('SCOPE_DENIED','Source must be a regular, non-linked file');
    if (info.size > MAX_BYTES) throw fail('FILE_TOO_LARGE','Source exceeds 1 MiB');
    let fd;
    try {
      fd = fs.openSync(source, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
      const opened = fs.fstatSync(fd);
      if (!opened.isFile() || !same(info,opened)) throw fail('SCOPE_DENIED','Source changed during open');
      const buffer = Buffer.alloc(MAX_BYTES + 1);
      let count = 0, n;
      do {n = fs.readSync(fd, buffer, count, buffer.length-count, null); count += n;} while (n && count < buffer.length);
      if (count > MAX_BYTES) throw fail('FILE_TOO_LARGE','Source exceeds 1 MiB');
      const data = buffer.subarray(0,count);
      let text; try {text = new TextDecoder('utf-8',{fatal:true}).decode(data);} catch {throw fail('UNSUPPORTED_FILE','Source is not UTF-8 text');}
      if (text.includes('\0')) throw fail('UNSUPPORTED_FILE','Binary source denied');
      validate(); checkCancelled(signal);
      return Object.freeze({path:file, text, sha256:hash(data), identity:opened});
    } finally {if (fd !== undefined) fs.closeSync(fd);}
  }
  function create(name, markdown, snapshot, signal, readSource=()=>read(signal),beforeCreate=()=>{}) {
    if (typeof name !== 'string' || path.basename(name) !== name || !name.endsWith('.md') || Buffer.byteLength(markdown) > MAX_BYTES) throw fail('INVALID_OUTPUT','Invalid Markdown output');
    checkCancelled(signal); validate();
    const current = readSource();
    if (!same(current.identity, snapshot.identity) || current.sha256 !== snapshot.sha256) throw fail('STALE_SOURCE','Source changed after read; a fresh run and approval are required');
    checkCancelled(signal); validate();
    const destination = path.join(folder,name);
    let fd;
    beforeCreate();
    try {
      fd = fs.openSync(destination, fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
    } catch (e) {
      if (e.code === 'EEXIST' || e.code === 'ELOOP') throw fail('DESTINATION_EXISTS','Destination already exists; no overwrite performed');
      throw e;
    }
    try {
      fs.writeFileSync(fd,markdown,'utf8'); fs.fsyncSync(fd);
      validate();
      const created = fs.fstatSync(fd), named = fs.lstatSync(destination);
      if (!named.isFile() || named.isSymbolicLink() || !same(created,named)) throw new Error('Destination identity changed');
      const expected = Buffer.from(markdown,'utf8'), saved = Buffer.alloc(expected.length);
      let count = 0;
      while (count < saved.length) {
        const n = fs.readSync(fd,saved,count,saved.length-count,count);
        if (!n) throw new Error('Read-back truncated'); count += n;
      }
      if (!saved.equals(expected) || created.size !== expected.length) throw new Error('Read-back mismatch');
      fs.closeSync(fd); fd = undefined;
      const directory=fs.openSync(folder,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
      try{fs.fsyncSync(directory)}finally{fs.closeSync(directory)}
      return {path:destination, markdown};
    } catch (e) {
      throw Object.assign(fail('WRITE_UNKNOWN','Create dispatched but persistence/read-back not confirmed; inspect path before retry'), {path:destination, cause:e});
    } finally { if (fd !== undefined) fs.closeSync(fd); }
  }
  return Object.freeze({read,create,folder,file});
}