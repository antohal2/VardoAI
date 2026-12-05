// Provider-free, GUI-free harness tests. No Electron launch, native app, profile,
// browser, network service, Keychain call, package read or production code write.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {parseArgs,safePath,loopback,bootstrap,verifyArtifactRows,verifyDisclosedTask,assertJournalPreserved,noEffects} from './stage3-packaged-common.mjs';
import {HELP,completeResults,plannedChecks} from './stage3-packaged.mjs';

const args=['--lane','t01-quick','--app','/fixture/VardoAI.app','--out','/fixture/new-evidence'];
test('CLI requires explicit package/new evidence path; live cannot be accidental',()=>{
  assert.equal(parseArgs(args).lane,'t01-quick');
  for(const a of [[],['--lane','t02-live','--app','/x/a.app','--out','/x/new'],[...args,'--live-origin','http://127.0.0.1:1234'],[...args,'--unknown','v']])assert.throws(()=>parseArgs(a));
  const live=parseArgs(['--lane','t02-live','--app','/x/a.app','--out','/x/new','--allow-live','--live-origin','http://127.0.0.1:1234','--live-model','exact-model']);
  assert.equal(live['allow-live'],true);assert.match(HELP,/Parent|parent/);
});
test('protected owned roots are refused even through traversal normalization',()=>{
  for(const p of ['/x/ui09-stage3/b040-qa','/x/b040-qa/file','/x/independent/upgrade-profile','/x/upgrade-profile','/x/a/../ui09-stage3'])assert.throws(()=>safePath(p));
  assert.equal(safePath('/x/new-evidence'),'/x/new-evidence');assert.throws(()=>safePath('relative'));
  assert.equal(safePath('/x/ui09-stage3/candidate-01/t02-live-01'),'/x/ui09-stage3/candidate-01/t02-live-01');
  assert.throws(()=>safePath('/x/ui09-stage3/candidate-01/independent/profile'));
});
test('real backend opt-in is strictly numeric loopback origin, never auth or path',()=>{
  assert.equal(loopback('http://127.0.0.1:1234'),'http://127.0.0.1:1234');
  for(const u of ['https://127.0.0.1:1234','http://localhost:1234','http://127.0.0.1:1234/','http://u:p@127.0.0.1:1234','http://127.0.0.1:1234/v1','http://example.test'])assert.throws(()=>loopback(u));
});
function probe() {
  const handlers=new Map(),calls=[];
  const E={app:{isReady:()=>false,getPath:()=>'/fixture/evidence/profile'},ipcMain:{handle:(k,fn)=>handlers.set(k,fn)},
    dialog:{},safeStorage:{encryptStringAsync:()=>{throw Error('Real secret backend must never run')}},shell:{},systemPreferences:{}};
  const modules={'node:module':{createRequire:()=>()=>E},'node:fs':{openSync:()=>5},'node:child_process':{spawn:()=>({pid:42}),spawnSync:()=>({status:0}),execFile:()=>{},execFileSync:()=>{}}};
  const sandbox={process:{pid:12345,getBuiltinModule:k=>modules[k]},URL,JSON,Error,Object,Date,globalThis:null,
    fetch:async()=>({status:200,clone(){return {text:async()=>'{"actual":"passthrough"}'}}})};sandbox.globalThis=sandbox;
  const source=bootstrap({archive:'/fixture/VardoAI.app/Contents/Resources/app.asar',profile:'/fixture/evidence/profile',root:'/fixture/evidence',origins:['http://127.0.0.1:1234'],protectedFiles:['/fixture/evidence/source.txt']});
  const script=new vm.Script(source);const installed=script.runInNewContext(sandbox);
  assert.equal(installed.installed,true);assert.equal(installed.ready,false);return {sandbox,E,handlers,calls,p:sandbox.__stage3,source};
}
test('pre-entry bootstrap compiles and installs before readiness; refuses late injection',()=>{
  const f=probe();assert.equal(f.p.pid,12345);
  const late={process:{getBuiltinModule:()=>({createRequire:()=>()=>({app:{isReady:()=>true}})})}};
  assert.throws(()=>vm.runInNewContext(f.source,late),/too late/);
});
test('native long review is disclosure first; a different identical request never inherits approval',async()=>{
  const {E,p}=probe();
  p.arm={kind:'task',need:['exact-id','digest'],allow:true};
  const first=await E.dialog.showMessageBox(null,{buttons:['Отклонить','Все параметры…','Отмена']});
  assert.equal(first.response,1);assert.equal(p.arm.reviewed,false);
  const unreviewed=await E.dialog.showMessageBox(null,{buttons:['Отклонить','Разрешить один раз','Отмена'],detail:'summary only'});
  assert.equal(unreviewed.response,0);
  p.arm={kind:'task',need:['exact-id','digest'],allow:true,reviewed:true};
  assert.equal((await E.dialog.showMessageBox(null,{buttons:['Отклонить','Разрешить один раз','Отмена']})).response,1);
  assert.equal(p.arm,null);
  assert.equal((await E.dialog.showMessageBox(null,{buttons:['Отклонить','Разрешить один раз','Отмена']})).response,0);
});
test('native connection and picker are exact armed synthetic fixtures, no arbitrary UI approval',async()=>{
  const {E,p}=probe();p.arm={kind:'connection',need:['model','http://127.0.0.1:1234'],reviewed:false};
  assert.equal((await E.dialog.showMessageBox(null,{detail:'model http://127.0.0.1:1234',buttons:['Отмена','Сохранить для новых диалогов']})).response,1);
  assert.equal((await E.dialog.showMessageBox(null,{buttons:['Отмена','Подключить Codex']})).response,0);
  p.picker='/fixture/evidence/SyntheticProject';assert.equal((await E.dialog.showOpenDialog({})).filePaths[0],p.picker??'/fixture/evidence/SyntheticProject');
  assert.equal((await E.dialog.showOpenDialog({})).canceled,true);
  p.picker='/personal/data';assert.equal((await E.dialog.showOpenDialog({})).canceled,true);
});
test('guards reject secret/OS/subscription and direct send while Task IPC remains real',async()=>{
  const {E,p,handlers}=probe();let dispatched=0;
  E.ipcMain.handle('v:taskStart',async()=>{dispatched++;return {runId:'actual-service-result'}});
  assert.equal((await handlers.get('v:taskStart')({},'project',{})).runId,'actual-service-result');assert.equal(dispatched,1);
  E.ipcMain.handle('v:send',async()=>{dispatched++});await assert.rejects(handlers.get('v:send')({},{}),/HARNESS_FORBIDDEN/);assert.equal(dispatched,1);
  E.ipcMain.handle('v:localConnection',async()=>{dispatched++});await assert.rejects(handlers.get('v:localConnection')({},'p','codex:subscription'),/HARNESS_FORBIDDEN/);
  assert.throws(()=>E.safeStorage.encryptStringAsync('not-a-real-secret'),/HARNESS_FORBIDDEN/);
  assert.throws(()=>E.app.setLoginItemSettings({openAtLogin:true}),/HARNESS_FORBIDDEN/);
  assert.throws(()=>E.shell.openExternal('https://example.test'),/HARNESS_FORBIDDEN/);assert.ok(p.blocked.length>=5);
});
test('fetch observer forwards real allowed response and blocks unopted origins without fabrication',async()=>{
  const {sandbox,p}=probe();const response=await sandbox.fetch('http://127.0.0.1:1234/v1/models');assert.equal(response.status,200);assert.equal(p.fetch[0].response,'{"actual":"passthrough"}');
  await assert.rejects(sandbox.fetch('http://127.0.0.1:5678/v1/chat/completions',{method:'POST',body:'{}'}),/NOT_OPTED_IN/);assert.equal(p.fetch[1].blocked,true);
  p.networkFault=true;await assert.rejects(sandbox.fetch('http://127.0.0.1:1234/v1/models'),/ECONNREFUSED/);
});
test('only visible exact synthetic project confirm-mode setup is permitted; widening remains blocked',async()=>{
  const {E,p,handlers}=probe();let dispatched=0;
  E.ipcMain.handle('v:setMode',async()=>{dispatched++;return true});
  p.arm={kind:'policy',need:['Режим: confirm']};
  assert.equal(await handlers.get('v:setMode')({},'/fixture/evidence/SyntheticProject','confirm'),true);
  assert.equal(dispatched,1);
  for(const args of [['/foreign','confirm'],['/fixture/evidence/SyntheticProject','autonomous'],['/fixture/evidence/SyntheticProject','rules']])await assert.rejects(handlers.get('v:setMode')({},...args),/HARNESS_FORBIDDEN/);
  assert.equal(dispatched,1);
  assert.equal((await E.dialog.showMessageBox({detail:'Режим: confirm',buttons:['Отмена','Сохранить правило']})).response,1);
  assert.equal((await E.dialog.showMessageBox({detail:'Режим: confirm',buttons:['Отмена','Сохранить правило']})).response,0);
});
test('disclosure verifier binds exact action, source and route before synthetic approval',()=>{
  const expected={runId:'run',projectId:'/synthetic',preview:{tool:'files_read',sources:[{sourceId:'s',path:'source.txt'}]},recipient:{origin:'http://127.0.0.1:1234',model:'exact'}};
  const text=o=>'files_read\n\n'+JSON.stringify(o,null,2)+'\nUntrusted trailing explanation';
  assert.deepEqual(verifyDisclosedTask(text(expected),expected),expected);
  for(const changed of [{...expected,runId:'foreign'},{...expected,preview:{...expected.preview,sources:[{sourceId:'other',path:'private.txt'}]}},{...expected,recipient:{...expected.recipient,model:'other'}}])assert.throws(()=>verifyDisclosedTask(text(changed),expected));
  assert.throws(()=>verifyDisclosedTask('unstructured summary only',expected));
});
test('artifact verifier rejects foreign Run, wrong hash, unmatched invocation and false success',()=>{
  const a={creatorRunId:'run',projectId:'/fixture/project',path:'/fixture/project/out.md',sha256:'sha'};
  const i={kind:'ToolInvocation',runId:'run',projectId:a.projectId,invocationId:'inv',sessionId:'session',tool:'files_create_markdown',args:{sha256:'sha',name:'out.md'}};
  const r={kind:'Receipt',runId:'run',projectId:a.projectId,invocationId:'inv',sessionId:'session',outcome:'succeeded',detail:{path:a.path,sha256:'sha'}};
  assert.equal(verifyArtifactRows(a,[i,r]),r);
  for(const wrong of [{...r,runId:'foreign'},{...r,outcome:'unknown'},{...r,detail:{...r.detail,sha256:'different'}},{...r,invocationId:'other'}])assert.throws(()=>verifyArtifactRows(a,[i,wrong]));
  assert.throws(()=>verifyArtifactRows(a,[r]));
});
test('restart journal comparison preserves original receipts while allowing explained append-only recovery',()=>{
  const event={run:'run',seq:1,type:'v1:Receipt',detail:'{"outcome":"succeeded"}'};
  const before={tables:{events:[event]}};
  assertJournalPreserved(before,{tables:{events:[{...event},{run:'run',seq:2,type:'background:waiting_approval',detail:'{}'}]}});
  assert.throws(()=>assertJournalPreserved(before,{tables:{events:[]}}));
  assert.throws(()=>assertJournalPreserved(before,{tables:{events:[{...event,detail:'{"outcome":"unknown"}'}]}}));
});
test('all lanes retain unexecuted criteria as NOT_RUN, never implicit PASS',()=>{
  for(const lane of ['t01-quick','t01-extended','t01-failures','t02-wait','t02-deny','t02-live','t11']){
    const planned=plannedChecks(lane);assert.equal(new Set(planned).size,planned.length);
    const rows=completeResults(lane,[{id:planned[0],status:'BLOCKED'}]);
    assert.equal(rows.length,planned.length);assert.equal(rows[0].status,'BLOCKED');
    assert.ok(rows.slice(1).every(r=>r.status==='NOT_RUN'));
  }
});
test('pre-entry bootstrap refuses an ordinary/non-isolated user profile before installing guards',()=>{
  const f=probe();
  const E={app:{isReady:()=>false,getPath:()=>'/ordinary/user/profile'}};
  const sandbox={process:{pid:12345,getBuiltinModule:()=>({createRequire:()=>()=>E})},JSON,Error};
  assert.throws(()=>vm.runInNewContext(f.source,sandbox),/Isolated --user-data-dir/);
});
test('zero-effect assertions distinguish blocked discovery from a real attempted POST',()=>{
  noEffects({opens:[],helpers:[],fetch:[{method:'GET',blocked:true}]});
  for(const obs of [{opens:[{}],helpers:[],fetch:[]},{opens:[],helpers:[{}],fetch:[]},{opens:[],helpers:[],fetch:[{method:'POST'}]}])assert.throws(()=>noEffects(obs));
});
