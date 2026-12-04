import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';import {verify} from './b038-safe-cancel-verify.mjs';
const input=path.resolve(process.argv[2]),original=JSON.parse(await fs.readFile(input));assert.equal(original.mode,'green');await verify(original);
const mutations=[
 ['false physical claim',r=>r.physicalInput=true],
 ['missing native case',r=>r.cases.pop()],
 ['Escape approves',r=>r.cases.find(c=>c.action==='escape').probe.boxes[0].response=1],
 ['unsafe cancel target',r=>r.cases[0].probe.boxes[0].cancelId=1],
 ['Return did not dismiss',r=>r.cases.find(c=>c.action==='return').returnDismissed=false],
 ['hidden protected open',r=>r.cases.find(c=>c.action==='abort').probe.opens.push({file:'synthetic'})],
 ['forged durable grant',r=>r.cases[0].events.push({...r.cases[0].events[0],type:'approved_once'})],
 ['lost native Return equivalent',r=>r.cases[0].open.native.keyWindow.buttons.find(b=>b.tag===0).keyEquivalent='\x1b'],
 ['wrong parent',r=>r.cases[0].probe.boxes[0].parent=-99],
 ['unknown native response is consent',r=>r.cases.find(c=>c.action==='close').probe.boxes[0].response=1]
];
const results=[];for(const [name,mutate] of mutations){const r=structuredClone(original);mutate(r);await assert.rejects(verify(r));results.push({name,rejected:true});}
const out={input,verdict:'PASS_VERIFIER_MUTATION_CHECKS',results};await fs.writeFile(path.join(path.dirname(input),'verifier-mutation-checks.json'),JSON.stringify(out,null,2));console.log(JSON.stringify(out,null,2));
