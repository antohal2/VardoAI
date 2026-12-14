import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import childProcess from 'node:child_process';
import {fileURLToPath} from 'node:url';
import bindings from './bindings.cjs';
import {validateFilesRequest} from './contracts.mjs';
import {safeCSV} from './artifacts.mjs';
import {parseDocument,DOCUMENT_LIMITS,documentHelperPath} from './documents.mjs';
import {createTextComparison} from './stage4-file-compare.mjs';

export const MAX_BYTES = 1024 * 1024;
export const fail = (code, message) => Object.assign(new Error(message), {code});
export const checkCancelled = signal => { if (signal?.aborted) throw fail('CANCELLED', 'Run cancelled before dispatch'); };
const hash = data => createHash('sha256').update(data).digest('hex');
const same = (a,b) => a.dev === b.dev && a.ino === b.ino;

// This is an application scope, NOT an OS sandbox. Sync dispatch intentionally
// leaves no JS callback/await between final validation and filesystem open.
export function scopedFiles(folder, file, {outputFolder=folder}={}) {
  if (typeof folder !== 'string' || !path.isAbsolute(folder) || folder.includes('\0')) throw fail('SCOPE_DENIED','Absolute selected folder required');
  if (typeof file !== 'string' || !file || path.isAbsolute(file) || file.includes('\\') || file.includes('\0') || file.split('/').some(p => !p || p === '.' || p === '..')) throw fail('SCOPE_DENIED','File must be a plain relative path inside selected folder');
  if (!['.txt','.md','.markdown','.csv','.json','.log','.yaml','.yml'].includes(path.extname(file).toLowerCase())) throw fail('UNSUPPORTED_FILE','Only bounded UTF-8 text files are supported in this slice');
  folder = path.resolve(folder);
  const source = path.join(folder, file);
  const ancestors = [];
  function components(target) {
    let current = path.parse(target).root;
    return target.slice(current.length).split(path.sep).filter(Boolean).map(part => {current = path.join(current,part); return current;});
  }
  function directorySnapshot(target) {
    return components(target).map(p => {
      let stat; try { stat = fs.lstatSync(p); } catch {throw fail('SCOPE_DENIED','Selected directory unavailable');}
      if (stat.isSymbolicLink() || !stat.isDirectory()) throw fail('SCOPE_DENIED','Symlink or non-directory in selected scope');
      return {path:p, stat};
    });
  }
  ancestors.push(...directorySnapshot(path.dirname(source)));
  if(outputFolder!==folder)ancestors.push(...directorySnapshot(outputFolder));
  function validate() {
    for (const saved of ancestors) {
      let now; try {now = fs.lstatSync(saved.path);} catch {throw fail('SCOPE_DENIED','Scope disappeared');}
      if (now.isSymbolicLink() || !now.isDirectory() || !same(saved.stat, now)) throw fail('SCOPE_DENIED','Selected scope changed');
    }
  }
  // Metadata-only pinning never opens source content. Nanosecond revisions and
  // parent identities reject replacement, in-place changes and scope swaps.
  const revision=st=>Object.fromEntries(['dev','ino','size','mtimeNs','ctimeNs','mode','nlink'].map(k=>[k,String(st[k])]));
  function metadata(){
    validate();let st;try{st=fs.lstatSync(source,{bigint:true})}catch{throw fail('SOURCE_UNAVAILABLE','Selected source unavailable')}
    if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1n)throw fail('SCOPE_DENIED','Source must be regular and non-linked');
    if(st.size>BigInt(MAX_BYTES))throw fail('FILE_TOO_LARGE','Source exceeds 1 MiB');
    return {...revision(st),ancestors:ancestors.map(a=>({path:a.path,dev:String(a.stat.dev),ino:String(a.stat.ino)}))};
  }
  function read(signal, stable=false, expectedMetadata) {
    checkCancelled(signal); validate();
    if(expectedMetadata&&JSON.stringify(metadata())!==JSON.stringify(expectedMetadata))throw fail('STALE_SOURCE','Source metadata changed before consented read');
    let info; try {info = fs.lstatSync(source);} catch {throw fail('SOURCE_UNAVAILABLE','Selected source unavailable');}
    if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1) throw fail('SCOPE_DENIED','Source must be a regular, non-linked file');
    if (info.size > MAX_BYTES) throw fail('FILE_TOO_LARGE','Source exceeds 1 MiB');
    let fd;
    try {
      fd = fs.openSync(source, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
      const opened = fs.fstatSync(fd);
      if(expectedMetadata&&JSON.stringify(revision(fs.fstatSync(fd,{bigint:true})))!==JSON.stringify(Object.fromEntries(Object.entries(expectedMetadata).filter(([k])=>k!=='ancestors'))))throw fail('STALE_SOURCE','Source changed during consented open');
      if (!opened.isFile() || !same(info,opened)) throw fail('SCOPE_DENIED','Source changed during open');
      const buffer = Buffer.alloc(MAX_BYTES + 1);
      let count = 0, n;
      do {n = fs.readSync(fd, buffer, count, buffer.length-count, null); count += n;} while (n && count < buffer.length);
      if (count > MAX_BYTES) throw fail('FILE_TOO_LARGE','Source exceeds 1 MiB');
      const data = buffer.subarray(0,count);
      let text; try {text = new TextDecoder('utf-8',{fatal:true}).decode(data);} catch {throw fail('UNSUPPORTED_FILE','Source is not UTF-8 text');}
      if (text.includes('\0')) throw fail('UNSUPPORTED_FILE','Binary source denied');
      validate(); checkCancelled(signal);
      if(stable){const after=fs.fstatSync(fd);if(after.size!==opened.size||after.size!==count||after.mtimeMs!==opened.mtimeMs||after.ctimeMs!==opened.ctimeMs)throw fail('STALE_SOURCE','Source changed during snapshot extraction; retry from a new read');}
      if(expectedMetadata&&JSON.stringify(metadata())!==JSON.stringify(expectedMetadata))throw fail('STALE_SOURCE','Source changed during consented read');
      return Object.freeze({path:file, text, sha256:hash(data), identity:opened});
    } finally {if (fd !== undefined) fs.closeSync(fd);}
  }
  function create(name, markdown, snapshot, signal, readSource=()=>read(signal),beforeCreate=()=>{}) {
    if (typeof name !== 'string' || path.basename(name) !== name || !name.endsWith('.md') || Buffer.byteLength(markdown) > MAX_BYTES) throw fail('INVALID_OUTPUT','Invalid Markdown output');
    checkCancelled(signal); validate();
    const current = readSource();
    if (!same(current.identity, snapshot.identity) || current.sha256 !== snapshot.sha256) throw fail('STALE_SOURCE','Source changed after read; a fresh run and approval are required');
    checkCancelled(signal); validate();
    const destination = path.join(outputFolder,name);
    let fd;
    beforeCreate();
    try {
      fd = fs.openSync(destination, fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
    } catch (e) {
      if (e.code === 'EEXIST' || e.code === 'ELOOP') throw fail('DESTINATION_EXISTS','Destination already exists; no overwrite performed');
      throw e;
    }
    try {
      fs.writeFileSync(fd,markdown,'utf8'); fs.fsyncSync(fd);
      validate();
      const created = fs.fstatSync(fd), named = fs.lstatSync(destination);
      if (!named.isFile() || named.isSymbolicLink() || !same(created,named)) throw new Error('Destination identity changed');
      const expected = Buffer.from(markdown,'utf8'), saved = Buffer.alloc(expected.length);
      let count = 0;
      while (count < saved.length) {
        const n = fs.readSync(fd,saved,count,saved.length-count,count);
        if (!n) throw new Error('Read-back truncated'); count += n;
      }
      if (!saved.equals(expected) || created.size !== expected.length) throw new Error('Read-back mismatch');
      fs.closeSync(fd); fd = undefined;
      const directory=fs.openSync(outputFolder,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
      try{fs.fsyncSync(directory)}finally{fs.closeSync(directory)}
      return {path:destination, markdown, fileIdentity:`${created.dev}:${created.ino}`};
    } catch (e) {
      throw Object.assign(fail('WRITE_UNKNOWN','Create dispatched but persistence/read-back not confirmed; inspect path before retry'), {path:destination, cause:e});
    } finally { if (fd !== undefined) fs.closeSync(fd); }
  }
  return Object.freeze({read,create,metadata,folder,file});
}

// Files v1 adapter: all effects share the same broker as provider/extension tools.
// A native helper supplies descriptor-relative no-follow opens and RENAME_EXCL.
// There is deliberately no unsafe check-hash + ordinary-rename update fallback.
export function createFilesService({broker,projectId,projectContext,signal,documentHelper=documentHelperPath,nativeHelper=fileURLToPath(new URL('./files-helper',import.meta.url)).replace('/app.asar/','/app.asar.unpacked/'),cursors=new Map(),currentEpochs=()=>({})}){
 const textExtensions=new Set(['.txt','.md','.markdown','.csv','.json','.log','.yaml','.yml','.js','.mjs','.cjs','.ts','.tsx','.jsx','.py','.swift','.c','.h','.css','.html','.xml','.sh']);
 const rootFor=id=>{broker.fresh();const p=projectContext();if(p?.projectId!==projectId)throw fail('SCOPE_DENIED','Project binding changed');const r=p.roots.find(r=>r.project===projectId&&r.folder===id&&r.enabled);if(!r)throw fail('SCOPE_DENIED','Root is not enabled for this project');try{bindings.verifyRoot(r)}catch{throw fail('SCOPE_DENIED','Root identity changed or unavailable')}return structuredClone(r)};
 const canonicalResource=(root,relative='')=>{
  let current=root.folder;const parts=relative?relative.split('/'):[];
  for(const [index,part] of parts.entries()){
   current=path.join(current,part);let st;try{st=fs.lstatSync(current)}catch(error){if(error.code==='ENOENT'&&index===parts.length-1)return current;throw fail('SCOPE_DENIED','Resource parent unavailable')}
   if(st.isSymbolicLink()||(index<parts.length-1&&!st.isDirectory()))throw fail('SCOPE_DENIED','Symlink or non-directory component denied');
   if(fs.realpathSync.native(current)!==current)throw fail('SCOPE_DENIED','Non-canonical path spelling denied; use the actual filesystem name');
  }
  return current;
 };
 const native=(request,mutating=false)=>{
  const child=childProcess.spawnSync(nativeHelper,[],{input:JSON.stringify(request),encoding:'utf8',timeout:15000,maxBuffer:8*MAX_BYTES,env:{LANG:'en_US.UTF-8'},windowsHide:true});
  let value;try{if(child.error||child.signal||child.status!==0)throw Error('Helper did not finish');value=JSON.parse(child.stdout);if(typeof value?.ok!=='boolean')throw Error('Invalid helper response');
   if(value.ok){
    const validHash=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
    if(request.operation==='list'){
     if(!Array.isArray(value.items)||value.items.length>512||typeof value.truncated!=='boolean'||value.items.some(e=>!e||typeof e.name!=='string'||!e.name||['.','..'].includes(e.name)||e.name.includes('/')||e.name.includes('\0')||!['file','directory','symlink','other'].includes(e.type)))throw Error('Invalid listing response');
    }else{
     if(value.completeness!=='complete'||!validHash(value.sha256)||value.revision!==value.sha256)throw Error('Missing verified revision');
     if(request.operation==='read_document'&&(typeof value.base64!=='string'||value.base64.length>Math.ceil(MAX_BYTES/3)*4||typeof value.identity!=='string'||!/^\d+:\d+:\d+:\d+:\d+:\d+:\d+$/.test(value.identity)||Buffer.from(value.base64,'base64').toString('base64')!==value.base64||hash(Buffer.from(value.base64,'base64'))!==value.sha256))throw Error('Invalid document snapshot');
     if(request.operation==='read_text'&&(typeof value.text!=='string'||Buffer.byteLength(value.text)>MAX_BYTES||hash(Buffer.from(value.text,'utf8'))!==value.sha256))throw Error('Invalid read response');
     if(request.operation==='write_text'&&(value.sha256!==hash(Buffer.from(request.text,'utf8'))||typeof value.fileIdentity!=='string'||!/^\d+:\d+$/.test(value.fileIdentity)))throw Error('Create readback mismatch');
     if(request.operation==='move'&&(value.sha256!==request.expectedRevision||value.sourceAbsent!==true))throw Error('Move readback/source absence unconfirmed');
    }
   }
  }catch(cause){throw Object.assign(fail(mutating?'WRITE_UNKNOWN':'FILE_IO',mutating?'Mutation helper outcome unconfirmed; inspect both paths before retry':'Filesystem helper did not return a verified response'),{cause})}
  if(!value.ok)throw Object.assign(fail(value.code,value.message),value.currentRevision?{currentRevision:value.currentRevision}:{});
  delete value.ok;return value;
 };
 // Reuse the native stable descriptor snapshot for text as well: the old
 // read_text response had a hash but no file identity or in-read revision pin.
 function readTextSnapshot(s,search=null){
  const root=rootFor(s.rootId),resource=canonicalResource(root,s.path);
  if(search&&projectContext().sources?.some(x=>x.root===s.rootId&&x.file===s.path&&!x.enabled))throw fail('SOURCE_REVOKED','Source revoked');
  const r=native({operation:'read_document',root,path:s.path,expectedRevision:null});
  let text;try{text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.from(r.base64,'base64'))}catch{throw fail('UNSUPPORTED_FILE','Source is not UTF-8 text')}
  if(text.includes('\0'))throw fail('UNSUPPORTED_FILE','Binary source denied');
  const {base64,...metadata}=r;return {...metadata,text,path:resource,encoding:'UTF-8'};
 }
 const compareText=createTextComparison({broker,rootFor,canonicalResource,projectContext,textExtensions,extension:path.extname,readTextSnapshot});
 async function invoke(request,effect,resources,preview={},parent=null){
  const {operation,text,...args}=request;if(operation==='write_text')args.sha256=hash(Buffer.from(text,'utf8'));
  // Starting inside a subtree must not bypass an exact list deny on an ancestor.
  if(operation==='list'&&parent&&args.path){
   for(let p=path.dirname(resources[0]);;p=path.dirname(p)){
    resources.push(p);if(p===args.rootId||p===path.dirname(p))break;
   }
  }
  const a=broker.prepare('files_'+operation,args,resources[0],resources),g=await broker.authorize(a,preview,parent);
  return broker.dispatch(g,guard=>{const currentRoot=rootFor(request.rootId);canonicalResource(currentRoot,path.relative(currentRoot.folder,resources[0]));if(request.destinationRootId){const destinationRoot=rootFor(request.destinationRootId);canonicalResource(destinationRoot,request.destination)}guard();return effect(guard)});
 }
 function page(request,items,warnings,truncated){
  const selected=items.slice(0,request.limit),rest=items.slice(request.limit);let continuation=null;
  if(rest.length){if(cursors.size>=32)cursors.delete(cursors.keys().next().value);continuation=randomUUID();cursors.set(continuation,{binding:binding(request),expires:Date.now()+120000,items:rest,warnings,truncated});}
  return {items:selected,warnings,continuation,truncated,completeness:truncated||warnings.length?'partial':'complete',snapshot:true};
 }
 function binding(request){const {cursor,limit,...scope}=request;return JSON.stringify({projectId,scope,root:rootFor(request.rootId),epochs:currentEpochs()})}
 async function execute(input,nested=false,beforeMutation=()=>{},parent=null){
  const request=structuredClone(input);validateFilesRequest(request);if(request.operation==='write_text'&&path.extname(request.path).toLowerCase()==='.csv'){request.text=safeCSV(request.text);validateFilesRequest(request)}broker.fresh();const root=rootFor(request.rootId),resource=canonicalResource(root,request.path??'');
  const readonly=['read_text','list','search_paths','search_text'].includes(request.operation);
  if(['read_text','write_text'].includes(request.operation)&&!textExtensions.has(path.extname(request.path).toLowerCase()))throw fail('UNSUPPORTED_FILE','Only bounded UTF-8 text formats supported');
  try{
   if(request.operation==='extract_document'){
    const format=path.extname(request.path).slice(1).toLowerCase();if(!['pdf','docx','xlsx'].includes(format))throw fail('UNSUPPORTED_DOCUMENT','Only bounded read-only PDF/DOCX/XLSX supported');
    const {operation,...args}=request,action=broker.prepare('files_extract_document',args,resource),grant=await broker.authorize(action,{purpose:'read-only document extraction',summary:JSON.stringify(request)});
    return await broker.dispatchRead(grant,async guard=>{
     const snapshot=()=>{const currentRoot=rootFor(request.rootId);canonicalResource(currentRoot,request.path);guard();return native({operation:'read_document',root:currentRoot,path:request.path,expectedRevision:request.expectedRevision})};
     const source=snapshot(),parsed=await parseDocument({base64:source.base64,format,signal,helper:documentHelper});
     // Do not publish a result for a revoked, replaced or modified source.
     guard();const after=snapshot();if(after.identity!==source.identity||after.sha256!==source.sha256)throw fail('STALE_SOURCE','Selected source changed while parsing; retry explicitly');guard();
     return {...parsed,path:resource,identity:source.identity,sha256:source.sha256,revision:source.revision,units:parsed.units.map(unit=>({...unit,source:{...unit.source,locator:resource,rootId:request.rootId,path:request.path,revision:source.revision}}))};
    });
   }
   if(request.operation==='read_text'||request.operation==='write_text'||request.operation==='move'){
    const destinationRoot=request.operation==='move'?rootFor(request.destinationRootId):null;
    const destination=destinationRoot?canonicalResource(destinationRoot,request.destination):resource;
    return await invoke(request,guard=>{try{beforeMutation();guard();return request.operation==='read_text'?readTextSnapshot(request,parent):{...native({...request,root,...(destinationRoot?{destinationRoot}:{})},!readonly),path:destination}}catch(error){if(error.code==='WRITE_UNKNOWN')error.path=destination;throw error}},destinationRoot?[resource,destination]:[resource],{purpose:request.operation,summary:request.operation==='write_text'?`UTF-8 bytes: ${Buffer.byteLength(request.text)}; expected revision: ${request.expectedRevision??'absent'}`:JSON.stringify(request),...(request.operation==='write_text'?{text:request.text}:{})},parent);
   }
   if(request.cursor){
    const saved=cursors.get(request.cursor);if(!saved||saved.expires<Date.now()||saved.binding!==binding(request))throw fail('INVALID_CURSOR','Expired or mismatched snapshot cursor');
    return await invoke(request,()=>{cursors.delete(request.cursor);return page(request,saved.items,saved.warnings,saved.truncated)},[resource]);
   }
   if(request.operation==='list')return await invoke(request,()=>{const r=native({operation:'list',root,path:request.path});return page(request,r.items.sort((a,b)=>a.name.localeCompare(b.name)),[],r.truncated)},[resource]);
   // Authorize the root search BEFORE traversal or extraction, then authorize every
   // directory and every content read independently (including narrower denies).
   const {operation,...args}=request,outer=broker.prepare('files_'+operation,args,resource,resource===root.folder?[resource]:[resource,root.folder]);
   const grant=await broker.authorize(outer,{purpose:operation,summary:JSON.stringify(request.query)});
   const search=broker.searchParent?.(grant);
   const live=()=>{broker.fresh();rootFor(request.rootId)};
   const items=[],warnings=[];let visited=0,truncated=false,outputBytes=0;
   async function walk(dir,depth){
    if(search){await new Promise(resolve=>setTimeout(resolve,0));live()}
    if(depth>8||visited>=512||outputBytes>=MAX_BYTES){truncated=true;return;}
    let listing;try{listing=await invoke({operation:'list',rootId:request.rootId,path:dir,limit:100,cursor:null},()=>native({operation:'list',root,path:dir}),[path.join(root.folder,dir)],{},search)}catch(e){if(['CANCELLED','STALE_EPOCH'].includes(e.code))throw e;warnings.push({path:dir,code:e.code??'FILE_IO'});return}
    truncated ||= listing.truncated;
    for(const entry of listing.items.sort((a,b)=>a.name.localeCompare(b.name))){
     if(++visited>512||outputBytes>=MAX_BYTES){truncated=true;break;}const relative=dir?dir+'/'+entry.name:entry.name;
     if(entry.type==='symlink'||entry.type==='other'){warnings.push({path:relative,code:'SKIPPED_UNSAFE_TYPE'});continue;}
     if(entry.type==='directory'){await walk(relative,depth+1);continue;}
     if(operation==='search_paths'){
      if(relative.includes(request.query)){try{await invoke(request,()=>null,[path.join(root.folder,relative)]);items.push({path:relative});outputBytes+=Buffer.byteLength(relative)}catch(e){if(['CANCELLED','STALE_EPOCH'].includes(e.code))throw e;warnings.push({path:relative,code:e.code??'FILE_IO'})}}
     }else if(textExtensions.has(path.extname(relative).toLowerCase())){
      try{if(search){await new Promise(resolve=>setTimeout(resolve,0));live()}await invoke(request,()=>null,[path.join(root.folder,relative)],{},search);const read=await execute({operation:'read_text',rootId:request.rootId,path:relative},true,undefined,search);for(const [i,line] of read.text.split('\n').entries()){if(line.includes(request.query)){const excerpt=line.slice(0,512);items.push({path:relative,line:i+1,text:excerpt,sha256:read.sha256});outputBytes+=Buffer.byteLength(excerpt)+relative.length+100;if(items.length>=512||outputBytes>=MAX_BYTES){truncated=true;break;}}}}catch(e){if(['CANCELLED','STALE_EPOCH'].includes(e.code))throw e;warnings.push({path:relative,code:e.code??'FILE_IO'})}
     }
    }
   }
   await walk(request.path??'',0);return broker.dispatch(grant,guard=>{live();guard();return page(request,items,warnings,truncated)});
  }catch(e){if(!nested)broker.cancelPending(e);throw e}
 }
 const sourceAction=async s=>{const root=rootFor(s.rootId),resource=canonicalResource(root,s.path),tool=s.document?'files_extract_document':s.readTool==='files_read'?'files_read':'files_read_text',args=s.document?{rootId:s.rootId,path:s.path,expectedRevision:s.revision}:tool==='files_read'?{path:s.path}:{rootId:s.rootId,path:s.path};return {s,grant:await broker.authorize(broker.prepare(tool,args,resource),{purpose:'Source revision validation for derived artifact'})}};
 const sourceSnapshot=({s,grant})=>broker.dispatch(grant,guard=>{const root=rootFor(s.rootId);canonicalResource(root,s.path);if(projectContext().sources?.some(x=>x.root===s.rootId&&x.file===s.path&&!x.enabled))throw fail('SOURCE_REVOKED','Source revoked');guard();return native({operation:'read_document',root,path:s.path,expectedRevision:s.revision})});
 // Trusted Core-only continuation runs immediately after the final synchronous
 // source snapshots, before any async caller continuation can invalidate them.
 async function prepareSources(sources){
  const checks=[];for(const s of sources)checks.push(await sourceAction(s));
  return use=>{for(const entry of checks)sourceSnapshot(entry);broker.fresh();
   // Recheck after journaling, synchronously adjacent to the trusted use.
   for(const s of sources){const root=rootFor(s.rootId);canonicalResource(root,s.path);if(s.sourceId&&!projectContext().sources.some(x=>x.id===s.sourceId&&x.enabled&&x.root===s.rootId&&x.file===s.path))throw fail('SOURCE_REVOKED','Source revoked');native({operation:'read_document',root,path:s.path,expectedRevision:s.revision})}
   broker.fresh();return use()};
 }
 async function verifySources(sources,use=()=>{}){for(const s of sources)sourceSnapshot(await sourceAction(s));broker.fresh();return use()}
 async function createDerived(request,sources,beforeCreate=()=>{}){
  validateFilesRequest(request);if(request.operation!=='write_text'||request.expectedRevision!==null||typeof beforeCreate!=='function')throw fail('INVALID_INPUT','Derived artifacts require a new destination');
  const checks=[];for(const s of sources)checks.push(await sourceAction(s));
  // Private trusted continuation only: bind document head/draft revisions again
  // after consent and source checks, synchronously adjacent to native publication.
  return execute(request,false,()=>{for(const entry of checks)sourceSnapshot(entry);broker.fresh();const result=beforeCreate();if(result&&typeof result.then==='function')throw fail('ASYNC_EFFECT','Derived publication guard must be synchronous');broker.fresh()});
 }
 async function readDerived(request,sources){validateFilesRequest(request);if(request.operation!=='read_text')throw fail('INVALID_INPUT','Read-only target required');const checks=[];for(const s of sources)checks.push(await sourceAction(s));return execute(request,false,()=>{for(const entry of checks)sourceSnapshot(entry);broker.fresh()})}
 return Object.freeze({execute,compareText,createDerived,readDerived,verifySources,prepareSources,capabilities:Object.freeze({version:1,documents:DOCUMENT_LIMITS,maxBytes:MAX_BYTES,encoding:'UTF-8',create:'staged_atomic_no_replace',update:'unsupported_atomic_replace',move:'same_device_atomic_no_replace',crossDeviceMove:false,osSandbox:false})});
}