// Only launched by the B044 isolated-profile tests; no production test flags.
import {createRequire} from 'node:module';
import {createBackgroundApproval} from '../core/background-approval.mjs';
import {RunQueue} from '../core/queue.mjs';
const require=createRequire(import.meta.url),{Store}=require('../desktop/store.cjs');
const [root,id,digest,cut]=process.argv.slice(2),store=new Store(root+'/store.sqlite');
const service=createBackgroundApproval({store,queue:new RunQueue(),clock:()=>Date.parse('2026-12-01T10:00Z')});
const record=store.record.bind(store);store.record=(run,type,detail)=>{record(run,type,detail);if(type==='background-v1:Receipt'&&JSON.parse(detail).outcome===cut)process.kill(process.pid,'SIGKILL')};
await service.respond(root,{id,digest,accept:true});throw Error('Required SIGKILL cut was not reached');
