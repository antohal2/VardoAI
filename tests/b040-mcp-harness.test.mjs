import test from 'node:test';import assert from 'node:assert/strict';
import {heldNativeAnswer} from './b040-native-answer.mjs';
test('native observer preserves first affirmative answer after Core cleanup abort',async()=>{const row={},ac=new AbortController(),held=heldNativeAnswer(row,ac.signal);held.answer(1);assert.deepEqual(await held.promise,{response:1});ac.abort();assert.equal(row.answer,1);assert.equal(row.abortAfterSettlement,true)});
test('native observer retains refusal when a synthetic late affirmative arrives',async()=>{const row={},ac=new AbortController(),held=heldNativeAnswer(row,ac.signal);ac.abort();held.answer(1);assert.deepEqual(await held.promise,{response:0});assert.equal(row.answer,0);assert.deepEqual(row.lateAnswers,[1])});
