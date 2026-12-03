import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const repo=fileURLToPath(new URL('../',import.meta.url));
const shared=['files-helper','documents-helper'].map(name=>path.join(repo,'core',name));
const identity=file=>{try{const s=fs.statSync(file,{bigint:true});return [s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].map(String)}catch(e){if(e.code==='ENOENT')return null;throw e}};

test('native test processes own disjoint builds, including two proposal suites, without touching development helpers',async t=>{
 const root=fs.realpathSync(fs.mkdtempSync(path.join(process.env.HOME,'.hermes/cache/scratch/native-isolation-')));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const preload=path.join(root,'trace.cjs');
 // Observe real child dispatch without substituting results or changing options.
 fs.writeFileSync(preload,`const cp=require('node:child_process'),fs=require('node:fs');
 for(const name of ['spawn','spawnSync','execFileSync']){const original=cp[name];cp[name]=function(file,args,...rest){fs.appendFileSync(process.env.NATIVE_TEST_TRACE,JSON.stringify({name,file,args})+'\\n');return original.call(this,file,args,...rest)}}
 require('node:module').syncBuiltinESMExports();\n`);
 const before=shared.map(identity);
 const cases=[['tests/documents.test.mjs','actual selected PDF'],['tests/proposal.test.mjs','proposal uses one immutable'],['tests/proposal.test.mjs','proposal uses one immutable']];
 const results=await Promise.all(cases.map(([file,pattern],i)=>new Promise(resolve=>{
  const env={...process.env,NATIVE_TEST_TRACE:path.join(root,`${i}.jsonl`)};delete env.NODE_TEST_CONTEXT;
  const trace=env.NATIVE_TEST_TRACE,child=spawn(process.execPath,['--require',preload,'--test',`--test-name-pattern=${pattern}`,file],{cwd:repo,env});
  let output='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);
  child.on('error',error=>resolve({error,output,trace}));child.on('close',(code,signal)=>resolve({code,signal,output,trace}));
 })));
 for(const r of results){assert.equal(r.code,0,r.output);assert.equal(r.signal,null,r.output)}
 assert.deepEqual(shared.map(identity),before,'Tests rebuilt development helpers');
 const directories=[];
 for(const r of results){
  const calls=fs.readFileSync(r.trace,'utf8').trim().split('\n').map(line=>JSON.parse(line));
  const builds=calls.filter(c=>c.name==='execFileSync'&&c.args?.[0]==='scripts/build-files.mjs');
  assert.equal(builds.length,1,'Each test process builds exactly one private helper pair');
  const target=builds[0].args[1];assert.ok(target&&path.isAbsolute(target),'Build must have an explicit absolute target');
  assert.ok(target.startsWith(path.join(process.env.HOME,'.hermes/cache/scratch')+path.sep),target);
  const directory=path.dirname(target);directories.push(directory);
  const native=calls.filter(c=>c.name==='spawnSync'&&path.basename(c.file)==='files-helper');
  assert.ok(native.length>0,'Selected tests must actually dispatch native Files');
  assert.ok(native.every(c=>c.file===target),'No dispatch may fall back to development helper');
  const parsers=calls.filter(c=>c.name==='spawn'&&path.basename(c.file)==='documents-helper');
  if(parsers.length)assert.ok(parsers.every(c=>c.file===path.join(directory,'documents-helper')));
  else assert.ok(!r.trace.endsWith('/0.jsonl'),'Document test must dispatch its private native parser');
  assert.equal(fs.existsSync(directory),false,'Private build is removed after suite completion');
 }
 assert.equal(new Set(directories).size,cases.length,'Concurrent test processes must not share build directories');
});
