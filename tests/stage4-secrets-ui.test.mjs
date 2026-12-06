import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,deferred,config} from './stage4-secrets-fixture.mjs';
import {loadUI,settle,input,button,click} from './stage4-secrets-ui-fixture.mjs';
const snapshot=(folder='/synthetic/secrets-A',epoch=1)=>({folder,artifactEpochs:{contextEpoch:epoch,capabilityEpoch:1},core:{available:true}});
const row={id:'synthetic-id',revision:1,name:'Synthetic <script>alert(1)</script>',projectId:'/synthetic/secrets-A',status:'active',credentialRef:'opaque-synthetic-reference',binding:{url:config().url,protocolVersion:config().protocolVersion}};
const listed=(entries=[],projectId='/synthetic/secrets-A')=>({ok:true,result:{projectId,entries,backend:{readiness:'NOT_STARTED'}}});

test('S16 component transport loss hides references and blocks effects until a trusted reconnect update',async()=>{
 const ui=loadUI();let disconnected=false;const helpers={secrets:async()=>{if(disconnected)throw Error('SECRET_IN_TRANSPORT_ERROR');return listed([row])}};
 const view=ui.api.mount(ui.container,snapshot(),helpers);await settle();disconnected=true;await click(ui,'refresh');assert.equal(ui.container.textContent.includes(row.credentialRef),false);assert.equal(ui.container.textContent.includes('SECRET_IN_TRANSPORT_ERROR'),false);assert.equal(button(ui,'import').disabled,true);assert.match(ui.container.textContent,/Core недоступен/);
 disconnected=false;view.update(snapshot(),helpers);await settle();assert.equal(button(ui,'import').disabled,false);assert.equal(ui.container.textContent.includes(row.credentialRef),true);view.dispose();
});

test('S16 component mount is passive, has no value/path field and disposes listeners/late list result',async()=>{
 const ui=loadUI(),calls=[],waiting=deferred();const view=ui.api.mount(ui.container,snapshot(),{secrets:r=>{calls.push(JSON.parse(JSON.stringify(r)));return waiting.promise}});
 assert.deepEqual(calls,[{operation:'list'}]);assert.equal(ui.container.querySelectorAll('input').length,2);assert.equal(ui.container.querySelectorAll('input').some(i=>i.type==='password'),false);assert.equal(button(ui,'import').disabled,true);
 view.dispose();waiting.resolve(listed([row]));await settle();assert.equal(ui.container.children.length,0);assert.equal(calls.length,1);
});

test('S16 component uses helpers.secrets for full real lifecycle, safe copy and keyboard focus return',async()=>{
 const f=await fixture();try{
  const ui=loadUI(),calls=[],helpers={secrets:r=>{calls.push(JSON.parse(JSON.stringify(r)));return f.request(JSON.parse(JSON.stringify(r)))}};
  const view=ui.api.mount(ui.container,snapshot(),helpers);await settle();assert.equal(f.counts.pick,0);assert.equal(f.counts.approval,0);assert.match(ui.container.textContent,/Секретов в текущем проекте нет/);
  input(ui,'Название (не значение)').value='Synthetic UI';input(ui,'Точный HTTP endpoint').value=config().url;
  ui.container.querySelector('form').onsubmit({preventDefault(){}});await settle();
  assert.equal(f.counts.encrypt,1);assert.equal(calls.filter(r=>r.operation==='import').length,1);assert.match(ui.container.textContent,/Synthetic UI/);assert.match(ui.container.textContent,/квитанция/);assert.equal(ui.container.textContent.includes(f.token),false);assert.equal(JSON.stringify(calls).includes(f.token),false);assert.equal(JSON.stringify(calls).includes(f.file),false);
  await click(ui,'copyReference');assert.equal(f.copies.length,1);assert.equal(f.copies[0],ok(await f.request({operation:'list'})).entries[0].credentialRef);assert.match(ui.container.textContent,/только ограниченная ссылка/);
  await click(ui,'replace');assert.equal(f.counts.encrypt,2);assert.match(ui.container.textContent,/версия 2/);assert.equal(ui.document.activeElement,button(ui,'refresh'));
  await click(ui,'revoke');assert.match(ui.container.textContent,/Отозван/);assert.equal(button(ui,'copyReference'),undefined);assert.equal(button(ui,'replace'),undefined);assert.equal(button(ui,'revoke'),undefined);assert.equal(ui.container.textContent.includes(f.token),false);view.dispose();
 }finally{await f.close()}
});
const ok=r=>{assert.equal(r.ok,true);return r.result};

