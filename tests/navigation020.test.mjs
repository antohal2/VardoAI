import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {routes, navigation} from '../desktop/navigation020.mjs';

test('every B060 section remains reachable and returns to a single draft',()=>{
 const groups=fs.readFileSync(new URL('../desktop/stage3-shell.js',import.meta.url),'utf8').split('const GROUPS=')[1].split(';')[0];
 const ids=Array.from(groups.matchAll(/\['([a-z]+)',/g),m=>m[1]);
 assert.equal(ids.length,22);
 assert.deepEqual(Object.values(routes).flat().sort(),ids.sort());
 const nav=navigation();nav.open('chat','личный');
 for(const screen of ['project','overview','settings','search',...ids.filter(x=>x!=='chat')]){
  nav.open(screen);assert.equal(nav.current.screen,screen);nav.resume();assert.deepEqual(nav.current,{screen:'chat',key:'личный'});
 }
});
