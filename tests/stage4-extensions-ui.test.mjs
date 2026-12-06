import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fixture,renderer,deferred,tick} from './stage4-extensions-fixture.mjs';
import {startHTTP} from './mcp-fixture.mjs';

const plain=v=>JSON.parse(JSON.stringify(v));

test('S11 renderer: mount/search/tabs/remount/Terminal/native management send zero inspection, activation, POST and execution',async t=>{
 const f=await fixture(t),s=await f.snapshot(),ui=renderer(),native=ui.native('terminalRun');let executed=0;native.onclick=()=>executed++;
 const view=ui.mount(s,{inspect:f.api.inspect});assert.match(ui.container.textContent,/Модули/);ui.input('search','no-matching-extension');assert.match(ui.container.textContent,/Нет совпадений/);ui.input('search','');await ui.click('tab-mcp');await ui.click('install');await ui.click('tab-skills');await ui.click('terminal');
 assert.deepEqual(ui.opened,['mcpPanel','terminalPanel']);assert.equal(f.api.calls.length,0);assert.equal(executed,0);assert.equal(ui.native('terminalRun'),native);assert.equal(ui.native('terminalRun').onclick(),0);assert.equal(executed,1);assert.equal(f.store.db.prepare('select count(*) n from runs').get().n,0);assert.equal(f.trusts,0);
 view.dispose();assert.equal(ui.container.textContent,'');ui.remount();assert.equal(f.api.calls.length,0);
});

test('S11 renderer → trusted handler → real installer inspection; no enable; controls remain native and independent',async t=>{
 const f=await fixture(t),ui=renderer(),s=await f.snapshot();ui.mount(s,{inspect:f.api.inspect});ui.key('inspect-'+f.manifest.id).focus();await ui.click('inspect-'+f.manifest.id);
 assert.equal(f.api.calls.length,1);assert.match(ui.container.textContent,/Core API \^1.0.0/);assert.match(ui.container.textContent,/Контракт инструментов/);assert.match(ui.container.textContent,/uppercase/);assert.equal(f.approvals,0);assert.equal((await f.installer.list())[0].state,'installed_disabled');
 await ui.click('manage');assert.deepEqual(ui.opened,['installedModules']);assert.equal(f.api.calls.length,1);assert.match(ui.container.textContent,/запуск и решение — отдельно/);
 const row=s.modules[0];ui.update({...s,moduleModel:[{id:row.id,projectId:f.a,revision:row.revision,state:'failed'}],moduleUI:[{id:row.id,projectId:f.b,revision:row.revision,state:'ready'}]});assert.match(ui.container.textContent,/ошибка процесса/);assert.doesNotMatch(ui.container.textContent,/Экран активен/);assert.match(ui.container.textContent,/Полное отключение/);
});

test('S11 renderer → main real MCP inspect → exact native handoff, conflicts preserve old draft/IDs/events, zero calls until native submit',async t=>{
 const f=await fixture(t),http=await startHTTP();t.after(()=>http.close());const connected=await f.mcp.connect(f.a,{transport:'http',url:http.url,protocolVersion:'2025-11-25'}),ui=renderer(),s=await f.snapshot();
 const nativeCall=ui.native('mcpCall');let submissions=0;nativeCall.onclick=()=>{submissions++;return f.mcp.invoke(f.a,{connectionId:ui.native('mcpConnection').value,tool:ui.native('mcpTool').value,args:JSON.parse(ui.native('mcpArgs').value)},{runId:'synthetic-ui-mcp'})};
 ui.mount(s,{route:'mcp',inspect:f.api.inspect});const baseline=http.requests.length;await ui.click('inspect-'+connected.id);assert.equal(http.requests.length,baseline);assert.match(ui.container.textContent,/Схема выбранного инструмента/);
 ui.input('arguments','{"text":"синтетика ✓"}');ui.native('mcpArgs').value='{"text":"existing draft"}';await ui.click('transfer-mcp');assert.match(ui.container.textContent,/другой черновик/);assert.equal(ui.native('mcpArgs').value,'{"text":"existing draft"}');assert.equal(ui.native('mcpConnection').value,'');
 await ui.click('replace-native');assert.equal(ui.native('mcpConnection').value,connected.id);assert.equal(ui.native('mcpTool').value,'echo');assert.equal(ui.native('mcpArgs').value,'{"text":"синтетика ✓"}');assert.equal(ui.native('mcpCall'),nativeCall);assert.equal(submissions,0);assert.equal(http.requests.length,baseline);assert.equal(f.approvals,0);
 const result=await nativeCall.onclick();assert.equal(result.structuredContent.text,'синтетика ✓');assert.equal(submissions,1);assert.equal(f.approvals,1);assert.equal(http.requests.filter(r=>r.message?.method==='tools/call').length,1);assert.deepEqual(ui.opened,['mcpArgs']);
});

