import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
import {attachMCPAuth} from '../desktop/mcp-auth.mjs';
const base={transport:'http',url:'http://127.0.0.1:1234/mcp',protocolVersion:'2025-11-25',allowInsecureLoopback:true,auth:{type:'bearer',credentialRef:'pending'}};
test('native import checks private file mode, denies symlinks and stale project, never accepts renderer plaintext/path',async()=>{
 const root=await fs.mkdtemp(path.join(os.homedir(),'.hermes/cache/scratch/b049-import-')),file=path.join(root,'credential'),link=path.join(root,'link');
 const token=randomBytes(32).toString('base64url');await fs.writeFile(file,token,{mode:0o600});await fs.symlink(file,link);
 let selectedFile=file,epoch=1,changePicker=false,imports=0,revokes=0;const handlers={};
 attachMCPAuth({bind:(k,f)=>handlers[k]=f,scheduler:{project:()=>'/synthetic'},store:{state:()=>({folder:'/synthetic'}),epochs:()=>({contextEpoch:epoch})},credentials:{importToken:async(p,c,t)=>{assert.equal(t===token,true);imports++;return 'opaque-ref'},revoke:()=>revokes++},mcp:{revokeCredential:()=>{}},selected:()=>{},dialog:{showOpenDialog:async()=>{if(changePicker)epoch++;return {canceled:false,filePaths:[selectedFile]}}},approval:async()=>({response:1}),refresh:()=>{}});
 try{
  assert.equal((await handlers.mcpCredentialImport(null,base)).ok,true);assert.equal(imports,1);
  await fs.chmod(file,0o644);assert.equal((await handlers.mcpCredentialImport(null,base)).code,'MCP_INVALID_CREDENTIAL_FILE');assert.equal(imports,1);await fs.chmod(file,0o600);
  selectedFile=link;assert.equal((await handlers.mcpCredentialImport(null,base)).ok,false);assert.equal(imports,1);
  selectedFile=file;changePicker=true;assert.equal((await handlers.mcpCredentialImport(null,base)).code,'STALE_SCOPE');assert.equal(imports,1);changePicker=false;
  for(const payload of [{...base,token},{...base,path:file},{...base,projectId:'/other'},{...base,approved:true}])assert.equal((await handlers.mcpCredentialImport(null,payload)).code,'INVALID_CONNECTION');
  assert.equal((await handlers.mcpCredentialImport(null,base,file)).code,'INVALID_INPUT');assert.equal(revokes,0);
 }finally{await fs.rm(root,{recursive:true,force:true})}
});
