// Nonhuman packaged proof: real native dialogs, process-local synthetic NSEvents.
import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';import {DatabaseSync} from 'node:sqlite';
import {launchNative,wait,delay} from './b038-native-focus-launch.mjs';
const require=createRequire(import.meta.url),asar=require('@electron/asar'),repo=path.resolve(import.meta.dirname,'..');
const bundle=await fs.realpath(process.argv[2]),mode=process.argv[3];assert.ok(['red','green'].includes(mode));
const root=await fs.mkdtemp('/Users/apetrenko/.hermes/cache/scratch/b038-safe-cancel-');
const evidence=await fs.mkdtemp(path.join(repo,'dist/b038-safe-cancel/'+mode+'-'));console.log('EVIDENCE',evidence);
const hash=b=>createHash('sha256').update(b).digest('hex'),fileHash=async p=>hash(await fs.readFile(p));
const archive=path.join(bundle,'Contents/Resources/app.asar'),addon=path.join(root,'native.node'),staged=path.join(root,'runtime');
execFileSync('codesign',['--verify','--deep','--strict',bundle]);asar.extractAll(archive,staged);
const probe=await fs.readFile(path.join(repo,'tests/b038-native-focus-probe.mm'),'utf8');
// Add only a test-local explicit NSButton action. Return/Escape use original sendKey.
const extended=probe.replace('NAPI_MODULE_INIT(){',`static napi_value allowOnce(napi_env env,napi_callback_info info){@autoreleasepool{
 NSWindow *w=NSApp.keyWindow;NSMutableArray *views=[NSMutableArray arrayWithObject:w.contentView];BOOL clicked=NO;
 while(views.count){NSView *v=views.lastObject;[views removeLastObject];[views addObjectsFromArray:v.subviews];if([v isKindOfClass:NSButton.class]&&[(NSButton*)v tag]==1){[(NSButton*)v performClick:nil];clicked=YES;break;}}
 napi_value out;napi_get_boolean(env,clicked,&out);return out;
}}
static napi_value closeSheet(napi_env env,napi_callback_info info){@autoreleasepool{
 NSWindow *w=NSApp.keyWindow;BOOL closed=w.sheetParent!=nil;if(closed)[NSApp endSheet:w returnCode:NSModalResponseCancel];napi_value out;napi_get_boolean(env,closed,&out);return out;
}}
NAPI_MODULE_INIT(){napi_value z;napi_create_function(env,"closeSheet",NAPI_AUTO_LENGTH,closeSheet,NULL,&z);napi_set_named_property(env,exports,"closeSheet",z);napi_value a;napi_create_function(env,"allowOnce",NAPI_AUTO_LENGTH,allowOnce,NULL,&a);napi_set_named_property(env,exports,"allowOnce",a);`);
await fs.writeFile(path.join(evidence,'native-probe.mm'),extended);
execFileSync('xcrun',['clang++','-std=c++17','-bundle','-undefined','dynamic_lookup','-fobjc-arc','-I/opt/homebrew/include/node','-framework','Cocoa',path.join(evidence,'native-probe.mm'),'-o',addon]);
await fs.copyFile(addon,path.join(evidence,'native.node'));
const {Store}=require(path.join(staged,'desktop/store.cjs'));
const report={mode,bundle,root,evidence,synthetic:true,physicalInput:false,noLiveModel:true,archiveBefore:await fileHash(archive),executableSha256:await fileHash(path.join(bundle,'Contents/MacOS/VardoAI')),os:execFileSync('sw_vers',[],{encoding:'utf8'}),cases:[],runtime:{}};
report.harnessHashes={};for(const f of ['b038-safe-cancel-native.mjs','b038-native-focus-launch.mjs','b038-native-focus-probe.mm']){const bytes=await fs.readFile(path.join(repo,'tests',f));report.harnessHashes[f]=hash(bytes);await fs.writeFile(path.join(evidence,f),bytes);}
for(const f of ['desktop/main.cjs','core/queue.mjs','core/policy.cjs','desktop/run-queue.mjs'])report.runtime[f]=hash(await fs.readFile(path.join(staged,f)));
function bootstrap(project){return `(()=>{
 const require=process.getBuiltinModule('node:module').createRequire(${JSON.stringify(path.join(bundle,'Contents/Resources/app.asar/package.json'))});
 const {app,dialog,BrowserWindow}=require('electron');if(app.isReady())throw Error('late');
 const p=globalThis.__proof={boxes:[],opens:[],helpers:[],fetch:[]};globalThis.__native=require(${JSON.stringify(addon)});
 p.snapshot=()=>({at:Date.now(),native:JSON.parse(globalThis.__native.snapshot()),windows:BrowserWindow.getAllWindows().map(w=>({id:w.id,url:w.webContents.getURL()}))});
 const original=dialog.showMessageBox.bind(dialog);dialog.showMessageBox=async(w,o)=>{
  const b={at:Date.now(),parent:w.id,message:o.message,buttons:o.buttons,defaultId:o.defaultId,cancelId:o.cancelId};p.boxes.push(b);
  const a=await original(w,o);b.atReturn=Date.now();b.response=a.response;return a;
 };
 const fs=process.getBuiltinModule('node:fs'),open=fs.openSync;fs.openSync=function(f,...args){if(String(f)===${JSON.stringify(path.join(project,'source.txt'))})p.opens.push({file:String(f),flags:args[0]});return open.call(this,f,...args)};
 const cp=process.getBuiltinModule('node:child_process'),spawn=cp.spawnSync;cp.spawnSync=function(f,args,o){if(String(f).endsWith('/files-helper'))p.helpers.push(JSON.parse(o.input));return spawn.call(this,f,args,o)};
 process.getBuiltinModule('node:module').syncBuiltinESMExports();
 globalThis.fetch=async(url,o)=>{p.fetch.push({at:Date.now(),url:String(url),method:o?.method??'GET',body:o?.body});
  if((o?.method??'GET')==='GET'&&String(url).endsWith('/models'))return new Response(JSON.stringify({data:[{id:'safe-cancel-fixture'}]}));
  throw Error('SYNTHETIC_STOP_AT_PROVIDER_BOUNDARY_NO_NETWORK');
 };return true;
})()`}
let app;
try{
 const cases=mode==='red'?['return','allow']:['return','escape','allow','close','abort','timeout'];
 for(const kind of ['main','panel'])for(const action of cases){
  const id=kind+'-'+action,caseRoot=path.join(root,id),profile=path.join(caseRoot,'profile'),project=path.join(caseRoot,'Synthetic');await fs.mkdir(profile,{recursive:true});await fs.mkdir(project);await fs.writeFile(path.join(project,'source.txt'),'SYNTHETIC_SAFE_CANCEL_SOURCE\n');
  const s=new Store(path.join(profile,'vardo.sqlite'));s.createProject(project);s.addSource(project,project,'source.txt');s.setConnection(project,'safe-cancel-fixture');s.addLocalConnection(project,{model:'safe-cancel-fixture',origin:'http://127.0.0.1:9'});s.createDialog(project);s.setPolicy(project,{project,tool:'files_read',scope:'resource',resource:path.join(project,'source.txt'),decision:'ask'});s.select(project);const policyBefore=s.policy(project);s.db.close();
  app=await launchNative({executablePath:path.join(bundle,'Contents/MacOS/VardoAI'),args:['--user-data-dir='+profile],entry:'desktop/main.cjs',expression:bootstrap(project)});
  await app.firstWindow();await wait(()=>app.windows().length>=2,'windows');const page=app.windows().find(p=>p.url().endsWith('#panel')===(kind==='panel'));await page.locator('#prompt').waitFor();await wait(()=>page.evaluate(()=>window.vardo.state().then(s=>s.folder)),'project');await page.evaluate(k=>window.vardo[k](),kind);await page.locator('#file').fill('source.txt');await page.locator('#prompt').fill('SYNTHETIC_SAFE_CANCEL_'+id);await page.locator('#prompt').focus();await page.keyboard.press('Meta+Enter');
  const c={id,action,kind,profile,project,policyBefore,versions:await app.evaluate(()=>process.versions)};report.cases.push(c);
  c.open=await wait(()=>app.evaluate(()=>{const s=globalThis.__proof.snapshot();return s.native.keyWindow.sheetParent?s:null}),'native open');
  assert.equal(c.open.native.keyWindow.class,'_NSAlertPanel');assert.equal(c.open.native.appActive,true);
  c.actionAt=Date.now();
  if(action==='return'){c.sent=await app.evaluate(()=>globalThis.__native.sendKey(36));await delay(650);c.afterKey=await app.evaluate(()=>globalThis.__proof.snapshot());c.returnDismissed=!c.afterKey.native.windows.some(w=>w.sheetParent&&w.visible);assert.equal(c.returnDismissed,mode==='green');if(mode==='red'){c.cleanupEscapeAt=Date.now();c.cleanupSent=await app.evaluate(()=>globalThis.__native.sendKey(53))}}
  if(action==='escape')c.sent=await app.evaluate(()=>globalThis.__native.sendKey(53));
  if(action==='allow'){
   c.sent=await app.evaluate(()=>globalThis.__native.allowOnce());
   // The existing pipeline asks again for its independent final freshness read.
   // One native approval must NOT become a durable or second-action grant.
   c.secondAsk=await wait(()=>app.evaluate(()=>globalThis.__proof.boxes.length===2&&globalThis.__proof.snapshot().native.keyWindow.sheetParent?globalThis.__proof.snapshot():null),'second independent read');
   c.secondAskEscapeAt=Date.now();c.secondAskEscapeSent=await app.evaluate(()=>globalThis.__native.sendKey(53));
  }
  if(action==='close')c.sent=await app.evaluate(()=>globalThis.__native.closeSheet());
  if(action==='abort'){await page.evaluate(()=>window.vardo.cancel());c.cancelRequested=true;}
  // timeout is the unchanged real 30s Core approval deadline; no synthetic clock.
  await wait(()=>app.evaluate(()=>!globalThis.__proof.snapshot().native.windows.some(w=>w.sheetParent&&w.visible)),'native closed',40000);
  const db=new DatabaseSync(path.join(profile,'vardo.sqlite'),{readOnly:true});db.exec('PRAGMA busy_timeout=5000');await wait(()=>{const r=db.prepare('select * from runs').all();return r.length===1&&!['В очереди','Выполняется','Ожидает подтверждения'].includes(r[0].status)?r:null},'terminal');c.runs=db.prepare('select * from runs').all();c.events=db.prepare('select * from events order by seq').all();db.close();
  await wait(()=>app.evaluate(()=>globalThis.__proof.boxes.every(b=>b.atReturn)),'native promise return',10000);
  c.probe=await app.evaluate(()=>{const {snapshot,...p}=globalThis.__proof;return p});assert.equal(c.probe.boxes.length,action==='allow'?2:1);const b=c.probe.boxes[0];assert.equal(b.message,'Прочитать файл для AI?');assert.equal(b.defaultId,0);assert.equal(b.cancelId,mode==='red'?0:2);assert.deepEqual(b.buttons,mode==='red'?['Отклонить','Разрешить один раз']:['Отклонить','Разрешить один раз','Отмена']);
  const owner=c.open.windows.find(w=>w.id===b.parent);assert.equal(owner.url.endsWith('#panel'),kind==='panel');
  if(action==='allow'){assert.equal(b.response,1);assert.equal(c.probe.boxes[1].response,mode==='red'?0:2);assert.equal(c.events.filter(e=>e.type==='approved_once').length,1);assert.ok(c.probe.opens.length>0);assert.equal(c.probe.fetch.filter(f=>f.method==='POST').length,0);assert.ok(c.events.some(e=>e.type==='v1:Receipt'&&JSON.parse(e.detail).outcome==='succeeded'));}
  else{assert.equal(c.events.filter(e=>e.type==='approved_once').length,0);assert.equal(c.probe.opens.length,0);assert.equal(c.probe.helpers.length,0);assert.equal(c.probe.fetch.filter(f=>f.method==='POST').length,0);assert.notEqual(b.response,1);if(action==='return')assert.equal(b.response,0);if(action==='escape')assert.equal(b.response,2);}
  await app.close();app=null;
  const saved=path.join(evidence,id+'.sqlite');const independent=new DatabaseSync(path.join(profile,'vardo.sqlite'),{readOnly:true});independent.exec(`VACUUM INTO '${saved.replaceAll("'","''")}'`);independent.close();c.savedDatabase={path:saved,sha256:await fileHash(saved)};
  const readback=new Store(path.join(profile,'vardo.sqlite'));c.policyAfter=readback.policy(project);readback.db.close();assert.deepEqual(c.policyAfter,c.policyBefore);
  console.log('PASS',id,'response',b.response,'run',c.runs[0].id,'status',c.runs[0].status);await fs.writeFile(path.join(evidence,'report.json'),JSON.stringify(report,null,2));
 }
 report.archiveAfter=await fileHash(archive);assert.equal(report.archiveBefore,report.archiveAfter);report.verdict=mode==='red'?'RED_REPRODUCED_RETURN_COLLISION':'GREEN_NATIVE_SYNTHETIC_ONLY';
}catch(e){report.error=String(e.stack);throw e}finally{await app?.close();await fs.writeFile(path.join(evidence,'report.json'),JSON.stringify(report,null,2));console.log('REPORT',path.join(evidence,'report.json'))}
