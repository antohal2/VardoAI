import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {Store} from '../desktop/store.cjs';
import {settingValues} from '../sdk/settings.mjs';
import {readSettings,saveSettings} from '../desktop/module-settings.mjs';
const settings=[{key:'uppercase',label:'Верхний регистр',type:'boolean',default:false},{key:'separator',label:'Разделитель',type:'choice',choices:['space','dash'],default:'space'}];
const record={settings,installationId:'same-installation',revision:'a'.repeat(64)};
test('closed data-only declaration; complete bounded values only',()=>{
 assert.deepEqual(settingValues(settings),{uppercase:false,separator:'space'});
 for(const field of [{...settings[0],type:'secret'},{...settings[0],key:'constructor'},{...settings[1],default:'other'},{...settings[1],choices:['path/name']},{...settings[1],token:'hidden'}])assert.throws(()=>settingValues([field]));
 for(const values of [null,{uppercase:'false',separator:'space'},{uppercase:true},{uppercase:true,separator:'other'},{uppercase:true,separator:'space',approved:true}])assert.throws(()=>settingValues(settings,values));
});
test('settings persist per project, installation and revision; stale edit cannot apply',t=>{
 const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'module-settings-'))),a=path.join(dir,'A'),b=path.join(dir,'B'),db=path.join(dir,'state');fs.mkdirSync(a);fs.mkdirSync(b);let store=new Store(db);t.after(()=>{store.db.close();fs.rmSync(dir,{recursive:true})});store.createProject(a);store.createProject(b);
 const before={...store.epochs(a)},values={uppercase:true,separator:'dash'};saveSettings(store,a,record,before,values);assert.notDeepEqual(store.epochs(a),before);assert.throws(()=>saveSettings(store,a,record,before,values),/STALE/);store.db.close();store=new Store(db);
 assert.deepEqual(readSettings(store,a,record),values);for(const [p,rec] of [[b,record],[a,{...record,revision:'b'.repeat(64)}],[a,{...record,installationId:'new'}]])assert.deepEqual(readSettings(store,p,rec),settingValues(settings));
});
