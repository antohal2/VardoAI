import {AsyncLocalStorage} from 'node:async_hooks';
import {fail, checkCancelled} from './files.mjs';
import {beginAIObservation} from './ai-observation.mjs';

export const DEFAULT_BASE_URL = 'http://127.0.0.1:1234/v1';
const localLMRoute = new AsyncLocalStorage();
const modelID = id => typeof id === 'string' && !!id.trim() && id.length <= 200;

// Trusted host boundary, not a renderer transport option. Copy only scalar
// identity fields; callers cannot mutate another in-flight run's destination.
export function withLocalLMRoute({connectionId,model,origin} = {}, callback) {
  if (typeof connectionId !== 'string' || !connectionId.trim() || connectionId.length > 200 || typeof callback !== 'function') throw fail('INVALID_LOCAL_LM_ROUTE','Explicit connection identity and callback required');
  if (!modelID(model)) throw fail('MODEL_REQUIRED','An explicit LM Studio model ID is required');
  // Validate the literal spelling BEFORE URL parsing can normalize host aliases,
  // paths, whitespace, credentials or ports. A route is an origin, never /v1.
  if (typeof origin !== 'string' || !/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(origin)) throw fail('LOCAL_ENDPOINT_REQUIRED','A canonical http://127.0.0.1:port origin is required');
  let url;
  try {url = new URL(origin);} catch {throw fail('LOCAL_ENDPOINT_REQUIRED','Invalid local LM origin');}
  if (url.origin !== origin || !url.port) throw fail('LOCAL_ENDPOINT_REQUIRED','A canonical http://127.0.0.1:port origin is required');
  return localLMRoute.run(Object.freeze({connectionId,model,origin}),callback);
}

// Scheduled work is explicitly outside an interactive run's ambient route,
// including a scheduler started from an interactive callback's async context.
export function withoutLocalLMRoute(callback) {return localLMRoute.run(undefined,callback);}

export function connection(model) {
  const route = localLMRoute.getStore();
  if (route) {
    const id = typeof model === 'string' ? model : model?.id;
    if (!modelID(id)) throw fail('MODEL_REQUIRED','An explicit LM Studio model ID is required');
    if (id !== route.model) throw fail('LOCAL_LM_MODEL_MISMATCH','Model does not match the pinned local LM connection');
    // baseURL/fetch/transport in model input never have transport authority.
    return {id,baseURL:`${route.origin}/v1`};
  }
  const config = typeof model === 'string' ? {id:model} : model;
  if (!config || typeof config.id !== 'string' || !config.id.trim() || config.id.length > 200) throw fail('MODEL_REQUIRED','An explicit LM Studio model ID is required');
  const url = new URL(config.baseURL || DEFAULT_BASE_URL);
  if (url.protocol !== 'http:' || !['127.0.0.1','[::1]','localhost'].includes(url.hostname) || url.username || url.password || url.search || url.hash || url.pathname.replace(/\/$/,'') !== '/v1') throw fail('LOCAL_ENDPOINT_REQUIRED','Only a loopback HTTP LM Studio /v1 endpoint is allowed');
  return {id:config.id, baseURL:url.href.replace(/\/$/,'')};
}
let providerGuard=()=>{};
export function installProviderGuard(check){providerGuard=check}
export async function requestJSON(url, {body,signal,timeout=120000,observeFinal=false} = {}) {
  checkCancelled(signal);
  providerGuard(body?.model);
  const effective = signal ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout);
  try {
    const options={method:body ? 'POST':'GET', headers:{'content-type':'application/json'}, ...(body ? {body:JSON.stringify(body)} : {}), signal:effective, redirect:'error'};
    const timing=observeFinal?beginAIObservation('lmstudio',body.model):null;
    const response = await fetch(url,options);
    if (!response.ok) throw fail('PROVIDER_HTTP_ERROR',`LM Studio HTTP ${response.status}`);
    // Bound a malformed/erroring provider instead of collecting unbounded text.
    let bytes = 0; const chunks = [];
    for await (const chunk of response.body) {
      bytes += chunk.length; if (bytes > 4*1024*1024) {await response.body.cancel().catch(() => {}); throw fail('PROTOCOL_ERROR','Provider response exceeds 4 MiB');}
      chunks.push(chunk);
    }
    timing?.finish();
    checkCancelled(signal);
    try {return JSON.parse(Buffer.concat(chunks).toString('utf8'));} catch {throw fail('PROTOCOL_ERROR','LM Studio returned invalid JSON');}
  } catch (e) {
    if (signal?.aborted) throw fail('CANCELLED','Provider transport cancelled; server-side generation stop is not confirmed');
    if (effective.aborted) throw fail('PROVIDER_TIMEOUT','LM Studio request timed out');
    if (e.code) throw e;
    throw fail('PROVIDER_UNREACHABLE',`LM Studio unavailable: ${e.message}`);
  }
}
export async function listModels({baseURL=DEFAULT_BASE_URL,signal} = {}) {
  const route = localLMRoute.getStore();
  const config = connection({id:route?.model ?? 'probe',baseURL});
  const data = await requestJSON(`${config.baseURL}/models`,{signal,timeout:5000});
  if (!Array.isArray(data.data) || data.data.some(m => typeof m.id !== 'string')) throw fail('PROTOCOL_ERROR','Invalid LM Studio model catalogue');
  return data.data.map(m => m.id);
}
export function completionBody(model,messages,tools=[],maxTokens=2048) {
  return {model,messages,stream:false,temperature:0,max_tokens:maxTokens,tools,tool_choice:tools.length ? 'auto':'none'};
}

