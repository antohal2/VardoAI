import assert from 'node:assert/strict';

// Read-only witness after explicit host/UI setup. Never select by model or default:
// two connections may serve the same model, and a default change is not a switch.
export async function selectedDialogId(page, project, model, origin = 'http://127.0.0.1:1234') {
  const state = await page.evaluate(() => window.vardo.state());
  assert.equal(state.folder, project, 'unexpected selected project');
  const {activeDialogId, dialogs, connections} = state.dialogState;
  assert.ok(activeDialogId, 'configure the connection and select a dialog before sending');
  const dialog = dialogs.find(d => d.id === activeDialogId);
  assert.equal(dialog?.projectId, project, 'active dialog does not belong to selected project');
  assert.equal(dialog.legacy, 0, 'legacy history is not a send target');
  assert.ok(dialog.connectionId, 'active dialog lacks a connection');
  const connection = connections.find(c => c.connectionId === dialog.connectionId);
  assert.equal(connection?.model, model, 'unexpected model on the selected connection');
  assert.equal(connection.origin, origin, 'unexpected origin on the selected connection');
  return dialog.id;
}
