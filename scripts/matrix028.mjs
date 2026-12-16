import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync,execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

// Sorted multiset of test names from rc.4 full-final, before the failure recap.
const baseline='2b1f5390282b450633a1e8cd58071b1d83dbf9ca8701d89635adfa0c5db4fca6';
const additions = new Map([
  ['tests/evidence028.test.mjs', [
    "B147 F1: acceptance and positive model advice do not verify content",
    "B147 completed action is separate from prose, stop and unresolved delivery",
    "B147 F2 boundary: matching read and quoted text do not prove the adjacent amount",
    "B147 renderer labels F1, model advice and saved file separately"
  ]],
  ['tests/matrix028.test.mjs', [
    'B146 inventory preserves duplicates and catches same-size substitutions',
    'B146 failures and unexplained skips outrank unavailable prerequisites',
  ]],
]);
const uid='runtime derives cache from real uid; refuses aliases and changed identity on cleanup';
const documentRace='B022 in-flight source replacement, revoke and policy deny cannot publish stale parser results';
const protectedFiles=new Map([
  ['tests/b040-mcp-evidence.test.mjs','MCP_CAPTURE'],
  ['tests/mcp-oauth-evidence.test.mjs','OAUTH_CAPTURE'],
  ['tests/qa05-update-verifier.test.mjs','QA05_CAPTURE'],
]);
export const digest=names=>createHash('sha256').update(JSON.stringify([...names].sort())).digest('hex');
export function classify({file,name,failed,skip,todo,code}) {
  let lane='clean', reason;
  if (file==='tests/codex-runtime.test.mjs' && name===uid) {
    lane='system'; if(skip==='UID_CACHE_FORBIDDEN') reason=skip;
  } else if (file==='tests/documents.test.mjs' && name===documentRace) {
    lane='system'; if(skip==='PS_DENIED') reason=skip;
  } else if (protectedFiles.has(file) && name!=='row diff preserves exact removed/added content') {
    lane='protected'; reason=protectedFiles.get(file);
  } else if(file==='tests/personal-transport.test.mjs' && name==='live LM Studio personal chat completes without a project and retains history') {
    lane='live'; reason='LIVE_FORBIDDEN';
  } else if(file==='tests/evidence028.test.mjs' && name.startsWith('B147 renderer ')) {
    lane='system'; if(skip==='CHROME_UNAVAILABLE') reason=skip;
  } else if(browserFiles.has(file) && !name.startsWith('index: unique local load set')) {
    lane='system'; if(skip==='CHROME_UNAVAILABLE') reason=skip;
  }
  if(failed || todo || (skip && !reason)) return {file,name,lane,status:'FAIL',reason:failed?code||'TEST_FAILED':todo?'TODO':'UNEXPECTED_SKIP'};
  if(!skip) return {file,name,lane,status:'PASS'};
  return {file,name,lane,status:lane==='live'?'NOT_RUN':'BLOCKED',reason};
}
export function verdict(rows,complete) {
  if(!complete || !rows.length || rows.some(r=>r.status==='FAIL')) return 'FAIL';
  return rows.some(r=>r.status!=='PASS')?'BLOCKED':'PASS';
}
const browserFiles=new Set([
  "tests/b057-layout-observer.test.mjs",
  "tests/b057-task-reading.test.mjs",
  "tests/quick-access-ui.test.mjs",
  "tests/stage3-home-layout.test.mjs",
  "tests/stage3-run-return.test.mjs",
  "tests/stage3-shell-integration.test.mjs",
  "tests/stage3-task-ui-layout.test.mjs",
  "tests/stage4-connections-shell.test.mjs",
  "tests/stage4-integrated-renderer.test.mjs",
  "tests/stage4-knowledge-ui.test.mjs",
  "tests/stage4-recovery-ui.test.mjs"
]);
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
// The 11 crashed browser parents in rc.4 never registered their 63 children.
const browserChildren='aef0188ff7d2ff8533811a9d8e5e29983dffeb9a0b57baf8d9363052c6f095d1';
const historicalSkips='6966cb0d2e863c05749d6918d22bcc2e5d1fe26fe072d5ff46a6fe3cdf5afcbf';
function inventory(files,rows,unavailable) {
  const child=r=>browserFiles.has(r.file)&&r.nesting>0;
  const children=rows.filter(child).map(r=>r.name);
  const childrenOK=unavailable?children.length===0 && rows.filter(r=>browserFiles.has(r.file)&&r.reason==='CHROME_UNAVAILABLE').length===browserFiles.size:digest(children)===browserChildren;
  const skipNames=rows.filter(r=>['protected','live'].includes(r.lane)&&r.status!=='PASS').map(r=>r.name);
  const skipsOK=digest(skipNames)===historicalSkips;
  const names=rows.filter(r=>!additions.has(r.file)&&!child(r)).map(r=>r.name);
  const missing=files.filter(f=>!rows.some(r=>r.file===f));
  const unexpected=rows.filter(r=>!files.includes(r.file));
  const extrasOK=[...additions].every(([f,expected])=>digest(rows.filter(r=>r.file===f).map(r=>r.name))===digest(expected));
  const tracked=git('ls-files','tests/*.test.mjs','core/*.test.mjs').split('\n').filter(f=>f.split('/').length===2);
  const complete=childrenOK && skipsOK && digest(names)===baseline && !missing.length && !unexpected.length && extrasOK && digest(files)===digest(tracked);
  return {complete,missing,extrasOK,childrenOK,skipsOK,browserChildren:children.length,blockedChildren:unavailable?63:0,baselineCount:names.length,baselineDigest:digest(names),allDigest:digest(rows.map(r=>[r.file,r.name].join(':')))};
}
async function run() {
  if(process.cwd()!==git('rev-parse','--show-toplevel')) throw Error('Run from repository root');
  if(process.versions.node.split('.')[0]!=='26') throw Error('Use Node 26 for the reference matrix');
  const out=fs.realpathSync(process.argv[2]);
  const dir=fs.mkdtempSync(path.join(out,'run-'));
  const home=path.join(dir,'home'),tmp=path.join(dir,'tmp');
  const env={PATH:path.dirname(process.execPath)+path.delimiter+process.env.PATH,HOME:home,TMPDIR:tmp,TEMP:tmp,TMP:tmp,LANG:'en_US.UTF-8',
    XDG_CACHE_HOME:path.join(home,'.cache'),CLANG_MODULE_CACHE_PATH:path.join(tmp,'clang'),
    CFFIXED_USER_HOME:home,VARDO_MATRIX_ISOLATED:'1'};
  for(const d of [tmp,path.join(home,'.hermes/cache/scratch')]) fs.mkdirSync(d,{recursive:true,mode:0o700});
  const files=['tests','core'].flatMap(d=>fs.readdirSync(d).filter(n=>n.endsWith('.test.mjs')).map(n=>d+'/'+n)).sort();
  const revision=git('rev-parse','HEAD'), tree=git('write-tree');
  if(git('diff','--name-only')) throw Error('Stage the reviewed source snapshot first');
  const temporary=fs.mkdtempSync(path.join(tmp,'probe-'));
  fs.writeFileSync(path.join(temporary,'check'),'ok',{flag:'wx'});
  if(fs.realpathSync(temporary)!==temporary || fs.readFileSync(path.join(temporary,'check'),'utf8')!=='ok') throw Error('TMPDIR');
  const {settleFixtures}=await import('../tests/fixture-stability028.mjs');
  const ctimeChanges=await settleFixtures([path.join(temporary,'check')]);
  const ps=spawnSync('/bin/ps',['-o','stat=','-p',String(process.pid)],{env,encoding:'utf8'});
  if(['EPERM','EACCES'].includes(ps.error?.code)) env.VARDO_MATRIX_PS='PS_DENIED';
  else if(ps.status!==0 || !ps.stdout.trim()) throw Error('Unexpected ps probe failure');
  const chrome=spawnSync(process.execPath,['--input-type=module','-e',`
    import {chromium} from 'playwright-core';
    const browser=await chromium.launch({channel:'chrome',chromiumSandbox:true,headless:true});
    try {const page=await browser.newPage();await page.setContent('<title>probe</title>');
      if(await page.title()!=='probe') throw Error('DOM'); console.log(browser.version());}
    finally {await browser.close()}
  `],{env,encoding:'utf8',timeout:45000});
  const unavailable=chrome.status!==0 && /SIGABRT|EPERM|EACCES|not found|doesn.t exist/.test(chrome.stderr||'');
  if(unavailable) env.VARDO_MATRIX_CHROME='CHROME_UNAVAILABLE';
  const preflight={revision,tree,node:process.version,files,ctimeChanges,temporary:'PASS',ps:env.VARDO_MATRIX_PS||'PASS',uid:'UID_CACHE_FORBIDDEN',
    chrome:chrome.status===0?chrome.stdout.trim():unavailable?'BLOCKED':'FAIL',live:'LIVE_FORBIDDEN',protected:'NO_CAPTURE'};
  const save=(file,data)=>fs.writeFileSync(path.join(dir,file),JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600});
  save('preflight.json',preflight);
  const suite=spawnSync(process.execPath,['--test','--test-concurrency=2','--test-reporter=./scripts/matrix028-reporter.mjs',...files],
    {env,encoding:'utf8',maxBuffer:16*1024*1024});
  const rows=suite.stdout.trim().split('\n').filter(Boolean).map(line=>{const event=JSON.parse(line);return {...classify(event),nesting:event.nesting}});
  const check=inventory(files,rows,unavailable);
  const stable=git('rev-parse','HEAD')===revision && git('write-tree')===tree && !git('diff','--name-only');
  const status=verdict(rows,check.complete && stable && suite.status===0 && preflight.chrome!=='FAIL');
  const counts={};
  for(const r of rows){const key=[r.lane,r.status,r.reason].filter(Boolean).join(':');counts[key]=(counts[key]||0)+1}
  const summary={revision,tree,stable,status,exit:suite.status,check,total:rows.length,counts};
  save('cases.json',rows);save('summary.json',summary);
  console.log(path.basename(dir),JSON.stringify(summary));
  process.exitCode={PASS:0,BLOCKED:2,FAIL:1}[status];
}
if(process.argv[1]===fileURLToPath(import.meta.url)) await run();
