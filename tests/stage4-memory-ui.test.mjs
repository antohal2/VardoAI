import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fixture,create,candidate,snapshot,renderer,bridge,action,field,click,load,deferred,tick} from './stage4-memory-fixture.mjs';

function session(f,overrides={}){const ui=renderer(),api=bridge(f),nav=[],legacy=[];let state=snapshot(f);const helpers={api,getState:()=>state,refresh:async()=>{},navigate:t=>nav.push(t),openLegacy:id=>legacy.push(id),...overrides};const view=ui.mount(state,helpers);return {...ui,api,view,nav,legacy,update(next=snapshot(f)){state=next;view.update(next)}}}

test('S12 renderer mount, remount, filtering, selection and legacy navigation have zero IPC/source/Run/approval effects',async t=>{
 const f=fixture(t),r=(await f.apply(create('<script>window.pwned=1</script> синтетика'),'long-term')).result;f.calls.source=0;f.calls.approval=0;
 const ui=session(f);assert.equal(ui.api.calls.length,0);assert.match(ui.container.textContent,/Содержимое не загружено/);
 ui.mount(snapshot(f),{api:ui.api});assert.equal(ui.api.calls.length,0);await click(ui,'legacy');assert.deepEqual(ui.legacy,['memoryPanel']);assert.equal(ui.api.calls.length,0);
 await load(ui);assert.equal(ui.api.calls.length,1);const approvals=f.calls.approval;
 await click(ui,'context-'+r.id);assert.deepEqual(ui.legacy,['memoryPanel','memoryQuery']);assert.equal(ui.api.calls.length,1);assert.match(ui.container.textContent,/только явный выбор/);
 field(ui,'Категория содержимого').value='long-term';field(ui,'Категория содержимого').onchange();await click(ui,'select-'+r.id);
 assert.equal(field(ui,'Содержимое записи').value,r.text);assert.equal(ui.document.activeElement,field(ui,'Содержимое записи'));
 assert.equal(ui.container.querySelectorAll('script').length,0);assert.match(ui.container.textContent,/<script>/);
 assert.equal(ui.api.calls.length,1);assert.equal(f.calls.source,0);assert.equal(f.calls.approval,approvals);assert.equal(f.store.db.prepare('select count(*) n from runs').get().n,0);ui.view.dispose();assert.equal(ui.container.textContent,'');
});

test('S12 renderer → real Core: manual save, read, edit and exact-copy summary invalidate old content',async t=>{
 const f=fixture(t);await f.apply({operation:'rule',level:'project',mode:'manual',sourceId:null});const ui=session(f);
 field(ui,'Содержимое записи').value='old-value';field(ui,'Категория записи').value='short-term';await click(ui,'create');assert.equal(ui.api.calls.length,1);assert.match(ui.container.textContent,/Core подтвердил/);assert.equal(field(ui,'Содержимое записи').value,'');
 ui.update();assert.match(ui.container.textContent,/Core подтвердил/,'trusted epoch acknowledgement preserves only the receipt, never old content');await load(ui);let r=f.store.db.prepare("select * from memory_records where status='active'").get();assert.match(ui.container.textContent,/Кратковременная/);assert.match(ui.container.textContent,/Вручную/);
 await click(ui,'derive-'+r.id);assert.equal(f.store.db.prepare('select count(*) n from memory_edges').get().n,1);ui.update();await load(ui);await click(ui,'select-'+r.id);field(ui,'Содержимое записи').value='new-value';await click(ui,'edit');
 assert.match(ui.container.textContent,/Производных сводок исключено: 1/);assert.equal(ui.container.textContent.includes('old-value'),false);assert.equal(field(ui,'Содержимое записи').value,'');assert.equal(ui.document.activeElement,action(ui,'load'));
 ui.update();await load(ui);assert.match(ui.container.textContent,/new-value/);assert.equal(ui.container.textContent.includes('old-value'),false);assert.equal(f.store.db.prepare("select count(*) n from memory_records where status='invalidated'").get().n,1);
});

test('S12 native inline deletion requires second explicit action; Escape/cancel restores focus without a write',async t=>{
 const f=fixture(t),r=(await f.apply(create('delete me'))).result,ui=session(f);await load(ui);const before=ui.api.calls.length;
 const origin=action(ui,'delete-'+r.id);origin.focus();await click(ui,'delete-'+r.id);assert.equal(ui.api.calls.length,before);assert.equal(ui.document.activeElement,action(ui,'cancel-delete'));
 const confirmation=ui.container.querySelectorAll('section').find(n=>n.getAttribute('aria-label')==='Подтверждение удаления');let prevented=false;confirmation.onkeydown({key:'Escape',preventDefault(){prevented=true}});assert.ok(prevented);assert.equal(confirmation.hidden,true);assert.equal(ui.document.activeElement,origin);assert.equal(ui.api.calls.length,before);
 await click(ui,'delete-'+r.id);await click(ui,'confirm-delete');assert.equal(ui.api.calls.length,before+1);assert.equal(ui.api.calls.at(-1).request.revision,1);assert.equal(f.store.db.prepare('select status from memory_records where id=?').get(r.id).status,'deleted');assert.equal(ui.container.textContent.includes('delete me'),false);
});

