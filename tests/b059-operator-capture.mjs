// Operator hook: invoke AFTER a successful supported B040 Run, BEFORE app.close.
// This helper does not start/probe/authenticate either AI, or change any consent.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
export async function captureB059S10({app,w,out,projectId,connectionId,runId,expectedSHA,label='s10'}){
 assert.ok(path.isAbsolute(out)&&/^[a-zA-Z0-9_-]+$/.test(label));fs.mkdirSync(out,{recursive:true,mode:0o700});
 const sha=x=>createHash('sha256').update(x).digest('hex');
 const identity=await app.evaluate(({app})=>({appPath:app.getAppPath(),pid:process.pid}));const actualSHA=sha(fs.readFileSync(identity.appPath));assert.equal(actualSHA,expectedSHA);
 const state=await w.evaluate(()=>window.vardo.state());assert.equal(state.folder,projectId);
 const c=state.connectionsHub.profiles.find(c=>c.connectionId===connectionId);assert.ok(c?.observation,'No completed supported observation; do not infer one from session/catalogue');
 const o=c.observation;assert.equal(o.projectId,projectId);assert.equal(o.connectionId,connectionId);assert.equal(o.runId,runId);assert.equal(o.model,c.model);assert.equal(o.origin,c.origin);
 await w.locator('[data-shell-route="provider"]').click();const card=w.locator(`[data-ai-connection-id="${connectionId}"]`),observation=card.locator('[data-ai-observation]');await observation.waitFor();assert.equal(await card.getAttribute('data-ai-project-id'),projectId);assert.equal(await observation.getAttribute('data-observation-run-id'),runId);assert.equal(Number(await observation.locator('[data-ai-duration-ms]').getAttribute('data-ai-duration-ms')),o.durationMs);
 const bw=await app.browserWindow(w);await observation.locator('h4').scrollIntoViewIfNeeded();const png=Buffer.from(await bw.evaluate(async win=>(await win.capturePage()).toPNG().toString('base64')),'base64');fs.writeFileSync(path.join(out,label+'.png'),png);
 const result={schema:'b059-s10-operator-capture-v1',ASAR:actualSHA,pid:identity.pid,projectId,connectionId,runId,observation:o,cardText:await card.innerText(),screenshot:{file:path.join(out,label+'.png'),sha256:sha(png)},capturedAt:new Date().toISOString(),note:'Read-only S10 capture. Independent protocol interval and SQLite/physical output verification remain separate required evidence.'};
 fs.writeFileSync(path.join(out,label+'.json'),JSON.stringify(result,null,2));return result;
}
