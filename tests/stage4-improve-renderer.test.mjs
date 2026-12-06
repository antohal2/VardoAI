import test from 'node:test';
import assert from 'node:assert/strict';
import {createStage4Improve,registerStage4Improve} from '../desktop/stage4-improve-host.mjs';
import {fixture,failedRead,renderer,snapshot,tick,deferred} from './stage4-improve-fixture.mjs';

const node=(container,key)=>Array.from(container.querySelectorAll('[data-improve-key]')).find(n=>n.dataset.improveKey===key);
const click=(container,key)=>{const n=node(container,key);assert.ok(n,key);return n.disabled?undefined:n.onclick()};
function bridge(f,s){const handlers={};registerStage4Improve({bind:(n,fn)=>{handlers[n]=fn},service:s,currentProject:()=>f.store.state().folder,selected:p=>assert.equal(p,f.store.state().folder)});const calls=[];return {calls,improve:async r=>{calls.push(structuredClone(r));return handlers.improve({},structuredClone(r))}}}

test('S17 renderer → trusted handler → real Core evidence → persisted single review, focus and Run navigation without execution',async t=>{
 const f=fixture(t),s=createStage4Improve({store:f.store,currentProject:()=>f.store.state().folder}),failure=await failedRead(f.store,f.a),api=bridge(f,s),ui=renderer(),targets=[];
 const before=f.store.db.prepare('select count(*) n from events').get().n;
 const view=ui.mount(snapshot(f),{api,navigate:target=>targets.push(structuredClone(target))});assert.equal(typeof view.update,'function');assert.equal(typeof view.destroy,'function');await tick();
 const p=(await s.execute(f.a,{operation:'list'})).proposals[0];assert.match(ui.container.textContent,/Проблема/);assert.match(ui.container.textContent,/Гипотеза/);assert.match(ui.container.textContent,/Критерий/);assert.match(ui.container.textContent,/Риски/);assert.match(ui.container.textContent,/Позднее/);assert.equal(ui.container.textContent.includes('SYNTHETIC_'),false);
 node(ui.container,'consider-'+p.id).focus();const pending=click(ui.container,'consider-'+p.id);await click(ui.container,'consider-'+p.id);await pending;await tick();assert.equal(api.calls.filter(r=>r.operation==='consider').length,1);assert.match(ui.container.textContent,/К рассмотрению принято/);assert.ok(ui.document.activeElement===node(ui.container,'proposal-'+p.id),'consideration restores focus to its proposal');assert.equal((await s.execute(f.a,{operation:'list'})).history.length,1);
 await click(ui.container,'run-'+p.id+'-0');assert.deepEqual(targets,[{route:'runs',projectId:f.a,runId:failure.runId}]);assert.equal(f.store.db.prepare('select count(*) n from events').get().n,before);assert.equal(f.store.db.prepare('select count(*) n from runs').get().n,1);
 const calls=api.calls.length;view.update(snapshot(f));await tick();assert.equal(api.calls.length,calls);view.destroy();assert.equal(ui.container.textContent,'');
});

test('S17 pending project A reply cannot reappear in B; epoch revocation clears evidence/history and stale actions synchronously',async t=>{
 const f=fixture(t);await failedRead(f.store,f.a);const s=createStage4Improve({store:f.store,currentProject:()=>f.store.state().folder}),a=await s.execute(f.a,{operation:'list'}),held=deferred(),api={improve:()=>held.promise},ui=renderer();
 const view=ui.mount(snapshot(f),{api});f.store.select(f.b);view.update(snapshot(f));held.resolve({ok:true,result:a});await tick();assert.equal(ui.container.textContent.includes(a.proposals[0].title),false);assert.equal(ui.container.textContent.includes(a.proposals[0].evidence[0].runId),false);
 view.destroy();f.store.select(f.a);const real=renderer(),v=real.mount(snapshot(f),{api:bridge(f,s)});await tick();assert.ok(node(real.container,'consider-'+a.proposals[0].id));f.store.revokeRoot(f.a,f.a);v.update(snapshot(f));assert.equal(real.container.textContent.includes(a.proposals[0].evidence[0].runId),false);await tick();assert.match(real.container.textContent,/Нет диагностических предложений/);v.destroy();
});

