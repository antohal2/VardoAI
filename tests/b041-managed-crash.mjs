// Synthetic process-death cuts, never part of packaged runtime.
import {Store} from '../desktop/store.cjs';import {createStage4Documents} from '../desktop/stage4-documents.mjs';
const [file,project,documentId,draftId,revision,cut]=process.argv.slice(2),store=new Store(file),service=createStage4Documents({store}),runId=store.begin('B041 crash fixture','Core local','',project);
const record=store.record.bind(store);store.record=(id,type,body)=>{if(type==='managed:Receipt'&&cut==='before')process.kill(process.pid,'SIGKILL');return record(id,type,body)};
const transaction=store.transaction.bind(store);store.transaction=fn=>{const r=transaction(fn);if(cut==='after')process.kill(process.pid,'SIGKILL');return r};
await service.execute(project,{operation:'save',documentId,draftId,revision:Number(revision)},{runId,files:{},artifacts:{},approve:async()=>true,fresh:()=>{}});
throw Error('Cut not reached');
