import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../desktop/store.cjs';
import {sidebar} from '../desktop/sidebar020.mjs';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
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
