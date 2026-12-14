import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import path from 'node:path';
import {createPersonal} from '../desktop/personal.mjs';

function fixture(t,providers){
 const dir=mkdtempSync(path.join(process.env.TMPDIR,'personal-'));
 const db=new DatabaseSync(path.join(dir,'state.sqlite'));
 t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})});
 return {db,dir,p:createPersonal({db,userData:dir},providers)};
}
const lm={models:async()=>['synthetic-model'],complete:async({messages})=>`Reply: ${messages.at(-1).content}`};
const connect=p=>p.request({action:'connect',provider:'lm',model:'synthetic-model'});
const send=(p,c,text,dialogId=null,mode='chat')=>p.request({action:'send',connectionId:c,dialogId,text,mode});

test('personal history and defaults survive reopen without any project tables',async t=>{
 const {p,db,dir}=fixture(t,{lm});const c=await connect(p);const id=await send(p,c,'Synthetic hello');
 const reopened=createPersonal({db,userData:dir},{lm});
 assert.deepEqual(reopened.state(),{connections:[{id:c,model:'synthetic-model',provider:'lm',answered:true}],defaultId:c,busy:false,dialogs:[{id,title:'Synthetic hello',connectionId:c,messages:[{role:'user',content:'Synthetic hello'},{role:'assistant',content:'Reply: Synthetic hello'}]}]});
 await send(reopened,c,'Second',id);
 assert.equal(reopened.state().dialogs[0].messages.length,4);assert.equal(reopened.state().connections[0].answered,true);
 assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='projects'").get().n,0);
 const snapshot=p.state();snapshot.dialogs[0].messages[0].content='tamper';assert.equal(p.state().dialogs[0].messages[0].content,'Synthetic hello');
});

test('connection change cannot transfer history and defaults only affect new dialogs',async t=>{
 const {p}=fixture(t,{lm,codex:{models:async()=>['subscription'],complete:async()=> 'Cloud reply'}});
 const a=await connect(p),b=await p.request({action:'connect',provider:'codex',model:'subscription'}),id=await send(p,a,'Local only');
 await p.request({action:'default',connectionId:b});
 await assert.rejects(send(p,b,'Leak',id),{code:'PERSONAL_CONNECTION_MISMATCH'});
 assert.equal(p.state().dialogs[0].connectionId,a);assert.equal(p.state().dialogs[0].messages.length,2);
 const id2=await send(p,b,'Fresh cloud');assert.equal(p.state().dialogs.find(d=>d.id===id2).messages.length,2);
});

test('cancellation fences a late provider answer and overlapping sends',async t=>{
 let finish,entered;const started=new Promise(r=>entered=r);
 const {p}=fixture(t,{lm:{...lm,complete:()=>{entered();return new Promise(r=>finish=r)}}});
 const c=await connect(p),pending=send(p,c,'Cancel me');await started;
 assert.equal(p.state().busy,true);await assert.rejects(send(p,c,'Overlap'),{code:'PERSONAL_BUSY'});
 const active=p.state().active;
 await assert.rejects(p.request({action:'cancel',...active},{}),{code:'STALE_ATTEMPT'});
 await assert.rejects(p.request({action:'cancel',...active,attemptId:'old'}),{code:'STALE_ATTEMPT'});
 await assert.rejects(p.request({action:'cancel'}),{code:'INVALID_INPUT'});
 await p.request({action:'cancel',...active});finish('must not persist');await assert.rejects(pending,{code:'CANCELLED'});
 assert.equal(p.state().busy,false);assert.deepEqual(p.state().dialogs[0].messages,[{role:'user',content:'Cancel me'}]);
});

test('strict validation rejects hidden context, empty input, absent models and unknown connections',async t=>{
 const {p}=fixture(t,{lm});
 for(const input of [{action:'connect',provider:'lm',model:'missing'},{action:'models',provider:'api'},{action:'models',provider:'lm',projectId:'hidden'},{action:'send',connectionId:'no',dialogId:null,text:'',mode:'chat'},{action:'default',connectionId:'no'}])await assert.rejects(p.request(input));
 assert.deepEqual(p.state().connections,[]);assert.deepEqual(p.state().dialogs,[]);
});