test('S17 empty/no-project/Core unavailable, local error redaction and retry are distinct and never fabricate measurements',async t=>{
 const f=fixture(t),s=createStage4Improve({store:f.store,currentProject:()=>f.store.state().folder}),api=bridge(f,s),ui=renderer(),view=ui.mount(snapshot(f),{api});await tick();assert.match(ui.container.textContent,/Нет диагностических предложений/);assert.match(ui.container.textContent,/Нет данных/);
 view.update({...snapshot(f),core:{available:false}});assert.match(ui.container.textContent,/Core недоступен/);assert.equal(node(ui.container,'refresh').disabled,true);
 view.update({...snapshot(f),folder:null});assert.match(ui.container.textContent,/Выберите проект/);view.destroy();
 let broken=true;const bad=renderer(),v=bad.mount(snapshot(f),{api:{improve:async r=>{if(broken)throw Object.assign(Error('SYNTHETIC_PASSWORD_SECRET'),{code:'SYNTHETIC_TOKEN_SECRET'});return api.improve(r)}}});await tick();assert.match(bad.container.textContent,/Не удалось загрузить/);assert.equal(bad.container.textContent.includes('SECRET'),false);assert.equal(node(bad.container,'refresh').disabled,false);broken=false;await click(bad.container,'refresh');assert.match(bad.container.textContent,/Нет диагностических предложений/);v.destroy();
});

test('S17 destroyed renderer ignores delayed response; wrong-scope epochs are rejected; save failure keeps proposal and permits retry',async t=>{
 const f=fixture(t);await failedRead(f.store,f.a);const s=createStage4Improve({store:f.store,currentProject:()=>f.store.state().folder}),value=await s.execute(f.a,{operation:'list'}),held=deferred(),ui=renderer(),view=ui.mount(snapshot(f),{api:{improve:()=>held.promise}});view.destroy();held.resolve({ok:true,result:value});await tick();assert.equal(ui.container.textContent,'');
 const wrong=renderer(),v=wrong.mount(snapshot(f),{api:{improve:async()=>({ok:true,result:{...value,epochs:{contextEpoch:999,capabilityEpoch:999}}})}});await tick();assert.equal(wrong.container.textContent.includes(value.proposals[0].title),false);assert.match(wrong.container.textContent,/Контекст изменён/);v.destroy();
 let fail=true;const real=bridge(f,s),saving=renderer(),sv=saving.mount(snapshot(f),{api:{improve:async r=>{if(r.operation==='consider'&&fail)throw Error('SECRET');return real.improve(r)}}});await tick();const p=value.proposals[0];node(saving.container,'consider-'+p.id).focus();await click(saving.container,'consider-'+p.id);assert.match(saving.container.textContent,/Не удалось сохранить/);assert.ok(node(saving.container,'consider-'+p.id));assert.equal(node(saving.container,'consider-'+p.id).disabled,false);assert.ok(saving.document.activeElement===node(saving.container,'consider-'+p.id),'failed save restores retry focus');assert.equal((await s.execute(f.a,{operation:'list'})).history.length,0);fail=false;await click(saving.container,'consider-'+p.id);assert.equal((await s.execute(f.a,{operation:'list'})).history.length,1);sv.destroy();
});

test('S17 consumes the existing artifactEpochs state and remount restores persisted history without a write',async t=>{
 const f=fixture(t);await failedRead(f.store,f.a);const s=createStage4Improve({store:f.store,currentProject:()=>f.store.state().folder}),api=bridge(f,s),ui=renderer();const original=snapshot(f),state={...original,epochs:undefined,artifactEpochs:original.epochs};
 const view=ui.mount(state,{api});await tick();const p=(await s.execute(f.a,{operation:'list'})).proposals[0];assert.ok(node(ui.container,'consider-'+p.id));await click(ui.container,'consider-'+p.id);view.destroy();
 const before=api.calls.filter(r=>r.operation==='consider').length,again=renderer(),next=again.mount(state,{api});await tick();assert.match(again.container.textContent,/К рассмотрению принято/);assert.equal(api.calls.filter(r=>r.operation==='consider').length,before);next.destroy();
});

test('S17 host revocation rejects a still-visible old renderer decision and clears its evidence without a prior state redraw',async t=>{
 const f=fixture(t);await failedRead(f.store,f.a);const s=createStage4Improve({store:f.store,currentProject:()=>f.store.state().folder}),ui=renderer(),api=bridge(f,s),view=ui.mount(snapshot(f),{api});await tick();const p=(await s.execute(f.a,{operation:'list'})).proposals[0];node(ui.container,'consider-'+p.id).focus();f.store.revokeRoot(f.a,f.a);await click(ui.container,'consider-'+p.id);assert.match(ui.container.textContent,/Контекст изменён/);assert.ok(ui.document.activeElement===node(ui.container,'refresh'),'stale consideration returns focus to refresh');assert.equal(ui.container.textContent.includes(p.evidence[0].runId),false);assert.equal((await s.execute(f.a,{operation:'list'})).history.length,0);view.destroy();
});