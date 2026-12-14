import {settingValues} from './settings.mjs';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';

export const PROTOCOL_VERSION = 1;
export const fail = (code, message = code) => Object.assign(new Error(message), {code});
export const check = (condition, code = 'INVALID_MESSAGE') => { if (!condition) throw fail(code); };
export const object = x => x !== null && typeof x === 'object' && !Array.isArray(x) && Object.getPrototypeOf(x) === Object.prototype;
export const exact = (x, keys) => object(x) && Object.keys(x).sort().join('|') === [...keys].sort().join('|');
export const text = x => typeof x === 'string' && x.length > 0 && x.length <= 4096;
const uuid = x => typeof x === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(x);
const epoch = x => Number.isSafeInteger(x) && x > 0;

// Deliberately bounded JSON only. No prototypes, undefined, NaN or binary objects.
export function json(value, depth = 0) {
 check(depth <= 32, 'JSON_LIMIT');
 if (value === null || typeof value === 'boolean' || typeof value === 'string') return;
 if (typeof value === 'number') { check(Number.isFinite(value), 'INVALID_JSON'); return; }
 check(Array.isArray(value) || object(value), 'INVALID_JSON');
 for (const [k,v] of Object.entries(value)) { check(!['__proto__','constructor','prototype'].includes(k), 'INVALID_JSON'); json(v, depth + 1); }
 if (Array.isArray(value)) check(Object.keys(value).length === value.length, 'INVALID_JSON');
}
export function bounded(value) { json(value); check(Buffer.byteLength(JSON.stringify(value)) <= 1048576, 'MESSAGE_TOO_LARGE'); }

