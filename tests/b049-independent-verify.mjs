// Offline readback only: preserves failed app attempt; never replays requests.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
const require=createRequire(import.meta.url),asar=require('@electron/asar');
const sha=b=>createHash('sha256').update(b).digest('hex');
const dir=path.resolve(process.argv[2]??'dist/b049-independent'),e=JSON.parse(await fs.readFile(path.join(dir,'evidence.json'),'utf8'));
const summary={verification:'RUNNING',acceptance:'BLOCKED',originalAttemptStatus:e.status,originalEvidenceSHA256:sha(await fs.readFile(path.join(dir,'evidence.json'))),servers:{},blockers:[],paths:{evidence:path.join(dir,'evidence.json'),profile:e.profile,project:e.project}};
assert.equal(e.status,'FAILED');assert.equal(e.archiveBefore,e.archiveAfter);
const archive=path.resolve(path.dirname(e.executablePath),'../Resources/app.asar');assert.equal(sha(await fs.readFile(archive)),e.archiveBefore);
for(const [f,h]of Object.entries(e.provenance.files))assert.equal(sha(await fs.readFile(f)),h,'provenance unchanged '+f);
for(const mode of ['mail','weather']){
 const raw=await fs.readFile(path.join(e.root,mode+'-stdio.jsonl'),'utf8');await fs.writeFile(path.join(dir,mode+'-stdio.jsonl'),raw);
 const rows=raw.trim().split('\n').map(JSON.parse);for(const r of rows.filter(r=>r.base64)){const b=Buffer.from(r.base64,'base64');assert.equal(sha(b),r.sha256)}
 const messages={};for(const direction of ['host-to-server','server-to-host'])messages[direction]=Buffer.concat(rows.filter(r=>r.direction===direction).map(r=>Buffer.from(r.base64,'base64'))).toString().trim().split('\n').map(JSON.parse);
 assert.deepEqual(messages['host-to-server'].map(r=>r.method),['initialize','notifications/initialized','tools/list']);assert.equal(messages['host-to-server'].filter(r=>r.method==='tools/call').length,0);
 const initialized=messages['server-to-host'].find(r=>r.id===messages['host-to-server'][0].id),listed=messages['server-to-host'].find(r=>r.id===messages['host-to-server'][2].id);assert.ok(initialized.result&&listed.result.tools.length);assert.equal(initialized.result.protocolVersion,'2025-11-25');
 assert.equal(initialized.result.serverInfo.version,mode==='mail'?'2.0.0':'1.0.0');
 const discovery=e.cases.find(c=>c.label===mode+'-discovery');assert.deepEqual(discovery.result,{ok:false,code:'UNSUPPORTED_SCHEMA'});
 const run=e.durable.runs[mode==='mail'?0:1];assert.equal(run.result,'UNSUPPORTED_SCHEMA');assert.equal(run.status,'Ошибка');
 summary.servers[mode]={serverInfo:initialized.result.serverInfo,runId:run.id,protocolVersion:initialized.result.protocolVersion,discoveryRequests:messages['host-to-server'].length,tools:listed.result.tools.map(t=>t.name),toolCalls:0,log:path.join(dir,mode+'-stdio.jsonl'),logSHA256:sha(raw),catalogue:listed.result};
}
const packagedModel=asar.extractFile(archive,'core/model-tools.mjs').toString();assert.ok(packagedModel.includes("check(tool==='echo','UNSUPPORTED_MODEL_TOOL')"));
const resources=path.resolve(path.dirname(e.executablePath),'../Resources'),sdkPath=path.join(resources,'sdk/protocol.mjs'),sdkSource=await fs.readFile(sdkPath,'utf8');
assert.ok(sdkSource.includes("s.$schema === 'https://json-schema.org/draft/2020-12/schema'"));
summary.packaged={archive,archiveSHA256:e.archiveBefore,modelToolsSHA256:sha(packagedModel),physicalSDKProtocolPath:sdkPath,physicalSDKProtocolSHA256:sha(sdkSource)};
summary.blockers=[{code:'UNSUPPORTED_SCHEMA',evidence:'Both catalogues declare draft-07. Core accepts only exact JSON Schema 2020-12 URI. Mail also uses $ref/minLength/etc; weather uses description/minimum/maximum and omits input additionalProperties:false. No normalization or stripping performed.'},{code:'UNSUPPORTED_MODEL_TOOL',evidence:"Accepted ASAR createMCPModelTools explicitly requires tool==='echo'; independent example offers get_weather only. No relabeling or accepted package modification performed."}];
assert.equal(e.dialogs.length,2);assert.ok(e.dialogs.every(d=>d.title==='Доверие MCP'&&d.response===1));assert.equal(e.counts.providerCompletionRequests,0);assert.equal(e.durable.quickCheck.quick_check,'ok');
summary.modelVertical='NOT_RUN_BLOCKED_BEFORE_INFERENCE';summary.deniedAllowedCounters='NOT_RUN_DISCOVERY_FAILED';summary.mailSafety={mailToolCalls:0,syntheticConfig:JSON.parse(await fs.readFile(path.join(e.root,'mail-config.json'),'utf8')),independentLogHasNoMailCalls:true};
const git=spawnSync('git',['-C','/Users/apetrenko/dev/mail-mcp','rev-parse','HEAD'],{encoding:'utf8'});assert.equal(git.status,0);summary.mailGitCommit=git.stdout.trim();summary.verification='PASS_BLOCKER_EVIDENCE';await fs.writeFile(path.join(dir,'verification.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify({verification:summary.verification,acceptance:summary.acceptance,mail:summary.servers.mail.serverInfo,independent:summary.servers.weather.serverInfo,blockers:summary.blockers.map(b=>b.code),out:dir}));