test('S12 contradiction review / edited acceptance / rejection are separate explicit actions, never automatic truth',async t=>{
 const f=fixture(t),r=(await f.apply(create('исходное значение'))).result,c=(await f.apply(candidate('непроверенный вывод',r),'operational')).result,ui=session(f);await load(ui);
 assert.match(ui.container.textContent,/Противоречие — требуется решение/);assert.match(ui.container.textContent,/не перезаписывает исходную/);assert.match(ui.container.textContent,/Причина контекста/);assert.match(ui.container.textContent,/независимо не проверено/);
 const count=ui.api.calls.length;await click(ui,'review-'+c.id);assert.equal(ui.api.calls.length,count);assert.equal(field(ui,'Содержимое записи').value,c.text);assert.equal(action(ui,'accept').disabled,false);
 field(ui,'Содержимое записи').value='проверенная пользователем правка';await click(ui,'accept');assert.equal(f.store.db.prepare('select count(*) n from memory_records').get().n,2);assert.equal(f.store.db.prepare('select status from memory_candidates where id=?').get(c.id).status,'accepted');
 ui.update();const c2=(await f.apply(candidate('отклоняемое'))).result;ui.update();await load(ui);await click(ui,'reject-'+c2.id);assert.match(ui.container.textContent,/фактом не стало/);assert.equal(f.store.db.prepare('select count(*) n from memory_records').get().n,2);
});

test('S12 denied or failed save keeps the input; untrusted error strings never render',async t=>{
 const f=fixture(t),ui=session(f);field(ui,'Содержимое записи').value='сохранить черновик';f.setApprove(async()=>false);await click(ui,'create');assert.equal(field(ui,'Содержимое записи').value,'сохранить черновик');assert.match(ui.container.textContent,/Согласие не получено/);assert.equal(action(ui,'create').disabled,false);
 const broken=renderer(),v=broken.mount(snapshot(f),{api:{memoryHub:async()=>{throw Error('SYNTHETIC_SECRET_ERROR')}}});field(broken,'Содержимое записи').value='текст';await click(broken,'create');assert.equal(field(broken,'Содержимое записи').value,'текст');assert.equal(broken.container.textContent.includes('SECRET'),false);assert.match(broken.container.textContent,/Операция не подтверждена/);v.dispose();
});

test('S12 epoch/source revocation or project switch clears drafts/selection/results immediately; delayed reply cannot restore them',async t=>{
 const f=fixture(t),r=(await f.apply(create('A secret fixture'))).result,ui=session(f);await load(ui);await click(ui,'select-'+r.id);field(ui,'Найти запись').value='A';
 f.store.bump(f.a,'contextEpoch');ui.update();assert.equal(field(ui,'Содержимое записи').value,'');assert.equal(field(ui,'Найти запись').value,'');assert.equal(ui.container.textContent.includes('A secret fixture'),false);assert.equal(action(ui,'edit').disabled,true);
 const value=await f.call('load',{query:''}),gate=deferred(),late=renderer(),v=late.mount(snapshot(f),{api:{memoryHub:()=>gate.promise}});const pending=load(late);await tick();f.store.select(f.b);v.update(snapshot(f));gate.resolve({ok:true,result:value});await pending;assert.equal(late.container.textContent.includes('A secret fixture'),false);assert.equal(field(late,'Содержимое записи').value,'');v.dispose();
});

test('S12 a fresh search that excludes the selected stale source also clears its editor bytes without an epoch bump',async t=>{
 const f=fixture(t),s=f.store.addSource(f.a,f.a,'synthetic.md'),r=(await f.apply(create('stale source editor','project',s.id))).result,ui=session(f);await load(ui);await click(ui,'select-'+r.id);assert.equal(field(ui,'Содержимое записи').value,'stale source editor');
 const before=f.store.epochs(f.a).contextEpoch;f.setSourceRevision('different-revision');await load(ui);assert.equal(f.store.epochs(f.a).contextEpoch,before);assert.equal(field(ui,'Содержимое записи').value,'');assert.equal(ui.container.textContent.includes('stale source editor'),false);assert.equal(action(ui,'edit').disabled,true);
});

