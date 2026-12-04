import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';import {verify} from './b038-native-focus-verify.mjs';
const file=path.resolve(process.argv[2]),original=JSON.parse(await fs.readFile(file,'utf8'));await verify(original);
const mutations=[
 ['false physical PASS',r=>r.physicalInput=true],
 ['dropped case',r=>r.cases.pop()],
 ['duplicate identity',r=>r.cases[1].id=r.cases[0].id],
 ['false Return success',r=>r.cases[0].returnDismissed=true],
 ['wrong native key window',r=>r.cases[0].openSettled.native.keyWindow.class='ElectronNSWindow'],
 ['hidden protected open',r=>r.cases[0].probe.opens.push({file:'synthetic'})],
 ['changed durable result',r=>r.cases[0].runs[0].status='Завершено'],
 ['wrong native answer',r=>r.cases.find(c=>c.observer).probe.boxes[0].response=1],
 ['missing positive control',r=>r.cases.at(-1).cancelId=0],
];
const rejected=[];for(const [name,mutate] of mutations){const r=structuredClone(original);mutate(r);await assert.rejects(()=>verify(r));rejected.push(name)}
const out={input:file,validOriginal:'PASS',rejectedCount:rejected.length,rejected};await fs.writeFile(path.join(path.dirname(file),'verifier-mutation-checks.json'),JSON.stringify(out,null,2));console.log(JSON.stringify(out,null,2));
