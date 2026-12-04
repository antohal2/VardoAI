import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {compileMCPSchema,validateMCPValue} from '../core/mcp-schema.mjs';
import {validateSchema} from '../sdk/protocol.mjs';
const catalogue=JSON.parse(fs.readFileSync(new URL('./fixtures/fakemail-catalogue.json',import.meta.url)));
const draft='http://json-schema.org/draft-07/schema#';
const wrap=s=>({$schema:draft,...s});
const rejects=(s,x)=>assert.throws(()=>validateMCPValue(s,x),{code:'INVALID_INPUT'});
function deref(s,root){return s.$ref?s.$ref.slice(2).split('/').reduce((v,k)=>v[k.replaceAll('~1','/').replaceAll('~0','~')],root):s}
// Independent witness generator reads the authentic, uncompiled document.
function witness(raw,root){const s=deref(raw,root);if('const'in s)return s.const;if(s.enum)return s.enum[0];if(s.anyOf)return witness(s.anyOf[0],root);switch(s.type){case 'object':return Object.fromEntries(Object.entries(s.properties).map(([k,v])=>[k,witness(v,root)]));case 'array':return [witness(s.items,root)];case 'string':return s.pattern==='^[1-9]\\d{0,9}$'?'1':s.pattern==='^[a-f0-9]{64}$'?'a'.repeat(64):s.format?'2026-12-04T00:00:00Z':'x'.repeat(s.minLength??0);case 'integer':case 'number':return s.minimum??0;case 'boolean':return true;case 'null':return null;default:throw Error('unknown witness schema')}}
function* nodes(s,root,path=[]){s=deref(s,root);yield {s,path};if(s.type==='object')for(const [k,v]of Object.entries(s.properties))yield* nodes(v,root,[...path,k]);if(s.type==='array')yield* nodes(s.items,root,[...path,0]);}
function replace(x,path,v){x=structuredClone(x);if(!path.length)return v;let at=x;for(const k of path.slice(0,-1))at=at[k];at[path.at(-1)]=v;return x}
for(const tool of catalogue.tools)for(const direction of ['input','output'])test(`authentic ${tool.name} ${direction}: all constraints and nested data`,()=>{
 const raw=tool[direction+'Schema'],before=structuredClone(raw),compiled=compileMCPSchema(raw,{direction}),good=witness(raw,raw);validateMCPValue(compiled,good);
 assert.deepEqual(raw,before);
 for(const {s,path}of nodes(raw,raw)){
  const bad=v=>rejects(compiled,replace(good,path,v));
  bad(s.type==='boolean'?'wrong-type':false);
  if(s.anyOf){
   bad({});
   for(const rawBranch of s.anyOf){const branch=deref(rawBranch,raw);validateMCPValue(compiled,replace(good,path,witness(branch,raw)));
    if(branch.minimum!==undefined)bad(branch.minimum-1);
    if(branch.maximum!==undefined)bad(branch.maximum+1);
    if(branch.maxLength!==undefined)bad('x'.repeat(branch.maxLength+1));
   }
  }
  if('const'in s)bad(typeof s.const==='boolean'?!s.const:'not-the-constant');
  if(s.enum)bad('not-an-enum-member');
  if(s.minimum!==undefined)bad(s.minimum-1);
  if(s.maximum!==undefined)bad(s.maximum+1);
  if(s.minLength)bad('');
  if(s.maxLength!==undefined)bad('x'.repeat(s.maxLength+1));
  if(s.pattern)bad('not-a-match');
  if(s.maxItems!==undefined)bad(Array(s.maxItems+1).fill(null));
  if(s.type==='object'){
   const v=path.reduce((v,k)=>v[k],good);bad({...v,unexpected:true});
   for(const k of s.required??[]){const copy={...v};delete copy[k];bad(copy)}
  }
 }
});
test('draft07 reference, required defaults, numeric bounds, const, union, Unicode lengths, patterns and annotations',()=>{
 const raw=catalogue.tools.find(t=>t.name==='get_message').inputSchema;const s=compileMCPSchema(raw);validateMCPValue(s,{message_id:'1'});rejects(s,{message_id:'0'});rejects(s,{message_id:'1\n'});rejects(s,{message_id:'12345678901'});rejects(s,{message_id:'1',account:''});rejects(s,{message_id:'1',offset:-1});rejects(s,{message_id:'1',max_chars:50001});rejects(s,{message_id:'1',max_chars:1.5});rejects(s,{message_id:'1',extra:true});rejects(s,{});
 const unicode=compileMCPSchema(wrap({type:'string',minLength:1,maxLength:1}));validateMCPValue(unicode,'😀');rejects(unicode,'');rejects(unicode,'😀😀');
 const union=compileMCPSchema(wrap({anyOf:[{type:'null'},{type:'integer',minimum:0}]}));validateMCPValue(union,null);validateMCPValue(union,0);rejects(union,-1);rejects(union,'0');
 const constant=compileMCPSchema(wrap({type:'boolean',const:false}));validateMCPValue(constant,false);rejects(constant,true);
 const annotations=compileMCPSchema(wrap({type:'string',format:'date-time',default:'not-a-default-mutation'}));assert.equal(validateMCPValue(annotations,'format is a draft07 annotation'),'format is a draft07 annotation');
});
test('bounded same-document references reject cycles, external refs, missing targets and siblings',()=>{
 for(const s of [{$ref:'#'},{$ref:'https://example.test/schema'},{$ref:'file:///etc/passwd'},{$ref:'#/missing'},{$ref:'#/properties/a',properties:{a:{$ref:'#'}}},{$ref:'#/properties/a',type:'number',properties:{a:{type:'string'}}}])assert.throws(()=>compileMCPSchema(wrap(s)));
 const s=wrap({type:'object',properties:{'a/b~c':{type:'string',minLength:2},alias:{$ref:'#/properties/a~1b~0c'}},additionalProperties:false});const c=compileMCPSchema(s);validateMCPValue(c,{alias:'ok'});rejects(c,{alias:'x'});
 let deep={type:'string'};for(let i=0;i<18;i++)deep={type:'array',items:deep};assert.throws(()=>compileMCPSchema(wrap(deep)));
 const big=wrap({type:'string',description:'x'.repeat(33000)});assert.throws(()=>compileMCPSchema(big));
 const many=compileMCPSchema(wrap({type:'array',items:{type:'integer'}}));assert.throws(()=>validateMCPValue(many,Array(200001).fill(0)),{code:'MCP_SCHEMA_LIMIT'});
 const metadata=wrap({type:'string',default:{type:'integer'},anyOf:[{$ref:'#/default'}]});assert.throws(()=>compileMCPSchema(metadata));
 const bomb=wrap({type:'object',properties:{a:{type:'string'}},additionalProperties:false});for(let i=0;i<14;i++)bomb.properties['n'+i]={type:'array',items:{anyOf:[{$ref:i?'#/properties/n'+(i-1):'#/properties/a'},{$ref:i?'#/properties/n'+(i-1):'#/properties/a'}]}};assert.throws(()=>compileMCPSchema(bomb));
});
test('unsupported and malformed schemas fail closed, SDK is unchanged',()=>{
 for(const s of [{type:'string',pattern:'(a+)+$'},{type:'string',format:'unknown'},{type:'number',multipleOf:2},{type:'object',properties:{},additionalProperties:true},{type:'string',minLength:-1},{type:'integer',minimum:'1'},{type:'string',enum:[]},{anyOf:[]},{type:'array',items:[{type:'string'}]},{type:'object',properties:{},required:['absent']}])assert.throws(()=>compileMCPSchema(wrap(s)));
 assert.throws(()=>validateSchema(wrap({type:'string',minLength:1})));assert.throws(()=>compileMCPSchema({type:'string',minLength:1}));
});