test('S12 busy request deduplication, dispose race and wrong-project response rejection',async t=>{
 const f=fixture(t),value=await f.call('load',{query:''}),gate=deferred(),ui=renderer();let count=0;
 const v=ui.mount(snapshot(f),{api:{memoryHub:()=>{count++;return gate.promise}}});const pending=load(ui);await load(ui);assert.equal(count,1);v.dispose();gate.resolve({ok:true,result:value});await pending;assert.equal(ui.container.textContent,'');
 const bad=renderer(),bv=bad.mount(snapshot(f),{api:{memoryHub:async()=>({ok:true,result:{...value,projectId:f.b}})}});await load(bad);assert.match(bad.container.textContent,/Старые данные скрыты/);assert.equal(action(bad,'edit').disabled,true);bv.dispose();
});

test('S12 full category filters do not request data, category update changes metadata only, global rows are read-only',async t=>{
 const f=fixture(t),a=(await f.apply(create('category target'),'short-term')).result;await f.apply(create('global','global'),'long-term');const ui=session(f);await load(ui);
 const options=field(ui,'Категория записи').querySelectorAll('option').map(o=>o.value);assert.deepEqual(options,['short-term','long-term','project','operational']);const before=ui.api.calls.length;
 field(ui,'Категория содержимого').value='long-term';field(ui,'Категория содержимого').onchange();assert.equal(ui.api.calls.length,before);assert.equal(ui.container.textContent.includes('category target'),false);
 field(ui,'Категория содержимого').value='';field(ui,'Категория содержимого').onchange();await click(ui,'select-'+a.id);field(ui,'Категория записи').value='operational';await click(ui,'categorize');assert.equal(f.store.db.prepare('select revision,text from memory_records where id=?').get(a.id).revision,1);assert.equal(f.store.db.prepare('select category from stage4_memory_categories where record=?').get(a.id).category,'operational');
 f.store.select(f.b);ui.update();await load(ui);const global=f.store.db.prepare("select id from memory_records where scope='global'").get();await click(ui,'select-'+global.id);assert.equal(action(ui,'edit').disabled,true);assert.equal(action(ui,'categorize').disabled,true);assert.equal(action(ui,'delete-'+global.id),undefined);assert.equal(action(ui,'derive-'+global.id),undefined);
});

test('S12 empty/no-match/Core unavailable states differ; native search submit, labels and confirmation semantics',async t=>{
 const f=fixture(t),ui=session(f);await load(ui);assert.match(ui.container.textContent,/Нет записей в выбранной категории/);field(ui,'Найти запись').value='нет';await load(ui);assert.match(ui.container.textContent,/Совпадений нет/);
 assert.equal(action(ui,'load').type,'submit');assert.equal(field(ui,'Содержимое записи').tagName,'TEXTAREA');assert.equal(field(ui,'Категория содержимого').tagName,'SELECT');assert.ok(ui.container.querySelectorAll('input,textarea,select').every(n=>n.getAttribute('aria-label')));
 ui.update({...snapshot(f),core:{available:false}});assert.equal(action(ui,'create').disabled,true);assert.match(ui.container.textContent,/Core недоступен/);ui.update({...snapshot(f),folder:null});assert.match(ui.container.textContent,/Выберите проект/);
});

test('S12 light/dark semantic text, disabled, borders and focus contrast; scoped wrapping and reduced motion',()=>{
 const css=fs.readFileSync(new URL('../desktop/stage4-memory.css',import.meta.url),'utf8');
 const luminance=hex=>{const rgb=hex.match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]};
 const contrast=(a,b)=>{const [hi,lo]=[luminance(a),luminance(b)].sort((a,b)=>b-a);return (hi+.05)/(lo+.05)};
 for(const c of [{fg:'252935',muted:'555e6e',bg:'f6f7fa',card:'ffffff',sub:'ebedf3',line:'697283',focus:'5940b0'},{fg:'e9edf4',muted:'adb6c5',bg:'14171d',card:'20242d',sub:'292e38',line:'9ba5b5',focus:'c9b9ff'}]){
  for(const bg of [c.bg,c.card,c.sub]){assert.ok(contrast(c.fg,bg)>=4.5);assert.ok(contrast(c.muted,bg)>=4.5);assert.ok(contrast(c.line,bg)>=3);assert.ok(contrast(c.focus,bg)>=3)}
 }
 assert.match(css,/data-effective-theme="dark"/);assert.match(css,/prefers-color-scheme:dark/);assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/white-space:pre-wrap/);assert.match(css,/flex-wrap:wrap/);assert.match(css,/:focus-visible/);assert.match(css,/\.stage4-memory \[hidden\]/);
});
