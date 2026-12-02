import test from 'node:test';import assert from 'node:assert/strict';import {makeRun} from '../core/contracts.mjs';
test('B012 local Files run does not impersonate a provider connection',()=>{const r=makeRun({projectId:'/synthetic',model:'Files v1',connectionId:'files'});assert.equal(r.connectionId,'files');});