test('stored failure categories survive reopen, never expose provider details or imply a reply',async t=>{
 for(const [provider,code,category] of [['lm','PROVIDER_TIMEOUT','timeout'],['lm','LOCAL_LM_MODEL_MISMATCH','model'],['codex','CODEX_EXIT','exit'],
 ['codex','CODEX_DNS','offline'],['codex','CODEX_CONTEXT_UNCONFIRMED','context'],
 ['codex','CODEX_EMPTY_ANSWER','empty'],['codex','CODEX_NO_ANSWER','incomplete'],
 ['codex','CODEX_STATE','invalid'],['codex','CODEX_ABORTED','interrupted'],['codex','SECRET_MARKER','unknown']]){
  let calls=0;
  const {p,db,dir}=fixture(t,{[provider]:{...lm,complete:async()=>{calls++;throw Object.assign(Error('PRIVATE_DETAIL'),{code})}}});
  const connectionId=await p.request({action:'connect',provider,model:'synthetic-model'});
  await assert.rejects(send(p,connectionId,'synthetic',null,'plan'));
  const state=createPersonal({db,userData:dir}).state();
  assert.equal(state.dialogs[0].recovery.category,category);assert.equal(state.dialogs[0].retryMode,'plan');
  assert.doesNotMatch(JSON.stringify(state),/SECRET_MARKER|PRIVATE_DETAIL/);
  assert.equal(state.connections[0].answered,false);assert.equal(calls,1);
 }
});

test('provider failures persist user attempt but not fabricated assistant success',async t=>{
 const {p}=fixture(t,{lm:{...lm,complete:async()=>{throw Object.assign(Error('offline'),{code:'PROVIDER_UNREACHABLE'})}}});
 const c=await connect(p);await assert.rejects(send(p,c,'Attempt'),{code:'PROVIDER_UNREACHABLE'});
 assert.equal(p.state().busy,false);assert.deepEqual(p.state().dialogs[0].messages,[{role:'user',content:'Attempt'}]);
});

test('plan mode supplies no tools and carries only the chosen dialog history',async t=>{
 const {p}=fixture(t,{lm:{...lm,complete:async({messages,mode})=>{
 assert.equal(mode,'plan');assert.deepEqual(messages,[{role:'user',content:'Make a synthetic plan'}]);return '1. Think. 2. Ask.';
 }}});const c=await connect(p);await send(p,c,'Make a synthetic plan',null,'plan');
 assert.equal(p.state().dialogs[0].messages[1].content,'1. Think. 2. Ask.');
});

test('request mutation during catalogue discovery cannot change persisted provider or model',async t=>{
 let finish,entered;const started=new Promise(r=>entered=r);
 const {p}=fixture(t,{lm:{...lm,models:()=>{entered();return new Promise(r=>finish=r)}}});
 const input={action:'connect',provider:'lm',model:'synthetic-model'},pending=p.request(input);await started;
 input.provider='codex';input.model='unapproved';finish(['synthetic-model']);
 const id=await pending;assert.deepEqual(p.state().connections,[{id,provider:'lm',model:'synthetic-model',answered:false}]);
});

