// Offline read-only verification of the synthetic diagnosis, never physical PASS.
import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {DatabaseSync} from 'node:sqlite';import {pathToFileURL} from 'node:url';
const sha=b=>createHash('sha256').update(b).digest('hex');
export async function verify(report){
 assert.equal(report.error,undefined);assert.equal(report.synthetic,true);assert.equal(report.physicalInput,false);assert.equal(report.noAccessibility,true);assert.equal(report.noGlobalInterception,true);assert.equal(report.noLiveProvider,true);
 assert.equal(report.cases.length,22);assert.equal(new Set(report.cases.map(c=>c.id)).size,22);assert.equal(report.archiveBefore,report.archiveAfter);assert.equal(sha(await fs.readFile(path.join(report.bundle,'Contents/Resources/app.asar'))),report.archiveAfter);
 for(const [f,digest] of Object.entries(report.harnessHashes))assert.equal(sha(await fs.readFile(path.join(report.evidence,f))),digest);
 const count={vardo:0,minimal:0,returnNoEffect:0,returnDeniedControl:0,clickBodyFocus:0,keyboardPromptFocus:0,deniedRuns:0,protectedOpens:0,helpers:0,providerPosts:0};
 const baseline=new Set();
 for(const c of report.cases){
  count[c.target]++;assert.equal(c.versions.electron,'45.6.0');assert.equal(c.sent,true);assert.equal(c.openSettled.native.appActive,true);assert.equal(c.openSettled.native.mainThread,true);
  const key=c.openSettled.native.keyWindow;assert.equal(key.class,'_NSAlertPanel');assert.equal(key.key,true);assert.equal(key.firstResponderClass,'_NSAlertPanel');
  const parent=c.openSettled.native.windows.find(w=>w.number===key.sheetParent);assert.ok(parent);assert.equal(parent.class,'ElectronNSWindow');assert.equal(parent.attachedSheet,key.number);assert.equal(parent.level,c.kind==='panel'?3:0);
  const deny=key.buttons.find(b=>b.tag===0),allow=key.buttons.find(b=>b.tag===1);assert.equal(deny.title,'Отклонить');assert.equal(allow.title,'Разрешить один раз');assert.equal(deny.firstResponder,false);
  const otherFocus=c.probe.events.filter(e=>e.name==='focus'&&e.at>=c.open.at&&e.at<=c.afterReturn.at);assert.equal(otherFocus.length,0);
  if(c.cancelId===0){assert.equal(deny.keyEquivalent,'\x1b');assert.equal(deny.highlighted,true);assert.equal(deny.defaultButtonCell,false);assert.equal(allow.keyEquivalent,'');assert.equal(c.returnDismissed,false);assert.equal(c.afterReturn.native.keyWindow.number,key.number);assert.ok(c.syntheticEscapeCleanupAt>c.syntheticReturnAt);assert.equal(c.escapeSent,true);count.returnNoEffect++}
  else{assert.equal(c.target,'minimal');assert.equal(c.cancelId,1);assert.equal(deny.keyEquivalent,'\r');assert.equal(deny.defaultButtonCell,true);assert.equal(c.returnDismissed,true);assert.equal(c.syntheticEscapeCleanupAt,undefined);count.returnDeniedControl++}
  assert.equal(c.after.native.keyWindow.class,'ElectronNSWindow');assert.equal(c.rendererAfter.focus,true);
  if(c.sendMode==='click'){assert.equal(c.rendererAfter.active,'');count.clickBodyFocus++}else{assert.equal(c.rendererAfter.active,'prompt');count.keyboardPromptFocus++}
  if(c.sendMode==='keyboard'&&c.cancelId===0)baseline.add([c.repeat,c.target,c.kind,c.observer].join('/'));
  if(c.observer){assert.equal(c.probe.boxes.length,1);const b=c.probe.boxes[0];assert.deepEqual(b.buttons,['Отклонить','Разрешить один раз']);assert.equal(b.defaultId,0);assert.equal(b.cancelId,c.cancelId);assert.equal(b.response,0);assert.ok(b.atReturn>c.syntheticReturnAt);const owner=c.open.windows.find(w=>w.id===b.parent);assert.ok(owner);assert.equal(owner.url.endsWith('#panel'),c.kind==='panel')}
  count.protectedOpens+=c.probe.opens.length;count.helpers+=c.probe.helpers.length;count.providerPosts+=c.probe.fetch.filter(x=>x.method==='POST').length;
  if(c.target==='vardo'){
   assert.equal(sha(await fs.readFile(c.savedDatabase.path)),c.savedDatabase.sha256);const db=new DatabaseSync(c.savedDatabase.path,{readOnly:true});try{
    const runs=db.prepare('select * from runs').all(),events=db.prepare('select * from events order by seq').all();assert.deepEqual(JSON.parse(JSON.stringify(runs)),c.runs);assert.deepEqual(JSON.parse(JSON.stringify(events)),c.events);assert.equal(runs.length,1);assert.equal(runs[0].status,'Отклонено');assert.ok(events.every(e=>e.run===runs[0].id));assert.equal(events.filter(e=>e.type==='denied').length,1);assert.equal(events.filter(e=>e.type==='approved_once').length,0);assert.equal(events.filter(e=>e.type==='v1:Receipt'&&JSON.parse(e.detail).outcome==='cancelled_before_dispatch').length,1);count.deniedRuns++;
   }finally{db.close()}
  }else assert.equal(c.probe.returned.response,0);
 }
 assert.equal(baseline.size,16);assert.deepEqual(count,{vardo:10,minimal:12,returnNoEffect:20,returnDeniedControl:2,clickBodyFocus:4,keyboardPromptFocus:18,deniedRuns:10,protectedOpens:0,helpers:0,providerPosts:0});return {verdict:'PASS_OFFLINE_SYNTHETIC_DIAGNOSIS',physicalKeyboard:'NOT_RUN',count,archive:report.archiveAfter};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){const input=path.resolve(process.argv[2]);const bytes=await fs.readFile(input);const out={input,sha256:sha(bytes),...await verify(JSON.parse(bytes))};await fs.writeFile(path.join(path.dirname(input),'offline-verification.json'),JSON.stringify(out,null,2));console.log(JSON.stringify(out,null,2))}
