import {fixtureRoot} from './fixture-root.mjs';
// Synthetic dependencies only; actual SecretService + MCPCredentials + importer.
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {createRunScheduler} from '../desktop/run-queue.mjs';
import {registerStage4Secrets} from '../desktop/stage4-secrets-host.mjs';
import secretModule from '../desktop/secrets.cjs';
import credentialModule from '../desktop/mcp-credentials.cjs';
export const config=()=>({transport:'http',url:'http://127.0.0.1:41234/mcp',protocolVersion:'2025-11-25',allowInsecureLoopback:true,auth:{type:'bearer',credentialRef:'pending'}});
export const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
export const tick=()=>new Promise(r=>setImmediate(r));
export async function fixture(){
 const evidence=fixtureRoot;await fs.mkdir(evidence,{recursive:true});
 const root=await fs.mkdtemp(path.join(evidence,'secrets-fixture-')),file=path.join(root,'private-bearer');
 const token=randomBytes(32).toString('base64url'),key=randomBytes(32);await fs.writeFile(file,token,{mode:0o600});
 const state={folder:'/synthetic/secrets-A',contextEpoch:1,capabilityEpoch:1,clock:100,available:true,encryptError:false,file,approvalHook:null,pickerHook:null,encryptHook:null,decryptHook:null};
 const counts={ready:0,encrypt:0,decrypt:0,pick:0,approval:0,import:0,revoke:0,refresh:0},dialogs=[],refs=[],blobs=[],connections=[],copies=[],handlers={};
 const backend={
  async isAsyncEncryptionAvailable(){counts.ready++;return state.available},
  async encryptStringAsync(s){counts.encrypt++;await state.encryptHook?.();if(state.encryptError)throw Error(token);const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv),body=Buffer.concat([cipher.update(s,'utf8'),cipher.final()]),blob=Buffer.concat([iv,cipher.getAuthTag(),body]);blobs.push(blob);return blob},
  async decryptStringAsync(b){counts.decrypt++;const copy=Buffer.from(b);await state.decryptHook?.();const decipher=createDecipheriv('aes-256-gcm',key,copy.subarray(0,12));decipher.setAuthTag(copy.subarray(12,28));return {result:Buffer.concat([decipher.update(copy.subarray(28)),decipher.final()]).toString(),shouldReEncrypt:false}}
 };
 const secrets=new secretModule.SecretService(backend,{timeoutMs:1000}),credentials=new credentialModule.MCPCredentials(secrets);
 const realImport=credentials.importToken.bind(credentials),realRevoke=credentials.revoke.bind(credentials);
 credentials.importToken=async(...a)=>{counts.import++;const ref=await realImport(...a);refs.push(ref);return ref};
 credentials.revoke=(...a)=>{counts.revoke++;return realRevoke(...a)};
 const store={state:()=>({folder:state.folder}),epochs:()=>({contextEpoch:state.contextEpoch,capabilityEpoch:state.capabilityEpoch}),preference:()=>2,record(){},update(){}};
 const scheduler=createRunScheduler({store,changed(){},isQuitting:()=>false});
 const sender={},mainFrame={},event={sender,senderFrame:mainFrame};
 const bind=(name,fn)=>{handlers[name]=(...args)=>{const [e]=args;if(e?.sender!==sender||e?.senderFrame!==mainFrame)throw Error('UNTRUSTED_SENDER');return scheduler.scoped(fn)(...args)}};
 const host=registerStage4Secrets({bind,scheduler,store,selected:p=>{if(p!==state.folder)throw Error('Wrong project')},secrets,credentials,mcp:{revokeCredential:(p,ref)=>{connections.push({p,ref});state.mcpService?.revokeCredential(p,ref)}},
  dialog:{showOpenDialog:async()=>{counts.pick++;await state.pickerHook?.();return {canceled:false,filePaths:[state.file]}}},
  approval:async(_w,o)=>{counts.approval++;dialogs.push(o);return await state.approvalHook?.(o)??{response:1}},windowFor:()=>null,refresh:()=>counts.refresh++,clipboard:{writeText:s=>copies.push(s)},now:()=>state.clock,ttlMs:1000});
 const request=r=>handlers.secrets(event,r),importSecret=(name='Synthetic Bearer')=>request({operation:'import',name,configuration:config()});
 return {host,state,root,file,token,counts,dialogs,refs,blobs,copies,connections,credentials,secrets,request,importSecret,handlers,event,async close(){state.encryptHook=null;state.decryptHook=null;host.close();credentials.close();key.fill(0);await fs.rm(root,{recursive:true,force:true})}};
}
