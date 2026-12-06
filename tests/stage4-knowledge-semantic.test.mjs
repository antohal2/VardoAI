import test from 'node:test';
import assert from 'node:assert/strict';
import {buildKnowledgeLSI,searchKnowledgeLSI,knowledgeTokens,LSI_LIMITS} from '../desktop/stage4-knowledge-semantic.mjs';
const english=['physician clinic diagnosis','doctor clinic diagnosis','doctor patient treatment','physician patient treatment','astronomer telescope galaxy','observer telescope galaxy','observer orbit planet','astronomer orbit planet'];
const documents=texts=>texts.map((text,i)=>({fragmentId:String(i),text}));
const ids=result=>result.items.map(x=>Number(x.fragmentId)).sort((a,b)=>a-b);

test('S13 LSI: zero-overlap result fragment is related through corpus, not lexical expansion',async()=>{
 const index=await buildKnowledgeLSI(documents(english));assert.equal(index.status,'ready');assert.equal(index.rank,2);
 const result=searchKnowledgeLSI(index,'physician');assert.deepEqual(ids(result),[0,1,2,3]);assert.equal(knowledgeTokens(english[2]).includes('physician'),false);assert.ok(result.items.find(x=>x.fragmentId==='2').score>=0.8);
 assert.deepEqual(ids(searchKnowledgeLSI(index,'astronomer')),[4,5,6,7]);assert.deepEqual(ids(searchKnowledgeLSI(index,'physician telescope')),[]);
 assert.deepEqual(searchKnowledgeLSI(index,'physician unseenword'),{status:'unavailable',reason:'QUERY_OUT_OF_VOCABULARY',items:[]});
});
test('S13 LSI: changed co-occurrence changes association despite same vocabulary; no built-in synonyms',async()=>{
 const changed=english.map(text=>text.replace(/physician|astronomer/g,term=>term==='physician'?'astronomer':'physician'));
 const index=await buildKnowledgeLSI(documents(changed));assert.equal(index.status,'ready');assert.deepEqual(ids(searchKnowledgeLSI(index,'physician')),[4,5,6,7]);assert.ok(!ids(searchKnowledgeLSI(index,'physician')).includes(2));
 const renamed=english.map(text=>text.replace(/\p{L}+/gu,term=>'synthetic'+[...new Set(english.join(' ').split(' '))].indexOf(term)));
 const permuted=await buildKnowledgeLSI(documents(renamed));assert.deepEqual(ids(searchKnowledgeLSI(permuted,'synthetic0')),[0,1,2,3],'arbitrary renaming preserves learned graph, not vocabulary meanings');
});
test('S13 LSI: limited Russian synthetic topic example; not a claim of general multilingual quality',async()=>{
 const texts=['врач клиника диагноз','доктор клиника диагноз','доктор пациент лечение','врач пациент лечение','астроном телескоп галактика','наблюдатель телескоп галактика','наблюдатель орбита планета','астроном орбита планета'];
 const index=await buildKnowledgeLSI(documents(texts));assert.equal(index.status,'ready');assert.deepEqual(ids(searchKnowledgeLSI(index,'ВРАЧ')),[0,1,2,3]);assert.equal(knowledgeTokens(texts[2]).includes('врач'),false);assert.deepEqual(ids(searchKnowledgeLSI(index,'врач телескоп')),[]);
 assert.equal(searchKnowledgeLSI(index,'врачу').reason,'QUERY_OUT_OF_VOCABULARY','no pretend morphology');
});
test('S13 LSI: tiny, uniform, and disconnected corpora are unavailable, never disguised lexical',async()=>{
 assert.equal((await buildKnowledgeLSI(documents(english.slice(0,5)))).reason,'CORPUS_TOO_SMALL');
 assert.equal((await buildKnowledgeLSI(documents(Array(8).fill('one uniform corpus text')))).reason,'NO_TOPIC_SEPARATION');
 const unrelated=Array.from({length:8},(_,i)=>'isolated'+i+' unique'+i);const disconnected=await buildKnowledgeLSI(documents(unrelated));assert.equal(disconnected.status,'unavailable');assert.equal(disconnected.reason,'NO_TOPIC_SEPARATION');assert.deepEqual(searchKnowledgeLSI(disconnected,'isolated0').items,[]);
});
test('S13 LSI: fixed memory/CPU admission caps, no truncated semantic sub-corpus',async()=>{
 assert.equal((await buildKnowledgeLSI(documents(Array(257).fill('bounded fragment')))).reason,'FRAGMENT_LIMIT');
 const vocabulary=Array.from({length:140},(_,d)=>Array.from({length:32},(_,i)=>'term'+(d*32+i)).join(' '));assert.equal((await buildKnowledgeLSI(documents(vocabulary))).reason,'TERM_LIMIT');
 const dense=Array.from({length:256},()=>Array.from({length:129},(_,i)=>'t'+i).join(' '));assert.equal((await buildKnowledgeLSI(documents(dense))).reason,'NONZERO_LIMIT');
 const bounded=await buildKnowledgeLSI(documents(english));assert.ok(bounded.operations<=LSI_LIMITS.operations);assert.ok(bounded.nonzeros<=LSI_LIMITS.nonzeros);
});
test('S13 LSI: in-progress decomposition yields and propagates stale guard instead of publishing',async()=>{
 let stale=false,calls=0;setImmediate(()=>{stale=true});
 await assert.rejects(buildKnowledgeLSI(documents(english),{guard(){calls++;if(stale)throw Object.assign(Error('revoked'),{code:'SOURCE_REVOKED'})}}),{code:'SOURCE_REVOKED'});assert.ok(calls>1);
});
test('S13 LSI: deterministic near-cap workload stays within admitted operation budget',{timeout:10000},async t=>{
 let seed=73;const corpus=Array.from({length:256},()=>{const terms=new Set();while(terms.size<128){seed=(Math.imul(seed,1664525)+1013904223)>>>0;terms.add('t'+(seed>>>16)%1024)}return [...terms].join(' ')});
 const before=performance.now(),index=await buildKnowledgeLSI(documents(corpus)),elapsed=performance.now()-before;t.diagnostic(JSON.stringify({status:index.status,reason:index.reason,operations:index.operations??'budget guard',elapsedMs:Math.round(elapsed),peakRSSBytes:process.resourceUsage().maxRSS*1024}));
 assert.ok(index.status==='ready'||['WORK_LIMIT','NO_TOPIC_SEPARATION','NOT_CONVERGED'].includes(index.reason));if(index.status==='ready')assert.ok(index.operations<=LSI_LIMITS.operations);
});
