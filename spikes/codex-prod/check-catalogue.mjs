import assert from 'node:assert/strict';
import fs from 'node:fs';
// Offline readback of synthetic requests only; never inspect live TLS payloads.
const dir=process.argv[2];
for(const scenario of ['allow-A','allow-B','empty','stale-context','stale-permission','cancel-before-dispatch']){
 const requests=JSON.parse(fs.readFileSync(`${dir}/${scenario}-requests.json`));
 assert.ok(requests.length>0);
 for(const {body} of requests){
  if(scenario==='empty'){assert.deepEqual(body.tools,[]);continue;}
  assert.deepEqual(body.tools.map(t=>[t.type,t.name]),[['namespace','vardo']]);
  assert.deepEqual(body.tools[0].tools.map(t=>[t.type,t.name]),[['function','files_read']]);
  assert.deepEqual(body.tools[0].tools[0].parameters.properties.path.enum,['source.txt']);
 }
}
console.log('PASS exact namespace catalogue, six synthetic scenarios');
