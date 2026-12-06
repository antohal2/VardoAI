import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {fixture} from './b041-managed-fixture.mjs';import {fixture as uiFixture} from './stage4-doc-ui-fixture.mjs';
for(const code of ['APPROVAL_DENIED','CANCELLED'])for(const operation of ['save','createManaged','importManaged'])test(`${operation} ${code}: Russian feedback only promises a saved draft when one exists`,async t=>{
 const f=fixture(t),{document:d}=await f.create(),snapshot={folder:f.project,artifactEpochs:f.store.epochs(f.project),project:f.store.project(f.project),stage4Documents:f.service.list(f.project)},ui=uiFixture(snapshot);ui.window.crypto={randomUUID};
 ui.handlers.docs=async(p,r)=>r.operation===operation?{ok:false,code}:f.service.execute(p,r,f.io());
 if(operation==='save'){await ui.click('document-'+d.id);await ui.click('version-'+d.headVersionId);await ui.click('edit');await ui.input('editor','kept');await ui.click('compare');await ui.click('save-version');assert.equal(ui.key('notice').textContent,code==='CANCELLED'?'Изменение отменено. Черновик сохранён.':'Вы отклонили изменение. Черновик сохранён.');assert.equal((await f.exec({operation:'drafts',documentId:d.id})).drafts[0].text,'kept')}
 else{if(operation==='importManaged'){await ui.click('route-files');await ui.click('list');await ui.click('file-0');await ui.click('import-managed')}else await ui.click('create-managed');assert.match(ui.key('notice').textContent,/Документ не создан; исходные файлы не изменены/);assert.doesNotMatch(ui.key('notice').textContent,/Черновик сохранён/)}
 assert.doesNotMatch(ui.text(),/APPROVAL_DENIED|CANCELLED|Legacy/);assert.equal(f.service.metadata(f.project,d.id).versions.length,1);
});
test('managed read ask cannot disclose draft text through metadata; deny/cancel does not return content',async t=>{
 const f=fixture(t),{document:d}=await f.create();await f.draft(d,'protected draft');f.store.setMode(f.project,'confirm');assert.equal(f.service.metadata(f.project,d.id).drafts[0].text,undefined);f.setAnswer(async()=>false);
 for(const r of [{operation:'open',documentId:d.id,versionId:d.headVersionId},{operation:'drafts',documentId:d.id}])await assert.rejects(f.exec(r),{code:'APPROVAL_DENIED'});
 const io=f.io();f.setAnswer(async()=>{io.ac.abort();return true});await assert.rejects(f.service.execute(f.project,{operation:'open',documentId:d.id,versionId:d.headVersionId},io),{code:'CANCELLED'});
});
