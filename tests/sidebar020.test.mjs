import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../desktop/store.cjs';
import {sidebar} from '../desktop/sidebar020.mjs';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
test('project labels follow renames without changing folder ids or confusing identical names',t=>{
 const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'labels-')));
 const store=new Store(path.join(dir,'test.sqlite'));
 t.after(()=>{store.db.close();fs.rmSync(dir,{recursive:true,force:true})});
 const [a,b]=['one','two'].map(parent=>{
  const folder=path.join(dir,parent,'Новая папка');fs.mkdirSync(folder,{recursive:true});store.createProject(folder);return folder;
 });
 const names=new Map([[a,'Проверка 024']]);
 const menu=sidebar(store,null,id=>({name:names.get(id),instructions:'private'}));
 assert.deepEqual(menu.read().projectLabels,{[a]:'Проверка 024',[b]:'Новая папка'});
 names.set(b,'Проверка 024');
 const labels=menu.read().projectLabels;
 assert.deepEqual(menu.projectLabels(store.state().projects.map(folder=>({folder,name:names.get(folder)}))),labels);
 assert.deepEqual(labels,{[a]:'Проверка 024 · '+a,[b]:'Проверка 024 · '+b});
 assert.equal(store.state().folder,b);
});
test('pins bind immutable dialog IDs, not matching names, selections or defaults',()=>{
 const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'pins-'))),file=path.join(dir,'test.sqlite');
 let store=new Store(file);store.createProject(dir);store.setConnection(dir,'local');
 const id=store.dialogState(dir).activeDialogId;
 const personal={state:()=>({dialogs:[{id:'one'}]})};
 let menu=sidebar(store,personal);
 assert.throws(()=>menu.pin('personal',id,true));assert.throws(()=>menu.pin('project','one',true));
 menu.pin('project',id,true);menu.pin('personal','one',true);store.db.close();store=new Store(file);
 menu=sidebar(store,personal);assert.deepEqual(menu.read().pins.sort(),['personal:one','project:'+id]);
 menu.pin('project',id,false);menu.pin('personal','one',false);assert.deepEqual(menu.read().pins,[]);
 assert.equal(store.dialogState(dir).activeDialogId,id);store.db.close();
});