test('S16 navigation cancels the initiating window pending native import before picker or encryption',async()=>{const f=await fixture();try{const ui=loadUI(),view=ui.api.mount(ui.container,snapshot(),{secrets:r=>f.request(structuredClone(r))});await settle();input(ui,'Название (не значение)').value='Synthetic';input(ui,'Точный HTTP endpoint').value=config().url;const entered=deferred(),answer=deferred();f.state.approvalHook=async()=>{entered.resolve();await answer.promise;return {response:1}};ui.container.querySelector('form').onsubmit({preventDefault(){}});await entered.promise;f.host.invalidateSender({});assert.equal((await f.request({operation:'list'})).result.pending,true);view.dispose();answer.resolve();await settle();assert.equal(f.counts.pick,0);assert.equal(f.counts.encrypt,0);assert.equal((await f.request({operation:'list'})).result.entries.length,0);assert.equal(ui.container.textContent,'')}finally{await f.close()}});

test('S16 component preserves nonsensitive form on error and never renders raw backend errors',async()=>{
 const ui=loadUI(),calls=[];let failure='MCP_SECRET_BACKEND_UNAVAILABLE';ui.api.mount(ui.container,snapshot(),{secrets:async r=>{calls.push(r);return r.operation==='list'?listed():{ok:false,code:failure,message:'SYNTHETIC_SECRET_MUST_NOT_RENDER'}}});await settle();
 input(ui,'Название (не значение)').value='Keep draft';input(ui,'Точный HTTP endpoint').value=config().url;const form=ui.container.querySelector('form');
 form.onsubmit({preventDefault(){}});await settle();assert.equal(input(ui,'Название (не значение)').value,'Keep draft');assert.equal(input(ui,'Точный HTTP endpoint').value,config().url);assert.match(ui.container.textContent,/Открытое хранение не используется/);assert.equal(ui.container.textContent.includes('SYNTHETIC_SECRET_MUST_NOT_RENDER'),false);
 failure='SYNTHETIC_SECRET_MUST_NOT_RENDER';form.onsubmit({preventDefault(){}});await settle();assert.equal(ui.container.textContent.includes('SYNTHETIC_SECRET_MUST_NOT_RENDER'),false);assert.match(ui.container.textContent,/подробности ошибки скрыты/);
 assert.equal(calls.filter(r=>r.operation==='import').length,2);assert.equal(button(ui,'import').disabled,false);
});

test('S16 component epoch/project switch suppresses late replies and clears old reference and draft',async()=>{
 const ui=loadUI(),first=deferred(),calls=[];const view=ui.api.mount(ui.container,snapshot(),{secrets:r=>{calls.push(r);return calls.length===1?first.promise:Promise.resolve(listed([], '/synthetic/secrets-B'))}});
 input(ui,'Название (не значение)').value='Project A draft';view.update(snapshot('/synthetic/secrets-B',2));await settle();first.resolve(listed([row]));await settle();assert.equal(input(ui,'Название (не значение)').value,'');assert.equal(ui.container.textContent.includes(row.credentialRef),false);assert.equal(ui.container.textContent.includes(row.name),false);assert.equal(calls.every(r=>r.operation==='list'),true);
 view.update({...snapshot('/synthetic/secrets-B',2),core:{available:false}});assert.equal(button(ui,'import').disabled,true);assert.equal(ui.container.textContent.includes(row.credentialRef),false);assert.match(ui.container.textContent,/Core или проект недоступен/);
});

test('S16 component repeated mount preserves current input, stale revision clears registry, escaped text stays text',async()=>{
 const ui=loadUI();const helpers={secrets:async r=>r.operation==='list'?listed([row]):{ok:false,code:'SECRETS_STALE_REVISION'}};
 const view=ui.api.mount(ui.container,snapshot(),helpers);await settle();assert.equal(ui.container.querySelectorAll('script').length,0);assert.equal(ui.container.textContent.includes(row.name),true);input(ui,'Название (не значение)').value='Keep';assert.equal(ui.api.mount(ui.container,snapshot(),helpers),view);assert.equal(input(ui,'Название (не значение)').value,'Keep');await settle();
 await click(ui,'replace');assert.equal(button(ui,'replace'),undefined);assert.equal(ui.container.textContent.includes(row.credentialRef),false);assert.match(ui.container.textContent,/другом окне/);ui.api.dispose(ui.container);assert.equal(ui.container.children.length,0);
});

test('S16 component allows cancellation while request pending and publishes no success after cancel',async()=>{
 const f=await fixture();try{
  const ui=loadUI();ui.api.mount(ui.container,snapshot(),{secrets:r=>f.request(JSON.parse(JSON.stringify(r)))});await settle();input(ui,'Название (не значение)').value='Cancel';input(ui,'Точный HTTP endpoint').value=config().url;
  const waiting=deferred(),release=deferred();f.state.approvalHook=async()=>{waiting.resolve();await release.promise;return {response:1}};
  ui.container.querySelector('form').onsubmit({preventDefault(){}});await waiting.promise;assert.equal(button(ui,'cancel').disabled,false);click(ui,'cancel');release.resolve();await settle();assert.equal(f.counts.encrypt,0);assert.match(ui.container.textContent,/Операция отменена/);assert.equal(button(ui,'import').disabled,false);assert.equal(ui.container.textContent.includes('квитанция'),false);
 }finally{await f.close()}
});