test('S11 renderer: invalid JSON stays visible; late A reply, changed catalog, Core loss and disposed replies cannot paint stale content',async t=>{
 const f=await fixture(t),http=await startHTTP();t.after(()=>http.close());const c=await f.mcp.connect(f.a,{transport:'http',url:http.url,protocolVersion:'2025-11-25'}),ui=renderer(),s=await f.snapshot();
 const view=ui.mount(s,{route:'mcp',inspect:f.api.inspect});await ui.click('inspect-'+c.id);ui.input('arguments','{"text":');await ui.click('transfer-mcp');assert.equal(ui.key('arguments').value,'{"text":');assert.equal(ui.key('arguments').getAttribute('aria-invalid'),'true');assert.equal(ui.key('arguments').getAttribute('aria-describedby'),'stage4Extensions-arguments-error');assert.match(ui.container.textContent,/нужен JSON-объект/);assert.equal(ui.opened.length,0);
 ui.update({...s,mcp:[{...s.mcp[0],catalogueRevision:'f'.repeat(64)}]});assert.equal(ui.key('arguments'),undefined);assert.match(ui.container.textContent,/Нужна новая проверка/);
 ui.update({...s,core:{available:false}});assert.match(ui.container.textContent,/Core недоступен/);assert.equal(ui.key('manage'),undefined);view.dispose();
 const held=deferred(),late=renderer(),v=late.mount(s,{route:'mcp',inspect:()=>held.promise}),pending=late.click('inspect-'+c.id),answer=await f.service.inspect(await f.request('mcp',c.id));f.store.select(f.b);late.update(await f.snapshot());held.resolve(answer);await pending;assert.equal(late.container.textContent.includes(c.id),false);assert.equal(late.key('arguments'),undefined);v.dispose();
 const held2=deferred(),destroyed=renderer(),dv=destroyed.mount(s,{route:'mcp',inspect:()=>held2.promise}),work=destroyed.click('inspect-'+c.id);dv.dispose();held2.resolve(answer);await work;assert.equal(destroyed.container.textContent,'');
});

test('S11 renderer: pending duplicates, failure redaction/retry, empty and missing-inspection states stay usable',async t=>{
 const f=await fixture(t),s=await f.snapshot(),ui=renderer(),gate=deferred();let calls=0;ui.mount(s,{inspect:()=>{calls++;return gate.promise}});const first=ui.click('inspect-'+f.manifest.id);await ui.click('inspect-'+f.manifest.id);assert.equal(calls,1);gate.reject(Object.assign(Error('DO_NOT_RENDER_SECRET'),{code:'DO_NOT_RENDER_SECRET'}));await first;assert.match(ui.container.textContent,/Не удалось проверить/);assert.equal(ui.container.textContent.includes('SECRET'),false);assert.equal(ui.key('inspect-'+f.manifest.id).disabled,false);
 ui.mount(s,{inspect:f.api.inspect});await ui.click('inspect-'+f.manifest.id);assert.match(ui.container.textContent,/Контракт инструментов/);
 ui.mount({...s,folder:null},{inspect:f.api.inspect});assert.match(ui.container.textContent,/Выберите проект/);ui.mount(s);assert.match(ui.container.textContent,/host ещё не подключена/);assert.equal(ui.key('inspect-'+f.manifest.id).disabled,true);
 ui.mount({...s,modules:[]},{inspect:f.api.inspect});assert.match(ui.container.textContent,/пока нет расширений/);
});

test('S11 renderer: skills instruction is inert text, resource native handoff requires current activation and keeps argv',async t=>{
 const f=await fixture(t),ui=renderer(),s=await f.snapshot();ui.mount(s,{route:'skills',inspect:f.api.inspect});await ui.click('inspect-'+f.skill.id);assert.match(ui.container.textContent,/Инструкция \(недоверенные данные\)/);assert.equal(ui.key('transfer-skill').disabled,true);assert.match(ui.container.textContent,/не проверено/);
 f.skills.activate(f.a,f.skill.id);ui.update(await f.snapshot());ui.native('skillsArgv').value='["existing"]';ui.change('resource','scripts/diagnostic.sh');await ui.click('transfer-skill');assert.equal(ui.native('skillsChoice').value,f.skill.id);assert.equal(ui.native('skillsPath').value,'scripts/diagnostic.sh');assert.equal(ui.native('skillsArgv').value,'["existing"]');assert.deepEqual(ui.opened,['skillsPath']);assert.equal(f.store.db.prepare('select count(*) n from runs').get().n,0);
 f.skills.revoke(f.a,f.skill.id);ui.setState(await f.snapshot());await ui.click('transfer-skill');assert.equal(ui.opened.length,1);assert.match(ui.container.textContent,/Данные не отправлены/);
});

