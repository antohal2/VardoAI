// Synthetic Core-only session rotation; no Codex/model/provider is contacted.
import test from 'node:test';
import assert from 'node:assert/strict';
import {makeRun, channel} from '../core/contracts.mjs';

test('B003 synthetic session rotate rejects prior invocation on new channel and revoked old channel', () => {
  const epochs = {contextEpoch: 1, capabilityEpoch: 1};
  const oldRun = makeRun({projectId:'/synthetic-b003', model:'fixture', ...epochs});
  const oldChannel = channel(oldRun, () => epochs);
  const oldInvocation = oldChannel.invocation('files_read', {path:'source.txt'});
  epochs.contextEpoch++;
  epochs.capabilityEpoch++;
  const nextRun = makeRun({projectId:'/synthetic-b003', model:'fixture', ...epochs});
  const nextChannel = channel(nextRun, () => epochs);
  assert.notEqual(oldRun.sessionId, nextRun.sessionId);
  let effects = 0;
  assert.throws(() => oldChannel.dispatch(oldInvocation, () => effects++), {code:'STALE_EPOCH'});
  assert.throws(() => nextChannel.dispatch(oldInvocation, () => effects++), {code:'UNBOUND_INVOCATION'});
  const current = nextChannel.invocation('files_read', {path:'source.txt'});
  nextChannel.dispatch(current, () => effects++);
  assert.equal(effects, 1);
});
