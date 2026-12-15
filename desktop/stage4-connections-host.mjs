// Main only. A profile identifies an existing immutable B040 connection. It is not a credential.
import {createHash, randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {listModels, withLocalLMRoute} from '../core/lmstudio.mjs';
import dialogs from './dialogs-store.cjs';
import codex from './codex-route.cjs';

const fail = code => { throw Object.assign(Error(code), {code}); };
const shapes = {probe:[], rename:['name'], reserve:[], clearReserve:[], default:[], dialog:[]};
function routeKind(c) {
  if (codex.isCodex(c)) return 'codex-subscription';
  try { dialogs.validateLocalRoute({origin:c.origin,model:c.model}); return 'lmstudio'; } catch { return 'unsupported'; }
}
export function createStage4Connections({store,selectedProject,scopeVersion,guard,getCodexStatus,review,changed,aiObservations}) {
  if (!store?.db || [selectedProject,scopeVersion,guard,getCodexStatus,review,changed].some(f=>typeof f!=='function')) fail('CONNECTIONS_HOST_REQUIRED');
  const db=store.db;
  // Only additive host-owned metadata; no provider discovery or profile activation at startup.
  db.exec(`CREATE TABLE IF NOT EXISTS stage4_ai_profiles(connection TEXT PRIMARY KEY REFERENCES local_connections(id), name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS stage4_ai_reserve(project TEXT PRIMARY KEY REFERENCES projects(folder), connection TEXT NOT NULL REFERENCES local_connections(id));`);
  function snapshot(p) {
    if (!p || p!==selectedProject()) fail('STALE_PROJECT');
    const ds=store.dialogState(p), active=ds.dialogs.find(d=>d.id===ds.activeDialogId&&!d.legacy);
    const profiles=db.prepare(`SELECT c.id AS connectionId, c.model,c.origin,COALESCE(n.name,'') AS name FROM local_connections c LEFT JOIN stage4_ai_profiles n ON n.connection=c.id WHERE c.project=? ORDER BY c.rowid`).all(p).map(c=>({...c,kind:routeKind(c)}));
    const reserveId=db.prepare('SELECT connection FROM stage4_ai_reserve WHERE project=?').get(p)?.connection??null;
    const policy=db.prepare('SELECT revision,localOnly FROM privacy_policy WHERE project=?').get(p);
    const view={projectId:p,activeDialogId:ds.activeDialogId,activeConnectionId:active?.connectionId??null,defaultId:ds.defaultConnectionId,reserveId,localOnly:policy?.localOnly===1,profiles};
    // Measurements never change route authority/key or invalidate catalogue checks.
    return {...view,key:createHash('sha256').update(JSON.stringify([view,store.epochs(p),policy?.revision??0,scopeVersion()])).digest('hex'),profiles:profiles.map(c=>({...c,observation:aiObservations?.latest(p,c)??null}))};
  }
  function permit(p,c) {
    if(c.kind==='lmstudio') guard(p,{kind:c.kind,origin:c.origin});
    else if(c.kind==='codex-subscription') guard(p,{kind:c.kind});
    else fail('UNSUPPORTED_ROUTE');
  }
  function completed(p,c) {
    return db.prepare(`SELECT f.run,f.at FROM privacy_facts f JOIN run_dialog_bindings b ON b.run=f.run
      WHERE f.project=? AND b.connection=? AND f.recipient=? AND f.fact='provider_completed' ORDER BY f.at DESC LIMIT 1`).get(p,c.connectionId,c.kind);
  }
  async function request(event,r) {
    if(!r||typeof r!=='object'||Array.isArray(r)||!Object.hasOwn(shapes,r.operation)||
       Object.keys(r).sort().join()!==['operation','projectId','connectionId','key',...shapes[r.operation]].sort().join()||
       typeof r.projectId!=='string'||typeof r.connectionId!=='string'||typeof r.key!=='string') fail('INVALID_INPUT');
    const p=r.projectId, fresh=()=>{const v=snapshot(p);if(v.key!==r.key)fail('STALE_CONNECTION_VIEW');return v;};
    const v=fresh(), c=v.profiles.find(row=>row.connectionId===r.connectionId);if(!c)fail('UNKNOWN_CONNECTION');
    if(r.operation==='probe') {
      let result;
      store.checkCatalogModel?.(p,c);
      if(c.kind==='codex-subscription'&&store.providerStatus){
        result={state:store.providerStatus('codex',c.model)?'ready':'unverified',method:'catalogue'};
      } else if(c.kind==='codex-subscription') {
        // Metadata only: no start, DNS, authentication or external request. A session is not an inference receipt.
        const status=getCodexStatus(), receipt=completed(p,c);
        result={state:!status.available?'no_adapter':!status.authenticated?'auth_required':!receipt?'unverified':'ready',...(receipt?{completed:receipt}:{}),method:'session'};
      } else {
        permit(p,c);const start=performance.now();
        try { const models=await withLocalLMRoute(c,()=>listModels());
          result={state:models.includes(c.model)?'ready':'no_model',models:[...new Set(models.filter(m=>m.length<=200))].slice(0,200),method:'catalogue'};
        } catch(e) {result={state:e.code==='PROVIDER_HTTP_ERROR'&&/HTTP (401|403)$/.test(e.message)?'auth_required':'unavailable',method:'catalogue',code:e.code??'PROVIDER_UNREACHABLE'};}
        result.latencyMs=Math.round(performance.now()-start);
      }
      fresh();return {...result,projectId:p,connectionId:c.connectionId,key:r.key,checkedAt:Date.now()};
    }
    if(r.operation==='rename') {
      if(typeof r.name!=='string'||r.name.length>80||/[\u0000-\u001f\u007f]/.test(r.name))fail('INVALID_PROFILE_NAME');
      db.prepare('INSERT INTO stage4_ai_profiles VALUES(?,?) ON CONFLICT(connection) DO UPDATE SET name=excluded.name').run(c.connectionId,r.name.trim());
    } else if(r.operation==='reserve'||r.operation==='clearReserve') {
      if(r.operation==='reserve') {
        if(c.connectionId===v.defaultId||c.kind==='unsupported')fail('INVALID_RESERVE');
        db.prepare('INSERT OR REPLACE INTO stage4_ai_reserve VALUES(?,?)').run(p,c.connectionId);
      } else {if(v.reserveId!==c.connectionId)fail('STALE_CONNECTION_VIEW');db.prepare('DELETE FROM stage4_ai_reserve WHERE project=?').run(p);}
    } else {
      permit(p,c);
      const preview={project:p,action:r.operation==='default'?'Назначить для новых диалогов':'Открыть отдельный пустой диалог',previous:r.operation==='default'?v.defaultId:v.activeConnectionId,oldDialog:v.activeDialogId,recipient:{provider:c.kind,origin:c.origin,model:c.model,id:c.connectionId},now:'Ничего не передаётся. Старые диалоги, история, файлы и черновик не переносятся.',later:'Отдельная отправка: текст нового поручения и только отдельно разрешённый контекст. Согласие на смену адресата не даёт разрешения на передачу.'};
      if(await review(event,preview)!==true) fail('DENIED');
      fresh();permit(p,c);
      if(r.operation==='default') store.transaction(()=>{store.setDialogDefault(p,c.connectionId);if(c.connectionId===v.reserveId)db.prepare('DELETE FROM stage4_ai_reserve WHERE project=?').run(p);});
      else {
        // Never rebind an old dialog or change the default as a side effect of choosing a reserve.
        const id=randomUUID();store.transaction(()=>{db.prepare('INSERT INTO dialogs(id,project,connection,legacy,created) VALUES(?,?,?,0,?)').run(id,p,c.connectionId,Date.now());db.prepare('INSERT OR REPLACE INTO dialog_selection(project,dialog) VALUES(?,?)').run(p,id);});
        changed();return {projectId:p,dialogId:id,connectionId:c.connectionId};
      }
    }
    const next=snapshot(p);changed();return next;
  }
  return {snapshot,request};
}
