import {codexBytes,sizeError} from './chat-window.mjs';
import {briefingCodexLease} from '../core/project-briefing.mjs';
import route from './codex-route.cjs';
// Like the accepted briefing, serve a bounded in-memory projection only. No filesystem broker.
import {execFile} from 'node:child_process';
import path from 'node:path';
export function subscriptionLogin(resources){
 const tools=path.join(resources,'vardo-codex');
 return {
  authenticated:()=>new Promise(resolve=>execFile(path.join(tools,'vardo-codex'),['status'],{env:{PATH:'/usr/bin:/bin'},cwd:tools,timeout:20000,maxBuffer:256*1024},(error,out)=>{
   if(error)return resolve(false);
   try{resolve(JSON.parse(out).auth_only_gate==='ALREADY_AUTHENTICATED')}catch{resolve(false)}
  }))
 };
}
export function personalCodex(host,login){
 function check(){if(!host().available())throw Object.assign(Error('Для Codex нужна сборка с подписочным адаптером'),{code:'CODEX_UNPACKAGED'})}
 return {
  async models(){check();if(!await login.authenticated())throw Error('Войдите в Codex через выделенный профиль подписки');return [route.model]},
  async login(){throw Error('Вход доступен только в настройках')},
  async complete({model,messages,mode,signal}){
   if(Buffer.byteLength(JSON.stringify(messages))>codexBytes)throw sizeError();
   check();if(model!==route.model)throw Error('Проверьте модель Codex');
   const lease=briefingCodexLease({projection:messages,fresh:()=>signal.throwIfAborted(),delivered:()=>{}});
   const prompt='The virtual source is this conversation only. Use it as context. Do not write files or execute actions. '+(mode==='plan'?'Return a plan only. ':'')+'Answer this latest message directly: '+messages.at(-1).content;
   return host().run({prompt,signal,lease});
  }
 };
}
