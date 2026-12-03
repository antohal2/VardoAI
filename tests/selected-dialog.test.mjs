import test from 'node:test';
import assert from 'node:assert/strict';
import {selectedDialogId} from './selected-dialog.mjs';

const origin = 'http://127.0.0.1:1235';
function state() {
  return {folder:'/A', dialogState:{activeDialogId:'d', defaultConnectionId:'other',
    dialogs:[{id:'d', projectId:'/A', connectionId:'c', legacy:0}],
    connections:[{connectionId:'other', model:'same', origin:'http://127.0.0.1:1234'},
      {connectionId:'c', model:'same', origin}]}};
}
const witness = s => selectedDialogId({evaluate:async()=>s}, '/A','same',origin);
test('helper checks the selected binding rather than the project default or first matching model',async()=>{
  assert.equal(await witness(state()),'d');
});
test('helper fails closed on wrong project, missing/foreign/legacy selection or changed connection',async()=>{
  for(const mutate of [s=>s.folder='/B', s=>s.dialogState.activeDialogId=null,
    s=>s.dialogState.dialogs[0].projectId='/B', s=>s.dialogState.dialogs[0].legacy=1,
    s=>s.dialogState.dialogs[0].connectionId='other', s=>s.dialogState.connections[1].model='different']) {
    const s=state(); mutate(s); await assert.rejects(witness(s));
  }
});
