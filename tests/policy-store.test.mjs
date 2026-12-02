import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {Store} from '../desktop/store.cjs';
test('durable scoped policies and autonomy survive restart, isolate projects, bump epochs; malformed rules rejected',()=>{
 const dir=fs.mkdtempSync(path.join(process.env.HOME,'.hermes/cache/scratch','broker-store-')),db=path.join(dir,'db');let s=new Store(db);s.select('/A');s.select('/B');
 const prior=s.epochs('/A').capabilityEpoch;
 const id=s.setPolicy('/A',{scope:'project',project:'/A',resource:'',tool:'files_read',decision:'deny'});
 assert.equal(s.policy('/A').rules[0].id,id);assert.equal(s.policy('/B').rules.length,0);assert.ok(s.epochs('/A').capabilityEpoch>prior);
 s.setMode('/A','confirm');s.setPolicy('/A',{scope:'global',project:null,resource:'',tool:'*',decision:'ask'});assert.equal(s.policy('/B').rules.length,1);
 assert.throws(()=>s.setPolicy('/A',{scope:'project',project:'/B',resource:'',tool:'*',decision:'allow'}));
 assert.throws(()=>s.setPolicy('/A',{scope:'project',project:'/A',resource:'',tool:'files_read',decision:'allow',approved:true}));
 s.close();s=new Store(db);assert.equal(s.policy('/A').mode,'confirm');assert.equal(s.policy('/A').rules.length,2);assert.equal(s.policy('/B').mode,'rules');s.removePolicy('/A',id);assert.equal(s.policy('/A').rules.length,1);s.close();
});