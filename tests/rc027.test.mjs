import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,mkdirSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {verifyAdapter} from '../scripts/rc027.mjs';

test('RC gate fails closed on missing, redirected, substituted or extra login resources',t=>{
 const dir=mkdtempSync(join(tmpdir(),'rc027-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 assert.throws(()=>verifyAdapter(dir),/inventory/);
 for(const name of ['codex-cli.gz','peer-check','vardo-codex','vardo-codex-subscription'])writeFileSync(join(dir,name),'wrong');
 assert.throws(()=>verifyAdapter(dir),/digest/);
 mkdirSync(join(dir,'extra'));assert.throws(()=>verifyAdapter(dir),/inventory/);
 rmSync(join(dir,'extra'),{recursive:true});rmSync(join(dir,'codex-cli.gz'));symlinkSync('peer-check',join(dir,'codex-cli.gz'));
 assert.throws(()=>verifyAdapter(dir),/regular/);
});
