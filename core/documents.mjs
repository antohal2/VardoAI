import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
export const DOCUMENT_LIMITS=Object.freeze({formats:Object.freeze(['pdf','docx','xlsx']),scope:'text-layer/main-body/raw-cell-values',inputBytes:1048576,expandedBytes:8388608,archiveEntries:512,xmlNodesPerPart:50000,xmlDepth:64,pages:200,sheets:64,units:2000,unitJsonBytes:524288,workerOutputBytes:2097152,wallMs:15000,cpuSeconds:10,continuation:false,ocr:false,editing:false,formulaEvaluation:false,networkFetch:false,osSandbox:false,hardRssLimit:false});
const fail=(code,message)=>Object.assign(Error(message),{code});
export const documentHelperPath=fileURLToPath(new URL('./documents-helper',import.meta.url)).replace('/app.asar/','/app.asar.unpacked/');
// No paths, env inheritance, passwords, executable content, network or Core tokens.
export function parseDocument({base64,format,signal,helper=documentHelperPath}){
 if(signal?.aborted)return Promise.reject(fail('CANCELLED','Document read cancelled'));
 return new Promise((resolve,reject)=>{
  const child=spawn(helper,[],{stdio:['pipe','pipe','pipe'],env:{LANG:'en_US.UTF-8'},windowsHide:true});let chunks=[],size=0,reason;
  const stop=error=>{reason??=error;child.kill('SIGKILL')};
  const abort=()=>stop(fail('CANCELLED','Document read cancelled'));
  const timer=setTimeout(()=>stop(fail('DOCUMENT_TIMEOUT','Parser exceeded 15 second wall limit')),DOCUMENT_LIMITS.wallMs);
  signal?.addEventListener('abort',abort,{once:true});
  child.stdout.on('data',chunk=>{size+=chunk.length;if(size>DOCUMENT_LIMITS.workerOutputBytes)stop(fail('DOCUMENT_LIMIT','Parser output exceeded transport limit'));else chunks.push(chunk)});
  // PDFKit may print diagnostics; do not retain document contents in logs.
  child.stderr.on('data',()=>{});child.stdin.on('error',()=>{});
  child.on('error',()=>{reason??=fail('DOCUMENT_WORKER_FAILED','Parser could not be launched')});
  child.on('close',(code,signalName)=>{
   clearTimeout(timer);signal?.removeEventListener('abort',abort);if(reason)return reject(reason);if(code!==0||signalName)return reject(fail('DOCUMENT_WORKER_FAILED','Parser crashed or exceeded OS CPU limit; no replay'));
   try{const r=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(r?.ok===false){if(!['CORRUPT_DOCUMENT','PROTECTED_DOCUMENT','UNSUPPORTED_DOCUMENT','DOCUMENT_LIMIT'].includes(r.code)||typeof r.message!=='string')throw Error();return reject(fail(r.code,r.message))}
    if(r?.ok!==true||r.format!==format||!Array.isArray(r.units)||r.units.length>2000||!Array.isArray(r.warnings)||r.warnings.length>256||!Array.isArray(r.sheets)||r.sheets.length>64||typeof r.truncated!=='boolean'||r.continuation!==null||!['text','partial','empty','no_text_layer','limit','no_supported_content'].includes(r.status)||!['complete','partial','none'].includes(r.completeness))throw Error();
    if((r.status==='text')!==(r.completeness==='complete')||(r.status==='partial')!==(r.completeness==='partial')||(r.completeness==='none'&&r.units.length)||r.truncated&&r.completeness==='complete')throw Error();
    for(const u of r.units){if(!u||typeof u.text!=='string'||!u.source||typeof u.source!=='object')throw Error();if(format==='pdf'&&(!Number.isInteger(u.source.page)||u.source.page<1||u.source.page>200))throw Error();if(format==='docx'&&(!Number.isInteger(u.source.paragraph)||u.source.paragraph<1))throw Error();if(format==='xlsx'&&(typeof u.source.sheet!=='string'||!r.sheets.some(s=>s.name===u.source.sheet)||typeof u.source.range!=='string'||! /^[A-Z]{1,3}[1-9][0-9]{0,6}$/.test(u.source.range)||!['n','s','str','inlineStr','b','e','d'].includes(u.cellType)||!(u.value===null||typeof u.value==='string')||!(u.formula===null||typeof u.formula==='string')||typeof u.cached!=='boolean'))throw Error();}
    if(Buffer.byteLength(JSON.stringify(r.units))>DOCUMENT_LIMITS.unitJsonBytes+4001)throw Error();
    for(const w of r.warnings)if(!w||typeof w.code!=='string')throw Error();for(const s of r.sheets)if(!s||typeof s.name!=='string'||typeof s.hidden!=='boolean'||!['visible','hidden','veryHidden'].includes(s.state)||typeof s.part!=='string')throw Error();
    const {ok,...value}=r;resolve(value);
   }catch{reject(fail('DOCUMENT_WORKER_FAILED','Parser did not return a valid bounded document result'))}
  });
  child.stdin.end(JSON.stringify({base64,format}));
 });
}
