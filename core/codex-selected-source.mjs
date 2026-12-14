import path from 'node:path';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import bindings from './bindings.cjs';
import {scopedFiles,fail,MAX_BYTES} from './files.mjs';
import {pinSelectedSource} from './selected-source.mjs';

// source.txt is a virtual selector, never resolved relative to the engine cwd.
export function selectedCodexSource({snapshot,file,projectContext,broker,signal,journal,derived=null,sourceSelection}){
 const folder=snapshot.projectId,lease=sourceSelection?pinSelectedSource({projectId:folder,file,source:sourceSelection,projectContext,signal}):null,resource=path.join(lease?.rootId??folder,file);
 const resolve=()=>{
  if(lease){lease.fresh();return [lease.rootId,lease.sourceId]}
  const p=projectContext();
  const root=p.roots.find(r=>r.folder===folder&&r.project===folder&&r.enabled);
  const source=p.sources.find(s=>s.file===file&&s.root===folder&&s.project===folder&&s.enabled);
  if(!root||!source?.id)throw fail('SCOPE_DENIED','Selected project source unavailable');
  bindings.verifyRoot(root);return [root.folder,source.id];
 };
 broker.fresh();const ids=resolve(),files=lease?.files??scopedFiles(folder,file),pin=files.metadata();let phase='ready',source;
 const read=()=>lease?lease.read():files.read(signal,true,pin);
 function checkSource(){if(!isDeepStrictEqual(resolve(),ids)||!isDeepStrictEqual(files.metadata(),pin))throw fail('STALE_SOURCE','Original Codex source no longer current')}
 function fresh(){broker.fresh();checkSource()}
 const prepareRead=()=>broker.prepare('files_read',{path:file},resource);
 return Object.freeze({fresh,checkSource,sourceId:ids[1],async reply(frame,deliver){
  if(phase!=='ready'||typeof frame?.callId!=='string'||!frame.callId||frame.callId.length>256||!isDeepStrictEqual(frame,{kind:'callback',callId:frame.callId,tool:'files_read',arguments:{path:'source.txt'}}))throw fail('INVALID_CODEX_CALLBACK','One exact selected read required');
  phase='reading';fresh();const action=prepareRead(),invocationId=action.invocation.invocationId;
  journal(broker.event('tool_call_requested',{callId:frame.callId,invocationId}));
  const grant=await broker.authorize(action,{purpose:'Передать выбранный источник подписочному Codex'});
  source=broker.dispatch(grant,guard=>{fresh();guard();return read()});
  journal(broker.event('tool_result',{invocationId}));fresh();
  if(derived&&source.sha256!==derived.sha256)throw fail('ARTIFACT_CHANGED','Managed report changed');
  const publish=derived?await derived.prepare():fn=>fn();publish(()=>{fresh();deliver({kind:'callback_result',callId:frame.callId,success:true,result:{path:'source.txt',text:source.text,sha256:source.sha256}})});phase='read';
 },async save(answer){
  if(phase!=='read'||typeof answer!=='string'||!answer.trim()||Buffer.byteLength(answer)>MAX_BYTES-4096)throw fail('INVALID_OUTPUT','Completed selected read and bounded final answer required');
  phase='saving';fresh();const name=`codex-${snapshot.runId}.md`,label=file.replace(/[\\\[\]]/g,'\\$&');
  const link=(lease?path.relative(folder,resource):file).split('/').map(encodeURIComponent).join('/');
  const markdown=`${answer.trim()}\n\n## Sources\n\n- [${label}](<${link}>) — sha256:${source.sha256}\n${lease?'\nSelected source: '+JSON.stringify(lease.ref)+'\n':''}`;
  const action=broker.prepare('files_create_markdown',{name,sha256:createHash('sha256').update(markdown).digest('hex')},path.join(folder,name));
  const grant=await broker.authorize(action,{name,markdown});fresh();
  const check=await broker.authorize(prepareRead(),{purpose:'Проверить ревизию выбранного источника перед записью Markdown'});
  const commit=derived?await derived.prepare():fn=>fn();const result=commit(()=>broker.dispatch(grant,guard=>files.create(name,markdown,source,signal,()=>broker.dispatch(check,readGuard=>{fresh();readGuard();return read()}),()=>{fresh();guard()})));
  phase='saved';return {...result,document:{lineage:[{rootId:ids[0],sourceId:ids[1],path:file,revision:source.sha256,document:false,readTool:'files_read',completeness:'complete'},...(derived?.lineage??[])],basis:'Codex with verified selected source',completeness:'complete'}};
 }});
}
