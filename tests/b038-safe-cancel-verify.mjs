// Offline package/native/durable evidence verification. Never physical acceptance.
import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {DatabaseSync} from 'node:sqlite';import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';
const asar=createRequire(import.meta.url)('@electron/asar'),hash=b=>createHash('sha256').update(b).digest('hex');
export async function verify(r){
 assert.equal(r.error,undefined);assert.equal(r.synthetic,true);assert.equal(r.physicalInput,false);assert.equal(r.noLiveModel,true);
 assert.equal(r.archiveBefore,r.archiveAfter);assert.equal(hash(await fs.readFile(path.join(r.bundle,'Contents/Resources/app.asar'))),r.archiveAfter);
 assert.equal(hash(await fs.readFile(path.join(r.bundle,'Contents/MacOS/VardoAI'))),r.executableSha256);
 for(const [f,h] of Object.entries(r.runtime))assert.equal(hash(asar.extractFile(path.join(r.bundle,'Contents/Resources/app.asar'),f)),h);
 if(r.harnessHashes)for(const [f,h] of Object.entries(r.harnessHashes))assert.equal(hash(await fs.readFile(path.join(r.evidence,f))),h);
 const green=r.mode==='green',actions=green?['return','escape','allow','close','abort','timeout']:['return','allow'];
 assert.equal(r.cases.length,actions.length*2);assert.equal(new Set(r.cases.map(c=>c.id)).size,r.cases.length);
 let negative=0,allow=0;
 for(const kind of ['main','panel'])for(const action of actions){
  const c=r.cases.find(c=>c.id===kind+'-'+action);assert.ok(c);assert.equal(c.kind,kind);assert.equal(c.action,action);assert.equal(c.versions.electron,'45.6.0');
  assert.deepEqual(c.policyAfter,c.policyBefore);assert.equal(c.policyBefore.rules.length,1);assert.equal(c.policyBefore.rules[0].decision,'ask');
  const key=c.open.native.keyWindow;assert.equal(key.class,'_NSAlertPanel');assert.equal(key.key,true);assert.equal(c.open.native.appActive,true);
  const deny=key.buttons.find(b=>b.tag===0),permit=key.buttons.find(b=>b.tag===1);assert.equal(deny.title,'Отклонить');assert.equal(deny.keyEquivalent,green?'\r':'\x1b');assert.equal(deny.defaultButtonCell,green);assert.equal(permit.keyEquivalent,'');
  if(green){const cancel=key.buttons.find(b=>b.tag===2);assert.equal(cancel.title,'Отмена');assert.equal(cancel.keyEquivalent,'\x1b');}
  assert.equal(c.probe.boxes.length,action==='allow'?2:1);
  for(const b of c.probe.boxes){assert.equal(b.message,'Прочитать файл для AI?');assert.deepEqual(b.buttons,green?['Отклонить','Разрешить один раз','Отмена']:['Отклонить','Разрешить один раз']);assert.equal(b.defaultId,0);assert.equal(b.cancelId,green?2:0);assert.ok(b.atReturn>=b.at);const owner=c.open.windows.find(w=>w.id===b.parent);assert.equal(owner.url.endsWith('#panel'),kind==='panel');}
  assert.equal(hash(await fs.readFile(c.savedDatabase.path)),c.savedDatabase.sha256);
  const db=new DatabaseSync(c.savedDatabase.path,{readOnly:true});let runs,events;try{runs=db.prepare('select * from runs').all();events=db.prepare('select * from events order by seq').all();}finally{db.close();}
  assert.deepEqual(JSON.parse(JSON.stringify(runs)),c.runs);assert.deepEqual(JSON.parse(JSON.stringify(events)),c.events);assert.equal(runs.length,1);assert.ok(events.every(e=>e.run===runs[0].id));
  const approved=events.filter(e=>e.type==='approved_once'),receipts=events.filter(e=>e.type==='v1:Receipt').map(e=>JSON.parse(e.detail));
  const invocations=events.filter(e=>e.type==='v1:ToolInvocation').map(e=>JSON.parse(e.detail));assert.ok(receipts.every(x=>x.runId===runs[0].id&&invocations.some(i=>i.invocationId===x.invocationId)));
  assert.equal(c.probe.fetch.filter(f=>f.method==='POST').length,0);
  if(action==='allow'){
   allow++;assert.equal(c.sent,true);assert.equal(c.probe.boxes[0].response,1);assert.equal(c.probe.boxes[1].response,green?2:0);assert.equal(c.secondAskEscapeSent,true);assert.equal(approved.length,1);assert.equal(runs[0].status,'Отклонено');assert.ok(c.probe.opens.length>0);assert.equal(receipts.filter(x=>x.outcome==='succeeded').length,1);assert.equal(receipts.filter(x=>x.outcome==='cancelled_before_dispatch').length,1);
  }else{
   negative++;assert.equal(approved.length,0);assert.equal(c.probe.opens.length,0);assert.equal(c.probe.helpers.length,0);assert.notEqual(c.probe.boxes[0].response,1);assert.equal(receipts.filter(x=>x.outcome==='succeeded'||x.outcome==='dispatched').length,0);assert.equal(receipts.filter(x=>x.outcome==='cancelled_before_dispatch').length,1);
   if(action==='return'){assert.equal(c.sent,true);assert.equal(c.returnDismissed,green);assert.equal(c.probe.boxes[0].response,0);if(!green){assert.equal(c.cleanupSent,true);assert.ok(c.cleanupEscapeAt>c.actionAt);}else assert.equal(c.cleanupEscapeAt,undefined);}
   if(action==='escape'){assert.equal(c.sent,true);assert.equal(c.probe.boxes[0].response,2);}
   if(action==='close'){assert.equal(c.sent,true);assert.equal(c.probe.boxes[0].response,0);}
   if(action==='abort'){assert.equal(c.cancelRequested,true);assert.equal(runs[0].status,'Остановлено');assert.ok(events.some(e=>e.type==='cancelled'&&JSON.parse(e.detail).code==='CANCELLED'));}
   else if(action==='timeout'){assert.equal(runs[0].status,'Ошибка');assert.ok(events.some(e=>e.type==='failed'&&JSON.parse(e.detail).code==='APPROVAL_TIMEOUT'));assert.ok(c.probe.boxes[0].atReturn-c.probe.boxes[0].at>=29000);}
   else assert.equal(runs[0].status,'Отклонено');
  }
 }
 return {verdict:green?'PASS_GREEN_NATIVE_SYNTHETIC':'PASS_RED_COLLISION_REPRODUCED',physicalKeyboard:'NOT_RUN',negative,allow,archive:r.archiveAfter,runIds:r.cases.map(c=>({case:c.id,runId:c.runs[0].id}))};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){const input=path.resolve(process.argv[2]),bytes=await fs.readFile(input);const out={input,sha256:hash(bytes),...await verify(JSON.parse(bytes))};await fs.writeFile(path.join(path.dirname(input),'offline-verification.json'),JSON.stringify(out,null,2));console.log(JSON.stringify(out,null,2));}
