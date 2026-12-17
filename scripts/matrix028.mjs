import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync,execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

// The rc.4 inventory plus its 63 browser children, bound to file + name + depth.
const pinned='c67621b8592ed27774cf689042af018e56916902eebe17a35dfcfc54026c6f52';
const children=JSON.parse(fs.readFileSync(new URL('./browser-children028.json',import.meta.url)));
const additions = new Map([
  ['tests/timing028.test.mjs', ["B153 slow local wait exposes phases, timeout and cancel without payloads", "B153 save cancellation is scoped to the current project plan and run", "B153 loopback slow transport separates cancellation and timeout from response", "B153 Chrome shows model wait and allows stopping the exact step and pending save"]],
  ['tests/close028.test.mjs', ["B152 Chrome closes only top modal in plan and settings, restores focus and preserves drafts", "B152 cloud Command-W and Escape refuse projection without sending or closing parent"]],
  ['tests/result028.test.mjs', ["B150 exact standalone report, collision, one file, unchanged sources and restart", "B150 Chrome keyboard navigation in both themes and guarded long line"]],
  ['tests/recovery028.test.mjs', ["B149 restart before and after send never auto-dispatches or bypasses revoked inputs", "B149 restart at write boundary reconciles only durable receipts and prevents duplicates"]],
  ['tests/comparison028.test.mjs', ["B148 decimal and calendar results require both exact ranges and receipts", "B148 missing duplicates contradictions instructions truncation and revocation cannot match", "B148 explicit key disambiguates rows, not duplicates of the same key", "B148 real Files and sealed plan reach both rows then reject revocation", "B148 review: decorated duplicate fields never prove a match", "B148 review: unique marked fields retain exact raw ranges and key identity", "B147 review: equivalent decimals and currency aliases preserve citations", "B147 review: contradictions use exact canonical money across aliases", "B148 ASCII spaces after either closing quote preserve the original answer hash", "B148 reject changes inside quotes, non-ASCII padding, extra claims and stale sources", "B148 live hard break replay through Files, both source lines and saved report"]],
  ['tests/evidence028.test.mjs', [
    "B147 F1: acceptance and positive model advice do not verify content",
    "B147 completed action is separate from prose, stop and unresolved delivery",
    "B147 F2 boundary: matching read and quoted text do not prove the adjacent amount",
    "B147 renderer labels F1, model advice and saved file separately"
  ]],
  ['tests/matrix028.test.mjs', [
    'B146 private workspace excludes synchronized profiles',
    'B146 exact skip reasons, nested accounting and file identity',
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
    lane='protected';
    const kind=protectedFiles.get(file);
    const expected=kind!=='MCP_CAPTURE'?kind:/^B040 (immutable observer|revoke verifier)/.test(name)?
      'explicit negative capture unavailable':'explicit protected MCP evidence unavailable';
    if(skip===expected)reason=kind;
  } else if(file==='tests/personal-transport.test.mjs' && name==='live LM Studio personal chat completes without a project and retains history') {
    lane='live'; if(skip==='LIVE_FORBIDDEN')reason=skip;
  } else if(file==='tests/result028.test.mjs' && name.includes('Chrome')) {
    lane='system'; if(skip==='CHROME_UNAVAILABLE')reason=skip;
  } else if(file==='tests/close028.test.mjs' && name.includes('Chrome')) {
    lane='system'; if(skip==='CHROME_UNAVAILABLE')reason=skip;
  } else if(file==='tests/timing028.test.mjs' && name.includes('Chrome')) {
    lane='system'; if(skip==='CHROME_UNAVAILABLE')reason=skip;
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
const browserFiles=new Set(Object.keys(children));
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
export const identity=rows=>digest(rows.map(r=>JSON.stringify([r.file,r.name,r.nesting])));
export function account(events,unavailable){
  return events.flatMap(event=>{
    const {file,nesting}=event;
    const row={...classify(event),nesting};
    if(row.reason!=='CHROME_UNAVAILABLE')return [row];
    if(!unavailable||nesting!==0)return [{...row,status:'FAIL',reason:'UNEXPECTED_SKIP'}];
    // These children were not emitted by Node. Preserve identities, never passes.
    return [row,...(children[file]??[]).map(name=>({...row,name,nesting:1,notStarted:true}))];
  });
}
export function inventory(files,rows,tracked,expected=pinned,extra=additions){
  const base=rows.filter(r=>!extra.has(r.file));
  const missing=files.filter(f=>!rows.some(r=>r.file===f));
  const extrasOK=[...extra].every(([file,names])=>identity(rows.filter(r=>r.file===file))===
    identity(names.map(name=>({file,name,nesting:0}))));
  const complete=identity(base)===expected && extrasOK && !missing.length &&
    rows.every(r=>files.includes(r.file)) && digest(files)===digest(tracked);
  return {complete,missing,extrasOK,baselineCount:base.length,baselineDigest:identity(base),
    blockedChildren:rows.filter(r=>r.notStarted).length,allDigest:identity(rows)};
}
export function isolatedRoot(){
  const work=fs.mkdtempSync('/private/tmp/vardo028-');
  const own=fs.lstatSync(work);
  if(!own.isDirectory() || own.uid!==process.getuid() || (own.mode&0o777)!==0o700 || fs.realpathSync(work)!==work)
    throw Error('Unsafe test root');
  const cleanup=()=>{
    const now=fs.lstatSync(work);
    if(now.dev!==own.dev || now.ino!==own.ino || !now.isDirectory())throw Error('Replaced test root');
    fs.rmSync(work,{recursive:true});
  };
  return {work,cleanup};
}
async function run() {
  if(process.cwd()!==git('rev-parse','--show-toplevel')) throw Error('Run from repository root');
  if(process.versions.node.split('.')[0]!=='26') throw Error('Use Node 26 for the reference matrix');
  const out=fs.realpathSync(process.argv[2]);
  const dir=fs.mkdtempSync(path.join(out,'run-'));
  const {work,cleanup}=isolatedRoot();
  process.once('exit',cleanup);
  const home=path.join(work,'home'),tmp=path.join(work,'tmp');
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
    try {console.log('LAUNCHED');const page=await browser.newPage();await page.setContent('<title>probe</title>');
      if(await page.title()!=='probe') throw Error('DOM'); console.log(browser.version());}
    finally {await browser.close()}
  `],{env,encoding:'utf8',timeout:45000});
  const unavailable=chrome.status!==0 && !chrome.stdout?.includes('LAUNCHED') && /SIGABRT|EPERM|EACCES|executable doesn.t exist|distribution .*not found/i.test(chrome.stderr||'');
  if(unavailable) env.VARDO_MATRIX_CHROME='CHROME_UNAVAILABLE';
  const preflight={revision,tree,node:process.version,files,ctimeChanges,workspace:'private-mkdtemp-0700',temporary:'PASS',ps:env.VARDO_MATRIX_PS||'PASS',uid:'UID_CACHE_FORBIDDEN',
    chrome:chrome.status===0?chrome.stdout.trim().split('\n').at(-1):unavailable?'BLOCKED':'FAIL',live:'LIVE_FORBIDDEN',protected:'NO_CAPTURE'};
  const save=(file,data)=>fs.writeFileSync(path.join(dir,file),JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600});
  save('preflight.json',preflight);
  const suite=spawnSync(process.execPath,['--test','--test-concurrency=2','--test-reporter=./scripts/matrix028-reporter.mjs',...files],
    {env,encoding:'utf8',maxBuffer:16*1024*1024});
  const rows=account(suite.stdout.trim().split('\n').filter(Boolean).map(line=>JSON.parse(line)),unavailable);
  const tracked=git('ls-files','tests/*.test.mjs','core/*.test.mjs').split('\n').filter(f=>f.split('/').length===2);
  const check=inventory(files,rows,tracked);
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