export async function complete(config,messages,tools,signal,onIncomplete,{maxTokens=2048,authorizeSend=send=>send()}={}) {
  if(!Number.isInteger(maxTokens)||maxTokens<1||maxTokens>8192)throw fail('INVALID_INPUT','Completion budget must be 1..8192 tokens');
  if(typeof authorizeSend!=='function')throw fail('INVALID_INPUT','Core send authorization must be a callback');
  const route = localLMRoute.getStore();
  if (route) {
    // Re-resolve at EVERY send, even when the caller constructed its config
    // before entering this route. Never reuse a successful health/model probe.
    config = connection(config);
    const models = await listModels({baseURL:config.baseURL,signal});
    if (!models.includes(route.model)) throw fail('LOCAL_LM_MODEL_MISMATCH','Pinned model is not advertised by the selected local LM destination');
  }
  // Catalogue verification awaited above; Core source/epoch/consent guards must
  // dispatch the POST themselves after that boundary, not before the probe.
  const data = await authorizeSend(() => requestJSON(`${config.baseURL}/chat/completions`, {signal,observeFinal:tools.length===0,body:completionBody(config.id,messages,tools,maxTokens)}));
  if (route && data.model !== route.model) throw fail('LOCAL_LM_MODEL_MISMATCH','Completion model does not match the pinned local LM connection');
  if (!Array.isArray(data.choices) || data.choices.length !== 1 || data.choices[0].message?.role !== 'assistant') throw fail('PROTOCOL_ERROR','Expected exactly one assistant completion');
  const choice = data.choices[0];
  if (!['stop','tool_calls'].includes(choice.finish_reason)) {
    if(typeof choice.message?.content==='string')onIncomplete?.(choice.message.content);
    // The provider field is untrusted. Never interpolate arbitrary values in errors.
    const reason=['length','content_filter','cancelled','error'].includes(choice.finish_reason)
      ?choice.finish_reason:choice.finish_reason==null?'missing':'unknown';
    const count=data.usage?.completion_tokens;
    const tokens=Number.isSafeInteger(count)&&count>=0&&count<=10000000?count:null;
    throw Object.assign(fail('STREAM_INCOMPLETE',`Provider completion not finished (${reason})`),
      {finishReason:reason,completionTokens:tokens,maxTokens});
  }
  return choice.message;
}