test('closed SQLite profile restores history and interrupted attempts without replay',async t=>{
 const dir=mkdtempSync(path.join(process.env.TMPDIR,'personal-reopen-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 let db=new DatabaseSync(path.join(dir,'state.sqlite'));const p=createPersonal({db,userData:dir},{lm});const c=await connect(p),id=await send(p,c,'Persist on disk');
 db.prepare('INSERT INTO personal_messages(dialog_id,role,content) VALUES(?,?,?)').run(id,'user','orphan');
 db.prepare('INSERT INTO personal_attempts VALUES(?,?,?,?,NULL)').run('interrupted',id,'chat','running');db.close();
 db=new DatabaseSync(path.join(dir,'state.sqlite'));t.after(()=>db.close());const calls=[];const reopened=createPersonal({db,userData:dir},{lm:{...lm,complete:async({messages})=>{calls.push(messages);return 'ok'}}});
 assert.equal(reopened.state().dialogs[0].messages[1].content,'Reply: Persist on disk');assert.equal(reopened.state().defaultId,c);assert.equal(reopened.state().busy,false);
 assert.equal(db.prepare('SELECT status FROM personal_attempts WHERE id=?').get('interrupted').status,'interrupted');
 assert.equal(reopened.state().dialogs[0].messages.length,3);assert.equal(calls.length,0);
 await send(reopened,c,'new',id);assert.equal(calls.length,1);
 assert.deepEqual(calls[0].map(m=>m.content),['Persist on disk','Reply: Persist on disk','new']);
});

test('incompatible Codex and terminal-only login fail closed without connections',async t=>{
 const {p}=fixture(t);await assert.rejects(p.request({action:'connect',provider:'codex',model:'gpt-6.2-sol'}),{code:'CODEX_PERSONAL_UNSUPPORTED'});
 await assert.rejects(p.request({action:'login'}),{code:'CODEX_LOGIN_REQUIRES_TERMINAL'});
 assert.deepEqual(p.state().connections,[]);
});

for(const provider of ['lm','codex'])test(provider+': retain local transcript, never replay orphan requests or send oversized input',async t=>{
 const calls=[];
 const {p,db}=fixture(t,{[provider]:{...lm,complete:async({messages})=>{
  calls.push(messages);if(calls.length===2)throw Error();return calls.length===1?'😀'.repeat(35000):'ok';
 }}});
 const c=await p.request({action:'connect',provider,model:'synthetic-model'});
 const id=await send(p,c,'first');
 await assert.rejects(send(p,c,'lost',id));
 await send(p,c,'next',id);
 assert.equal(calls[2].length,1);assert.equal(calls[2][0].content,'next');
 assert.equal(p.state().dialogs[0].historyLimited,true);
 assert.equal(p.state().dialogs[0].messages.length,5);
 const other=await send(p,c,'separate');assert.equal(calls[3].length,1);assert.notEqual(id,other);
 await assert.rejects(send(p,c,'界'.repeat(50000),id),{code:'CHAT_INPUT_TOO_LARGE'});
 assert.equal(calls.length,4);assert(p.state().dialogs[0].inputTooLarge);
 await send(p,c,'last',id);assert.deepEqual(calls[4].map(m=>m.role),['user','assistant','user']);
 assert.equal(calls[4][0].content,'next');assert.equal(calls.length,5);
 assert.equal(db.prepare('SELECT count(*) n FROM personal_messages WHERE dialog_id=?').get(id).n,8);
});

test('failed retry reuses one user turn; a completed repeat is a new turn',async t=>{
 let calls=0;
 const {p}=fixture(t,{lm:{...lm,complete:async({messages})=>{if(!calls++)throw Error();assert.equal(messages.length,calls===2?1:3);return 'OK'}}});
 const c=await connect(p);await assert.rejects(send(p,c,'Again'));
 const {id,status}=p.state().dialogs[0];assert.equal(status,'failed');
 await send(p,c,'Again',id);await send(p,c,'Again',id);
 assert.equal(p.state().dialogs[0].messages.length,4);
});

test('B103 Codex sees the question only on transcript delivery, with no silent retry or duplicate user turn',async t=>{
 const {personalCodex}=await import('../desktop/personal-codex.mjs');
 const {verifiedAnswer}=await import('../desktop/codex-host.mjs');
 const {default:{model}}=await import('../desktop/codex-route.cjs');
 const transcript=[],prompts=[];
 const host={available:()=>true,async run({lease,prompt}){
  prompts.push(prompt);
  assert(!prompt.includes('QA_MARKER_802'));
  assert(!prompt.includes('Уточнение'));
  if(prompts.length===2)return verifiedAnswer(lease.complete(),'unverified');
  await lease.reply({kind:'callback',callId:'1',tool:'files_read',arguments:{path:'source.txt'}},
   frame=>transcript.push(JSON.parse(frame.result.text)));
  return verifiedAnswer(lease.complete(),'OK');
 }};
 const {p}=fixture(t,{codex:personalCodex(()=>host,{authenticated:async()=>true})});
 const connectionId=await p.request({action:'connect',provider:'codex',model});
 const id=await send(p,connectionId,'QA_MARKER_802');
 await assert.rejects(send(p,connectionId,'Уточнение',id),{code:'CODEX_CONTEXT_UNCONFIRMED'});
 assert.equal(prompts.length,2);
 assert.equal(p.state().dialogs[0].recovery.category,'context');
 await send(p,connectionId,'Уточнение',id);
 assert.equal(prompts.length,3);assert.equal(new Set(prompts).size,1);
 assert.deepEqual(transcript[1].map(m=>m.content),['QA_MARKER_802','OK','Уточнение']);
 assert.deepEqual(p.state().dialogs[0].messages.map(m=>m.content),['QA_MARKER_802','OK','Уточнение','OK']);
});