test('S11 native boundary: project/epoch/revision mismatch rejects before field mutation and before navigation',async t=>{
 const f=await fixture(t),ui=renderer();f.skills.activate(f.a,f.skill.id);const s=await f.snapshot();ui.mount(s,{route:'skills',inspect:f.api.inspect});await ui.click('inspect-'+f.skill.id);ui.change('resource','scripts/diagnostic.sh');
 f.store.bump(f.a,'contextEpoch');ui.setState(await f.snapshot());await ui.click('transfer-skill');assert.equal(ui.native('skillsChoice').value,'');assert.equal(ui.native('skillsPath').value,'');assert.equal(ui.opened.length,0);assert.match(ui.container.textContent,/Контекст изменён/);
});

test('S11 keyboard: semantic native controls, ArrowUp/Down focus only, Tab/Enter remain browser defaults; markup never executes content',async t=>{
 const f=await fixture(t),ui=renderer(),s=await f.snapshot(),row={...s.modules[0],id:'dev.synthetic.second',origin:{kind:'local',folder:'<img src=x onerror=alert(1)>'}};
 ui.mount({...s,modules:[s.modules[0],row]},{inspect:f.api.inspect});const a=ui.key('inspect-'+f.manifest.id),b=ui.key('inspect-'+row.id);a.focus();let prevented=0;a.onkeydown({key:'ArrowDown',preventDefault:()=>prevented++});assert.equal(ui.document.activeElement,b);b.onkeydown({key:'ArrowUp',preventDefault:()=>prevented++});assert.equal(ui.document.activeElement,a);a.onkeydown({key:'Tab',preventDefault:()=>prevented++});assert.equal(prevented,2);assert.equal(f.api.calls.length,0);assert.match(ui.container.textContent,/<img/);assert.equal(ui.container.querySelectorAll('img').length,0);assert.equal(a.tagName,'BUTTON');assert.equal(a.type,'button');assert.equal(ui.key('search').getAttribute('aria-label'),'Поиск расширений');
});

test('S11 remount keeps same-scope arguments/caret and local tab without reinspection; epoch change clears them, async result never steals outside focus',async t=>{
 const f=await fixture(t),http=await startHTTP();t.after(()=>http.close());const c=await f.mcp.connect(f.a,{transport:'http',url:http.url,protocolVersion:'2025-11-25'}),ui=renderer(),s=await f.snapshot();
 ui.mount(s,{inspect:f.api.inspect});await ui.click('tab-mcp');await ui.click('inspect-'+c.id);ui.input('arguments','{"text":"синтетика 🙂"}');ui.key('arguments').focus();ui.key('arguments').setSelectionRange(3,8,'forward');const calls=f.api.calls.length;ui.remount();assert.equal(ui.key('arguments').value,'{"text":"синтетика 🙂"}');assert.equal(ui.document.activeElement,ui.key('arguments'));assert.equal(ui.key('arguments').selectionStart,3);assert.equal(ui.key('arguments').selectionEnd,8);assert.equal(f.api.calls.length,calls);
 f.store.bump(f.a,'capabilityEpoch');ui.update(await f.snapshot());assert.equal(ui.key('arguments'),undefined);assert.equal(f.api.calls.length,calls);
 const held=deferred(),late=renderer(),answer=await f.service.inspect(await f.request('mcp',c.id));late.mount(await f.snapshot(),{route:'mcp',inspect:()=>held.promise});late.key('inspect-'+c.id).focus();const work=late.click('inspect-'+c.id),outside=late.native('terminalExecutable');outside.focus();held.resolve(answer);await work;assert.equal(late.document.activeElement,outside);
});

test('S11 source/CSS boundary: no generic IPC/automatic privileged calls; light/dark/reduced motion and contrast',()=>{
 const js=fs.readFileSync(new URL('../desktop/stage4-extensions.js',import.meta.url),'utf8'),css=fs.readFileSync(new URL('../desktop/stage4-extensions.css',import.meta.url),'utf8');
 assert.equal(/innerHTML|\.click\(|dispatchEvent\(|ipcRenderer|fetch\(|\.terminal\(|\.mcpCall\(|\.skillsScript\(/.test(js),false);assert.match(css,/data-effective-theme="dark"/);assert.match(css,/prefers-color-scheme:dark/);assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/:focus-visible/);assert.match(css,/max-width:850px/);
 const lum=hex=>{const values=hex.match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);return values[0]*0.2126+values[1]*0.7152+values[2]*0.0722},contrast=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05)};
 const themes=[{fg:'252935',muted:'555e6e',focus:'5940b0',line:'697283',bg:'f6f7fa',card:'ffffff',sub:'f0f1f6',selected:'e4defa'},{fg:'e9edf4',muted:'9ba5b5',focus:'c9b9ff',line:'9ba5b5',bg:'14171d',card:'20242d',sub:'292e38',selected:'3d3458'}];
 for(const c of themes){for(const bg of ['bg','card','sub']){assert.ok(contrast(c.fg,c[bg])>=4.5);assert.ok(contrast(c.muted,c[bg])>=4.5);assert.ok(contrast(c.focus,c[bg])>=3);assert.ok(contrast(c.line,c[bg])>=3)}assert.ok(contrast(c.focus,c.selected)>=4.5)}
});
