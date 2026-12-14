// Trusted bootstrap. This is a separate process, NOT an OS sandbox.
import {pathToFileURL} from 'node:url';
import {message,validateMessage,validateValue,validateResult,check,fail} from './protocol.mjs';
let module,manifest,revision,stopping=false,initialized=false;
const active=new Map(),seen=new Set();
function send(type,payload,id) {
 const m=message(type,payload,id); validateMessage(m,'worker');
 if(process.parentPort)process.parentPort.postMessage(m);
 else if (process.connected) process.send(m);
}
function error(e,id) {
 // Module errors are untrusted; do not leak stacks, filesystem paths or args.
 const code=/^[A-Z][A-Z0-9_]{0,63}$/.test(e?.code) ? e.code : 'MODULE_FAILED';
 send('error',{code,message:code,diagnosticRef:null},id);
}
const receive=m=>{handle(m).catch(e=>{if(m?.messageId)error(e,m.messageId);else process.exit(70);});};
if(process.parentPort)process.parentPort.on('message',event=>receive(event.data));
else process.on('message',receive);
async function handle(m) {
 validateMessage(m,'host');check(!seen.has(m.messageId),'MESSAGE_REPLAY');seen.add(m.messageId);
 check(seen.size <= 100000,'MESSAGE_LIMIT');
 const p=m.payload;
 if (m.type==='initialize') {
  check(!initialized && !module,'ALREADY_INITIALIZED');manifest=p.manifest;revision=p.revision;
  module=(await import(pathToFileURL(p.entry).href)).default;
  check(module && ['initialize','invoke','health','shutdown'].every(k=>typeof module[k]==='function'),'INVALID_MODULE');
  await module.initialize(structuredClone(p.settings));initialized=true;
  send('result',{requestType:m.type,data:{ready:true}},m.messageId);return;
 }
 check(initialized && !stopping,'NOT_READY');
 if (m.type==='describe') return send('result',{requestType:m.type,data:manifest},m.messageId);
 if (m.type==='health') return send('result',{requestType:m.type,data:await module.health()},m.messageId);
 if (m.type==='cancel') {
  const operation=active.get(p.targetId);operation?.abort();
  return send('result',{requestType:m.type,data:{cancelled:!!operation}},m.messageId);
 }
 if (m.type==='shutdown') {
  stopping=true;for(const ac of active.values())ac.abort();await module.shutdown();
  send('result',{requestType:m.type,data:{stopped:true}},m.messageId);
  if(process.parentPort)setImmediate(()=>process.exit(0));else process.disconnect();return;
 }
 const tool=manifest.tools.find(t=>t.name===p.tool);check(tool,'UNKNOWN_TOOL');
 validateValue(tool.inputSchema,p.args);check(p.context.moduleRevision===revision,'STALE_REVISION');
 check(p.context.deadline>Date.now(),'DEADLINE_EXCEEDED');
 const ac=new AbortController();active.set(m.messageId,ac);
 const timer=setTimeout(()=>ac.abort(),Math.max(1,p.context.deadline-Date.now()));
 try {
  const output=await module.invoke(p.tool,structuredClone(p.args),{...structuredClone(p.context),signal:ac.signal,progress:value=>{if(!ac.signal.aborted && active.has(m.messageId))send('progress',value,m.messageId);}});
  if(ac.signal.aborted)throw fail('CANCELLED');
  const result=validateResult({status:'succeeded',output,artifacts:[],sources:[],warnings:[],complete:true},tool);
  send('result',{requestType:m.type,data:result},m.messageId);
 } finally {clearTimeout(timer);active.delete(m.messageId);}
}
process.on('disconnect',()=>process.exit(0));
send('hello',{sdkVersion:'1.0.0'});
