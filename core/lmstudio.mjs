import {fail, checkCancelled} from './files.mjs';

export const DEFAULT_BASE_URL = 'http://127.0.0.1:1234/v1';
export function connection(model) {
  const config = typeof model === 'string' ? {id:model} : model;
  if (!config || typeof config.id !== 'string' || !config.id.trim() || config.id.length > 200) throw fail('MODEL_REQUIRED','An explicit LM Studio model ID is required');
  const url = new URL(config.baseURL || DEFAULT_BASE_URL);
  if (url.protocol !== 'http:' || !['127.0.0.1','[::1]','localhost'].includes(url.hostname) || url.username || url.password || url.search || url.hash || url.pathname.replace(/\/$/,'') !== '/v1') throw fail('LOCAL_ENDPOINT_REQUIRED','Only a loopback HTTP LM Studio /v1 endpoint is allowed');
  return {id:config.id, baseURL:url.href.replace(/\/$/,'')};
}
export async function requestJSON(url, {body,signal,timeout=120000} = {}) {
  checkCancelled(signal);
  const effective = signal ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout);
  try {
    const response = await fetch(url,{method:body ? 'POST':'GET', headers:{'content-type':'application/json'}, ...(body ? {body:JSON.stringify(body)} : {}), signal:effective, redirect:'error'});
    if (!response.ok) throw fail('PROVIDER_HTTP_ERROR',`LM Studio HTTP ${response.status}`);
    // Bound a malformed/erroring provider instead of collecting unbounded text.
    let bytes = 0; const chunks = [];
    for await (const chunk of response.body) {
      bytes += chunk.length; if (bytes > 4*1024*1024) {await response.body.cancel().catch(() => {}); throw fail('PROTOCOL_ERROR','Provider response exceeds 4 MiB');}
      chunks.push(chunk);
    }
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
  const config = connection({id:'probe',baseURL});
  const data = await requestJSON(`${config.baseURL}/models`,{signal,timeout:5000});
  if (!Array.isArray(data.data) || data.data.some(m => typeof m.id !== 'string')) throw fail('PROTOCOL_ERROR','Invalid LM Studio model catalogue');
  return data.data.map(m => m.id);
}
export async function complete(config,messages,tools,signal,onIncomplete,{maxTokens=2048}={}) {
  if(!Number.isInteger(maxTokens)||maxTokens<1||maxTokens>8192)throw fail('INVALID_INPUT','Completion budget must be 1..8192 tokens');
  const data = await requestJSON(`${config.baseURL}/chat/completions`, {signal,body:{model:config.id,messages,stream:false,temperature:0,max_tokens:maxTokens,tools,tool_choice:tools.length ? 'auto':'none'}});
  if (!Array.isArray(data.choices) || data.choices.length !== 1 || data.choices[0].message?.role !== 'assistant') throw fail('PROTOCOL_ERROR','Expected exactly one assistant completion');
  const choice = data.choices[0];
  if (!['stop','tool_calls'].includes(choice.finish_reason)) {if(typeof choice.message?.content==='string')onIncomplete?.(choice.message.content);throw fail('STREAM_INCOMPLETE',`Provider completion not finished (${choice.finish_reason})`);}
  return choice.message;
}
