import test from 'node:test';
import assert from 'node:assert/strict';
import {digest, verdict, classify} from '../scripts/matrix028.mjs';

test('B146 inventory preserves duplicates and catches same-size substitutions', () => {
  assert.equal(digest(['a','b','a']),digest(['a','a','b']));
  assert.notEqual(digest(['a','b','a']),digest(['a','b','b']));
  assert.equal(verdict([],false),'FAIL');
});
test('B146 failures and unexplained skips outrank unavailable prerequisites', () => {
  const blocked = classify({file:'tests/codex-runtime.test.mjs',name:'runtime derives cache from real uid; refuses aliases and changed identity on cleanup',skip:'UID_CACHE_FORBIDDEN'});
  assert.equal(verdict([blocked],true),'BLOCKED');
  for (const flags of [{failed:true,skip:true},{todo:true},{skip:true}]) {
    const row=classify({file:'tests/documents.test.mjs',name:'unexpected',...flags});
    assert.equal(verdict([blocked,row],true),'FAIL');
  }
  assert.equal(verdict([classify({file:'tests/files.test.mjs',name:'ok'})],true),'PASS');
});
