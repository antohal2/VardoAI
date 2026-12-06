import fs from 'node:fs';
import vm from 'node:vm';

// Deliberately small DOM fixture: no browser, Electron, provider or OS prompt.
class Node {
  constructor(tag, doc) { this.tagName = tag.toUpperCase(); this.ownerDocument = doc; this.children = []; this.attributes = {}; this.dataset = {}; this.style = {}; this.value = ''; this.disabled = false; this.hidden = false; this._text = ''; }
  set textContent(text) { this._text = String(text); this.children = []; }
  get textContent() { return this._text + this.children.map(node => node.textContent).join(''); }
  append(...nodes) { for (const node of nodes) { if (node.parentElement) node.remove(); node.parentElement = this; this.children.push(node); } }
  replaceChildren(...nodes) { for (const node of this.children) node.parentElement = null; this._text = ''; this.children = []; this.append(...nodes); }
  setAttribute(name, value) { this.attributes[name] = String(value); if (name.startsWith('data-')) this.dataset[name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  removeAttribute(name) { delete this.attributes[name]; }
  contains(node) { return node === this || this.children.some(child => child.contains(node)); }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(n => n !== this); this.parentElement = null; }
  focus() { this.ownerDocument.activeElement = this; }
  setSelectionRange(start, end, direction) { this.selectionStart = start; this.selectionEnd = end; this.selectionDirection = direction; }
  querySelectorAll(selector) { const result = []; for (const child of this.children) { if (matches(child, selector)) result.push(child); result.push(...child.querySelectorAll(selector)); } return Object.assign({length:result.length, [Symbol.iterator]:()=>result[Symbol.iterator](), forEach:fn=>result.forEach(fn)},result); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}
function matches(node, selector) {
  const attribute = selector.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
  if (attribute) return node.getAttribute(attribute[1]) !== null && (attribute[2] === undefined || node.getAttribute(attribute[1]) === attribute[2]);
  return node.tagName.toLowerCase() === selector;
}
export function storage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { data, getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
}
export function cleanState() { return {folder: null, projects: [], runs: [], dialogRuns: [], modules: [], skills: [], mcp: [], queue: {limit: 2, running: 0, jobs: []}, codexStatus: {available: false, authenticated: false}}; }
export function populatedState() {
  return {...cleanState(), folder: '/synthetic/A', projects: ['/synthetic/A', '/synthetic/B'], project: {roots: [{folder: '/synthetic/A', enabled: true}], sources: []}, policy: {mode: 'rules'}, dialogState: {defaultConnectionId: 'local', activeDialogId: 'dialog-A', dialogs: [{id: 'dialog-A', connectionId: 'local'}], connections: [{connectionId: 'local', model: 'fixture-model', origin: 'http://127.0.0.1:1234'}]}, runs: [{id: 'run-A', folder: '/synthetic/A', prompt: 'Синтетическое поручение', status: 'Ожидает подтверждения', waitingApproval: {id: 'request-A', state: 'waiting_approval', tool: 'files_read'}}]};
}
export function load() {
  const document = {createElement: tag => new Node(tag, document)};
  document.body = new Node('body', document); document.activeElement = document.body;
  const window = {};
  const path = new URL('../desktop/stage3-home.js', import.meta.url);
  if (fs.existsSync(path)) vm.runInNewContext(fs.readFileSync(path, 'utf8'), {window, console}, {filename: path.pathname});
  return {api: window.vardoStage3Home, document};
}
export function fixture({snapshot = cleanState(), saved = storage(), profileReady, setTheme, checkAI, generateBriefing, cancelBriefing, openBriefingRun} = {}) {
  const {api, document} = load();
  if (!api?.create) throw new Error('stage3-home create export is missing');
  const mount = document.createElement('section'); document.body.append(mount);
  const calls = [], navigationContexts = []; let current = snapshot, read = async () => structuredClone(current), reads = 0;
  const home = api.create({mount, storage: saved, profileReady, setTheme, checkAI, generateBriefing, cancelBriefing, openBriefingRun, getSnapshot: () => {reads++; return read();}, navigate: async (target, context) => {calls.push(JSON.parse(JSON.stringify(target)));navigationContexts.push(context ? JSON.parse(JSON.stringify(context)) : null);}});
  const key = name => Array.from(mount.querySelectorAll('[data-home-key]')).find(node => node.dataset.homeKey === name);
  const click = async name => { const node = key(name); if (!node) throw Error('Missing button: ' + name); if (node.disabled) return; return node.onclick?.({preventDefault() {}}); };
  return {home, mount, document, saved, calls, navigationContexts, key, click, get reads() {return reads;}, setState(value) {current = value;}, setRead(fn) {read = fn;}, text: () => mount.textContent};
}
export const tick = () => new Promise(resolve => setImmediate(resolve));
export function deferred() {let resolve, reject; const promise = new Promise((a,b) => {resolve=a; reject=b;}); return {promise, resolve, reject};}
