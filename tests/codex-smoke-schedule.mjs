// Continue in the already-open interactive session; never bootstrap another host.
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

export async function scheduleSmoke({project,call,wait,shot,closeMain}) {
  const s=await call('state');
  assert.equal(s.folder,project.folder);
  assert.equal(s.codexStatus.authenticated,true);
  const source=s.project.sources.find(i=>i.file==='brief.txt'&&i.enabled);
  assert.ok(source);
  const due=new Date(Date.now()+90000).toISOString();
  const row=await call('schedule',project.folder,{id:null,definitionRevision:null,definition:{recurrence:'once',date:due.slice(0,10),time:due.slice(11,16),timezone:'UTC',weekdays:[],enabled:true,prompt:'Return the entire exact marker line in the selected document, without translation.',connection:'codex:subscription',model:'gpt-6.2-sol',tools:['files_read','files_create_markdown'],missedPolicy:'coalesce_latest',maxLateness:14400000}});
  const enabled=await call('lifecycleConfigure',project.folder,{id:row.id,definitionRevision:row.definitionRevision,sourceId:source.id,enabled:true});assert.equal(enabled.enabled,true);if(closeMain)await closeMain();
  const input=await wait(async()=>(await call('backgroundApprovals',project.folder))[0],150000);
  assert.deepEqual(input.preview.sources.map(s=>s.path),['brief.txt']);
  const respond=c=>call('backgroundReview',project.folder,{id:c.id,digest:c.digest});
  const write=await respond(input);assert.equal(write.runId,input.runId);assert.notEqual(write.digest,input.digest);assert.equal(write.preview.tool,'files_create_markdown');
  assert.equal(path.dirname(write.preview.resource),project.folder);assert.equal(fs.existsSync(write.preview.resource),false);await shot('scheduled-write');
  const done=await respond(write);assert.equal(done.state,'succeeded');const bytes=fs.readFileSync(write.preview.resource);assert.ok(bytes.includes(Buffer.from(project.marker)));const hash=createHash('sha256').update(bytes).digest('hex');assert.equal(hash,write.preview.sha256);
  return {runId:input.runId,input:input.id,write:write.id,path:write.preview.resource,sha256:hash};
}
export function verifyScheduled(profile,scheduled,pid){
  assert.ok(Number.isSafeInteger(pid)&&pid>0);const db=new DatabaseSync(path.join(profile,'vardo.sqlite'),{readOnly:true});try{
    const id=scheduled.runId;assert.equal(db.prepare('select state from schedule_occurrences where runId=?').get(id)?.state,'succeeded');assert.equal(db.prepare('select count(*) n from run_dialog_bindings where run=?').get(id).n,0);
    const events=db.prepare('select type,detail from events where run=? order by seq').all(id);
    const details=kind=>events.filter(e=>e.type===kind).map(e=>JSON.parse(e.detail));const threads=details('background-codex:thread');assert.equal(threads.length,1);assert.equal(threads[0].pid,pid);assert.equal(details('background-codex:delivered').length,1);
    const waits=details('background:waiting_approval'),consents=details('background:input-consent'),done=details('background:succeeded');
    assert.equal(waits.length,2);assert.equal(consents.length,1);assert.equal(done.length,1);assert.equal(waits[0].id,scheduled.input);assert.equal(waits[1].id,scheduled.write);assert.notEqual(waits[0].digest,waits[1].digest);assert.equal(consents[0].digest,waits[0].digest);assert.equal(done[0].digest,waits[1].digest);
    const origin=details('schedule:origin');assert.equal(origin.length,1);assert.equal(waits[0].occurrenceId,origin[0].occurrenceId);assert.equal(waits[1].occurrenceId,origin[0].occurrenceId);
    const root=path.join(path.dirname(profile),'Project-A');assert.deepEqual(consents[0].sources.map(s=>[s.rootId,s.path]),[[root,'brief.txt']]);assert.equal(scheduled.path,path.join(root,'codex-'+id+'.md'));
    const hash=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');const inv=details('background-v1:ToolInvocation'),receipts=details('background-v1:Receipt');
    const success=(tool,file)=>{const matches=receipts.filter(r=>r.outcome==='succeeded'&&r.runId===id&&r.projectId===root&&r.detail.path===file&&inv.some(i=>i.runId===id&&i.projectId===root&&i.tool===tool&&i.invocationId===r.invocationId));assert.equal(matches.length,1);assert.equal(matches[0].detail.sha256,hash(file));return matches[0].receiptId};
    const readReceipt=success('files_read',path.join(root,'brief.txt')),writeReceipt=success('files_create_markdown',scheduled.path);assert.equal(hash(scheduled.path),scheduled.sha256);
    return {readReceipt,writeReceipt,occurrence:origin[0].occurrenceId,inputDigest:waits[0].digest,outputDigest:waits[1].digest,pid,sha256:scheduled.sha256};
  }finally{db.close()}
}
