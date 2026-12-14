import codex from './codex-route.cjs';
// Metadata-only continuity. Never query past prompts, answers, artifacts or tool results.
// A predecessor is not a source grant. Its ID stays in Core; the provider sees only
// that this is a continuation, then must request the current source anew.
export function codexProjection(store,folder,id,sourceId){
 const r=store.runRoute(id);if(!codex.isCodex(r)||store.db.prepare('select folder from runs where id=?').get(id)?.folder!==folder||store.dialogState(folder).activeDialogId!==r.dialogId)throw Error('STALE_DIALOG');
 const prev=store.db.prepare(`select prior.id from runs current join runs prior on prior.folder=current.folder and prior.file=current.file and prior.rowid<current.rowid join run_dialog_bindings b on b.run=prior.id where current.id=? and current.folder=? and prior.status='Завершено' and b.dialog=? and b.connection=? and b.model=? and b.origin=? and exists(select 1 from events e where e.run=prior.id and e.type='codex:source' and e.detail=?) order by prior.rowid desc limit 1`).get(id,folder,r.dialogId,r.connectionId,r.model,r.origin,JSON.stringify({sourceId}));return prev?{previousCompletedRun:prev.id}:null;
}
