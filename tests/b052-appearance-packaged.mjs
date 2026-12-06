// Usage: node tests/b052-appearance-packaged.mjs /absolute/VardoAI.app /absolute/fresh-evidence-dir
// Independent, synthetic packaged acceptance. No archive/source patching or macOS theme changes.
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {seedPanelFixture,appendPanelWaiting,sha} from './b038-panel-fixture.mjs';
import {launchPanelObserved,until,refreshFixture} from './b038-panel-observer.mjs';
assert.equal(process.argv.length,4,'Supply explicit app and fresh evidence directory');
assert.ok(process.argv.slice(2).every(path.isAbsolute),'Use absolute paths');
const bundle=await fs.realpath(process.argv[2]),evidence=path.resolve(process.argv[3]);
await fs.mkdir(evidence,{recursive:true});assert.deepEqual(await fs.readdir(evidence),[],'Evidence must be fresh');
const root=await fs.mkdtemp('/Users/apetrenko/.hermes/cache/scratch/b052-appearance-');
const report={schema:'B052-appearance-packaged-v1',bundle,evidence,root,checks:[],requests:[],snapshots:{},themes:{},synthetic:['Exact archived Core fixture/checkpoint arrival, not live inference','Playwright keyboard input, not physical keyboard','Electron nativeTheme override applies ONLY to this test process; restored to original system source before close','No macOS settings commands; no renderer media emulation','Initial panel presentation uses BrowserWindow.show/focus only; no refocus between arrival and character insertion'],notRun:['Physical tray/shortcut','Live inference','Real native decision']};
const save=(n,v)=>fs.writeFile(path.join(evidence,n),JSON.stringify(v,null,2));
const hash=async p=>sha(await fs.readFile(p));
const identity=async()=>Object.fromEntries(await Promise.all(['Contents/Resources/app.asar','Contents/MacOS/VardoAI','Contents/Info.plist'].map(async p=>[p,await hash(path.join(bundle,p))])));
let app,main,panel,server,fixture,originalTheme;
const check=async(name,fn)=>{try{const facts=await fn();report.checks.push({name,status:'PASS',facts:facts??null})}catch(e){report.checks.push({name,status:'FAIL',error:e.stack})}};
const state=()=>main.evaluate(()=>window.vardo.state());
const composer=()=>panel.evaluate(()=>{const e=document.getElementById('prompt');return {value:e.value,start:e.selectionStart,end:e.selectionEnd,active:document.activeElement?.id,focus:document.hasFocus()}});
function core(){const db=new DatabaseSync(path.join(fixture.profile,'vardo.sqlite'),{readOnly:true});db.exec('pragma busy_timeout=5000');try{return Object.fromEntries(['runs','events','background_approvals','schedule_occurrences','run_dialog_bindings','tool_policies'].map(t=>[t,JSON.parse(JSON.stringify(db.prepare('select * from '+t+' order by rowid').all()))]))}finally{db.close()}}
async function shot(page,name){await page.screenshot({path:path.join(evidence,name+'.png'),animations:'disabled'});await fs.writeFile(path.join(evidence,name+'.aria.yml'),await page.locator('body').ariaSnapshot());report.snapshots[name]=await page.evaluate(()=>({viewport:{width:innerWidth,height:innerHeight},mediaDark:matchMedia('(prefers-color-scheme: dark)').matches,active:document.activeElement?.id,focus:document.hasFocus()}))}
async function geometry(){return panel.evaluate(()=>{const box=id=>{const e=document.getElementById(id),r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,right:r.right,visible:!!e.getClientRects().length,hit:r.width>0&&r.height>0&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}};return {viewport:{width:innerWidth,height:innerHeight},task:box('activeTask'),composer:box('composer'),button:box('openTask'),prompt:box('prompt'),card:box('mainCard')}})}
function assertPanel(g,pending=true){assert.deepEqual(g.viewport,{width:540,height:618});for(const [name,b]of Object.entries(g)){if(name==='viewport'||(!pending&&['task','button'].includes(name)))continue;assert.ok(b.visible&&b.x>=0&&b.y>=0&&b.right<=540&&b.bottom<=618,`${name} entirely inside viewport: ${JSON.stringify(b)}`)}if(pending){assert.ok(g.task.bottom<=g.composer.y,'Pending B must be above composer A');assert.ok(g.button.hit,'Button must be unobscured, without scrolling')}assert.ok(g.prompt.hit,'Prompt must remain unobscured')}
// Computed foreground against composited actual ancestor backgrounds (no token-only checks).
async function contrast(page,selectors){return page.evaluate(selectors=>{const rgba=s=>{const v=s.match(/[\d.]+/g)?.map(Number);if(!v||v.length<3)throw Error('Unsupported color '+s);return [...v.slice(0,3),v[3]??1]};const blend=(a,b)=>a.slice(0,3).map((x,i)=>x*a[3]+b[i]*(1-a[3]));const bg=e=>{let b=[255,255,255];const chain=[];for(let p=e;p;p=p.parentElement)chain.unshift(p);for(const p of chain)b=blend(rgba(getComputedStyle(p).backgroundColor),b);return b};const lum=c=>c.map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);return selectors.map(selector=>{const e=document.querySelector(selector);if(!e||!e.getClientRects().length)throw Error('Not visible '+selector);const style=getComputedStyle(e),background=bg(e),foreground=blend(rgba(style.color),background),a=lum(foreground),b=lum(background);return {selector,foreground,background,backgroundLuminance:b,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),colorScheme:getComputedStyle(document.documentElement).colorScheme}})},selectors)}
try{
 execFileSync('codesign',['--verify','--deep','--strict',bundle]);report.packageBefore=await identity();
 for(const name of ['b052-appearance-packaged.mjs','b038-panel-fixture.mjs','b038-panel-observer.mjs'])await fs.copyFile(path.join(import.meta.dirname,name),path.join(evidence,name));
 server=http.createServer(async(req,res)=>{report.requests.push({method:req.method,url:req.url});res.setHeader('content-type','application/json');res.statusCode=req.method==='POST'?500:200;res.end(JSON.stringify(req.method==='POST'?{error:'No dispatch allowed'}:{data:[{id:'panel-fixture'}]}))});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 fixture=await seedPanelFixture(bundle,root,`http://127.0.0.1:${server.address().port}`);
 app=await launchPanelObserved(bundle,fixture.profile,[path.join(fixture.P,'source.txt'),path.join(fixture.Q,'source.txt')]);main=app.windows().find(p=>!p.url().endsWith('#panel'));panel=app.windows().find(p=>p.url().endsWith('#panel'));
 await main.locator('#projects').waitFor({state:'attached'});await until(async()=>(await state()).folder===fixture.P,'initial project');await main.context().tracing.start({screenshots:true,snapshots:true});
 // Playwright defaults to forced light. null explicitly DISABLES its media emulation.
 for(const page of [main,panel])await page.emulateMedia({colorScheme:null});
 originalTheme=await app.evaluate(({nativeTheme})=>({source:nativeTheme.themeSource,dark:nativeTheme.shouldUseDarkColors}));report.nativeDefault=originalTheme;
 await check('host defaults to system and both renderers inherit native media',async()=>{assert.equal(originalTheme.source,'system');for(const page of [main,panel])assert.equal(await page.evaluate(()=>matchMedia('(prefers-color-scheme: dark)').matches),originalTheme.dark);return originalTheme});
 // Public no-grant cancellation only for setup; clear seeded P checkpoint before new B arrives.
 await main.evaluate(id=>window.vardo.cancel(id),fixture.B.runId);await until(()=>core().background_approvals.find(r=>r.id===fixture.B.id)?.state==='cancelled','cancel seed');
 await app.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('#panel'));w.setContentSize(540,618);w.show();w.focus()});
 await until(async()=>await panel.locator('#openTask').textContent()!=='Посмотреть запрос','no pending after cancellation');
 await panel.locator('#file').fill('source.txt');
 const draft='Поручение A — café 漢字\nПродолжить здесь: ABCDEFGHIJKLM';
 await panel.locator('#prompt').fill(draft);await panel.keyboard.press('Meta+ArrowRight');for(let i=0;i<7;i++)await panel.keyboard.press('ArrowLeft');
 report.beforeArrival=await composer();assert.equal(report.beforeArrival.start,draft.length-7);assert.equal(report.beforeArrival.focus,true);
 await until(async()=>(await state()).draft?.prompt===draft,'host draft A acknowledged');
 await shot(panel,'00-no-pending');await check('no-pending composer remains visible at 540x618',async()=>{const g=await geometry();assertPanel(g,false);return g});
 fixture.arrivedB=await appendPanelWaiting(fixture,'Новое поручение B — проверить источник');
 const coreBefore=core();report.coreBefore=coreBefore;const probeBefore=await app.evaluate(()=>globalThis.__panelProbe);report.probeBefore=probeBefore;
 await refreshFixture(app,()=>true);await until(async()=>await panel.locator('#activeTask').getAttribute('data-run-id')===fixture.arrivedB.runId,'new B appears');
 await shot(panel,'01-arrived-while-typing');report.afterArrival=await composer();
 await check('new B appears above A with action inside viewport, no scroll or refocus',async()=>{const g=await geometry();report.arrivalGeometry=g;assertPanel(g);assert.deepEqual(report.afterArrival,report.beforeArrival);return g});
 await check('continued character inserts at non-end caret without refocus',async()=>{const c=report.beforeArrival,expected=draft.slice(0,c.start)+'Z'+draft.slice(c.start);await panel.keyboard.type('Z');await until(async()=>(await state()).draft?.prompt===expected,'continued input acknowledged');report.afterTyping=await composer();assert.deepEqual(report.afterTyping,{value:expected,start:c.start+1,end:c.end+1,active:'prompt',focus:true});return report.afterTyping});
 for(const theme of ['dark','light']){
  // Test-process nativeTheme only; renderer media inherits, macOS settings untouched.
  await app.evaluate(({nativeTheme},theme)=>{nativeTheme.themeSource=theme},theme);
  for(const page of [main,panel])await until(()=>page.evaluate(theme=>matchMedia('(prefers-color-scheme: dark)').matches===(theme==='dark'),theme),'inherited '+theme+' media');
  const t=report.themes[theme]={label:'TEST APP ONLY nativeTheme.themeSource='+theme,native:await app.evaluate(({nativeTheme})=>({source:nativeTheme.themeSource,dark:nativeTheme.shouldUseDarkColors}))};
  await shot(panel,theme+'-panel');t.panelGeometry=await geometry();t.panel=await contrast(panel,['#mainCard','#taskStatus','#taskPrompt','#taskReason','#openTask','#prompt','#send','#connectionSummary']);
  await check(theme+' compact pending above composer and inside viewport',()=>assertPanel(t.panelGeometry));
  await panel.locator('#openTask').click();await main.locator('#taskInspector').waitFor({state:'visible'});await until(async()=>(await state()).backgroundOpen?.runId===fixture.arrivedB.runId,'exact B Inspector');
  await shot(main,theme+'-main-inspector');await main.locator('#requestView').screenshot({path:path.join(evidence,theme+'-main-card.png'),animations:'disabled'});await main.locator('#taskInspector').screenshot({path:path.join(evidence,theme+'-inspector.png'),animations:'disabled'});
  t.main=await contrast(main,['#mainCard','#requestView','#requestStatus','#requestReason','#requestDecision','#taskInspector','#inspectorTitle','#inspectorStatus','#inspectorReason','#inspectorRunId','#inspectorCheckpoint','.inspector-note','#returnToDraft']);
  await check(theme+' actual main card, Inspector and panel palette + text contrast >=4.5:1',()=>{for(const r of [...t.panel,...t.main]){assert.ok(r.ratio>=4.5,`${theme} ${r.selector} contrast ${r.ratio}`);if(['#mainCard','#taskInspector','#requestView'].includes(r.selector))assert.ok(theme==='light'?r.backgroundLuminance>.75:r.backgroundLuminance<.15,`${theme} ${r.selector} actual background luminance ${r.backgroundLuminance}`)}return {minimum:Math.min(...[...t.panel,...t.main].map(r=>r.ratio))}});
  await main.locator('#returnToDraft').click();await until(async()=>(await composer()).focus,'returned panel');
 }
 await check('navigation/theme changes leave Core and protected resources untouched',async()=>{report.coreAfter=core();assert.deepEqual(report.coreAfter,coreBefore);report.probeAfter=await app.evaluate(()=>globalThis.__panelProbe);for(const key of ['native','opens','helpers'])assert.equal(report.probeAfter[key].length,probeBefore[key].length,key);assert.equal(report.probeAfter.fetch.filter(x=>x.method==='POST').length,0);assert.equal(report.requests.filter(x=>x.method==='POST').length,0);return {unchangedCore:true,noPosts:true}});
}catch(e){report.fatal=e.stack;if(main)await shot(main,'failure-main').catch(()=>{});if(panel)await shot(panel,'failure-panel').catch(()=>{})}
finally{
 if(app){if(originalTheme){await app.evaluate(({nativeTheme},source)=>{nativeTheme.themeSource=source},originalTheme.source);report.nativeRestored=await app.evaluate(({nativeTheme})=>({source:nativeTheme.themeSource,dark:nativeTheme.shouldUseDarkColors}));await check('test-only nativeTheme override restored',()=>assert.deepEqual(report.nativeRestored,originalTheme))}await main?.context().tracing.stop({path:path.join(evidence,'trace.zip')}).catch(()=>{});await app.close().catch(e=>{report.closeError=e.stack})}
 if(server){server.closeAllConnections();await new Promise(r=>server.close(r))}
 report.packageAfter=await identity();await check('supplied signed package unchanged',()=>assert.deepEqual(report.packageAfter,report.packageBefore));
 if(fixture){const d=new DatabaseSync(path.join(fixture.profile,'vardo.sqlite'),{readOnly:true});try{d.exec(`VACUUM INTO '${path.join(evidence,'frozen.sqlite').replaceAll("'","''")}'`)}finally{d.close()}}
 report.verdict=report.fatal||report.closeError||report.checks.some(c=>c.status==='FAIL')?'FAIL':'PASS_BOUNDED_SYNTHETIC';await save('report.json',report);console.log(JSON.stringify({verdict:report.verdict,evidence,checks:report.checks,fatal:report.fatal},null,2));if(report.verdict==='FAIL')process.exitCode=1;
}
