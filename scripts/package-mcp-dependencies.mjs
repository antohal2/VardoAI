// Build-owned pinned runtime dependencies. Copies installed lockfile-selected
// production tree only; never installs or executes dependency lifecycle scripts.
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
export async function stageMCPDependencies(source,stage){
 const lock=JSON.parse(await fs.readFile(path.join(source,'package-lock.json'),'utf8'));
 if(lock.packages['node_modules/@modelcontextprotocol/sdk']?.version!=='1.32.1')throw Error('MCP_SDK_PIN_MISMATCH');
 const roots=execFileSync('npm',['ls','--omit=dev','--all','--parseable'],{cwd:source,encoding:'utf8'}).trim().split('\n').slice(1);
 const copied=[];
 for(const root of roots){const relative=path.relative(source,root);if(!relative.startsWith('node_modules'+path.sep)||relative.includes('..'))throw Error('MCP_DEPENDENCY_PATH');
  const manifest=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8'));if(lock.packages[relative]?.version!==manifest.version)throw Error('MCP_DEPENDENCY_LOCK_MISMATCH');
  if(!copied.some(r=>relative.startsWith(r.path+path.sep)))await fs.cp(root,path.join(stage,relative),{recursive:true,dereference:false,errorOnExist:true,force:false});copied.push({path:relative,version:manifest.version});
 }
 if(!copied.some(r=>r.path==='node_modules/@modelcontextprotocol/sdk'))throw Error('MCP_SDK_MISSING');
 return copied;
}
