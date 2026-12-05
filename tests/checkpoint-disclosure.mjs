// Test-only: traverse the actual packaged details window. Never synthesize its contents.
import assert from 'node:assert/strict';
import {until} from './b038-panel-observer.mjs';
export const firstButtons=['Отклонить','Все параметры…','Отмена'],decisionButtons=['Отклонить','Разрешить один раз','Отмена','Все параметры…'];
export async function inspectCheckpoint(app,checkpoint,parent){
 const details=await until(()=>app.windows().find(p=>p.url().endsWith('/review-details.html')),'actual details');
 const window=await app.browserWindow(details);assert.equal(await window.evaluate(w=>w.getParentWindow().webContents.getURL()),parent.url());
 const raw=await until(()=>details.locator('pre').textContent(),'full details');const full=JSON.parse(raw);
 assert.equal(full.id,checkpoint.id);assert.equal(full.digest,checkpoint.digest);assert.equal(full.projectId,checkpoint.projectId);assert.equal(full.occurrenceId,checkpoint.occurrenceId);assert.deepEqual(full.payload,JSON.parse(checkpoint.payload));
 await details.getByRole('button',{name:'Вернуться к решению'}).click();return full;
}
