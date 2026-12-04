// Offline read-only verification; does not launch the app or send provider traffic.
import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {DatabaseSync} from 'node:sqlite';import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';
const asar=createRequire(import.meta.url)('@electron/asar'),hash=b=>createHash('sha256').update(b).digest('hex'),plain=x=>JSON.parse(JSON.stringify(x));
export function verifyCase(c,green){
 assert.equal(c.sent,true);const b=c.probe.boxes[0],native=c.open.native.keyWindow;
 assert.equal(b.message,'Прочитать файл для AI?');assert.deepEqual(b.buttons,['Отклонить','Разрешить один раз','Отмена']);assert.equal(b.defaultId,0);assert.equal(b.cancelId,2);assert.equal(b.response,0);assert.ok(b.atReturn>=b.at);
 assert.equal(native.class,'_NSAlertPanel');assert.equal(native.key,true);assert.equal(c.open.native.appActive,true);assert.ok(native.sheetParent);
 const owner=c.open.windows.find(w=>w.id===b.parent);assert.ok(owner);assert.equal(owner.nativeNumber,native.sheetParent);assert.equal(owner.url.endsWith('#panel'),c.kind==='panel');assert.equal(owner.visible,true);
 assert.equal(native.buttons.find(x=>x.tag===0)?.keyEquivalent,'\r');assert.equal(native.buttons.find(x=>x.tag===2)?.keyEquivalent,'\x1b');
 assert.deepEqual(c.during.active,{tag:'BODY',id:''});assert.equal(c.during.sendDisabled,true);
 const trace=c.during.trace;assert.ok(trace.some(e=>e.type==='pointerdown'&&e.id==='send'));assert.ok(trace.some(e=>e.type==='focusin'&&e.id==='send'));assert.ok(trace.some(e=>e.type==='focusout'&&e.id==='send'&&e.tag==='BODY'));
 assert.equal(c.probe.opens.length,0);assert.equal(c.probe.helpers.length,0);assert.equal(c.probe.fetch.filter(x=>x.method==='POST').length,0);
 assert.deepEqual(c.policyAfter,c.policyBefore);assert.equal(c.runs.length,1);assert.equal(c.runs[0].status,'Отклонено');assert.equal(c.runs[0].folder,c.project);assert.equal(c.events.filter(e=>e.type==='approved_once').length,0);
 assert.ok(c.events.some(e=>e.type==='denied'));const receipts=c.events.filter(e=>e.type==='v1:Receipt').map(e=>JSON.parse(e.detail));assert.deepEqual(receipts.map(r=>r.outcome),['prepared','cancelled_before_dispatch']);assert.ok(receipts.every(r=>r.runId===c.runs[0].id&&r.projectId===c.project));
 const claims=c.probe.ipc.filter(x=>x.channel==='v:claimComposerReturn'&&x.result===true);
 if(c.action==='same'){
  assert.equal(c.probe.boxes.length,1);assert.equal(c.settled.active.id,green?'prompt':'');assert.equal(c.settled.active.tag,green?'TEXTAREA':'BODY');assert.equal(c.settledNative.native.appActive,true);assert.equal(c.settledNative.windows.find(w=>w.id===b.parent)?.focused,true);assert.equal(c.settledNative.windows.find(w=>w.id===b.parent)?.visible,true);
  assert.equal(c.afterTyping.prompt,green?c.marker:'');assert.equal(c.stateAfterTyping.draft.prompt,green?c.marker:'');assert.equal(c.independentState.draft.prompt,green?c.marker:'');
  for(const s of [c.stateBeforeTyping,c.stateAfterTyping,c.independentState]){assert.equal(s.folder,c.project);assert.equal(s.dialogState.activeDialogId,c.initial.dialogState.activeDialogId);assert.equal(s.runs.length,1);assert.equal(s.runs[0].id,c.runs[0].id)}
  assert.equal(claims.length,green?1:0);
  if(green){const card=c.settled.trace.find(e=>e.type==='terminal-card'),focus=c.settled.trace.find(e=>e.type==='focusin'&&e.id==='prompt');assert.ok(card&&focus);assert.ok(focus.at>=card.at)}
 }else{
  assert.equal(claims.length,0);assert.equal(c.afterTyping.prompt.includes(c.marker),false);assert.equal(c.stateAfterTyping.draft.prompt.includes(c.marker),false);assert.ok(c.syntheticTiming);
  if(c.action==='control')assert.equal(c.settled.active.id,'file');if(c.action==='settings')assert.equal(c.settled.active.id,'closeSettings');
  if(c.action==='project')assert.equal(c.stateAfterTyping.folder,c.other);if(c.action==='dialog')assert.notEqual(c.stateAfterTyping.dialogState.activeDialogId,c.initial.dialogState.activeDialogId);
  if(c.action==='window')assert.equal(c.settledNative.windows.find(w=>w.id===b.parent)?.focused,false);
  if(c.action==='app')assert.equal(c.settledNative.native.appActive,false);
  if(c.action==='second-prompt'){assert.equal(c.probe.boxes.length,2);assert.ok(c.settledNative.native.keyWindow.sheetParent);assert.equal(c.probe.boxes[1].response,0);assert.equal(c.cleanupEscape,true)}
 }
 return {id:c.id,runId:c.runs[0].id,project:c.project,dialog:c.initial.dialogState.activeDialogId,active:c.settled.active,markerPresent:c.afterTyping.prompt.includes(c.marker),protectedOpens:0,helperDispatches:0,providerPOSTs:0};
}
export async function verify(input){
 const bytes=await fs.readFile(input),r=JSON.parse(bytes),green=r.mode==='green';assert.equal(r.error,undefined);assert.equal(r.synthetic,true);assert.equal(r.physicalInput,false);assert.equal(r.archiveBefore,r.archiveAfter);
 const archive=path.join(r.bundle,'Contents/Resources/app.asar');assert.equal(hash(await fs.readFile(archive)),r.archiveAfter);assert.equal(hash(await fs.readFile(path.join(r.bundle,'Contents/MacOS/VardoAI'))),r.executableSha256);
 for(const [f,h] of Object.entries(r.runtime)){assert.equal(hash(asar.extractFile(archive,f)),h);if(green)assert.equal(hash(await fs.readFile(path.resolve(import.meta.dirname,'..',f))),h)}
 for(const [f,h] of Object.entries(r.harnessHashes))assert.equal(hash(await fs.readFile(path.join(r.evidence,f))),h);
 assert.equal(hash(await fs.readFile(path.join(r.evidence,'native.node'))),r.nativeAddonSha256);
 const expected=['main','panel'].flatMap(k=>(green?['same','control','settings','project','dialog','window','app','second-prompt']:['same']).map(a=>k+'-'+a));assert.deepEqual(r.cases.map(c=>c.id),expected);
 const cases=[];
 for(const c of r.cases){const result=verifyCase(c,green);assert.equal(hash(await fs.readFile(c.savedDatabase.path)),c.savedDatabase.sha256);const db=new DatabaseSync(c.savedDatabase.path,{readOnly:true});try{
 const runs=plain(db.prepare('select * from runs').all()),events=plain(db.prepare('select * from events order by seq').all());assert.deepEqual(runs,c.runs);assert.deepEqual(events,c.events);
 const binding=plain(db.prepare('select * from run_dialog_bindings where run=?').get(result.runId));assert.equal(binding.dialog,result.dialog);assert.equal(binding.model,'focus-fixture');assert.equal(binding.origin,'http://127.0.0.1:9');
 const policies=plain(db.prepare('select * from tool_policies').all());assert.equal(policies.length,1);assert.equal(policies[0].decision,'ask');result.binding=binding;result.policies=policies;result.eventCount=events.length;
 }finally{db.close()}cases.push(result)}
 return {input,sha256:hash(bytes),verdict:green?'PASS_GREEN_FOCUS_RETURN':'PASS_RED_FOCUS_LOSS',physicalKeyboard:'NOT_RUN',nativeInput:r.nativeInput,typing:r.typing,archiveSha256:r.archiveAfter,executableSha256:r.executableSha256,sourceHashes:r.runtime,caseCount:cases.length,cases};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){const input=path.resolve(process.argv[2]),out=await verify(input);await fs.writeFile(path.join(path.dirname(input),'independent-verification.json'),JSON.stringify(out,null,2));console.log(JSON.stringify({verdict:out.verdict,caseCount:out.caseCount,sha256:out.sha256,archiveSha256:out.archiveSha256}));}
