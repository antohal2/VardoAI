'use strict';
// Main only; session-lifetime encrypted values, never IPC/plaintext persistence.
const {randomUUID}=require('node:crypto');
const fail=code=>Object.assign(Error(code),{code});
const validToken=s=>typeof s==='string'&&s.length>=16&&s.length<=4096&&/^[A-Za-z0-9._~+\/-]+=*$/.test(s);
class MCPCredentials{
 #secrets;#entries=new Map();#closed=false;
 constructor(secrets){this.#secrets=secrets;}
 async importToken(project,config,token){
  if(this.#closed)throw fail('MCP_CREDENTIAL_DENIED');
  if(!validToken(token))throw fail('MCP_INVALID_CREDENTIAL');
  if(this.#entries.size>=8)throw fail('MCP_CREDENTIAL_LIMIT');
  const encrypted=await this.#secrets.encrypt(token);
  if(encrypted.status!=='PASS'||!Buffer.isBuffer(encrypted.value))throw fail('MCP_SECRET_BACKEND_UNAVAILABLE');
  if(this.#closed||this.#entries.size>=8){encrypted.value.fill(0);throw fail(this.#closed?'MCP_CREDENTIAL_DENIED':'MCP_CREDENTIAL_LIMIT')}
  const ref=randomUUID();this.#entries.set(ref,{project,url:config.url,protocolVersion:config.protocolVersion,type:'bearer',ciphertext:encrypted.value});return ref;
 }
 async authorization(project,config){
  const ref=config.auth?.credentialRef,e=this.#entries.get(ref);
  if(!e||e.project!==project||e.url!==config.url||e.protocolVersion!==config.protocolVersion||config.auth.type!==e.type)throw fail('MCP_CREDENTIAL_DENIED');
  const decrypted=await this.#secrets.decrypt(e.ciphertext);
  if(this.#entries.get(ref)!==e)throw fail('MCP_CREDENTIAL_DENIED');
  const token=decrypted.value?.result;
  if(decrypted.status!=='PASS'||!validToken(token))throw fail('MCP_SECRET_BACKEND_UNAVAILABLE');
  return 'Bearer '+token;
 }
 revoke(project,ref){const e=this.#entries.get(ref);if(!e||e.project!==project)throw fail('MCP_CREDENTIAL_DENIED');this.#entries.delete(ref);e.ciphertext.fill(0);}
 close(){this.#closed=true;for(const e of this.#entries.values())e.ciphertext.fill(0);this.#entries.clear();}
}
module.exports={MCPCredentials};
