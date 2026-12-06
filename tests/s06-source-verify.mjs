// Offline readback of a real s06-source-packaged capture. No model or GUI launch.
// node tests/s06-source-verify.mjs CAPTURE EXPECTED_ASAR [--capture]
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {DatabaseSync} from 'node:sqlite';import {extractFile} from '@electron/asar';
const [dir,expected,option]=process.argv.slice(2),read=name=>JSON.parse(fs.readFileSync(path.join(dir,name),'utf8')),sha=b=>createHash('sha256').update(b).digest('hex');
assert.ok(path.isAbsolute(dir));assert.match(expected,/^[a-f0-9]{64}$/);assert.ok(!option||option==='--capture');
const report=read('report.json'),observation=read('final-observation.json');
assert.equal(report.status,'PASS');assert.equal(report.archive,expected);assert.equal(report.archiveAfter,expected);
const archive=path.join(report.bundle,'Contents/Resources/app.asar');assert.equal(sha(fs.readFileSync(archive)),expected);
for(const [file,digest]of Object.entries(report.sourceHashes)){assert.equal(sha(extractFile(archive,file)),digest,file+' archive');assert.equal(sha(fs.readFileSync(new URL('../'+file,import.meta.url))),digest,file+' current source')}
const db=new DatabaseSync(path.join(dir,'vardo.sqlite'),{readOnly:true}),portable=path.join(dir,'portable');if(option==='--capture')fs.mkdirSync(portable,{recursive:true});
function saved(name,original,hash){if(option==='--capture'&&!fs.existsSync(path.join(portable,name))){const bytes=fs.readFileSync(original);assert.equal(sha(bytes),hash);fs.writeFileSync(path.join(portable,name),bytes,{flag:'wx',mode:0o600})}const bytes=fs.readFileSync(path.join(portable,name));assert.equal(sha(bytes),hash);if(fs.existsSync(original))assert.equal(sha(fs.readFileSync(original)),hash,'surviving file changed');return bytes}
function verifyWire(entry,wire,frames,answers){
 const selected=entry.label==='secondary-allow'?report.markers.secondary:report.markers.primary,neighbor=entry.label==='secondary-allow'?report.markers.primary:report.markers.secondary;
 const input=JSON.stringify(report.provider==='REAL_LM_STUDIO'?wire:frames);assert.ok(input.includes(selected),'selected marker missing at receiver boundary');assert.ok(!input.includes(neighbor),'unselected marker at receiver boundary');
 if(report.provider==='REAL_LM_STUDIO'){
  assert.equal(wire.length,2);const [first,final]=wire.map(r=>{assert.equal(r.url,entry.route.origin+'/v1/chat/completions');assert.equal(r.status,200);const body=JSON.parse(r.body);assert.equal(body.model,entry.route.model);return {body,response:JSON.parse(r.response)}});
  assert.equal(first.response.choices[0].finish_reason,'tool_calls');const [call]=first.response.choices[0].message.tool_calls;assert.equal(call.function.name,'files_read');assert.deepEqual(JSON.parse(call.function.arguments),{path:entry.source.path});assert.equal(first.response.choices[0].message.tool_calls.length,1);
  assert.ok(first.body.tools.some(t=>t.function.name==='files_read'));assert.ok(first.body.tools.every(t=>['files_read','text_summarize'].includes(t.function.name)));assert.deepEqual(final.body.tools,[]);
  const results=final.body.messages.filter(m=>m.role==='tool');assert.equal(results.length,1);assert.equal(results[0].tool_call_id,call.id);const r=JSON.parse(results[0].content);assert.equal(r.sha256,entry.source.revision);assert.equal(sha(r.text),r.sha256);assert.ok(r.text.includes(selected));assert.equal(final.response.choices[0].finish_reason,'stop');assert.ok(final.response.choices[0].message.content.includes(selected));return {callId:call.id,requests:wire.map(r=>({url:r.url,bodySHA256:sha(r.body),responseSHA256:sha(r.response)}))};
 }
 assert.equal(frames.length,1);const [result]=frames;assert.equal(result.success,true);assert.equal(result.result.sha256,entry.source.revision);assert.equal(sha(result.result.text),entry.source.revision);assert.ok(answers.some(x=>x.kind==='callback'&&x.callId===result.callId));assert.ok(answers.some(x=>x.kind==='turn_complete'));return {callId:result.callId,deliverySHA256:sha(JSON.stringify(result))};
}
const results=[];try{
 for(const c of report.cases.filter(c=>c.decision==='allow')){
  const run=db.prepare('select * from runs where id=?').get(c.runId);assert.equal(run.status,'Завершено');assert.equal(run.folder,c.source.projectId);assert.equal(run.result,c.result);
  const rows=db.prepare('select * from events where run=? order by seq').all(c.runId),events=rows.flatMap(r=>{try{return [JSON.parse(r.detail)]}catch{return []}});assert.deepEqual(JSON.parse(rows.find(r=>r.type==='source:Selection').detail),c.source);
  const receipt=events.find(e=>e.kind==='Receipt'&&e.outcome==='succeeded'&&e.detail?.path===c.result);assert.equal(receipt.detail.sha256,c.resultSHA256);const inv=events.find(e=>e.kind==='ToolInvocation'&&e.invocationId===receipt.invocationId);assert.equal(inv.tool,'files_create_markdown');
  const artifact=events.find(e=>e.kind==='Artifact');assert.equal(artifact.creatorRunId,c.runId);assert.equal(artifact.lineage[0].sourceId,c.source.sourceId);assert.equal(artifact.lineage[0].rootId,c.source.rootId);assert.equal(artifact.lineage[0].revision,c.source.revision);
  const bytes=saved(c.label+'.md',c.result,c.resultSHA256),text=bytes.toString('utf8');const href=path.relative(path.dirname(c.result),path.join(c.source.rootId,c.source.path)).split('/').map(encodeURIComponent).join('/');assert.ok(text.includes('](<'+href+'>)'),'source link resolves to wrong root');assert.ok(text.includes(c.source.sourceId));
  const wire=observation.qa.wire.slice(c.before.posts,c.after.posts),frames=observation.qa.frames.filter(x=>x.kind==='callback_result').slice(c.before.deliveries,c.after.deliveries),proof=verifyWire(c,wire,frames,observation.qa.answers);
  const requested=events.find(e=>e.kind==='AdapterEvent'&&e.type==='tool_call_requested'&&e.payload.callId===proof.callId);assert.ok(requested,'provider call not bound to journal');assert.ok(events.some(e=>e.kind==='Receipt'&&e.invocationId===requested.payload.invocationId&&e.outcome==='succeeded'&&e.detail.path===path.join(c.source.rootId,c.source.path)&&e.detail.sha256===c.source.revision));
  const reads=observation.probe.opens.slice(c.before.opens,c.after.opens);assert.ok(reads.length>0);assert.ok(reads.every(r=>r.file===path.join(c.source.rootId,c.source.path)),'neighbor was opened');
  results.push({label:c.label,run:c.runId,source:c.source,writeReceipt:receipt.receiptId,artifact:artifact.id,outputSHA256:c.resultSHA256,proof});
  const bad=structuredClone(wire),badFrames=structuredClone(frames);if(report.provider==='REAL_LM_STUDIO')bad[0].body+=report.markers[c.label==='secondary-allow'?'primary':'secondary'];else badFrames[0].result.text+=report.markers.primary+report.markers.secondary;assert.throws(()=>verifyWire(c,bad,badFrames,observation.qa.answers),'negative disclosure control');
 }
 assert.equal(results.length,2);
 for(const c of report.cases.filter(c=>c.decision&&c.decision!=='allow')){const r=db.prepare('select * from runs where id=?').get(c.runId);assert.equal(r.status,c.status);assert.notEqual(r.status,'Завершено');for(const k of ['opens','reads','posts','deliveries'])assert.equal(c.before[k],c.after[k],c.label+':'+k);const rows=db.prepare('select detail from events where run=?').all(c.runId);assert.ok(!rows.some(r=>{try{const e=JSON.parse(r.detail);return e.kind==='Receipt'&&e.outcome==='succeeded'}catch{return false}}));}
 for(const c of report.cases.filter(c=>c.before&&c.status==='PASS'&&c.label!=='restart'))assert.deepEqual(c.before,c.after,c.label);
 for(const [root,hash]of Object.entries(report.originals))saved(path.basename(root)+'-notes.md',path.join(root,'notes.md'),hash);
 const summary={status:'PASS_OFFLINE_READBACK',newProviderRequests:0,expectedASAR:expected,reportSHA256:sha(fs.readFileSync(path.join(dir,'report.json'))),observationSHA256:sha(fs.readFileSync(path.join(dir,'final-observation.json'))),sqliteSHA256:sha(fs.readFileSync(path.join(dir,'vardo.sqlite'))),results,negativeDisclosureControls:results.length};console.log(JSON.stringify(summary,null,2));
}finally{db.close()}
