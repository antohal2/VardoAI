// Test-only observation. Live mode forwards the original request/options/body and
// actual response iterator unchanged. No model content, auth frames or secrets retained.
export function installB059Observer({bundle,fixture=false,node,pipe}){
 const require=process.getBuiltinModule('node:module').createRequire(bundle+'/Contents/Resources/app.asar/package.json');
 const {performance}=require('node:perf_hooks'),crypto=require('node:crypto'),cp=require('node:child_process'),readline=require('node:readline');
 const qa=globalThis.__b059={fixture,clock:0,http:[],reads:[],writes:[],mode:'allow',native:[],protectedOpens:0};
 const tick=n=>{if(fixture)qa.clock+=n},ns=()=>process.hrtime.bigint().toString(),sha=x=>crypto.createHash('sha256').update(x).digest('hex');
 if(fixture)Object.defineProperty(performance,'now',{configurable:true,value:()=>qa.clock});
 const fetch=globalThis.fetch;
 globalThis.fetch=async(url,o)=>{
  if(!/\/v1\/(models|chat\/completions)$/.test(String(url)))return fetch(url,o);
  const body=o?.body?JSON.parse(o.body):null,row={url:String(url),method:o?.method??'GET',model:body?.model??null,final:body?.tool_choice==='none',requestSHA:body?sha(o.body):null,toolNames:body?.tools?.map(t=>t.function.name)??[],toolResults:(body?.messages??[]).filter(m=>m.role==='tool').map(m=>{let v;try{v=JSON.parse(m.content)}catch{}return {callId:m.tool_call_id,contentSHA:sha(m.content),sourceSHA:v?.sha256??null,textSHA:typeof v?.text==='string'?sha(v.text):null}}),startedAt:Date.now(),startNs:ns(),startClock:qa.clock};qa.http.push(row);tick(body?11:400);
  try{const response=await fetch(url,o);row.status=response.status;const stream=response.body,iterator=stream[Symbol.asyncIterator].bind(stream),digest=crypto.createHash('sha256'),chunks=[];let bytes=0;
   Object.defineProperty(stream,Symbol.asyncIterator,{configurable:true,value:function(){const it=iterator();return {[Symbol.asyncIterator](){return this},async next(...a){const item=await it.next(...a);if(item.done){tick(body?23:0);row.endNs=ns();row.completedAt=Date.now();row.endClock=qa.clock;row.durationMs=Number(BigInt(row.endNs)-BigInt(row.startNs))/1e6;row.responseBytes=bytes;row.responseSHA=digest.digest('hex');try{const data=JSON.parse(Buffer.concat(chunks).toString());row.responseModel=data.model??null;row.finishes=(data.choices??[]).map(c=>c.finish_reason);row.calls=(data.choices??[]).flatMap(c=>(c.message?.tool_calls??[]).map(t=>({callId:t.id,tool:t.function?.name})));row.answerSHA=typeof data.choices?.[0]?.message?.content==='string'?sha(data.choices[0].message.content):null}catch{}chunks.length=0}else{bytes+=item.value.length;digest.update(item.value);if(bytes<=4*1024*1024)chunks.push(Buffer.from(item.value))}return item},return(...a){return it.return?.(...a)}}}});return response;
  }catch(e){row.error=e.code??e.name;row.endNs=ns();throw e}
 };
 const streams=new WeakSet(),spawn=cp.spawn;
 cp.spawn=function(exe,args,opts){
  if(!String(exe).endsWith('/vardo-codex-subscription'))return spawn.call(this,exe,args,opts);
  const child=fixture?spawn.call(this,node,[pipe],opts):spawn.call(this,exe,args,opts);streams.add(child.stdout);const write=child.stdin.write;
  child.stdin.write=function(data,...rest){let f;try{f=JSON.parse(String(data))}catch{}if(['task','callback_result','interrupt'].includes(f?.kind))qa.writes.push({kind:f.kind,callId:f.callId??null,pid:child.pid,at:Date.now(),ns:ns(),clock:qa.clock});const result=write.call(this,data,...rest);if(fixture&&qa.failCodex&&f?.kind==='callback_result')child.kill('SIGKILL');return result};return child;
 };
 const createInterface=readline.createInterface;
 readline.createInterface=function(options,...args){const result=createInterface.call(this,options,...args);if(!streams.has(options?.input))return result;const original=result[Symbol.asyncIterator].bind(result);result[Symbol.asyncIterator]=function(){const it=original();return {[Symbol.asyncIterator](){return this},async next(...a){const row={startNs:ns(),startClock:qa.clock};const item=await it.next(...a);if(!item.done){let f;try{f=JSON.parse(item.value)}catch{}tick(f?.kind==='answer'?31:f?.kind==='turn_complete'?47:500);if(['callback','answer','turn_complete','turn_aborted','cleanup','ready'].includes(f?.kind))qa.reads.push({...row,kind:f.kind,callId:f.callId??null,endNs:ns(),endClock:qa.clock,at:Date.now()})}return item},return(...a){return it.return?.(...a)}}};return result};
 if(fixture){const dns=require('node:dns/promises');dns.lookup=async()=>[{address:'127.0.0.1',family:4}]}
 process.getBuiltinModule('node:module').syncBuiltinESMExports();
 return true;
}
export function observerExpression(options){return '('+installB059Observer.toString()+')('+JSON.stringify(options)+')'}
