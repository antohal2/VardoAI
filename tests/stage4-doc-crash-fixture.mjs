// Synthetic child killed exactly after a real Core publication, before the
// document metadata continuation. Invoked only by stage4-doc-service.test.mjs.
import fs from 'node:fs';
import {Store} from '../desktop/store.cjs';
import {createStage4Documents} from '../desktop/stage4-documents.mjs';
import {makeRun} from '../core/contracts.mjs';
import {createToolBroker} from '../core/broker.mjs';
import {createFilesService} from '../core/files.mjs';
import {createArtifacts} from '../core/artifacts.mjs';
const [database,project,documentId,draftId,revision,marker]=process.argv.slice(2);
if(!database||!project||!marker)throw Error('Synthetic fixture arguments required');
const store=new Store(database),service=createStage4Documents({store}),runId=store.begin('SYNTHETIC_KILL_AFTER_PUBLICATION','Files v1','original.md',project),signal=new AbortController().signal;
const snapshot=makeRun({runId,projectId:project,model:'Files v1',connectionId:'files',...store.epochs(project)});store.record(runId,'v1:Run',JSON.stringify(snapshot));
const broker=createToolBroker({snapshot,currentEpochs:()=>store.epochs(project),policy:()=>store.policy(project),signal,journal:m=>store.record(runId,'v1:'+m.kind,JSON.stringify(m)),approve:()=>true});
const original=createFilesService({broker,projectId:project,projectContext:()=>store.project(project),currentEpochs:()=>store.epochs(project),signal});
const files={...original,async createDerived(...args){const result=await original.createDerived(...args);fs.writeFileSync(marker,result.path,{flag:'wx',mode:0o600});process.kill(process.pid,'SIGKILL');throw Error('unreachable');}};
const artifacts=createArtifacts({projectId:project,getRun:id=>store.db.prepare('select * from runs where id=?').get(id),getEvents:id=>store.db.prepare('select detail from events where run=? order by seq').all(id).map(e=>JSON.parse(e.detail)),record:(id,e)=>store.record(id,'artifact:'+e.kind,JSON.stringify(e)),projectContext:()=>store.project(project)});
await service.execute(project,{operation:'save',documentId,draftId,revision:Number(revision)},{runId,files,artifacts,fresh:broker.fresh});
throw Error('Synthetic kill did not happen');
