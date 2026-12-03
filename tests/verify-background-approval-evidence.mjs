// Read-only evidence verification; no provider requests, tools or app launch.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
const file=process.argv[2]??'docs/reports/B044_PACKAGED_EVIDENCE.json',e=JSON.parse(await fs.readFile(file,'utf8')),sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(e.status,'PASS_BOUNDED');assert.equal(e.caseCount,e.cases.length);assert.equal(e.build.sharedArchiveBefore,e.build.sharedArchiveAfter);assert.equal(sha(await fs.readFile(e.build.sharedArchive)),e.build.sharedArchiveBefore);
const archive=path.join(path.dirname(e.build.executablePath),'../Resources/app.asar');assert.equal(sha(await fs.readFile(archive)),e.archiveHash);
for(const [f,h]of Object.entries(e.packaged)){assert.equal(sha(await fs.readFile(f)),h,'source drift: '+f);assert.equal(sha(await fs.readFile(path.join(e.build.root,f))),h,'snapshot drift: '+f)}
const db=new DatabaseSync(path.join(e.root,'profile/vardo.sqlite'),{readOnly:true});
try{
 assert.equal(db.prepare('pragma quick_check').get().quick_check,'ok');const actions=db.prepare('select * from background_approvals').all();assert.equal(actions.length,5);
 const count=state=>actions.filter(r=>r.state===state).length;assert.equal(count('succeeded'),1);assert.equal(count('denied'),1);assert.equal(count('invalidated'),2);assert.equal(count('unknown'),1);
 for(const row of actions){const p=JSON.parse(row.payload);assert.equal(sha(JSON.stringify(p)),row.digest);const r=db.prepare('select * from schedule_occurrences where id=?').get(row.occurrenceId);assert.equal(r.runId,p.runId);assert.equal(r.projectId,row.projectId);
  if(row.state==='succeeded'){
   const bytes=await fs.readFile(p.preview.resource);assert.equal(bytes.toString(),p.preview.markdown);assert.equal(sha(bytes),p.preview.sha256);assert.equal(r.state,'succeeded');
   const messages=db.prepare("select type,detail from events where run=? and type like 'background-v1:%'").all(p.runId).map(r=>JSON.parse(r.detail));const receipt=messages.find(m=>m.kind==='Receipt'&&m.outcome==='succeeded');const invocation=messages.find(m=>m.kind==='ToolInvocation'&&m.invocationId===receipt?.invocationId);assert.equal(receipt.detail.sha256,sha(bytes));assert.equal(invocation.tool,'files_create_markdown');assert.equal(invocation.args.name,p.preview.name);assert.equal(invocation.args.sha256,p.preview.sha256);
  }else assert.equal(await fs.stat(p.preview.resource).then(()=>true,()=>false),false);
  if(row.state==='unknown')assert.equal(r.state,'needs_reconciliation');
 }
 assert.equal(db.prepare("select count(*) n from events where type='background-lm:running'").get().n,0,'packaged checkpoints are synthetic, not live inference');
 console.log(JSON.stringify({status:'PASS_BOUNDED',evidence:file,evidenceSha256:sha(await fs.readFile(file)),actions:actions.length,verifiedWrites:count('succeeded'),newProviderRequests:0,archiveHash:e.archiveHash}));
}finally{db.close()}
