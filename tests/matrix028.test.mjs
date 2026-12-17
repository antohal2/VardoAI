import test from 'node:test';
import assert from 'node:assert/strict';
import {digest, verdict, classify} from '../scripts/matrix028.mjs';

test('B146 inventory preserves duplicates and catches same-size substitutions', () => {
  assert.equal(digest(['a','b','a']),digest(['a','a','b']));
  assert.notEqual(digest(['a','b','a']),digest(['a','b','b']));
  assert.equal(verdict([],false),'FAIL');
});
test('B146 failures and unexplained skips outrank unavailable prerequisites', () => {
  const blocked = classify({file:'tests/codex-runtime.test.mjs',name:'runtime derives cache from real uid; refuses aliases and changed identity on cleanup',skip:'UID_CACHE_FORBIDDEN'});
  assert.equal(verdict([blocked],true),'BLOCKED');
  for (const flags of [{failed:true,skip:true},{todo:true},{skip:true}]) {
    const row=classify({file:'tests/documents.test.mjs',name:'unexpected',...flags});
    assert.equal(verdict([blocked,row],true),'FAIL');
  }
  assert.equal(verdict([classify({file:'tests/files.test.mjs',name:'ok'})],true),'PASS');
});

test('B146 exact skip reasons, nested accounting and file identity', async()=>{
 const {account,identity,inventory}=await import('../scripts/matrix028.mjs');
 const examples=[['tests/qa05-update-verifier.test.mjs','primary full portable verification','QA05_CAPTURE'],
  ['tests/mcp-oauth-evidence.test.mjs','OAuth evidence rejects denied-delivery','OAUTH_CAPTURE'],
  ['tests/b040-mcp-evidence.test.mjs','B040 verifier rejects denied server delivery','explicit protected MCP evidence unavailable'],
  ['tests/personal-transport.test.mjs','live LM Studio personal chat completes without a project and retains history','LIVE_FORBIDDEN']];
 const available=[];
 for(const [file,name,skip] of examples){
  assert.equal(classify({file,name,skip:'other'}).status,'FAIL');
  assert.equal(classify({file,name,skip:true}).status,'FAIL');
  assert.notEqual(classify({file,name,skip}).status,'FAIL');
  available.push(classify({file,name}));
 }
 const pairs=available.map(r=>({...r,nesting:0}));
 const swapped=structuredClone(pairs);[swapped[0].name,swapped[1].name]=[swapped[1].name,swapped[0].name];
 assert.notEqual(identity(pairs),identity(swapped));
 const files=pairs.map(r=>r.file);
 assert.equal(verdict(pairs,inventory(files,pairs,files,identity(pairs),new Map()).complete),'PASS');
 assert.equal(inventory(files,swapped,files,identity(pairs),new Map()).complete,false);
 const parent={file:'tests/b057-layout-observer.test.mjs',name:'B057 Range evidence rejects missing, parent-clipped and clamped tails',nesting:0,skip:'CHROME_UNAVAILABLE'};
 const rows=account([parent],true);assert.equal(rows.length,6);
 assert.ok(rows.every(r=>r.status==='BLOCKED'));assert.equal(account([parent],false)[0].status,'FAIL');
 assert.equal(account([{...parent,failed:true}],true).length,1);
 const fs=await import('node:fs');
 const index=JSON.parse(fs.readFileSync(new URL('../scripts/browser-children028.json',import.meta.url)));
 const blocked=account(Object.keys(index).map(file=>({...parent,file})),true);
 assert.equal(blocked.filter(r=>r.notStarted).length,63);
 assert.equal(blocked.length,74);assert.equal(verdict(blocked,true),'BLOCKED');
});

test('B146 private workspace excludes synchronized profiles',async()=>{
 const {isolatedRoot}=await import('../scripts/matrix028.mjs');
 const fs=await import('node:fs');
 const {work,cleanup}=isolatedRoot();
 try {
  assert.match(fs.realpathSync(work),/^\/private\/tmp\/vardo028-\w+$/);
  assert.equal(fs.statSync(work).mode&0o777,0o700);
  assert.equal(fs.statSync(work).uid,process.getuid());
 } finally {cleanup()}
 assert.equal(fs.existsSync(work),false);
});
