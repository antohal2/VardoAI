// MCP-only bounded draft-07 subset. Installed-module SDK validation is unchanged.
import {bounded,check,object,validateSchema,validateValue} from '../sdk/protocol.mjs';
const draft07='http://json-schema.org/draft-07/schema#';
const limit={bytes:32768,depth:16,nodes:2048,work:200000};
// Only these two audited, anchored, linear-time patterns are admitted. Never
// compile server-provided regular expressions with an arbitrary regex engine.
const patterns=new Map([['^[1-9]\\d{0,9}$',/^[1-9]\d{0,9}$/],['^[a-f0-9]{64}$',/^[a-f0-9]{64}$/]]);
const types=['object','array','string','number','integer','boolean','null'];
const allowed=new Set(['$schema','$ref','type','properties','required','additionalProperties','items','enum','const','minLength','maxLength','maxItems','minimum','maximum','pattern','anyOf','description','default','format']);
const same=(a,b)=>a===b||(Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>same(v,b[i])))||(object(a)&&object(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k])));
export function compileMCPSchema(input,{direction='input'}={}){
 bounded(input);check(Buffer.byteLength(JSON.stringify(input))<=limit.bytes,'INVALID_SCHEMA');
 if(input?.$schema!==draft07){validateSchema(input);return structuredClone(input)}
 check(['input','output'].includes(direction),'INVALID_SCHEMA');
 const root=structuredClone(input),nodes=new Set();let visits=0;
 function scan(s,depth=0){
  check(depth<=limit.depth&&object(s)&&++visits<=limit.nodes,'INVALID_SCHEMA');nodes.add(s);
  check(Object.keys(s).every(k=>allowed.has(k)),'UNSUPPORTED_SCHEMA');
  if('$schema'in s)check(depth===0&&s.$schema===draft07,'UNSUPPORTED_SCHEMA');
  if('$ref'in s){check(Object.keys(s).length===1&&typeof s.$ref==='string'&&s.$ref.startsWith('#/'),'UNSUPPORTED_SCHEMA');return}
  check(types.includes(s.type)||(!('type'in s)&&'anyOf'in s),'INVALID_SCHEMA');
  if('description'in s)check(typeof s.description==='string'&&s.description.length<=4096,'INVALID_SCHEMA');
  // draft-07 format and default are annotations, not assertions or mutations.
  // Recognize only the observed date-time annotation; unknown formats fail closed.
  if('format'in s)check(s.type==='string'&&s.format==='date-time','UNSUPPORTED_SCHEMA');
  if('enum'in s)check(Array.isArray(s.enum)&&s.enum.length>0&&s.enum.every((v,i)=>!s.enum.slice(0,i).some(x=>same(v,x))),'INVALID_SCHEMA');
  for(const key of ['minimum','maximum'])if(key in s)check(['number','integer'].includes(s.type)&&typeof s[key]==='number'&&Number.isFinite(s[key]),'INVALID_SCHEMA');
  if('minimum'in s&&'maximum'in s)check(s.minimum<=s.maximum,'INVALID_SCHEMA');
  for(const key of ['minLength','maxLength','maxItems'])if(key in s)check(s.type===(key==='maxItems'?'array':'string')&&Number.isSafeInteger(s[key])&&s[key]>=0,'INVALID_SCHEMA');
  if('pattern'in s)check(s.type==='string'&&patterns.has(s.pattern),'UNSUPPORTED_SCHEMA');
  if(s.type==='object'){
   check(object(s.properties)&&Object.keys(s.properties).length<=100,'INVALID_SCHEMA');
   if('required'in s)check(Array.isArray(s.required)&&new Set(s.required).size===s.required.length&&s.required.every(k=>typeof k==='string'&&Object.hasOwn(s.properties,k)),'INVALID_SCHEMA');
   // Preserve the weather compatibility rule only for omitted root input AP.
   if(depth===0&&direction==='input'&&!Object.hasOwn(s,'additionalProperties'))s.additionalProperties=false;
   check(s.additionalProperties===false,'UNSUPPORTED_SCHEMA');
   for(const v of Object.values(s.properties))scan(v,depth+1);
  }else check(!['properties','required','additionalProperties'].some(k=>k in s),'INVALID_SCHEMA');
  if(s.type==='array')scan(s.items,depth+1);else check(!('items'in s),'INVALID_SCHEMA');
  if('anyOf'in s){check(Array.isArray(s.anyOf)&&s.anyOf.length>0&&s.anyOf.length<=16,'INVALID_SCHEMA');for(const branch of s.anyOf)scan(branch,depth+1)}
 }
 scan(root);visits=0;
 function target(ref){
  let value=root;
  for(const token of ref.slice(2).split('/')){
   check(!/~(?![01])/.test(token),'INVALID_SCHEMA');const k=token.replaceAll('~1','/').replaceAll('~0','~');
   check((object(value)||Array.isArray(value))&&Object.hasOwn(value,k),'INVALID_SCHEMA');value=value[k];
  }
  check(nodes.has(value),'INVALID_SCHEMA');return value;
 }
 function expand(s,depth=0,active=new Set()){
  check(depth<=limit.depth&&++visits<=limit.nodes&&!active.has(s),'INVALID_SCHEMA');
  const next=new Set(active).add(s);
  if('$ref'in s)return expand(target(s.$ref),depth+1,next);
  const out=structuredClone(s);
  if(s.properties)out.properties=Object.fromEntries(Object.entries(s.properties).map(([k,v])=>[k,expand(v,depth+1,next)]));
  if(s.items)out.items=expand(s.items,depth+1,next);
  if(s.anyOf)out.anyOf=s.anyOf.map(v=>expand(v,depth+1,next));
  check(Buffer.byteLength(JSON.stringify(out))<=limit.bytes,'INVALID_SCHEMA');return out;
 }
 return expand(root);
}
export function validateMCPValue(schema,value,code='INVALID_INPUT'){
 if(schema?.$schema!==draft07)return validateValue(schema,value,code);
 bounded(value);let work=0;
 function matches(s,v,depth=0){
  check(++work<=limit.work&&depth<=limit.depth,'MCP_SCHEMA_LIMIT');
  if(s.type){const ok=s.type==='null'?v===null:s.type==='array'?Array.isArray(v):s.type==='object'?object(v):s.type==='integer'?Number.isInteger(v):s.type==='number'?typeof v==='number'&&Number.isFinite(v):typeof v===s.type;if(!ok)return false}
  if(s.enum&&!s.enum.some(x=>same(x,v)))return false;
  if('const'in s&&!same(s.const,v))return false;
  if(s.anyOf&&!s.anyOf.some(branch=>matches(branch,v,depth+1)))return false;
  if(typeof v==='number'&&((s.minimum!==undefined&&v<s.minimum)||(s.maximum!==undefined&&v>s.maximum)))return false;
  if(typeof v==='string'){
   const n=[...v].length;
   if((s.minLength!==undefined&&n<s.minLength)||(s.maxLength!==undefined&&n>s.maxLength)||(s.pattern&&!patterns.get(s.pattern)?.test(v)))return false;
  }
  if(s.type==='array'&&((s.maxItems!==undefined&&v.length>s.maxItems)||!v.every(x=>matches(s.items,x,depth+1))))return false;
  if(s.type==='object'){
   if((s.required??[]).some(k=>!Object.hasOwn(v,k))||Object.keys(v).some(k=>!Object.hasOwn(s.properties,k)))return false;
   if(!Object.entries(v).every(([k,x])=>matches(s.properties[k],x,depth+1)))return false;
  }
  return true;
 }
 check(matches(schema,value),code);return value;
}