// Explicit JSON Schema 2020-12 subset. Unsupported keywords fail registration,
// never degrade into unconstrained objects. No remote or local $ref resolution.
export function validateSchema(s, depth = 0) {
 check(depth <= 16 && object(s), 'INVALID_SCHEMA');
 const allowed = ['type','properties','required','additionalProperties','items','enum','maxLength','maxItems','$schema'];
 check(Object.keys(s).every(k => allowed.includes(k)), 'UNSUPPORTED_SCHEMA');
 check(!Object.hasOwn(s,'$schema') || s.$schema === 'https://json-schema.org/draft/2020-12/schema', 'UNSUPPORTED_SCHEMA');
 check(['object','array','string','number','integer','boolean','null'].includes(s.type), 'INVALID_SCHEMA');
 if ('enum' in s) { check(Array.isArray(s.enum) && s.enum.length > 0, 'INVALID_SCHEMA'); bounded(s.enum); }
 if (s.type === 'object') {
  check(object(s.properties) && Array.isArray(s.required) && new Set(s.required).size === s.required.length && s.required.every(k => typeof k === 'string' && Object.hasOwn(s.properties,k)) && s.additionalProperties === false, 'INVALID_SCHEMA');
  for (const [k,v] of Object.entries(s.properties)) { check(!['__proto__','constructor','prototype'].includes(k), 'INVALID_SCHEMA'); validateSchema(v,depth+1); }
 } else check(!['properties','required','additionalProperties'].some(k => k in s), 'INVALID_SCHEMA');
 if (s.type === 'array') { validateSchema(s.items,depth+1); } else check(!('items' in s) && !('maxItems' in s), 'INVALID_SCHEMA');
 if ('maxLength' in s) check(s.type === 'string' && Number.isSafeInteger(s.maxLength) && s.maxLength >= 0, 'INVALID_SCHEMA');
 if ('maxItems' in s) check(Number.isSafeInteger(s.maxItems) && s.maxItems >= 0, 'INVALID_SCHEMA');
 return s;
}
export function validateValue(s, x, code = 'INVALID_INPUT') {
 bounded(x);
 const matches = s.type === 'null' ? x === null : s.type === 'array' ? Array.isArray(x) : s.type === 'object' ? object(x) : s.type === 'integer' ? Number.isSafeInteger(x) : s.type === 'number' ? typeof x === 'number' && Number.isFinite(x) : typeof x === s.type;
 check(matches,code);
 if (s.enum) check(s.enum.some(v => isDeepStrictEqual(v,x)),code);
 if (s.type === 'object') { check(Object.keys(x).every(k => Object.hasOwn(s.properties,k)) && s.required.every(k => Object.hasOwn(x,k)),code); for (const [k,v] of Object.entries(x)) validateValue(s.properties[k],v,code); }
 if (s.type === 'array') { check(s.maxItems === undefined || x.length <= s.maxItems,code); for (const v of x) validateValue(s.items,v,code); }
 if (s.type === 'string') check(s.maxLength === undefined || x.length <= s.maxLength,code);
 return x;
}
export function validateManifest(m) {
 bounded(m);
 check(exact(m,['schemaVersion','id','name','version','coreApi','runtime','tools',...(Object.hasOwn(m,'ui')?['ui']:[]),...(Object.hasOwn(m,'settings')?['settings']:[])]), 'INVALID_MANIFEST');
 if(Object.hasOwn(m,'settings'))settingValues(m.settings);
 if(Object.hasOwn(m,'ui')){
  check(exact(m.ui,['entry','title']) && text(m.ui.title) && typeof m.ui.entry==='string' && /^ui\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.html$/.test(m.ui.entry),'INVALID_UI');
  check(typeof m.runtime?.entry==='string' && !m.runtime.entry.startsWith('ui/'),'INVALID_UI');
 }
 check(m.schemaVersion === 1 && text(m.id) && /^[a-z][a-z0-9.-]+$/.test(m.id) && text(m.name) && /^\d+\.\d+\.\d+$/.test(m.version), 'INVALID_MANIFEST');
 check(m.coreApi === '^1.0.0', 'INCOMPATIBLE_API');
 check(exact(m.runtime,['kind','entry']) && m.runtime.kind === 'node-worker' && text(m.runtime.entry) && !m.runtime.entry.includes('\\') && !m.runtime.entry.includes('\0') && m.runtime.entry.split('/').every(p => p && p !== '.' && p !== '..') && !m.runtime.entry.startsWith('/'), 'INVALID_ENTRY');
 check(Array.isArray(m.tools) && m.tools.length > 0 && m.tools.length <= 100 && new Set(m.tools.map(t=>t.name)).size === m.tools.length, 'INVALID_MANIFEST');
 for (const t of m.tools) {
  check(exact(t,['name','title','inputSchema','outputSchema','effect','capabilities','idempotency','cancellation']) && /^[a-z][a-z0-9_]{0,63}$/.test(t.name) && text(t.title) && ['read','write','execute','external'].includes(t.effect) && Array.isArray(t.capabilities) && t.capabilities.every(text) && ['supported','unsupported'].includes(t.idempotency) && ['cooperative','unsupported'].includes(t.cancellation), 'INVALID_MANIFEST');
  validateSchema(t.inputSchema); validateSchema(t.outputSchema);
 }
 return m;
}
export function validateContext(c) {
 check(exact(c,['runId','operationId','deadline','resourceHandles','moduleRevision','settings','capabilityEpoch','contextEpoch','operationKey']), 'INVALID_CONTEXT');
 check(uuid(c.runId) && uuid(c.operationId) && Number.isSafeInteger(c.deadline) && Array.isArray(c.resourceHandles) && c.resourceHandles.every(text) && /^[a-f0-9]{64}$/.test(c.moduleRevision) && object(c.settings) && epoch(c.capabilityEpoch) && epoch(c.contextEpoch) && (c.operationKey === null || text(c.operationKey)), 'INVALID_CONTEXT');
 bounded(c); return c;
}
const hostTypes = ['initialize','describe','invoke','cancel','health','shutdown'];
export function message(type, payload, correlationId = randomUUID()) { return {protocolVersion:1,messageId:randomUUID(),correlationId,type,payload}; }
export function validateMessage(m, direction) {
 bounded(m);
 check(exact(m,['protocolVersion','messageId','correlationId','type','payload']) && m.protocolVersion === 1 && uuid(m.messageId) && uuid(m.correlationId), 'INVALID_MESSAGE');
 check((direction === 'host' ? hostTypes : ['hello','progress','result','error']).includes(m.type), 'INVALID_MESSAGE');
 const p=m.payload;
 if (m.type === 'initialize') { check(exact(p,['entry','manifest','revision','settings']) && text(p.entry) && /^[a-f0-9]{64}$/.test(p.revision) && object(p.settings)); validateManifest(p.manifest); }
 if (m.type === 'invoke') { check(exact(p,['tool','args','context']) && text(p.tool)); validateContext(p.context); }
 if (['describe','health','shutdown'].includes(m.type)) check(exact(p,[]));
 if (m.type === 'cancel') check(exact(p,['targetId']) && uuid(p.targetId));
 if (m.type === 'hello') check(exact(p,['sdkVersion']) && p.sdkVersion === '1.0.0');
 if (m.type === 'progress') check(exact(p,['fraction']) && typeof p.fraction === 'number' && p.fraction >= 0 && p.fraction <= 1);
 if (m.type === 'result') check(exact(p,['requestType','data']) && hostTypes.includes(p.requestType));
 if (m.type === 'error') check(exact(p,['code','message','diagnosticRef']) && /^[A-Z][A-Z0-9_]{0,63}$/.test(p.code) && text(p.message) && (p.diagnosticRef === null || text(p.diagnosticRef)));
 return m;
}
export function validateResult(result, tool) {
 check(exact(result,['status','output','artifacts','sources','warnings','complete']) && result.status === 'succeeded' && Array.isArray(result.artifacts) && result.artifacts.every(text) && Array.isArray(result.sources) && result.sources.every(text) && Array.isArray(result.warnings) && result.warnings.every(text) && typeof result.complete === 'boolean', 'INVALID_OUTPUT');
 validateValue(tool.outputSchema,result.output,'INVALID_OUTPUT'); return result;
}
