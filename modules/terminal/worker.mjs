// Trusted executable code; process groups are lifecycle management, NOT confinement.
import {spawn} from 'node:child_process';
import {check} from '../../sdk/protocol.mjs';
import {validateCommand} from './contract.mjs';
const active=new Map();
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function exists(pid){try{process.kill(-pid,0);return true}catch(e){return e.code!=='ESRCH'}}
function signalGroup(pid,signal){try{process.kill(-pid,signal)}catch(e){if(e.code!=='ESRCH')throw e}}
async function execute(args,context){
 const a=validateCommand(args);check(!active.has(context.runId),'RUN_BUSY');
 let child,reason='exited',exitCode=-1,exitSignal='',spawnError='',exited=false,stopping;
 const streams={stdout:[],stderr:[]},sizes={stdout:0,stderr:0},truncated={stdout:false,stderr:false};
 const stop=why=>{if(stopping)return stopping;reason=why;return stopping=(async()=>{if(!child?.pid)return;signalGroup(child.pid,'SIGTERM');await delay(200);if(exists(child.pid))signalGroup(child.pid,'SIGKILL');})()};
 active.set(context.runId,{stop});
 let timer;
 try{
  child=spawn(a.executable,a.argv,{cwd:a.cwd,env:a.env,shell:false,detached:true,stdio:['ignore','pipe','pipe']});
  for(const name of ['stdout','stderr'])child[name].on('data',bytes=>{const keep=Math.max(0,a.maxOutputBytes-sizes[name]);if(bytes.length>keep)truncated[name]=true;if(keep){const part=bytes.subarray(0,keep);streams[name].push(part);sizes[name]+=part.length;}});
  const done=new Promise(resolve=>{child.once('error',e=>{spawnError=e.code??'SPAWN_FAILED';exited=true;resolve()});child.once('exit',(code,sig)=>{exitCode=code??-1;exitSignal=sig??'';exited=true;resolve()});});
  timer=setTimeout(()=>void stop('timed_out'),a.timeoutMs);
  await done;clearTimeout(timer);
  // Clean remaining members even if the group leader exited normally. Detached
  // descendants that call setsid()/setpgid() are outside this observed group.
  if(child.pid&&exists(child.pid))await stop(reason==='exited'?'exited':reason);
  await stopping;
  const end=Date.now()+1500;
  while(child.pid&&exists(child.pid)&&Date.now()<end)await delay(25);
  // Pipes can be inherited by detached descendants: never await close forever.
  await delay(25);child.stdout.destroy();child.stderr.destroy();
  return {stdout:Buffer.concat(streams.stdout).toString('utf8'),stderr:Buffer.concat(streams.stderr).toString('utf8'),stdoutTruncated:truncated.stdout,stderrTruncated:truncated.stderr,exitCode,signal:exitSignal,reason,pid:child.pid??0,groupGone:!child.pid||!exists(child.pid),spawnError};
 }finally{clearTimeout(timer);if(!exited&&child?.pid)await stop('cancelled');active.delete(context.runId)}
}
export default {async initialize(){},async health(){return {ok:true}},async invoke(tool,args,context){if(tool==='stop_command'){const entry=active.get(args.runId);if(entry)await entry.stop('cancelled');return {requested:!!entry}}return execute(args,context)},async shutdown(){await Promise.all([...active.values()].map(e=>e.stop('cancelled')))}};
