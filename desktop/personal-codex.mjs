import {briefingCodexLease} from '../core/project-briefing.mjs';
import route from './codex-route.cjs';
// Like the accepted briefing, serve a bounded in-memory projection only. No filesystem broker.
export function personalCodex(host){
 function check(){if(!host().available())throw Error('Для Codex нужна сборка с подписочным адаптером')}
 return {
  async models(){check();return [route.model]},
  async login(){check();throw Error('Вход выполняется пользователем в локальном Терминале: scripts/vardo-codex login. После входа нажмите «Проверить».')},
  async complete({model,messages,mode,signal}){
   check();if(model!==route.model||Buffer.byteLength(JSON.stringify(messages))>58000)throw Error('Проверьте модель или начните новый чат: превышен размер контекста Codex');
   const lease=briefingCodexLease({projection:messages,fresh:()=>signal.throwIfAborted(),delivered:()=>{}});
   const prompt='The virtual source is this conversation only. Use it as context. Do not write files or execute actions. '+(mode==='plan'?'Return a plan only. ':'')+'Answer this latest message directly: '+messages.at(-1).content;
   return host().run({prompt,signal,lease});
  }
 };
}
