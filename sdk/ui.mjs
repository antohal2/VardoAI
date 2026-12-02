// Data-only UI contract. Neither a renderer payload nor worker output is authority.
import {bounded,check,exact,text} from './protocol.mjs';
export const MODULE_UI_CSP="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
export const UI_MIME=Object.freeze({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.ico':'image/x-icon','.woff2':'font/woff2'});
export function moduleUIRequestAllowed(request,entry){
 try{const u=new URL(request.url),base=new URL(entry);return request.method==='GET' && u.protocol==='vardo-module:' && u.host===base.host && !u.username && !u.password && !u.port && !u.search && !u.hash && request.url===u.href && /^\/ui\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.[a-z0-9]+$/.test(u.pathname) && ['mainFrame','script','stylesheet','image','font'].includes(request.resourceType) && (request.resourceType!=='mainFrame'||request.url===entry);}catch{return false;}
}
export function createModuleUIBridge({sender,url,identity,current,invoke}){
 const binding=Object.freeze(structuredClone(identity));
 return async(event,request)=>{
  check(event.sender===sender && event.senderFrame===sender.mainFrame && event.senderFrame?.url===url,'UNTRUSTED_UI');check(current()===true,'STALE_UI');bounded(request);
  if(exact(request,['method']) && request.method==='state')return {...binding,origin:'module_ui'};
  check(exact(request,['method','tool','args']) && request.method==='invoke' && text(request.tool),'INVALID_UI_REQUEST');
  // invoke is Core-owned, bound to this installation/project; args validated by Broker.
  return invoke(request.tool,structuredClone(request.args));
 };
}
