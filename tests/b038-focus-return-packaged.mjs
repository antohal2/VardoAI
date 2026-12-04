// Real packaged native sheet; NSEvent Return is process-local SYNTHETIC, not physical.
import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';import {DatabaseSync} from 'node:sqlite';
import {launchNative,wait,delay} from './b038-native-focus-launch.mjs';
const require=createRequire(import.meta.url),asar=require('@electron/asar'),repo=path.resolve(import.meta.dirname,'..');
const bundle=await fs.realpath(process.argv[2]),mode=process.argv[3];assert.ok(['red','green'].includes(mode));
const root=await fs.mkdtemp('/Users/apetrenko/.hermes/cache/scratch/b038-focus-return-'),evidence=await fs.mkdtemp(path.join(repo,'dist/b038-focus-return/'+mode+'-'));
console.log('EVIDENCE',evidence);
const hash=b=>createHash('sha256').update(b).digest('hex'),fileHash=async p=>hash(await fs.readFile(p));
const archive=path.join(bundle,'Contents/Resources/app.asar'),addon=path.join(root,'native.node'),staged=path.join(root,'runtime');
execFileSync('codesign',['--verify','--deep','--strict',bundle]);asar.extractAll(archive,staged);
execFileSync('xcrun',['clang++','-std=c++17','-bundle','-undefined','dynamic_lookup','-fobjc-arc','-I/opt/homebrew/include/node','-framework','Cocoa',path.join(repo,'tests/b038-native-focus-probe.mm'),'-o',addon]);
const {Store}=require(path.join(staged,'desktop/store.cjs'));
const report={mode,bundle,root,evidence,synthetic:true,physicalInput:false,nativeInput:'process-local AppKit NSEvent Return delivered to existing NSApp.keyWindow',typing:'Chromium keyboard.type; no click/focus/fill after completion',archiveBefore:await fileHash(archive),executableSha256:await fileHash(path.join(bundle,'Contents/MacOS/VardoAI')),cases:[],runtime:{}};
for(const f of ['desktop/main.cjs','desktop/ui.js','desktop/preload.cjs','core/policy.cjs',...(mode==='green'?['desktop/composer-return.cjs']:[])])report.runtime[f]=hash(asar.extractFile(archive,f));
report.harnessHashes={};for(const f of ['b038-focus-return-packaged.mjs','b038-native-focus-launch.mjs','b038-native-focus-probe.mm']){const bytes=await fs.readFile(path.join(repo,'tests',f));report.harnessHashes[f]=hash(bytes);await fs.writeFile(path.join(evidence,f),bytes)}await fs.copyFile(addon,path.join(evidence,'native.node'));report.nativeAddonSha256=await fileHash(addon);
function bootstrap(project,hold){return `(()=>{
 const require=process.getBuiltinModule('node:module').createRequire(${JSON.stringify(path.join(bundle,'Contents/Resources/app.asar/package.json'))});
 const {app,dialog,BrowserWindow,ipcMain}=require('electron');if(app.isReady())throw Error('late');
 const p=globalThis.__proof={boxes:[],opens:[],helpers:[],fetch:[],events:[],ipc:[]};globalThis.__native=require(${JSON.stringify(addon)});
 p.snapshot=()=>({at:Date.now(),native:JSON.parse(globalThis.__native.snapshot()),windows:BrowserWindow.getAllWindows().map(w=>({id:w.id,nativeNumber:Number(w.getMediaSourceId().split(':')[1]),url:w.webContents.getURL(),visible:w.isVisible(),focused:w.isFocused()}))});
 for(const event of ['browser-window-focus','browser-window-blur'])app.on(event,(_,w)=>p.events.push({event,id:w.id,at:Date.now(),native:p.snapshot().native}));
 const handle=ipcMain.handle.bind(ipcMain);ipcMain.handle=(channel,fn)=>handle(channel,async(...args)=>{const a={channel,at:Date.now()};if(channel.includes('ComposerReturn')||channel==='v:send')p.ipc.push(a);try{const result=await fn(...args);a.result=result;a.returnAt=Date.now();return result}catch(e){a.error=String(e);throw e}});
 const original=dialog.showMessageBox.bind(dialog);
 dialog.showMessageBox=async(w,o)=>{const b={at:Date.now(),parent:w.id,message:o.message,buttons:o.buttons,defaultId:o.defaultId,cancelId:o.cancelId};p.boxes.push(b);const a=await original(w,o);b.atReturn=Date.now();b.response=a.response;if(p.boxes.indexOf(b)===0&&${JSON.stringify(hold)})await new Promise(r=>globalThis.__releaseAnswer=r);return a};
 const fs=process.getBuiltinModule('node:fs'),open=fs.openSync;fs.openSync=function(f,...args){if(String(f)===${JSON.stringify(path.join(project,'source.txt'))})p.opens.push({file:String(f),flags:args[0]});return open.call(this,f,...args)};
 const cp=process.getBuiltinModule('node:child_process'),spawn=cp.spawnSync;cp.spawnSync=function(f,args,o){if(String(f).endsWith('/files-helper')||String(f).endsWith('/documents-helper'))p.helpers.push({file:f,input:o.input});return spawn.call(this,f,args,o)};
 process.getBuiltinModule('node:module').syncBuiltinESMExports();globalThis.fetch=async(url,o)=>{p.fetch.push({at:Date.now(),url:String(url),method:o?.method??'GET'});if((o?.method??'GET')==='GET'&&String(url).endsWith('/models'))return new Response(JSON.stringify({data:[{id:'focus-fixture'}]}));throw Error('SYNTHETIC_STOP_NO_NETWORK')};return true;
})()`}
const dom=()=>({at:Date.now(),active:{tag:document.activeElement?.tagName,id:document.activeElement?.id},hasFocus:document.hasFocus(),hidden:document.hidden,prompt:document.getElementById('prompt').value,sendDisabled:document.getElementById('send').disabled,trace:window.__focusTrace});
let app;
try{
 for(const kind of ['main','panel'])for(const action of (mode==='red'?['same']:['same','control','settings','project','dialog','window','app','second-prompt'])){
 const id=kind+'-'+action,caseRoot=path.join(root,id),profile=path.join(caseRoot,'profile'),project=path.join(caseRoot,'Synthetic'),other=path.join(caseRoot,'Other');await fs.mkdir(profile,{recursive:true});await fs.mkdir(project);await fs.mkdir(other);await fs.writeFile(path.join(project,'source.txt'),'SYNTHETIC_FOCUS_SOURCE\n');
 const s=new Store(path.join(profile,'vardo.sqlite'));s.createProject(project);s.addSource(project,project,'source.txt');s.setConnection(project,'focus-fixture');s.addLocalConnection(project,{model:'focus-fixture',origin:'http://127.0.0.1:9'});s.createDialog(project);s.setPolicy(project,{project,tool:'files_read',scope:'resource',resource:path.join(project,'source.txt'),decision:'ask'});s.createProject(other);s.select(project);const before=s.policy(project);s.db.close();
 app=await launchNative({executablePath:path.join(bundle,'Contents/MacOS/VardoAI'),args:['--user-data-dir='+profile],entry:'desktop/main.cjs',expression:bootstrap(project,action!=='same')});
 await app.firstWindow();await wait(()=>app.windows().length>=2,'windows');const page=app.windows().find(p=>p.url().endsWith('#panel')===(kind==='panel'));await page.locator('#prompt').waitFor();await wait(()=>page.evaluate(()=>window.vardo.state().then(s=>s.folder)),'project');await page.evaluate(k=>window.vardo[k](),kind);await page.locator('#file').fill('source.txt');await page.locator('#prompt').fill('SYNTHETIC_FOCUS_'+id);await wait(()=>page.locator('#send').isEnabled(),'send enabled');
 await page.evaluate(()=>{window.__focusTrace=[];for(const type of ['focusin','focusout','pointerdown','keydown','input'])document.addEventListener(type,e=>window.__focusTrace.push({at:Date.now(),type,id:e.target.id,active:document.activeElement?.id,tag:document.activeElement?.tagName}),true);new MutationObserver(()=>{if(!window.__focusTrace.some(e=>e.type==='terminal-card')&&(document.querySelector('[data-outcome="denied"]')||document.getElementById('taskStatus').textContent.includes('не разрешено')))window.__focusTrace.push({at:Date.now(),type:'terminal-card'})}).observe(document.body,{subtree:true,childList:true,characterData:true})});
 const c={id,action,kind,profile,project,other,policyBefore:before,initial:await page.evaluate(()=>window.vardo.state())};report.cases.push(c);c.beforeClick=await page.evaluate(dom);await page.locator('#send').click();
 c.open=await wait(()=>app.evaluate(()=>{const s=globalThis.__proof.snapshot();return s.native.keyWindow.sheetParent?s:null}),'native open');c.during=await page.evaluate(dom);assert.equal(c.open.native.keyWindow.class,'_NSAlertPanel');assert.equal(c.open.native.appActive,true);assert.ok(c.open.native.windows.some(w=>w.number===c.open.native.keyWindow.sheetParent&&w.visible));
 c.beforeReturn=await app.evaluate(()=>globalThis.__proof.snapshot());
 c.sent=await app.evaluate(()=>globalThis.__native.sendKey(36));
 await wait(()=>app.evaluate(()=>globalThis.__proof.boxes[0].atReturn),'first native answer',35000);
 // Negative cases hold only the native promise continuation AFTER actual Return.
 // This synthetic timing fault gives reproducible user-intent races at completion.
 if(action!=='same')c.syntheticTiming='hold first native callback after actual sheet dismissal, change context, then release';
 if(action==='project')await page.evaluate(p=>window.vardo.select(p),other);
 if(action==='dialog')await page.evaluate(p=>window.vardo.dialogCreate(p),project);
 if(action==='control')await page.evaluate(()=>document.getElementById('file').focus());
 if(action==='settings')await page.evaluate(()=>document.getElementById('openSettings').click());
 if(action==='window')await page.evaluate(k=>window.vardo[k](),kind==='main'?'panel':'main');
 if(action==='app')execFileSync('osascript',['-e','tell application "Finder" to activate']);
 if(action==='second-prompt'){
 await page.evaluate(p=>{window.__otherNative=window.vardo.localConnection(p,{model:'focus-fixture',origin:'http://127.0.0.1:9'}).catch(e=>({error:String(e)}))},project);
 c.secondOpen=await wait(()=>app.evaluate(()=>globalThis.__proof.boxes.length===2&&globalThis.__proof.snapshot().native.keyWindow.sheetParent?globalThis.__proof.snapshot():null),'second native prompt');
 }
 c.afterContextChange=await page.evaluate(dom);c.contextNative=await app.evaluate(()=>globalThis.__proof.snapshot());
 if(action!=='same')await app.evaluate(()=>{globalThis.__releaseAnswer();return true});
 const db=new DatabaseSync(path.join(profile,'vardo.sqlite'),{readOnly:true});db.exec('PRAGMA busy_timeout=5000');await wait(()=>{const r=db.prepare('select * from runs').all();return r.length===1&&r[0].status==='Отклонено'},'denied terminal',35000);
 if(!['project','dialog'].includes(action))await wait(()=>page.evaluate(()=>document.querySelector('[data-outcome="denied"]')||document.getElementById('taskStatus').textContent.includes('не разрешено')),'terminal renderer');await delay(250);
 c.settled=await page.evaluate(dom);c.settledNative=await app.evaluate(()=>globalThis.__proof.snapshot());c.stateBeforeTyping=await page.evaluate(()=>window.vardo.state());c.marker='FOCUSMARKER_'+id.replaceAll('-','_');
 // No click, locator.fill, locator.focus, page.bringToFront, app/window focus here.
 await page.keyboard.type(c.marker);await delay(350);c.afterTyping=await page.evaluate(dom);c.stateAfterTyping=await page.evaluate(()=>window.vardo.state());c.independentState=await app.windows().find(p=>p!==page).evaluate(()=>window.vardo.state());
 if(action==='second-prompt'){c.cleanupEscape=await app.evaluate(()=>globalThis.__native.sendKey(53));await wait(()=>app.evaluate(()=>globalThis.__proof.boxes[1].atReturn),'second denied');}
 c.probe=await app.evaluate(()=>{const {snapshot,...p}=globalThis.__proof;return p});c.runs=db.prepare('select * from runs').all();c.events=db.prepare('select * from events order by seq').all();db.close();
 assert.equal(c.probe.boxes[0].response,0);assert.equal(c.probe.opens.length,0);assert.equal(c.probe.helpers.length,0);assert.equal(c.probe.fetch.filter(f=>f.method==='POST').length,0);assert.equal(c.runs.length,1);assert.equal(c.runs[0].status,'Отклонено');assert.equal(c.events.filter(e=>e.type==='approved_once').length,0);
 const owner=c.open.windows.find(w=>w.id===c.probe.boxes[0].parent);assert.equal(owner.url.endsWith('#panel'),kind==='panel');assert.equal(owner.nativeNumber,c.open.native.keyWindow.sheetParent);
 if(action==='same') {if(mode==='green'){const card=c.settled.trace.find(e=>e.type==='terminal-card'),focus=c.settled.trace.find(e=>e.type==='focusin'&&e.id==='prompt');assert.ok(card&&focus);assert.ok(focus.at>=card.at);assert.equal(c.probe.ipc.filter(x=>x.channel==='v:claimComposerReturn'&&x.result===true).length,1)}assert.equal(c.settled.active.id==='prompt',mode==='green');assert.equal(c.afterTyping.prompt.includes(c.marker),mode==='green');assert.equal(c.stateAfterTyping.draft.prompt.includes(c.marker),mode==='green');assert.equal(c.independentState.draft.prompt.includes(c.marker),mode==='green');assert.equal(c.stateAfterTyping.folder,project);assert.equal(c.stateAfterTyping.dialogState.activeDialogId,c.initial.dialogState.activeDialogId);}
 else {assert.equal(c.afterTyping.prompt.includes(c.marker),false);if(action==='control')assert.equal(c.settled.active.id,'file');if(action==='settings')assert.equal(c.settled.active.id,'closeSettings');if(action==='app')assert.equal(c.settledNative.native.appActive,false);if(action==='second-prompt')assert.ok(c.settledNative.native.keyWindow.sheetParent);assert.ok(!c.probe.ipc.some(x=>x.channel==='v:claimComposerReturn'&&x.result===true));}
 await app.close();app=null;const independent=new DatabaseSync(path.join(profile,'vardo.sqlite'),{readOnly:true});const saved=path.join(evidence,id+'.sqlite');independent.exec(`VACUUM INTO '${saved.replaceAll("'","''")}'`);independent.close();c.savedDatabase={path:saved,sha256:await fileHash(saved)};
 const check=new Store(path.join(profile,'vardo.sqlite'));c.policyAfter=check.policy(project);check.db.close();assert.deepEqual(c.policyAfter,c.policyBefore);console.log('PASS',id,c.settled.active,c.afterTyping.prompt);await fs.writeFile(path.join(evidence,'report.json'),JSON.stringify(report,null,2));
 }
 report.archiveAfter=await fileHash(archive);assert.equal(report.archiveBefore,report.archiveAfter);report.verdict=mode==='red'?'RED_FOCUS_LOSS_REPRODUCED':'GREEN_PROCESS_LOCAL_SYNTHETIC';
}catch(e){report.error=String(e.stack);throw e}finally{await app?.close();await fs.writeFile(path.join(evidence,'report.json'),JSON.stringify(report,null,2));console.log('REPORT',path.join(evidence,'report.json'))}
