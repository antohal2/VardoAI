import path from 'node:path';
import {check,exact,object} from '../../sdk/protocol.mjs';
const str={type:'string',maxLength:4096},integer={type:'integer'},bool={type:'boolean'};
const envKeys=['LANG','LC_ALL','TZ','TERM'];
export const inputSchema={type:'object',properties:{executable:str,argv:{type:'array',items:str,maxItems:128},cwd:str,env:{type:'object',properties:Object.fromEntries(envKeys.map(k=>[k,str])),required:[],additionalProperties:false},timeoutMs:integer,maxOutputBytes:integer},required:['executable','argv','cwd','env','timeoutMs','maxOutputBytes'],additionalProperties:false};
export const outputSchema={type:'object',properties:{stdout:{type:'string',maxLength:262144},stderr:{type:'string',maxLength:262144},stdoutTruncated:bool,stderrTruncated:bool,exitCode:integer,signal:str,reason:str,pid:integer,groupGone:bool,spawnError:str},required:['stdout','stderr','stdoutTruncated','stderrTruncated','exitCode','signal','reason','pid','groupGone','spawnError'],additionalProperties:false};
export function validateCommand(a){
 check(exact(a,inputSchema.required),'INVALID_INPUT');
 const clean=s=>typeof s==='string'&&s.length<=4096&&!s.includes('\0');
 for(const k of ['executable','cwd'])check(clean(a[k])&&path.isAbsolute(a[k])&&path.normalize(a[k])===a[k],'INVALID_INPUT');
 check(Array.isArray(a.argv)&&a.argv.length<=128&&a.argv.every(clean),'INVALID_INPUT');
 check(object(a.env)&&Object.entries(a.env).every(([k,v])=>envKeys.includes(k)&&clean(v)&&v.length<=256),'INVALID_ENV');
 check(Number.isSafeInteger(a.timeoutMs)&&a.timeoutMs>=100&&a.timeoutMs<=45000,'INVALID_LIMIT');
 check(Number.isSafeInteger(a.maxOutputBytes)&&a.maxOutputBytes>=1024&&a.maxOutputBytes<=65536,'INVALID_LIMIT');
 return structuredClone(a);
}
