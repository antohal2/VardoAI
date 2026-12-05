// B040/B033 acceptance against the frozen, rehearsed candidate only.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {verifyScheduled} from '../tests/codex-smoke-schedule.mjs';
import unlocked from '../tests/codex-live-console.cjs';

const [choice,app,expected,dir]=process.argv.slice(2);
assert.ok(process.argv.length===6&&['--check-candidate','--parity-synthetic','--parity-live'].includes(choice),'Usage: MODE /canonical/VardoAI.app EXPECTED_ASAR_SHA /absolute/existing/evidence-directory');
assert.ok(path.isAbsolute(dir)&&fs.realpathSync(dir)===dir&&fs.statSync(dir).isDirectory()&&!dir.startsWith(app+'/'));
const parity=true,mode=choice==='--parity-live'?'--live-one-auth':'--synthetic-pipe',root=fileURLToPath(new URL('../',import.meta.url));
const {identify:checkCandidate,requireCombinedFeatures}=await import('../tests/codex-candidate.mjs');const identify=()=>checkCandidate(app,expected);identify();requireCombinedFeatures(app);
if(choice==='--check-candidate'){console.log('Verified candidate (no launch):',app,expected);process.exit(0)}
const launch=(script,args)=>execFileSync(process.execPath,[path.join(root,'tests',script),...args],{cwd:root,stdio:'inherit'});
if(mode==='--live-one-auth')unlocked();identify();const out=fs.mkdtempSync(path.join(dir,mode==='--live-one-auth'?'one-pass-live-':'one-pass-fixture-'));console.log('Evidence:',out);
const ui=path.join(out,'ui');if(mode==='--live-one-auth')unlocked();launch('codex-packaged.mjs',[app,ui,mode,expected,...(parity?['--parity']:[])]);
const offline=path.join(out,'interactive-readback.json');launch('codex-packaged-readback.mjs',[ui,app,offline]);const r=JSON.parse(fs.readFileSync(path.join(ui,'receipt.json'))),v=JSON.parse(fs.readFileSync(offline));assert.equal(r.provider,mode==='--live-one-auth'?'REAL_SUBSCRIPTION':'SYNTHETIC_PIPE_NO_KEYCHAIN');assert.deepEqual(v.runs.map(x=>[x.label,x.status,x.delivered,x.writes]),[['allow-A','Завершено',1,1],['deny-A','Отклонено',0,0],['allow-B','Завершено',1,1],['revoke-B','Остановлено',0,0],['cancel-A','Остановлено',0,0]]);
const pids=new Set(v.runs.map(x=>x.pid));assert.equal(pids.size,1);const scheduled=verifyScheduled(path.join(ui,'profile'),r.scheduled,[...pids][0]);identify();if(parity){assert.ok(r.parity?.screen&&r.panel&&r.pair&&r.continuation);assert.equal(r.parity?.revokedMcp,true);assert.equal(r.parity.runs.length,6)}const verdict={parity:r.parity,status:r.status,provider:r.provider,archive:r.archive,interactive:v.runs.length,scheduled,runId:r.scheduled.runId,restartAuthenticated:r.restart.authenticated};const pending=path.join(out,'preliminary.json');fs.writeFileSync(pending,JSON.stringify(verdict,null,2),{flag:'wx',mode:0o600});const corroborated=execFileSync(process.execPath,[path.join(root,'tests/codex-parity-readback.mjs'),out,app,pending],{cwd:root,encoding:'utf8'});assert.ok(JSON.parse(corroborated).additional);fs.writeFileSync(path.join(out,'independent-readback.json'),corroborated,{flag:'wx',mode:0o600});fs.renameSync(pending,path.join(out,'verified.json'));console.log(verdict.status,path.join(out,'verified.json'));
