// MCP-only finite draft-07 compatibility. The installed-module SDK stays strict.
import {bounded,check,object,validateSchema,validateValue} from '../sdk/protocol.mjs';
const draft07='http://json-schema.org/draft-07/schema#';
export function compileMCPSchema(input,{direction='input'}={}){
 bounded(input);check(Buffer.byteLength(JSON.stringify(input))<=32768,'INVALID_SCHEMA');
 if(input?.$schema!==draft07){validateSchema(input);return structuredClone(input)}
 const schema=structuredClone(input);
 function visit(s,depth=0){
  check(depth<=16&&object(s),'INVALID_SCHEMA');
  const extra=['description','minimum','maximum'];
  if('description'in s)check(typeof s.description==='string'&&s.description.length<=4096,'INVALID_SCHEMA');
  for(const key of ['minimum','maximum'])if(key in s)check(['number','integer'].includes(s.type)&&typeof s[key]==='number'&&Number.isFinite(s[key]),'INVALID_SCHEMA');
  if('minimum'in s&&'maximum'in s)check(s.minimum<=s.maximum,'INVALID_SCHEMA');
  if('$schema'in s){check(depth===0&&s.$schema===draft07,'UNSUPPORTED_SCHEMA');s.$schema='https://json-schema.org/draft/2020-12/schema'}
  // Omitted root input additionalProperties is tightened, never interpreted as
  // permission to forward undeclared keys. Explicit open objects remain denied.
  if(depth===0&&direction==='input'&&s.type==='object'&&!Object.hasOwn(s,'additionalProperties'))s.additionalProperties=false;
  if(s.type==='object'){check(object(s.properties)&&Object.keys(s.properties).length<=100,'INVALID_SCHEMA');for(const v of Object.values(s.properties))visit(v,depth+1)}
  if(s.type==='array')visit(s.items,depth+1);
  const base=structuredClone(s);
  function strip(v){for(const k of extra)delete v[k];if(v.properties)for(const p of Object.values(v.properties))strip(p);if(v.items)strip(v.items)}
  strip(base);validateSchema(base);
 }
 visit(schema);return schema;
}
export function validateMCPValue(schema,value,code='INVALID_INPUT'){
 validateValue(schema,value,code);
 function ranges(s,v){if(typeof v==='number'){check(s.minimum===undefined||v>=s.minimum,code);check(s.maximum===undefined||v<=s.maximum,code)}if(s.type==='object')for(const [k,x]of Object.entries(v))ranges(s.properties[k],x);if(s.type==='array')for(const x of v)ranges(s.items,x)}
 ranges(schema,value);return value;
}
