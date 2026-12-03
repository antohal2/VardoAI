import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {Store} from '../desktop/store.cjs';
test('restart preserves selected project and isolates history, never retries interrupted changes',()=>{let p=join(mkdtempSync(join(tmpdir(),'vardo-store-')),'db');let s=new Store(p);s.select('/one');let id=s.begin('one','local','one.txt');s.select('/two');assert.deepEqual(s.state().runs,[]);s.close();s=new Store(p);assert.equal(s.state().folder,'/two');s.select('/one');assert.equal(s.state().runs[0].status,'Нужна проверка результата');assert.equal(s.state().runs[0].id,id);s.close()});
import {spawnSync} from 'node:child_process';import {DatabaseSync} from 'node:sqlite';
test('killed writer does not turn uncommitted changes into a successful receipt',()=>{let file=join(mkdtempSync(join(tmpdir(),'vardo-crash-')),'db');let s=new Store(file);s.select('/fixture');let id=s.begin('fixture','local','test.txt');s.close();let child=spawnSync(process.execPath,['-e',`const db=new (require('node:sqlite').DatabaseSync)(process.argv[1]);db.exec("begin immediate;update runs set status='Завершено'");process.kill(process.pid,'SIGKILL')`,file]);assert.equal(child.signal,'SIGKILL');s=new Store(file);assert.equal(s.state().runs[0].id,id);assert.equal(s.state().runs[0].status,'Нужна проверка результата');assert.equal(s.db.prepare('pragma integrity_check').get().integrity_check,'ok');s.close()});

test('diagnostic rule and successful setup Run commit or roll back together',()=>{
 const project='/fixture',file=join(mkdtempSync(join(tmpdir(),'vardo-policy-commit-')),'db'),s=new Store(file);
 try{
  s.select(project);s.select('/other');const foreign=s.begin('Diagnostic · exact policy','Core policy v1','source.txt');s.select(project);
  const id=s.begin('Diagnostic · exact policy','Core policy v1','source.txt');
  const rule={project,scope:'resource',resource:project,tool:'terminal_execute',decision:'ask',action:{command:{executable:'/usr/bin/printf',argv:['fixture'],cwd:project,env:{LANG:'C'},timeoutMs:1000,maxOutputBytes:4096},skill:{handle:'skill:fixture',revision:'a'.repeat(64),sha256:'b'.repeat(64)}}};
  const epochs=s.epochs(project);
  assert.throws(()=>s.setPolicy(project,rule,foreign),/Unbound diagnostic policy Run/);
  s.db.exec("create trigger reject_diagnostic_completion before update on runs when new.status='Завершено' begin select raise(abort,'synthetic completion failure'); end");
  assert.throws(()=>s.setPolicy(project,rule,id),/synthetic completion failure/);
  assert.deepEqual(s.policy(project).rules,[]);assert.deepEqual(s.epochs(project),epochs);assert.equal(s.state().runs[0].status,'Выполняется');
  s.db.exec('drop trigger reject_diagnostic_completion');const ruleId=s.setPolicy(project,rule,id);
  assert.deepEqual(s.policy(project).rules.map(({id})=>id),[ruleId]);assert.equal(s.state().runs[0].status,'Завершено');
 }finally{s.close()}
});
