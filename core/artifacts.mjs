// Core-owned provenance. Metadata from renderer/model/file text is never authority.
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {fail,MAX_BYTES} from './files.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const check=(condition,code='ARTIFACT_UNVERIFIED')=>{if(!condition)throw fail(code,code)};
const csvCell=value=>{let s=String(value??'');if(/^[\s\u0000-\u0020]*[=+\-@]/u.test(s)||/^[\t\r\n]/u.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
export function renderExtraction(result,format,provenance={}){
 check(['md','txt','csv'].includes(format),'INVALID_INPUT');
 const bounds={provenance,status:result.status,completeness:result.completeness,truncated:result.truncated,warnings:result.warnings,continuation:result.continuation,scope:'Only emitted supported units; not proof the entire document was studied',csv:'safe data: formula prefixes escaped; formulas are inert metadata, never evaluated'};
 if(format==='csv')return [['kind','text','source','formula (inert JSON)','cached','extraction bounds'],['extraction','','','','',JSON.stringify(bounds)],...result.units.map(u=>['unit',u.text??u.value??'',JSON.stringify(u.source),u.formula==null?'':JSON.stringify({formula:u.formula}),u.cached??'',''])].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
 // JSON quoting keeps source markup/formula text visibly data, even in MD exports.
 return (format==='md'?'# Extracted document data\n\n':'Extracted document data\n\n')+JSON.stringify(bounds,null,2)+'\n\n'+result.units.map(u=>JSON.stringify(u)).join('\n')+'\n';
}
export function verifyArtifactReceipt(artifact,events){
 const matches=x=>x.runId===artifact.creatorRunId&&x.projectId===artifact.projectId;
 const receipt=events.find(r=>r.kind==='Receipt'&&matches(r)&&r.outcome==='succeeded'&&r.detail?.path===artifact.path&&r.detail?.sha256===artifact.sha256&&events.some(i=>i.kind==='ToolInvocation'&&matches(i)&&i.invocationId===r.invocationId&&i.sessionId===r.sessionId&&['files_write_text','files_create_markdown'].includes(i.tool)&&i.args.sha256===artifact.sha256&&(i.tool==='files_create_markdown'?path.join(artifact.projectId,i.args.name):path.join(i.args.rootId,i.args.path))===artifact.path));
 check(receipt);return receipt;
}
const identity=p=>{const s=fs.lstatSync(p);check(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1,'ARTIFACT_CHANGED');return `${s.dev}:${s.ino}`};
// All callbacks are private trusted host bindings, never exposed by the preload.
export function createArtifacts({projectId,getRun,getEvents,record,projectContext,prepareMemory}){
 const events=id=>{const run=getRun(id);check(run?.folder===projectId,'ARTIFACT_SCOPE');return getEvents(id)};
 // Recover B048 historical provenance from Core receipts as well as new metadata.
 // Never trust a model's citation text or silently treat an old memory report as
 // source-free just because its Artifact predates memoryLineage.
 function memoryLineage(id){const refs=new Map();for(const e of events(id))if(e.kind==='LiveMemoryReceipt'&&e.runId===id&&e.projectId===projectId&&e.outcome==='authorized')for(const r of e.selection??[])refs.set(r.id+':'+r.revision,{id:r.id,revision:r.revision});return [...refs.values()]}
 function extraction(id){const all=events(id),e=all.find(e=>e.kind==='ExtractionSnapshot'&&e.runId===id&&e.projectId===projectId);check(e,'EXTRACTION_UNAVAILABLE');check(all.some(r=>r.kind==='Receipt'&&r.outcome==='succeeded'&&r.runId===id&&r.projectId===projectId&&r.detail?.sha256===e.result.revision&&all.some(i=>i.kind==='ToolInvocation'&&i.runId===id&&i.projectId===projectId&&i.invocationId===r.invocationId&&i.tool==='files_extract_document'&&JSON.stringify(i.args)===JSON.stringify((({operation,...rest})=>rest)(e.request)))));return e;}
 function captureExtraction(runId,request,result){events(runId);check(result.revision&&result.completeness&&Array.isArray(result.units));const e={kind:'ExtractionSnapshot',version:1,runId,projectId,request:structuredClone(request),result:structuredClone(result)};record(runId,e);extraction(runId);return e;}
 function register(runId,result,{lineage=[],basis='supplied text; no extracted source',completeness='not_applicable',warnings=[],truncated=false}={}){
  const all=events(runId),extension=path.extname(result.path).slice(1).toLowerCase();if(!['md','markdown','txt','csv'].includes(extension))return null;
  const artifact={kind:'Artifact',version:1,id:randomUUID(),creatorRunId:runId,projectId,path:result.path,rootId:result.rootId??projectId,relativePath:result.relativePath??path.relative(result.rootId??projectId,result.path),format:extension,sha256:result.sha256??sha(result.markdown),identity:result.fileIdentity,lineage:structuredClone(lineage),memoryLineage:memoryLineage(runId),basis,completeness,warnings:structuredClone(warnings),truncated,csvSafety:extension==='csv'?'escaped-data':'not_applicable',csv:extension==='csv'?{delimiter:',',encoding:'UTF-8',newline:'CRLF',formulaPolicy:'leading-apostrophe',quoting:'all-cells'}:null};
  try{check(artifact.identity===identity(artifact.path),'ARTIFACT_CHANGED');verifyArtifactReceipt(artifact,all);record(runId,artifact)}catch(cause){throw Object.assign(fail('WRITE_UNKNOWN','File created but artifact provenance was not durably recorded'),{path:artifact.path,cause})}return artifact;
 }
 function get(runId,artifactId){const all=events(runId),a=all.find(e=>e.kind==='Artifact'&&e.creatorRunId===runId&&e.projectId===projectId&&e.id===artifactId);check(a,'ARTIFACT_SCOPE');verifyArtifactReceipt(a,all);return a;}
 function sourceActive(s){const p=projectContext();check(p?.projectId===projectId,'ARTIFACT_SCOPE');check(!p.sources.some(x=>x.root===s.rootId&&x.file===s.path&&!x.enabled),'SOURCE_REVOKED');if(s.sourceId)check(p.sources.some(x=>x.id===s.sourceId&&x.enabled),'SOURCE_REVOKED');}
 async function validateSources(lineage,files){for(const s of lineage)sourceActive(s);await files.verifySources(lineage);for(const s of lineage)sourceActive(s);}
 async function exportExtraction({sourceRunId,format},creatorRunId,files){
  check(['md','txt','csv'].includes(format),'INVALID_INPUT');const e=extraction(sourceRunId),r=e.result,s={rootId:e.request.rootId,path:e.request.path,revision:r.revision,document:true,sourceRunId,completeness:r.completeness,status:r.status,truncated:r.truncated,warnings:r.warnings,units:r.units.map(u=>u.source)};
  await validateSources([s],files);
  const text=renderExtraction(r,format,{creatorRunId,projectId,sourceRunId,source:{rootId:s.rootId,path:s.path,revision:s.revision},basis:'deterministic extraction export; not model inference'});check(Buffer.byteLength(text)<=MAX_BYTES,'ARTIFACT_LIMIT');
  const name=`extraction-${sourceRunId}-${creatorRunId}.${format}`;
  const saved=await files.createDerived({operation:'write_text',rootId:s.rootId,path:name,text,expectedRevision:null},[s]);
  return register(creatorRunId,{...saved,rootId:s.rootId,relativePath:name},{lineage:[s],basis:'deterministic extraction export; not model inference',completeness:r.completeness,warnings:r.warnings,truncated:r.truncated});
 }
 async function open(runId,artifactId,files){
  const a=get(runId,artifactId);check(identity(a.path)===a.identity,'ARTIFACT_CHANGED');
  const refs=memoryLineage(runId);for(const r of a.memoryLineage??[])if(!refs.some(x=>x.id===r.id&&x.revision===r.revision))refs.push(r);
  let memoryGuard=use=>use();if(refs.length){check(typeof prepareMemory==='function','MEMORY_UNVERIFIED');memoryGuard=await prepareMemory(refs,files);check(typeof memoryGuard==='function','MEMORY_UNVERIFIED')}
  const result=await files.execute({operation:'read_text',rootId:a.rootId,path:a.relativePath});check(result.sha256===a.sha256&&identity(a.path)===a.identity,'ARTIFACT_CHANGED');
  await validateSources(a.lineage,files);check(identity(a.path)===a.identity,'ARTIFACT_CHANGED');
  // Re-read after asynchronous source consent/parsing: a changed target cannot be
  // published from a stale earlier read. Caller renders textContent only.
  const final=await files.readDerived({operation:'read_text',rootId:a.rootId,path:a.relativePath},a.lineage);check(final.sha256===a.sha256&&identity(a.path)===a.identity,'ARTIFACT_CHANGED');return memoryGuard(()=>({artifact:a,text:final.text}));
 }
 async function compare({sourceRunIds},creatorRunId,files){
  check(Array.isArray(sourceRunIds)&&sourceRunIds.length>=2&&sourceRunIds.length<=8&&new Set(sourceRunIds).size===sourceRunIds.length,'INVALID_INPUT');
  const lineage=[],rows=new Map(),seen=new Set(),warnings=[];
  for(const id of sourceRunIds){const {request,result:r}=extraction(id),s=projectContext().sources.find(x=>x.enabled&&x.root===request.rootId&&x.file===request.path);check(s,'SOURCE_REVOKED');check(!seen.has(s.id),'INVALID_INPUT');seen.add(s.id);
   const n=lineage.length+1;lineage.push({sourceId:s.id,rootId:s.root,path:s.file,revision:r.revision,document:true,sourceRunId:id,status:r.status,completeness:r.completeness,truncated:r.truncated,warnings:r.warnings});warnings.push(...r.warnings.map(w=>({document:n,...w})));
   for(const u of r.units){const key=u.text.normalize('NFC').trim();if(!key)continue;const values=rows.get(key)??[];values.push({document:n,location:u.source,text:u.text,...(u.formula!=null?{formula:u.formula,cached:u.cached}:{})});rows.set(key,values)}
  }
  const completeness=lineage.every(s=>s.completeness==='complete')?'complete':rows.size?'partial':'none',basis='Сопоставление извлечённых единиц по тексту (NFC, без крайних пробелов). Не семантический вывод. Отсутствие в извлечении не доказывает отсутствия в документе.';
  const payload={basis,completeness,sources:lineage,warnings,comparison:Array.from(rows,([value,occurrences])=>({value,relation:new Set(occurrences.map(x=>x.document)).size>1?'совпадение':'только в одном извлечении',occurrences}))};
  const text='# Сопоставление документов\n\n'+JSON.stringify(payload,null,2).split('\n').map(l=>'    '+l).join('\n')+'\n';check(Buffer.byteLength(text)<=MAX_BYTES,'ARTIFACT_LIMIT');
  const name=`comparison-${creatorRunId}.md`;const saved=await files.createDerived({operation:'write_text',rootId:projectId,path:name,text,expectedRevision:null},lineage);
  return register(creatorRunId,{...saved,rootId:projectId,relativePath:name},{lineage,basis,completeness,warnings,truncated:lineage.some(s=>s.truncated)});
 }
 return Object.freeze({captureExtraction,register,exportExtraction,compare,open,get});
}
// CSV authored in the plain Files editor is still data: parse RFC4180-style rows,
// normalize quoting and escape every cell. Invalid/unbounded CSV is refused.
export function safeCSV(text){
 const rows=[];let row=[],cell='',quoted=false,closed=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++}else{quoted=false;closed=true}}else cell+=c;continue}
  if(c==='"'){check(!cell&&!closed,'INVALID_CSV');quoted=true}else if(c===','||c==='\n'||c==='\r'){row.push(cell);cell='';closed=false;if(c!==','){rows.push(row);row=[];if(c==='\r'&&text[i+1]==='\n')i++}}else{check(!closed,'INVALID_CSV');cell+=c}}
 check(!quoted,'INVALID_CSV');if(cell||row.length||closed)rows.push([...row,cell]);return rows.map(r=>r.map(csvCell).join(',')).join('\r\n')+(rows.length?'\r\n':'');
}
