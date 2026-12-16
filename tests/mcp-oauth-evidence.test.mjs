import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {existsSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {verifyOAuthEvidence} from './b040-oauth-readback.mjs';
const file=process.env.B040_OAUTH_EVIDENCE??path.join(os.homedir(),'VardoAI-QA-evidence/b040-ui09/oauth/attempt-04/evidence.json'),skip=!existsSync(file)&&'OAUTH_CAPTURE';
test('closed packaged OAuth SQLite readback is deterministic and provider-free',{skip},async()=>{const a=await verifyOAuthEvidence(file),b=await verifyOAuthEvidence(file);assert.deepEqual(a,b);assert.equal(a.providerRequests,0);assert.equal(a.successfulActions,2);assert.equal(a.handlerDeliveries,3)});
for(const mutation of ['denied-delivery','false-remote-assurance','missing-receipt','screenshot-corruption','secret-scan-failure'])test('OAuth evidence rejects '+mutation,{skip},async()=>{
 const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/b040-oauth-mutation-'));try{
  const e=JSON.parse(await fs.readFile(file,'utf8'));await fs.copyFile(path.join(path.dirname(file),'vardo.sqlite'),path.join(root,'vardo.sqlite'));for(const s of e.screenshots)await fs.copyFile(path.join(path.dirname(file),s.name),path.join(root,s.name));
  if(mutation==='denied-delivery')e.cases.find(c=>c.label==='ask-deny').deliveries=1;
  if(mutation==='false-remote-assurance')e.revoked.remote='confirmed';
  if(mutation==='secret-scan-failure')e.scan.matches=1;
  if(mutation==='screenshot-corruption')await fs.writeFile(path.join(root,e.screenshots[0].name),'not a screenshot');
  if(mutation==='missing-receipt'){const db=new DatabaseSync(path.join(root,'vardo.sqlite'));db.prepare("delete from events where seq=(select min(seq) from events where type='mcp:MCPReceipt')").run();e.readback.events=JSON.parse(JSON.stringify(db.prepare('select run,type,detail from events order by seq').all()));db.close()}
  const altered=path.join(root,'evidence.json');await fs.writeFile(altered,JSON.stringify(e));await assert.rejects(verifyOAuthEvidence(altered));
 }finally{await fs.rm(root,{recursive:true,force:true})}
});
