import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readdir,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {updates} from '../desktop/update023.mjs';
async function fixture(t,overrides){
 const temp=await mkdtemp(tmpdir()+'/update024-'),db=new DatabaseSync(':memory:'),requests=[],opened=[];
 t.after(()=>db.close());db.exec("CREATE TABLE preferences(key TEXT PRIMARY KEY,value INTEGER); INSERT INTO preferences VALUES('update.download',1)");
 const request=updates({app:{getVersion:()=> '0.2.4-dev.0',getPath:()=>temp},db,openExternal:url=>opened.push(url),
  transport:async(url,options)=>{requests.push(url);assert.equal(options.credentials,'omit');return Response.json([{tag_name:'v1.0.0',draft:false,prerelease:false,html_url:'https://example.org/',assets:[{name:'VardoAI-1.0.0-arm64.dmg',size:10,digest:'sha256:'+'a'.repeat(64)}]}])},...overrides}).request;
 return {temp,request,requests,opened};
}
test('blocked build checks metadata only, even after direct fetch and with saved auto-download',async t=>{
 let attempts=0;const {request,requests,opened,temp}=await fixture(t,{preflight:async()=>{throw Error('unsigned')},prepareAsset:()=>{attempts++}});
 assert.match((await request('state')).restriction,/Developer ID/);assert.equal(requests.length,0);
 assert.equal((await request('check')).available,'1.0.0');await request('fetch');await request('releases');
 assert.equal(attempts,0);assert.deepEqual(requests,['https://api.github.com/repos/antohal2/VardoAI/releases?per_page=100']);
 assert.deepEqual(opened,['https://github.com/antohal2/VardoAI/releases']);assert.deepEqual(await readdir(temp),[]);
});
for(const mode of ['failure','cancel','preview','cancel-ready','switch-in-flight'])test('clean updater workspace: '+mode,{timeout:5000},async t=>{
 const started=Promise.withResolvers();const {request,temp}=await fixture(t,{preflight:async()=>true,prepareAsset:async(_,dir,signal)=>{
  await mkdir(dir+'/volume');await writeFile(dir+'/update.dmg','partial');await writeFile(dir+'/VardoAI.zip','partial');started.resolve();
  if(mode==='failure')throw Error('no signature');
  if(['cancel','switch-in-flight'].includes(mode))await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
  return dir+'/VardoAI.zip';
 }});
 const check=request('check');await started.promise;
 if(['cancel','switch-in-flight'].includes(mode))await request(mode==='cancel'?'cancel':'preview');
 const s=await check;
 if(['preview','cancel-ready'].includes(mode)){assert(s.ready);await request(mode==='preview'?'preview':'cancel')}
 const final=await request('state');assert(!final.ready);assert(!final.busy);if(['preview','switch-in-flight'].includes(mode)){assert(final.preview);assert(!final.available)}
 assert.deepEqual(await readdir(temp),[]);
});
